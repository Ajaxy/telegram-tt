import { describe, expect, it } from 'vitest';

import { buildDenseTint } from './colors';

describe('buildDenseTint', () => {
  it('accepts a wallpaper tint stored as an HSLA color', () => {
    const tint = 'hsla(0, 15.000000000000002%, 68.90196078431372%, .4)';

    expect(buildDenseTint(tint, ['#808080'], 0.85)).toMatch(/^#[\da-f]{6}d9$/i);
  });

  it('preserves the same opacity for functional and hex tints', () => {
    const backdrop = ['#abcdef', '#123456'];
    const expected = buildDenseTint('#ff000066', backdrop, 0.85);

    expect(buildDenseTint('hsla(0, 100%, 50%, .4)', backdrop, 0.85)).toBe(expected);
    expect(buildDenseTint('ff000066', backdrop, 0.85)).toBe(expected);
  });
});
