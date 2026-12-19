import type { ApiConfig, ApiPhoneCall, ApiPhoneCallDiscardReason } from '../../api/types';

// The values native clients use until the server config arrives
const DEFAULT_CALL_RECEIVE_TIMEOUT_MS = 20000;
const DEFAULT_CALL_RING_TIMEOUT_MS = 90000;
const MS_IN_SECOND = 1000;

// Server time in seconds after which a call nobody has answered ends by itself
export function getPhoneCallDeadline(call: ApiPhoneCall, isOutgoing: boolean, config?: ApiConfig) {
  const receiveTimeout = (config?.callReceiveTimeoutMs ?? DEFAULT_CALL_RECEIVE_TIMEOUT_MS) / MS_IN_SECOND;
  const ringTimeout = (config?.callRingTimeoutMs ?? DEFAULT_CALL_RING_TIMEOUT_MS) / MS_IN_SECOND;

  if (isOutgoing && call.state === 'waiting') {
    if (call.receiveDate) return call.receiveDate + ringTimeout;
    return call.date ? call.date + receiveTimeout : undefined;
  }

  if (!isOutgoing && call.state === 'requested' && call.ownerTabId === undefined && call.date) {
    return call.date + ringTimeout;
  }

  return undefined;
}

export function getPhoneCallOutcome(
  call: ApiPhoneCall, isOutgoing: boolean, serverTime: number, reason?: ApiPhoneCallDiscardReason,
) {
  const isUnansweredOutgoing = isOutgoing && call.state === 'waiting';

  return {
    reason: reason ?? (isUnansweredOutgoing ? 'missed' : 'hangup'),
    duration: call.connectedDate ? Math.max(0, serverTime - call.connectedDate) : 0,
  } satisfies { reason: ApiPhoneCallDiscardReason; duration: number };
}
