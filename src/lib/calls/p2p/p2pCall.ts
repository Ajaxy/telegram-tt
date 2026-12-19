import type { SignalingTimer } from '../signaling/sctpAssociation';
import type { P2pVideoSource } from './mediaController';
import type { MediaStateMessage, P2pMessage } from './messages';
import type { NegotiatorCommand, NegotiatorEvent } from './negotiator';

import { DEBUG_CALLS } from '../../../config';
import { logDebugMessage } from '../../../util/debugConsole';
import { serializeSdp } from '../sdp/sdpModel';
import { ChannelTranslator } from './channelTranslator';
import { ConnectionMonitor, type P2pConnectionState } from './connectionMonitor';
import { createExchangeIdSequence } from './exchangeIds';
import { getIsVideoCodecReceivable, MediaController } from './mediaController';
import { parseP2pMessage } from './messages';
import { Negotiator } from './negotiator';
import { PeerConnectionHost } from './peerConnectionHost';

type P2pRemoteMedia = {
  isMuted: boolean;
  videoState: MediaStateMessage['videoState'];
  screencastState: MediaStateMessage['screencastState'];
  videoRotation: MediaStateMessage['videoRotation'];
  isBatteryLow: boolean;
};

export type P2pCallState = {
  connection: P2pConnectionState;
  local: {
    isMuted: boolean;
    videoSource: P2pVideoSource;
  };
  remote?: P2pRemoteMedia;
};

export type P2pCallStreams = {
  remoteAudio?: MediaStream;
  remoteVideo?: MediaStream;
  ownVideo?: MediaStream;
};

export type P2pCallOptions = {
  isOutgoing: boolean;
  isVideo?: boolean;
  iceServers?: RTCIceServer[];
  iceTransportPolicy?: RTCIceTransportPolicy;
  setTimer: SignalingTimer;
  onMessage: (message: P2pMessage) => void;
  onStateChange: (state: P2pCallState) => void;
};

const MAX_LOGGED_MESSAGE_LENGTH = 300;
const MAX_EARLY_MESSAGES = 64;

export class P2pCall {
  private translator: ChannelTranslator;

  private negotiator: Negotiator;

  private monitor: ConnectionMonitor;

  private host?: PeerConnectionHost;

  private media?: MediaController;

  private connectionState: P2pConnectionState = 'connecting';

  private remoteMedia?: P2pRemoteMedia;

  private remoteStreams: Pick<P2pCallStreams, 'remoteAudio' | 'remoteVideo'> = {};

  private earlyMessages: P2pMessage[] = [];

  private cancelOfferHold?: NoneToVoidFunction;

  private networkType?: string;

  private isStarted = false;

  private isDestroyed = false;

  constructor(private options: P2pCallOptions) {
    const { isOutgoing, setTimer } = options;
    this.translator = new ChannelTranslator(isOutgoing, getIsVideoCodecReceivable);
    this.negotiator = new Negotiator(isOutgoing, createExchangeIdSequence());
    this.monitor = new ConnectionMonitor({
      isOutgoing,
      setTimer,
      onStateChange: (state) => {
        this.connectionState = state;
        this.emitState();
      },
      onIceRestartNeeded: () => {
        this.host?.restartIce();
        this.dispatch({ type: 'localChange' });
      },
    });
  }

