import { describe, expect, it } from 'vitest';

import { shiftTimeRanges, splitDays } from './workHours';

const WEEK = 7 * 24 * 60;

describe('shiftTimeRanges', () => {
  it('keeps all seven days open after shifting a full week', () => {
    const hours = [{ startMinute: 0, endMinute: WEEK }];
    expect(shiftTimeRanges(hours, 330)).toEqual(hours);
    expect(shiftTimeRanges(hours, -240)).toEqual(hours);
  });

  it('keeps the last minute of Sunday when moving Monday hours back across midnight', () => {
    const shifted = shiftTimeRanges([{ startMinute: 0, endMinute: 120 }], -60);
    expect(shifted).toEqual([
      { startMinute: 0, endMinute: 60 },
      { startMinute: WEEK - 60, endMinute: WEEK },
    ]);
    expect(splitDays(shifted)[6]).toEqual([{ startMinute: 1380, endMinute: 1440 }]);
  });

  it('shows Monday hours from an overnight Sunday interval in the business time zone', () => {
    const days = splitDays(shiftTimeRanges([{ startMinute: WEEK - 180, endMinute: WEEK + 240 }], 0));
    expect(days[0]).toEqual([{ startMinute: 0, endMinute: 240 }]);
    expect(days[6]).toEqual([{ startMinute: 1260, endMinute: 1440 }]);
    expect(days[7]).toBeUndefined();
  });

  it('merges the Monday overflow with an existing Monday interval', () => {
    const shifted = shiftTimeRanges([
      { startMinute: WEEK - 120, endMinute: WEEK + 60 },
      { startMinute: 30, endMinute: 90 },
    ], 30);
    expect(shifted).toEqual([
      { startMinute: 0, endMinute: 120 },
      { startMinute: WEEK - 90, endMinute: WEEK },
    ]);
  });
});
