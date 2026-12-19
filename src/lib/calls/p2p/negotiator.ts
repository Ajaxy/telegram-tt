import type { ExchangeIdSequence } from './exchangeIds';
import type { NegotiateChannelsMessage } from './messages';

export type NegotiationSignalingState = 'stable' | 'have-local-offer' | 'have-remote-offer';

type HostState = {
  signalingState: NegotiationSignalingState;
  hasUnassociatedTransceiver?: boolean;
};

export type NegotiatorEvent =
  | { type: 'begin' }
  | { type: 'localChange' }
  | { type: 'remoteSetup' }
  | { type: 'remoteChannels'; message: NegotiateChannelsMessage }
  | ({ type: 'localDescriptionSet'; isOk: boolean } & HostState)
  | ({ type: 'remoteDescriptionSet'; isOk: boolean } & HostState)
  | ({ type: 'rollbackCompleted' } & HostState)
  | { type: 'offerHoldExpired' };

export type NegotiatorCommand =
  | { type: 'setLocalDescription' }
  | { type: 'sendLocalDescription'; kind: 'offer' | 'answer'; exchangeId: string }
  | { type: 'setRemoteDescription'; kind: 'offer' | 'answer'; message: NegotiateChannelsMessage }
  | { type: 'rollback'; isLocal: boolean }
  | { type: 'reapplySendParameters' }
  | { type: 'startOfferHold'; delayMs: number };

type PendingRemote = {
  kind: 'offer' | 'answer';
  message: NegotiateChannelsMessage;
  didRollBackForIt?: boolean;
};

// Both callee engines of tgcalls offer their own channels right after answering ours;
// a later offer of the caller sent before that one arrives makes a 13.0.0 callee drop its audio for good
const CALLER_OFFER_HOLD_MS = 10000;
const MAX_FAILURES_BEFORE_AUTO_OFFER_STOPS = 3;
const MAX_PENDING_REMOTE_MESSAGES = 16;

// Port of the negotiation rules of tgcalls `InstanceV2CompatImpl`
export class Negotiator {
  private signalingState: NegotiationSignalingState = 'stable';

  private hasUnassociatedTransceiver = false;

  private didBegin = false;

  private hasRemoteSetup = false;

  private isSettingLocal = false;

  private isSettingRemote = false;

  private isMakingOffer = false;

  private isRollingBackLocal = false;

  private pendingRemote: PendingRemote[] = [];

  private earlyRemoteOffer?: NegotiateChannelsMessage;

  private pendingOfferExchangeId?: string;

  private answeringExchangeId?: string;

  private isRenegotiationPending = false;

  private hasCurrentRemoteDescription = false;

  private hasAppliedRemoteOffer = false;

  private isOfferHeld = false;

  private hasReceivedAnswer = false;

  private failureCount = 0;

  constructor(
    private isOutgoing: boolean,
    private ownExchangeIds: ExchangeIdSequence,
  ) {}

  dispatch(event: NegotiatorEvent): NegotiatorCommand[] {
    const commands: NegotiatorCommand[] = [];

    switch (event.type) {
      case 'begin':
        this.didBegin = true;
        if (this.isOutgoing) {
          this.setLocalDescription(commands);
        }
        break;
      case 'localChange':
        this.isRenegotiationPending = true;
        this.flushRenegotiation(commands);
        break;
      case 'remoteSetup':
        this.hasRemoteSetup = true;
        this.processPendingRemote(commands);
        break;
      case 'remoteChannels':
        this.receiveChannels(event.message, commands);
        break;
      case 'localDescriptionSet':
        this.updateHostState(event);
        this.completeLocalDescription(event.isOk, commands);
        break;
      case 'remoteDescriptionSet':
        this.updateHostState(event);
        this.completeRemoteDescription(event.isOk, commands);
        break;
      case 'rollbackCompleted':
        this.updateHostState(event);
        this.completeRollback(commands);
        break;
      case 'offerHoldExpired':
        this.isOfferHeld = false;
        this.flushRenegotiation(commands);
        break;
    }

    return commands;
  }

  private updateHostState({ signalingState, hasUnassociatedTransceiver }: HostState) {
    this.signalingState = signalingState;
    this.hasUnassociatedTransceiver = Boolean(hasUnassociatedTransceiver);
  }

  // Classified on receipt, so that an offer following the answer it trails is not mistaken for glare
  private receiveChannels(message: NegotiateChannelsMessage, commands: NegotiatorCommand[]) {
    const { exchangeId } = message;
    if (this.pendingRemote.length >= MAX_PENDING_REMOTE_MESSAGES) return;

    if (exchangeId === this.pendingOfferExchangeId) {
      this.pendingOfferExchangeId = undefined;
      this.pendingRemote.push({ kind: 'answer', message });
    } else if (this.ownExchangeIds.has(exchangeId)) {
      return;
    } else {
      if (this.isOutgoing && (this.isMakingOffer || this.pendingOfferExchangeId)) {
        // Without SCTP the callee's first offer can overtake the answer it follows. Later the caller's offer wins.
        if (!this.hasReceivedAnswer) this.earlyRemoteOffer = message;
        return;
      }

      this.pendingRemote.push({ kind: 'offer', message });
    }

    this.processPendingRemote(commands);
  }

