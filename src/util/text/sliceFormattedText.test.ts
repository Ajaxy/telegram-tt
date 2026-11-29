import { describe, expect, it } from 'vitest';

import type { ApiFormattedText } from '../../api/types';
import { ApiMessageEntityTypes } from '../../api/types';

import sliceFormattedText from './sliceFormattedText';

describe('sliceFormattedText', () => {
  it('keeps a text within the limit', () => {
    const text: ApiFormattedText = {
      text: 'Hello', entities: [{ type: ApiMessageEntityTypes.Italic, offset: 0, length: 5 }],
    };

    expect(sliceFormattedText(text, 5)).toBe(text);
  });

  it('keeps a text without a limit', () => {
    const text = { text: 'Hello' };

    expect(sliceFormattedText(text, 0)).toBe(text);
  });

  it('never splits a surrogate pair', () => {
    expect(sliceFormattedText({ text: 'ab😀cd' }, 3).text).toBe('ab…');
  });

  it('clips entities to the cut and drops the ones after it', () => {
    const result = sliceFormattedText({
      text: 'Hello world',
      entities: [
        { type: ApiMessageEntityTypes.Spoiler, offset: 3, length: 5 },
        { type: ApiMessageEntityTypes.Italic, offset: 8, length: 3 },
      ],
    }, 5);

    expect(result).toEqual({
      text: 'Hello…',
      entities: [{ type: ApiMessageEntityTypes.Spoiler, offset: 3, length: 2 }],
    });
  });

  it('cuts before a custom emoji crossing the limit', () => {
    const result = sliceFormattedText({
      text: 'ab👍🏻cd',
      entities: [{
        type: ApiMessageEntityTypes.CustomEmoji, offset: 2, length: 4, documentId: '1',
      }],
    }, 4);

    expect(result).toEqual({ text: 'ab…', entities: [] });
  });
});
