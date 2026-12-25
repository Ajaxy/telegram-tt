import { describe, expect, it } from 'vitest';

import type { ApiFormattedText } from '../../api/types';
import { ApiMessageEntityTypes } from '../../api/types';

import trimFormattedText from './trimFormattedText';

describe('trimFormattedText', () => {
  it('keeps a trimmed text as is', () => {
    const text: ApiFormattedText = { text: 'Hello' };

    expect(trimFormattedText(text)).toBe(text);
  });

  it('moves entities with the text and clips them to it', () => {
    expect(trimFormattedText({
      text: '  Hello world \n',
      entities: [
        { type: ApiMessageEntityTypes.Bold, offset: 0, length: 7 },
        { type: ApiMessageEntityTypes.Italic, offset: 8, length: 7 },
      ],
    })).toEqual({
      text: 'Hello world',
      entities: [
        { type: ApiMessageEntityTypes.Bold, offset: 0, length: 5 },
        { type: ApiMessageEntityTypes.Italic, offset: 6, length: 5 },
      ],
    });
  });

  it('drops entities that cover only whitespace', () => {
    expect(trimFormattedText({
      text: '   ',
      entities: [{ type: ApiMessageEntityTypes.Bold, offset: 0, length: 3 }],
    })).toEqual({ text: '', entities: [] });
  });
});
