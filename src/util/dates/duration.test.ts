import { describe, expect, it } from 'vitest';

import type { LangFn } from '../localization/types';

import { formatCountdown } from './duration';
import { DAY, HOUR, MINUTE } from './units';

const lang = ((key: string, { count }: { count: number }) => `${key} ${count}`) as unknown as LangFn;

describe('formatCountdown', () => {
  it('shows a clock for the last day of a countdown', () => {
    expect(formatCountdown(lang, DAY - 1)).toBe('23:59:59');
    expect(formatCountdown(lang, HOUR)).toBe('01:00:00');
    expect(formatCountdown(lang, MINUTE + 1)).toBe('1:01');
  });

  it('rounds up to whole days from one day onwards', () => {
    expect(formatCountdown(lang, DAY)).toBe('Days 1');
    expect(formatCountdown(lang, DAY + 1)).toBe('Days 2');
  });
});
