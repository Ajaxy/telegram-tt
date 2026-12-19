import { Api as GramJs } from '../../../lib/gramjs';
import { SecurityError } from '../../../lib/gramjs/errors';

import type { P2pMessage } from '../../../lib/calls/p2p/messages';
import type { ApiPhoneCall, ApiPhoneCallCustomParameters } from '../../types';

import { CallKeyExchange } from '../../../lib/calls/signaling/callKeyExchange';
import { MAX_INBOUND_PACKET_BYTES, SignalingChannel } from '../../../lib/calls/signaling/signalingChannel';
import Deferred from '../../../util/Deferred';
import { buildInputPhoneCall } from '../gramjsBuilders';
import { invokeRequest } from './client';

// Requests wait for the connection, so packets repeated by SCTP would pile up while it is down
const MAX_PENDING_SCTP_REQUESTS = 64;

type DhConfig = {
  p: number[];
  g: number;
  random: number[];
};

type AcceptCallParams = DhConfig & {
  callId: string;
  gAHash: number[];
};

type ConfirmCallParams = {
  callId: string;
  gAOrB: number[];
  emojiData: Uint16Array;
  emojiOffsets: number[];
  expectedKeyFingerprint?: string;
};

type ActivateCallParams = {
  call: ApiPhoneCall;
  customParameters?: ApiPhoneCallCustomParameters;
};

let currentPhoneCallState: PhoneCallState | undefined;

class PhoneCallState {
  private keyExchange: CallKeyExchange;

  private callId?: string;

  private call?: ApiPhoneCall;

  private channel?: SignalingChannel<P2pMessage>;

  private activation = new Deferred();

  private pendingRequestCount = 0;

  private isSctpEnabled = true;

  private isDestroyed = false;

  constructor(private isOutgoing: boolean) {
    this.keyExchange = new CallKeyExchange(isOutgoing);
  }

  getIsBoundToOtherCall(callId: string) {
    return this.callId !== undefined && this.callId !== callId;
  }

  destroy() {
    this.isDestroyed = true;
    this.channel?.destroy();
    this.keyExchange.destroy();
    this.activation.resolve();
  }

  async requestCall({ p, g, random }: DhConfig) {
    const gAHash = await this.keyExchange.requestCall({ p: Uint8Array.from(p), g, random: Uint8Array.from(random) });
    return Array.from(gAHash);
  }

  acceptCall({
    callId, p, g, random, gAHash,
  }: AcceptCallParams) {
    this.bindCall(callId);
    const gB = this.keyExchange.acceptCall(
      { p: Uint8Array.from(p), g, random: Uint8Array.from(random) },
      Uint8Array.from(gAHash),
    );
    return Array.from(gB);
  }

  async confirmCall({
    callId, gAOrB, emojiData, emojiOffsets, expectedKeyFingerprint,
  }: ConfirmCallParams) {
    this.bindCall(callId);
    const { gA, keyFingerprint, emojis } = await this.keyExchange.confirmCall({
      peerValue: Uint8Array.from(gAOrB),
      emojiTable: { data: emojiData, offsets: emojiOffsets },
      expectedKeyFingerprint,
    });
    return { gA: Array.from(gA), keyFingerprint, emojis };
  }

  verifyKeyFingerprint(expectedKeyFingerprint: string) {
    this.keyExchange.verifyKeyFingerprint(expectedKeyFingerprint);
  }

  activate({ call, customParameters }: ActivateCallParams) {
    this.bindCall(call.id);
    if (this.isDestroyed || this.channel) return;

    const key = this.keyExchange.getVerifiedKey();
    if (!key) {
      throw new SecurityError('Phone call key is not verified');
    }

    this.call = call;
    this.isSctpEnabled = customParameters?.shouldUseSctp ?? true;
    this.channel = new SignalingChannel({
      key,
      isOutgoing: this.isOutgoing,
      shouldUseSctp: this.isSctpEnabled,
      sctpTimeouts: {
        initMs: customParameters?.sctpInitTimeoutMs,
        cookieMs: customParameters?.sctpCookieTimeoutMs,
        maxBackoffMs: customParameters?.sctpMaxBackoffMs,
      },
      setTimer,
      onPacket: (packet) => this.sendPacket(packet),
    });
    this.activation.resolve();
  }

  async send(callId: string, message: P2pMessage) {
    if (callId !== this.callId) return;

    await this.channel?.send(message);
  }

  async receive(callId: string, data: number[]) {
    if (this.isDestroyed || callId !== this.callId || data.length > MAX_INBOUND_PACKET_BYTES) {
      return undefined;
    }

    if (!this.channel) await this.activation.promise;

    return this.channel?.receive(Uint8Array.from(data));
  }

  private bindCall(callId: string) {
    if (this.callId === undefined) {
      this.callId = callId;
      return;
    }

    if (this.callId !== callId) {
      throw new SecurityError('Phone call does not match its key exchange');
    }
  }

  private sendPacket(packet: Uint8Array<ArrayBuffer>) {
    if (this.isSctpEnabled && this.pendingRequestCount >= MAX_PENDING_SCTP_REQUESTS) return;

    this.pendingRequestCount++;
    invokeRequest(new GramJs.phone.SendSignalingData({
      peer: buildInputPhoneCall(this.call!),
      data: packet,
    }), { shouldIgnoreErrors: this.isSctpEnabled }).finally(() => {
      this.pendingRequestCount--;
    });
  }
}

function setTimer(callback: NoneToVoidFunction, delayMs: number) {
  const timeoutId = setTimeout(callback, delayMs);
  return () => clearTimeout(timeoutId);
}

export function createPhoneCallState({ isOutgoing }: { isOutgoing: boolean }) {
  currentPhoneCallState?.destroy();
  currentPhoneCallState = new PhoneCallState(isOutgoing);
}

export function destroyPhoneCallState({ callId }: { callId?: string } = {}) {
  // An outgoing call is bound only when it is answered, so a session that is not bound yet is destroyed too
  if (callId !== undefined && currentPhoneCallState?.getIsBoundToOtherCall(callId)) return;

  currentPhoneCallState?.destroy();
  currentPhoneCallState = undefined;
}

export function requestPhoneCall(params: DhConfig) {
  return currentPhoneCallState!.requestCall(params);
}

export function acceptPhoneCall(params: AcceptCallParams) {
  return currentPhoneCallState!.acceptCall(params);
}

export function confirmPhoneCall(params: ConfirmCallParams) {
  return currentPhoneCallState!.confirmCall(params);
}

export function verifyPhoneCallKeyFingerprint({ expectedKeyFingerprint }: { expectedKeyFingerprint: string }) {
  return currentPhoneCallState!.verifyKeyFingerprint(expectedKeyFingerprint);
}

export function activatePhoneCall(params: ActivateCallParams) {
  return currentPhoneCallState?.activate(params);
}

export async function sendPhoneCallSignalingMessage({ callId, message }: { callId: string; message: P2pMessage }) {
  await currentPhoneCallState?.send(callId, message);
}

export async function decodePhoneCallData({ callId, data }: { callId: string; data: number[] }) {
  return currentPhoneCallState?.receive(callId, data);
}