  async start() {
    if (this.isDestroyed || this.host) return;

    const {
      isOutgoing, isVideo, iceServers, iceTransportPolicy,
    } = this.options;

    const host = new PeerConnectionHost(isOutgoing, { iceServers, iceTransportPolicy }, {
      onCandidate: (sdpString) => this.send({ '@type': 'Candidates', candidates: [{ sdpString }] }),
      onIceStateChange: (state) => this.monitor.setIceState(state),
      onDtlsFailure: () => this.monitor.fail(),
      onTrack: (track) => {
        const kind = track.kind === 'audio' ? 'remoteAudio' : 'remoteVideo';
        // The browser reports the same track again when its channel comes back
        if (this.remoteStreams[kind]?.getTracks().includes(track)) return;
        this.remoteStreams[kind] = new MediaStream([track]);
        this.emitState();
      },
      onDataChannelOpen: () => this.sendMediaState(),
      onDataChannelMessage: (text) => this.receiveDataChannelMessage(text),
      onOperationFailed: (operation, error) => log(`${operation} failed`, error),
    });
    const media = new MediaController(host.connection, () => {
      void this.setVideoSource('none');
    }, () => this.announceLocalMedia(false));
    this.host = host;
    this.media = media;
    // A permission prompt can keep the capture pending for any time
    this.monitor.start();

    await media.startAudio();
    // What the user has chosen while the microphone was being opened stands, even a choice still in progress
    if (isVideo && !this.isDestroyed && !media.hasVideoRequest()) {
      // A call started with the camera still begins as a voice call when the camera is unavailable
      await media.setVideoSource('camera').catch(() => undefined);
    }
    if (this.isDestroyed) return;

    window.addEventListener('online', this.handleNetworkChange);
    this.networkType = getNetworkInformation()?.type;
    getNetworkInformation()?.addEventListener('change', this.handleNetworkTypeChange);

    this.isStarted = true;
    this.emitState();
    this.dispatch({ type: 'begin' });
    this.earlyMessages.splice(0).forEach((message) => this.handleMessage(message));
  }

  destroy() {
    if (this.isDestroyed) return;

    this.isDestroyed = true;
    window.removeEventListener('online', this.handleNetworkChange);
    getNetworkInformation()?.removeEventListener('change', this.handleNetworkTypeChange);
    this.cancelOfferHold?.();
    this.monitor.destroy();
    this.media?.destroy();
    this.host?.destroy();
    this.earlyMessages = [];
  }

  receiveMessage(value: unknown) {
    if (this.isDestroyed) return;

    const message = parseP2pMessage(value);
    if (!message) {
      if (DEBUG_CALLS) log('message dropped: malformed', JSON.stringify(value)?.slice(0, MAX_LOGGED_MESSAGE_LENGTH));
      return;
    }

    if (this.isStarted) {
      this.handleMessage(message);
    } else if (this.earlyMessages.length < MAX_EARLY_MESSAGES) {
      this.earlyMessages.push(message);
    }
  }

  private handleMessage(message: P2pMessage) {
    switch (message['@type']) {
      case 'InitialSetup':
        this.translator.setRemoteSetup(message);
        this.dispatch({ type: 'remoteSetup' });
        break;
      case 'NegotiateChannels':
        this.dispatch({ type: 'remoteChannels', message });
        break;
      case 'Candidates':
        this.host!.addRemoteCandidates(message.candidates.map(({ sdpString }) => sdpString));
        break;
      case 'MediaState':
        this.remoteMedia = {
          isMuted: message.muted,
          videoState: message.videoState,
          screencastState: message.screencastState,
          videoRotation: message.videoRotation,
          isBatteryLow: message.lowBattery,
        };
        this.emitState();
        break;
    }
  }

  async setMuted(isMuted: boolean) {
    if (!this.media || this.isDestroyed) return;

    const hasNewTrack = await this.media.setMuted(isMuted);
    if (this.isDestroyed) return;

    this.announceLocalMedia(hasNewTrack);
  }

  async setVideoSource(source: P2pVideoSource) {
    if (!this.media || this.isDestroyed) return;

    const shouldRenegotiate = await this.media.setVideoSource(source);
    if (this.isDestroyed) return;

    this.announceLocalMedia(shouldRenegotiate);
  }

  async switchCamera() {
    if (!this.media || this.isDestroyed) return;

    await this.media.switchCamera();
    if (!this.isDestroyed) this.emitState();
  }

  getStreams(): P2pCallStreams {
    return { ...this.remoteStreams, ownVideo: this.media?.getVideoStream() };
  }

  getState(): P2pCallState {
    return {
      connection: this.connectionState,
      local: {
        isMuted: this.media?.getIsMuted() ?? false,
        videoSource: this.media?.getVideoSource() ?? 'none',
      },
      remote: this.remoteMedia,
    };
  }

  private announceLocalMedia(shouldRenegotiate: boolean) {
    this.emitState();
    this.sendMediaState();
    if (shouldRenegotiate && this.isStarted) {
      this.dispatch({ type: 'localChange' });
    }
  }

  private dispatch(event: NegotiatorEvent) {
    if (this.isDestroyed) return;

    this.negotiator.dispatch(event).forEach((command) => this.execute(command));
  }

