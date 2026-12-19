import type { NegotiationSignalingState } from './negotiator';

import { unique } from '../../../util/iteratees';
import { parseSdp } from '../sdp/sdpModel';

type HostCallbacks = {
  onCandidate: (sdpString: string) => void;
  onIceStateChange: (state: RTCIceConnectionState) => void;
  onDtlsFailure: NoneToVoidFunction;
  onTrack: (track: MediaStreamTrack) => void;
  onDataChannelOpen: NoneToVoidFunction;
  onDataChannelMessage: (text: string) => void;
  onOperationFailed: (operation: string, error: unknown) => void;
};

const DATA_CHANNEL_LABEL = 'data';
const MAX_PENDING_CANDIDATES = 256;
const MAX_UNSCOPED_CANDIDATES = 32;
const CANDIDATE_UFRAG = / ufrag (\S+)/;

export class PeerConnectionHost {
  readonly connection: RTCPeerConnection;

  private dataChannel?: RTCDataChannel;

  private pendingCandidates: string[] = [];

  private unscopedCandidates: string[] = [];

  private remoteIceGeneration?: string;

  private runningOperationCount = 0;

  private isDestroyed = false;

  constructor(
    isOutgoing: boolean,
    configuration: Pick<RTCConfiguration, 'iceServers' | 'iceTransportPolicy'>,
    private callbacks: HostCallbacks,
  ) {
    const connection = new RTCPeerConnection({
      ...configuration,
      bundlePolicy: 'max-bundle',
      rtcpMuxPolicy: 'require',
    });
    this.connection = connection;

    connection.addEventListener('icecandidate', this.handleIceCandidate);
    connection.addEventListener('iceconnectionstatechange', this.handleIceStateChange);
    connection.addEventListener('connectionstatechange', this.handleConnectionStateChange);
    connection.addEventListener('track', this.handleTrack);
    connection.addEventListener('datachannel', this.handleDataChannel);

    // Only the caller opens the channel, as both tgcalls engines do
    if (isOutgoing) {
      this.attachDataChannel(connection.createDataChannel(DATA_CHANNEL_LABEL));
    }
  }

  destroy() {
    this.isDestroyed = true;
    const { connection } = this;
    connection.removeEventListener('icecandidate', this.handleIceCandidate);
    connection.removeEventListener('iceconnectionstatechange', this.handleIceStateChange);
    connection.removeEventListener('connectionstatechange', this.handleConnectionStateChange);
    connection.removeEventListener('track', this.handleTrack);
    connection.removeEventListener('datachannel', this.handleDataChannel);
    this.detachDataChannel();
    this.pendingCandidates = [];
    this.unscopedCandidates = [];
    connection.close();
  }

  getSignalingState(): NegotiationSignalingState {
    const { signalingState } = this.connection;
    return signalingState === 'have-local-offer' || signalingState === 'have-remote-offer' ? signalingState : 'stable';
  }

  getLocalDescription(kind: 'current' | 'pending' | 'latest') {
    const { connection } = this;
    const description = kind === 'current' ? connection.currentLocalDescription
      : kind === 'pending' ? connection.pendingLocalDescription
        : connection.localDescription;
    return description ? parseSdp(description.sdp) : undefined;
  }

  // Without an argument the browser makes an offer from `stable` and an answer from `have-remote-offer`
  setLocalDescription() {
    return this.run('setLocalDescription', () => this.connection.setLocalDescription());
  }

  setRemoteDescription(type: 'offer' | 'answer', sdp: string) {
    return this.run(`setRemoteDescription(${type})`, () => this.connection.setRemoteDescription({ type, sdp }));
  }

  rollback(isLocal: boolean) {
    return this.run('rollback', () => (isLocal
      ? this.connection.setLocalDescription({ type: 'rollback' })
      : this.connection.setRemoteDescription({ type: 'rollback' })));
  }

  restartIce() {
    this.connection.restartIce();
  }

  addRemoteCandidates(sdpStrings: string[]) {
    this.pendingCandidates.push(...sdpStrings);
    if (this.pendingCandidates.length > MAX_PENDING_CANDIDATES) {
      this.pendingCandidates = this.pendingCandidates.slice(-MAX_PENDING_CANDIDATES);
    }
    this.flushCandidates();
  }

