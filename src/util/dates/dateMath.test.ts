import { describe, expect, it } from 'vitest';

import { parseDateString } from './dateMath';

describe('parseDateString', () => {
  it('accepts pasted dates with tabs or non-breaking spaces in either order', () => {
    expect(parseDateString('12\tJan')).toBe('01-12');
    expect(parseDateString('Jan\u00a012')).toBe('01-12');
    expect(parseDateString('  12   January  ')).toBe('01-12');
  });

  it('rejects zero months instead of rolling into the previous December', () => {
    expect(parseDateString('12/00/2025')).toBeUndefined();
    expect(parseDateString('12-0')).toBeUndefined();
  });

  it('preserves calendar validation and the minimum search year', () => {
    expect(parseDateString('29.02.2024')).toBe('2024-02-29');
    expect(parseDateString('29.02.2023')).toBeUndefined();
    expect(parseDateString('31.12.2014')).toBeUndefined();
    expect(parseDateString('12 Jan')).toBe('01-12');
    expect(parseDateString('Jan 12')).toBe('01-12');
    expect(parseDateString('meeting notes')).toBeUndefined();
  });
});
