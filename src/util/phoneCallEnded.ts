import type { ApiPhoneCall } from '../api/types';

const endedCallIds = new Set<string>();
const hungUpCalls = new Map<string, ApiPhoneCall>();

// Updates come in no promised order: a late one must neither show an ended call again nor end it twice
export function markPhoneCallEnded(callId: string) {
  endedCallIds.add(callId);
}

export function getIsPhoneCallEnded(callId: string) {
  return endedCallIds.has(callId);
}

// The server asks to rate a call in its answer to the hang up, when the call is no longer in the state
export function rememberHungUpPhoneCall(call: ApiPhoneCall) {
  hungUpCalls.set(call.id, call);
}

export function takeHungUpPhoneCall(callId: string) {
  const call = hungUpCalls.get(callId);
  hungUpCalls.delete(callId);
  return call;
}
