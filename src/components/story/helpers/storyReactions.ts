import { getActions, getGlobal } from '../../../global';

import type { ApiReaction, ApiSticker } from '../../../api/types';

import { selectCustomEmoji } from '../../../global/selectors';

export function resolvePickedStoryReaction(item: ApiReaction | ApiSticker, isCurrentUserPremium?: boolean) {
  const sticker = 'id' in item ? item
    : item.type === 'custom' ? selectCustomEmoji(getGlobal(), item.documentId) : undefined;

  if (sticker && !sticker.isFree && !isCurrentUserPremium) {
    getActions().showNotification({
      message: {
        key: 'UnlockPremiumEmojiHint',
        options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
      },
      action: {
        action: 'openPremiumModal',
        payload: { initialSection: 'animated_emoji' },
      },
      actionText: { key: 'PremiumMore' },
    });

    return undefined;
  }

  const reaction: ApiReaction = 'id' in item ? { type: 'custom', documentId: item.id } : item;

  return { reaction, sticker };
}
