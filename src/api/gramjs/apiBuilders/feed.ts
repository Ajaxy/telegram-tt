import { Api as GramJs } from '../../../lib/gramjs';

import type {
  ApiFeedItem, ApiFeedPosition, ApiFeedSettings, ApiInterestCategory,
} from '../../types';

import { buildApiMessage } from './messages';
import { getApiChatIdFromMtpPeer } from './peers';

export function buildApiFeedPosition(position: GramJs.TypeFeedPosition): ApiFeedPosition {
  return {
    date: position.date,
    chatId: getApiChatIdFromMtpPeer(position.peer),
    messageId: position.id,
  };
}

export function buildApiFeedItem(item: GramJs.TypeFeedItem): ApiFeedItem | undefined {
  if (item instanceof GramJs.FeedItemInterestCategories) return { type: 'interestCategories' };

  const messages = (item instanceof GramJs.FeedItemMessage ? [item.message] : item.messages)
    .map(buildApiMessage).filter(Boolean);

  return messages.length ? { type: 'messages', messages } : undefined;
}

export function buildApiInterestCategory(category: GramJs.feed.TypeInterestCategory): ApiInterestCategory {
  return {
    id: category.id,
    title: category.title,
    emoji: category.emoji,
    emojiDocumentId: category.emojiDocumentId?.toString(),
  };
}

export function buildApiFeedSettings(settings: GramJs.TypeFeedSettings): ApiFeedSettings {
  return {
    shouldExcludeArchive: settings.excludeArchive,
    isAddedOpen: settings.openAdded,
    isExpandedView: settings.expandedView,
    filterIds: settings.filterIds,
    forYouTranslateToLang: settings.forYouTranslateToLang || undefined,
    forYouDoNotTranslateLangs: settings.forYouDoNotTranslateLangs,
  };
}
