import { describe, expect, it } from 'vitest';

import type { ApiConfig, ApiPhoneCall } from '../../api/types';

import { getPhoneCallDeadline, getPhoneCallOutcome } from './calls';

const CONFIG = { callReceiveTimeoutMs: 5000, callRingTimeoutMs: 30000 } as ApiConfig;

function makeCall(call: Partial<ApiPhoneCall>): ApiPhoneCall {
  return { id: '1', date: 1000, ...call };
}

describe('getPhoneCallDeadline', () => {
  it('gives an undelivered outgoing call the delivery time, in seconds of server time', () => {
    expect(getPhoneCallDeadline(makeCall({ state: 'waiting' }), true)).toBe(1020);
    expect(getPhoneCallDeadline(makeCall({ state: 'waiting' }), true, CONFIG)).toBe(1005);
  });

  it('gives a delivered outgoing call the ring time from the moment of delivery', () => {
    expect(getPhoneCallDeadline(makeCall({ state: 'waiting', receiveDate: 1003 }), true)).toBe(1093);
    expect(getPhoneCallDeadline(makeCall({ state: 'waiting', receiveDate: 1003 }), true, CONFIG)).toBe(1033);
  });

  it('gives a ringing incoming call the ring time from its creation', () => {
    expect(getPhoneCallDeadline(makeCall({ state: 'requested' }), false)).toBe(1090);
    expect(getPhoneCallDeadline(makeCall({ state: 'requested' }), false, CONFIG)).toBe(1030);
  });

  it('has no deadline for any other call', () => {
    const states: ApiPhoneCall['state'][] = ['requesting', 'accepted', 'active', 'discarded'];

    states.forEach((state) => {
      expect(getPhoneCallDeadline(makeCall({ state }), true)).toBeUndefined();
      expect(getPhoneCallDeadline(makeCall({ state }), false)).toBeUndefined();
    });
    expect(getPhoneCallDeadline(makeCall({ state: 'requested' }), true)).toBeUndefined();
    expect(getPhoneCallDeadline(makeCall({ state: 'waiting' }), false)).toBeUndefined();
  });
});

describe('getPhoneCallOutcome', () => {
  it('reports an own outgoing call cancelled before the answer as missed', () => {
    expect(getPhoneCallOutcome(makeCall({ state: 'waiting' }), true, 1010)).toEqual({ reason: 'missed', duration: 0 });
  });

  it('reports a declined incoming call and an ended conversation as a hang up', () => {
    expect(getPhoneCallOutcome(makeCall({ state: 'requested' }), false, 1010))
      .toEqual({ reason: 'hangup', duration: 0 });
    expect(getPhoneCallOutcome(makeCall({ state: 'active', connectedDate: 1005 }), true, 1035))
      .toEqual({ reason: 'hangup', duration: 30 });
    expect(getPhoneCallOutcome(makeCall({ state: 'active', connectedDate: 1005 }), false, 1035))
      .toEqual({ reason: 'hangup', duration: 30 });
  });

  it('keeps the reason it is given', () => {
    expect(getPhoneCallOutcome(makeCall({ state: 'requested' }), false, 1100, 'missed').reason).toBe('missed');
    expect(getPhoneCallOutcome(makeCall({ state: 'active', connectedDate: 1005 }), true, 1035, 'disconnect'))
      .toEqual({ reason: 'disconnect', duration: 30 });
    expect(getPhoneCallOutcome(makeCall({ state: 'requested' }), false, 1010, 'busy').reason).toBe('busy');
  });

  it('counts the duration from the first connection and never below zero', () => {
    expect(getPhoneCallOutcome(makeCall({ state: 'active' }), true, 1035).duration).toBe(0);
    expect(getPhoneCallOutcome(makeCall({ state: 'active', connectedDate: 1040 }), true, 1035).duration).toBe(0);
  });
});
