import { describe, expect, it } from 'vitest';

import type { ApiPageBlock, ApiPageListItem, ApiRichMessage } from '../../api/types';

import { checkRichListItem, getRichMessageCustomEmojis } from './richMessage';

describe('getRichMessageCustomEmojis', () => {
  it('collects custom emoji from nested blocks and rich text', () => {
    const richMessage: ApiRichMessage = {
      blocks: [
        {
          type: 'paragraph',
          text: {
            type: 'concat',
            texts: [
              { type: 'plain', text: 'Hi ' },
              { type: 'bold', text: { type: 'customEmoji', documentId: '1', alt: '1' } },
            ],
          },
        },
        {
          type: 'list',
          items: [{
            type: 'blocks',
            blocks: [{ type: 'paragraph', text: { type: 'customEmoji', documentId: '2', alt: '2' } }],
          }],
        },
        { type: 'divider' },
      ],
    };

    expect(getRichMessageCustomEmojis(richMessage).map(({ documentId }) => documentId)).toEqual(['1', '2']);
  });
});

describe('checkRichListItem', () => {
  it('toggles only the target item, including nested ones', () => {
    const text = { type: 'plain', text: 'item' } as const;
    const other: ApiPageListItem = { type: 'text', text, isCheckbox: true };
    const target: ApiPageListItem = { type: 'text', text, isCheckbox: true };
    const build = (item: ApiPageListItem): ApiPageBlock[] => [{
      type: 'details',
      title: text,
      blocks: [{ type: 'list', items: [other, { type: 'blocks', blocks: [{ type: 'list', items: [item] }] }] }],
    }];

    expect(checkRichListItem(build(target), target, true)).toEqual(build({ ...target, isChecked: true }));
    expect(checkRichListItem(build(target), other, false)).toEqual(build(target));
  });
});
