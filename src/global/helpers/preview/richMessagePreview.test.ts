import { describe, expect, it } from 'vitest';

import type { ApiPageBlock } from '../../../api/types';
import type { LangFn } from '../../../util/localization';
import { ApiMessageEntityTypes } from '../../../api/types';
import { PREVIEW_ICON_ENTITY_TYPE } from '../../../types/preview';

import { getRichMessagePreview, PREVIEW_ICON_PLACEHOLDER } from './richMessagePreview';

const lang = ((key: string) => key) as unknown as LangFn;

describe('getRichMessagePreview', () => {
  it('maps blocks to lines with markers, icons and kept entities', () => {
    const blocks: ApiPageBlock[] = [
      { type: 'heading1', text: { type: 'bold', text: { type: 'plain', text: 'Title' } } },
      {
        type: 'paragraph',
        text: {
          type: 'concat',
          texts: [
            { type: 'italic', text: { type: 'plain', text: 'Hi' } },
            { type: 'plain', text: ' ' },
            { type: 'spoiler', text: { type: 'plain', text: 'secret' } },
          ],
        },
      },
      {
        type: 'orderedList',
        items: [{ type: 'text', text: { type: 'plain', text: 'One' } }],
      },
      { type: 'list', items: [{ type: 'text', text: { type: 'plain', text: 'Task' }, isCheckbox: true }] },
      { type: 'table', title: { type: 'empty' }, rows: [] },
    ];

    const preview = getRichMessagePreview({ blocks }, { limit: 256, lang });

    const icon = PREVIEW_ICON_PLACEHOLDER;
    expect(preview.text).toBe(`Title\nHi secret\n1. One\n${icon} Task\n${icon} RichEditorTable`);
    expect(preview.entities).toEqual([
      { type: ApiMessageEntityTypes.Italic, offset: 6, length: 2 },
      { type: ApiMessageEntityTypes.Spoiler, offset: 9, length: 6 },
      {
        type: PREVIEW_ICON_ENTITY_TYPE, offset: 23, length: 1, icon: 'check', alt: '✓',
      },
      {
        type: PREVIEW_ICON_ENTITY_TYPE, offset: 30, length: 1, icon: 'table', alt: '',
      },
    ]);
  });

  it('stops at the node budget and the limit', () => {
    const blocks: ApiPageBlock[] = Array.from({ length: 100 }, () => ({
      type: 'paragraph', text: { type: 'plain', text: 'Line' },
    }));

    expect(getRichMessagePreview({ blocks }, { limit: 256, lang, maxNodes: 4 }).text).toBe('Line\nLine');
    expect(getRichMessagePreview({ blocks }, { limit: 7, lang }).text).toBe('Line\nLi…');
  });
});