  private execute(command: NegotiatorCommand) {
    const host = this.host!;

    switch (command.type) {
      case 'setLocalDescription':
        void host.setLocalDescription().then((isOk) => this.completeOperation('localDescriptionSet', isOk));
        break;
      case 'setRemoteDescription': {
        const { kind, message: { contents } } = command;
        const description = kind === 'offer'
          ? this.translator.buildRemoteOffer(contents, host.getLocalDescription('current'))
          : this.translator.buildRemoteAnswer(contents, host.getLocalDescription('pending')!);
        if (!description) log('remote offer refused: it changes the kind of a channel or has too many');

        const operation = description
          ? host.setRemoteDescription(kind, serializeSdp(description))
          : Promise.resolve(false);
        void operation.then((isOk) => {
          if (isOk) {
            this.translator.commitRemoteDescription();
          } else {
            this.translator.discardRemoteDescription();
          }
          this.completeOperation('remoteDescriptionSet', isOk);
        });
        break;
      }
      case 'rollback': {
        const abandonedOffer = command.isLocal ? host.getLocalDescription('pending') : undefined;
        if (abandonedOffer) this.translator.abandonLocalOffer(abandonedOffer);
        void host.rollback(command.isLocal).then(() => this.completeOperation('rollbackCompleted', true));
        break;
      }
      case 'sendLocalDescription': {
        const local = host.getLocalDescription('latest')!;
        const setup = this.translator.takeInitialSetupIfChanged(local);
        if (setup) this.send(setup);

        this.send({
          '@type': 'NegotiateChannels',
          exchangeId: command.exchangeId,
          contents: command.kind === 'offer'
            ? this.translator.makeOfferContents(local)
            : this.translator.makeAnswerContents(local),
        });
        break;
      }
      case 'reapplySendParameters':
        this.media!.reapplySendParameters();
        break;
      case 'startOfferHold':
        this.cancelOfferHold = this.options.setTimer(() => {
          this.dispatch({ type: 'offerHoldExpired' });
        }, command.delayMs);
        break;
    }
  }

  private completeOperation(
    type: 'localDescriptionSet' | 'remoteDescriptionSet' | 'rollbackCompleted', isOk: boolean,
  ) {
    if (this.isDestroyed) return;

    this.dispatch({
      type,
      isOk,
      signalingState: this.host!.getSignalingState(),
      hasUnassociatedTransceiver: this.media!.hasUnassociatedTransceiver(),
    });
  }

  private send(message: P2pMessage) {
    if (!this.isDestroyed) this.options.onMessage(message);
  }

  // tgcalls 13.0.0 expects `MediaState` on the data channel and parses every text it gets there as signaling
  private sendMediaState() {
    const { local: { isMuted, videoSource } } = this.getState();
    this.host?.sendData(JSON.stringify({
      '@type': 'MediaState',
      muted: isMuted,
      videoState: videoSource === 'camera' ? 'active' : 'inactive',
      screencastState: videoSource === 'screen' ? 'active' : 'inactive',
      videoRotation: 0,
      lowBattery: false,
    } satisfies MediaStateMessage));
  }

  private receiveDataChannelMessage(text: string) {
    try {
      this.receiveMessage(JSON.parse(text));
    } catch {
      log('data channel message dropped: not JSON');
    }
  }

  private handleNetworkChange = () => {
    this.monitor.notifyNetworkChange();
  };

  // Chrome fires `change` for every new speed estimate too; only another kind of network means a new path
  private handleNetworkTypeChange = () => {
    const type = getNetworkInformation()?.type;
    if (type === this.networkType) return;

    this.networkType = type;
    this.monitor.notifyNetworkChange();
  };

  private emitState() {
    if (!this.isDestroyed) this.options.onStateChange(this.getState());
  }
}

function getNetworkInformation() {
  return 'connection' in navigator ? navigator.connection as (EventTarget & { type?: string }) | undefined : undefined;
}

function log(message: string, detail?: unknown) {
  if (!DEBUG_CALLS) return;

  logDebugMessage('debug', `[PhoneCall][P2P] ${message}`, detail instanceof Error ? detail.message : detail ?? '');
}
