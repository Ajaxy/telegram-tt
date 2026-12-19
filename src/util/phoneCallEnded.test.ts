import { describe, expect, it } from 'vitest';

import { getIsPhoneCallEnded, markPhoneCallEnded } from './phoneCallEnded';

describe('ended phone calls', () => {
  it('remembers every call that was marked as ended', () => {
    expect(getIsPhoneCallEnded('ended-1')).toBe(false);

    markPhoneCallEnded('ended-1');
    markPhoneCallEnded('ended-2');
    markPhoneCallEnded('ended-1');

    expect(getIsPhoneCallEnded('ended-1')).toBe(true);
    expect(getIsPhoneCallEnded('ended-2')).toBe(true);
    expect(getIsPhoneCallEnded('ended-3')).toBe(false);
  });
});
