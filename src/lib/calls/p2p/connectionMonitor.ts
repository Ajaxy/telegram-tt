import type { SignalingTimer } from '../signaling/sctpAssociation';

export type P2pConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'failed';

// Match tgcalls `InstanceV2CompatImpl`
const RECONNECTING_DELAY_MS = 2000;
const FAILURE_TIMEOUT_MS = 20000;
const ICE_RESTART_INTERVAL_MS = 5000;

const CONNECTED_ICE_STATES = new Set<RTCIceConnectionState>(['connected', 'completed']);

export class ConnectionMonitor {
  private state: P2pConnectionState = 'connecting';

  private isIceConnected = false;

  private isRestartThrottled = false;

  private cancelReconnecting?: NoneToVoidFunction;

  private cancelFailure?: NoneToVoidFunction;

  private cancelThrottle?: NoneToVoidFunction;

  private isOutgoing: boolean;

  private setTimer: SignalingTimer;

  private onStateChange: (state: P2pConnectionState) => void;

  private onIceRestartNeeded: NoneToVoidFunction;

  constructor({
    isOutgoing, setTimer, onStateChange, onIceRestartNeeded,
  }: {
    isOutgoing: boolean;
    setTimer: SignalingTimer;
    onStateChange: (state: P2pConnectionState) => void;
    onIceRestartNeeded: NoneToVoidFunction;
  }) {
    this.isOutgoing = isOutgoing;
    this.setTimer = setTimer;
    this.onStateChange = onStateChange;
    this.onIceRestartNeeded = onIceRestartNeeded;
  }

  start() {
    this.startFailureTimer();
  }

  destroy() {
    this.cancelReconnecting?.();
    this.cancelFailure?.();
    this.cancelThrottle?.();
    this.cancelReconnecting = undefined;
    this.cancelFailure = undefined;
    this.cancelThrottle = undefined;
  }

  setIceState(iceState: RTCIceConnectionState) {
    if (this.state === 'failed') return;

    const isIceConnected = CONNECTED_ICE_STATES.has(iceState);
    if (isIceConnected !== this.isIceConnected) {
      this.isIceConnected = isIceConnected;
      if (isIceConnected) {
        this.cancelReconnecting?.();
        this.cancelFailure?.();
        this.cancelReconnecting = undefined;
        this.cancelFailure = undefined;
        this.setState('connected');
      } else {
        this.startFailureTimer();
        // A browser can stay `disconnected` past the failure timeout without ever reporting `failed`
        this.cancelReconnecting = this.setTimer(() => {
          this.setState('reconnecting');
          this.requestIceRestart();
        }, RECONNECTING_DELAY_MS);
      }
    }

    if (iceState === 'failed') {
      this.requestIceRestart();
    }
  }

  fail() {
    if (this.state === 'failed') return;

    this.destroy();
    this.setState('failed');
  }

  notifyNetworkChange() {
    if (this.state === 'failed') return;

    this.requestIceRestart();
  }

  // Only the caller restarts: restarts from both sides collide
  private requestIceRestart() {
    if (!this.isOutgoing || this.isRestartThrottled) return;

    this.isRestartThrottled = true;
    this.cancelThrottle = this.setTimer(() => {
      this.isRestartThrottled = false;
      // A restart made while the network is still down leads nowhere, and ICE may not change its state again
      if (this.state === 'reconnecting') this.requestIceRestart();
    }, ICE_RESTART_INTERVAL_MS);
    this.onIceRestartNeeded();
  }

  private startFailureTimer() {
    this.cancelFailure?.();
    this.cancelFailure = this.setTimer(() => this.fail(), FAILURE_TIMEOUT_MS);
  }

  private setState(state: P2pConnectionState) {
    if (state === this.state) return;

    this.state = state;
    this.onStateChange(state);
  }
}