  // Firefox hands a candidate to ICE only in `stable`. One added earlier stays in the remote description,
  // and the next description replaces it. So candidates wait until no description change is in progress.
  // One made for the next ICE generation also waits for its description.
  private flushCandidates() {
    const { remoteDescription, signalingState } = this.connection;
    if (this.isDestroyed || this.runningOperationCount || signalingState !== 'stable' || !remoteDescription) return;

    const remoteUfrags = Array.from(remoteDescription.sdp.matchAll(/^a=ice-ufrag:(\S+)/gm), ([, ufrag]) => ufrag);

    // A candidate that does not name its ICE generation may have arrived ahead of the description it belongs to
    const remoteIceGeneration = unique(remoteUfrags).join();
    if (remoteIceGeneration !== this.remoteIceGeneration) {
      if (this.remoteIceGeneration !== undefined) this.pendingCandidates.unshift(...this.unscopedCandidates);
      this.remoteIceGeneration = remoteIceGeneration;
    }

    this.pendingCandidates = this.pendingCandidates.filter((sdpString) => {
      const ufrag = CANDIDATE_UFRAG.exec(sdpString)?.[1];
      if (ufrag && !remoteUfrags.includes(ufrag)) return true;
      if (!ufrag && !this.unscopedCandidates.includes(sdpString)) {
        this.unscopedCandidates = [...this.unscopedCandidates, sdpString].slice(-MAX_UNSCOPED_CANDIDATES);
      }

      // Our mids are not the peer's; every section shares one transport, so the first one always fits
      this.connection.addIceCandidate({ candidate: sdpString, sdpMLineIndex: 0 }).catch((err) => {
        if (!this.isDestroyed) this.callbacks.onOperationFailed('addIceCandidate', err);
      });
      return false;
    });
  }

  sendData(text: string) {
    if (this.dataChannel?.readyState === 'open') this.dataChannel.send(text);
  }

  // A closed connection leaves its pending operations unsettled, so nothing here may be awaited for cleanup
  private async run(name: string, operation: () => Promise<void>) {
    this.runningOperationCount += 1;
    try {
      await operation();
      return true;
    } catch (err) {
      if (!this.isDestroyed) this.callbacks.onOperationFailed(name, err);
      return false;
    } finally {
      this.runningOperationCount -= 1;
      this.flushCandidates();
    }
  }

  private attachDataChannel(dataChannel: RTCDataChannel) {
    this.detachDataChannel();
    this.dataChannel = dataChannel;
    dataChannel.addEventListener('open', this.handleDataChannelOpen);
    dataChannel.addEventListener('message', this.handleDataChannelMessage);
    if (dataChannel.readyState === 'open') {
      this.callbacks.onDataChannelOpen();
    }
  }

  private detachDataChannel() {
    this.dataChannel?.removeEventListener('open', this.handleDataChannelOpen);
    this.dataChannel?.removeEventListener('message', this.handleDataChannelMessage);
    this.dataChannel = undefined;
  }

  // Firefox also gathers RTCP candidates, which are never used with `rtcp-mux`
  private handleIceCandidate = ({ candidate }: RTCPeerConnectionIceEvent) => {
    if (!candidate?.candidate || candidate.component === 'rtcp') return;

    const { candidate: sdpString, usernameFragment } = candidate;
    const hasGeneration = !usernameFragment || CANDIDATE_UFRAG.test(sdpString);
    this.callbacks.onCandidate(hasGeneration ? sdpString : `${sdpString} ufrag ${usernameFragment}`);
  };

  private handleIceStateChange = () => {
    this.callbacks.onIceStateChange(this.connection.iceConnectionState);
  };

  // An ICE restart finds a new path, but a failed DTLS handshake is final, and ICE stays connected through it.
  // Firefox also reports a failed DTLS transport when it is ICE that has failed.
  private handleConnectionStateChange = () => {
    const { iceConnectionState } = this.connection;
    if (iceConnectionState !== 'connected' && iceConnectionState !== 'completed') return;

    const hasDtlsFailed = this.connection.getTransceivers().some(({ sender }) => sender.transport?.state === 'failed');
    if (hasDtlsFailed) this.callbacks.onDtlsFailure();
  };

  private handleTrack = ({ track }: RTCTrackEvent) => {
    this.callbacks.onTrack(track);
  };

  private handleDataChannel = ({ channel }: RTCDataChannelEvent) => {
    this.attachDataChannel(channel);
  };

  private handleDataChannelOpen = () => {
    this.callbacks.onDataChannelOpen();
  };

  private handleDataChannelMessage = ({ data }: MessageEvent) => {
    if (typeof data === 'string') this.callbacks.onDataChannelMessage(data);
  };
}