  private processPendingRemote(commands: NegotiatorCommand[]) {
    while (this.pendingRemote.length) {
      if (this.isBusy() || !this.hasRemoteSetup) return;

      const item = this.pendingRemote[0];
      const { kind, message } = item;

      if (kind === 'answer') {
        this.pendingRemote.shift();
        if (this.signalingState !== 'have-local-offer') continue;

        this.isSettingRemote = true;
        commands.push({ type: 'setRemoteDescription', kind, message });
        return;
      }

      if (this.signalingState === 'have-local-offer') {
        if (this.isOutgoing) {
          this.pendingRemote.shift();
          continue;
        }

        // Glare as the callee: our offer is dropped, theirs answered, ours made again.
        // After a failed rollback the browser is left to roll back on its own.
        this.pendingOfferExchangeId = undefined;
        this.isRenegotiationPending = true;
        if (!item.didRollBackForIt) {
          item.didRollBackForIt = true;
          this.rollback(true, commands);
          return;
        }
      }

      this.pendingRemote.shift();
      this.answeringExchangeId = message.exchangeId;
      this.isSettingRemote = true;
      commands.push({ type: 'setRemoteDescription', kind, message });
      return;
    }
  }

  private completeLocalDescription(isOk: boolean, commands: NegotiatorCommand[]) {
    const wasMakingOffer = this.isMakingOffer;
    this.isSettingLocal = false;
    this.isMakingOffer = false;

    if (!isOk) {
      this.failureCount++;
      if (this.signalingState === 'have-remote-offer') {
        // The answer could not be made; every later remote message would wait behind this offer
        this.rollback(false, commands);
        return;
      }
    } else if (wasMakingOffer) {
      const exchangeId = this.ownExchangeIds.takeNext();
      this.pendingOfferExchangeId = exchangeId;
      commands.push({ type: 'sendLocalDescription', kind: 'offer', exchangeId });
    } else {
      this.hasCurrentRemoteDescription = true;
      commands.push({ type: 'sendLocalDescription', kind: 'answer', exchangeId: this.answeringExchangeId! });
      this.answeringExchangeId = undefined;
    }

    this.completeStep(commands);
  }

  private completeRemoteDescription(isOk: boolean, commands: NegotiatorCommand[]) {
    const isOffer = this.answeringExchangeId !== undefined;
    this.isSettingRemote = false;

    if (isOk && isOffer) {
      this.hasAppliedRemoteOffer = true;
      this.setLocalDescription(commands);
      return;
    }

    if (isOk) {
      this.failureCount = 0;
      this.hasCurrentRemoteDescription = true;
      if (!this.hasReceivedAnswer) {
        this.hasReceivedAnswer = true;
        if (this.earlyRemoteOffer) {
          this.pendingRemote.push({ kind: 'offer', message: this.earlyRemoteOffer });
          this.earlyRemoteOffer = undefined;
        } else if (this.isOutgoing && !this.hasAppliedRemoteOffer) {
          this.isOfferHeld = true;
          commands.push({ type: 'startOfferHold', delayMs: CALLER_OFFER_HOLD_MS });
        }
      }
    } else if (isOffer) {
      // Nothing changed and nothing is owed: the peer's next offer brings its whole set again
      this.answeringExchangeId = undefined;
    } else {
      // A caller left in `have-local-offer` would ignore every remote offer from now on
      this.failureCount++;
      this.rollback(true, commands);
      return;
    }

    this.completeStep(commands);
  }

  private completeRollback(commands: NegotiatorCommand[]) {
    if (this.isRollingBackLocal) {
      this.isSettingLocal = false;
      this.pendingOfferExchangeId = undefined;
    } else {
      this.isSettingRemote = false;
      this.answeringExchangeId = undefined;
    }

    this.completeStep(commands);
  }

  // After every step: sender parameters first (a rollback resets them), then remote messages, then our own offer
  private completeStep(commands: NegotiatorCommand[]) {
    commands.push({ type: 'reapplySendParameters' });
    this.processPendingRemote(commands);
    this.flushRenegotiation(commands);
  }

  private flushRenegotiation(commands: NegotiatorCommand[]) {
    if (!this.didBegin || this.isMakingOffer || this.isBusy() || this.pendingRemote.length) return;
    if (this.signalingState !== 'stable') return;
    // The callee offers its own channels only after answering the caller's first offer
    if (!this.isOutgoing && !this.hasCurrentRemoteDescription) return;
    if (this.isOfferHeld && !this.hasAppliedRemoteOffer) return;

    const shouldRetryUnassociated = this.hasUnassociatedTransceiver
      && this.failureCount < MAX_FAILURES_BEFORE_AUTO_OFFER_STOPS;
    if (!this.isRenegotiationPending && !shouldRetryUnassociated) return;

    this.isRenegotiationPending = false;
    this.setLocalDescription(commands);
  }

  private setLocalDescription(commands: NegotiatorCommand[]) {
    this.isSettingLocal = true;
    this.isMakingOffer = this.signalingState === 'stable';
    commands.push({ type: 'setLocalDescription' });
  }

  private rollback(isLocal: boolean, commands: NegotiatorCommand[]) {
    this.isRollingBackLocal = isLocal;
    if (isLocal) {
      this.isSettingLocal = true;
    } else {
      this.isSettingRemote = true;
    }
    commands.push({ type: 'rollback', isLocal });
  }

  private isBusy() {
    return this.isSettingLocal || this.isSettingRemote || this.signalingState === 'have-remote-offer';
  }
}
