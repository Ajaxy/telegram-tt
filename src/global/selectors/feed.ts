import type { ApiFeedAttribution, ApiFeedEvent, ApiFeedSurface } from '../../api/types';
import type { ThreadId } from '../../types';
import type {
  GlobalState, NewsFeedPageItem, NewsFeedPageType, TabArgs, TabState,
} from '../types';
import { MAIN_THREAD_ID } from '../../api/types';
import { LeftColumnContent, SettingsScreens } from '../../types';

import { isUserId } from '../../util/entities/ids';
import { getCurrentTabId } from '../../util/establishMultitabRole';
import { isLocalMessageId } from '../../util/keys/messageKey';
import { parseSearchResultKey, type SearchResultKey } from '../../util/keys/searchResultKey';
import { isChatChannel, isUserBot } from '../helpers';
import { selectChat, selectIsChatRestricted, selectIsChatWithSelf } from './chats';
import { selectChatMessage } from './messages';
import { selectTabState } from './tabs';
import { selectThreadInfo } from './threads';
import { selectIsCurrentUserPremium, selectUser } from './users';

// Only `disabled` turns News off, and `premium` keeps it for Premium users, as on Telegram Desktop
export function selectIsNewsFeedAvailable<T extends GlobalState>(global: T) {
  const { newsFeed } = global.appConfig;
  if (newsFeed === 'premium') return selectIsCurrentUserPremium(global);

  return newsFeed !== 'disabled';
}

export function selectIsNewsSettingsOpen<T extends GlobalState>(
  global: T,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
) {
  const { contentKey, settingsScreen } = selectTabState(global, tabId).leftColumn;

  return contentKey === LeftColumnContent.Settings && settingsScreen === SettingsScreens.News;
}

export function selectIsNewsFeedItemShown<T extends GlobalState>(global: T, item: NewsFeedPageItem) {
  if (item === 'interests') return true;

  const [chatId, messageId] = parseSearchResultKey(item);
  const chat = selectChat(global, chatId);

  return Boolean(chat && !chat.isRestricted && !selectIsChatRestricted(global, chatId)
    && selectChatMessage(global, chatId, messageId));
}

// Only the tab that sent a request clears its mark, so the one left by a closed tab does not count
export function selectSavingNewsInterestIds<T extends GlobalState>(global: T) {
  const { savingInterests } = global.newsFeed || {};
  return savingInterests && global.byTabId[savingInterests.ownerTabId] ? savingInterests.ids : undefined;
}

export function selectIsLoadingNewsHiddenChannels<T extends GlobalState>(global: T) {
  const { loadingTabId } = global.newsFeed?.hiddenChannels || {};
  return Boolean(loadingTabId && global.byTabId[loadingTabId]);
}

export type FeedEventTarget = Pick<ApiFeedEvent, 'chat' | 'messageId' | 'via'>;

export function selectIsChatOpenedFromNewsFeed<T extends GlobalState>(
  global: T,
  chatId: string,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
) {
  const { newsFeed, messageLists } = selectTabState(global, tabId);

  return Boolean(newsFeed.isOpen && newsFeed.openedFromFeedChatId === chatId && messageLists.length === 1);
}

export function selectNewsFeedPage<T extends GlobalState, P extends NewsFeedPageType>(
  global: T,
  page: P,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
): TabState['newsFeed'][P] {
  return selectTabState(global, tabId).newsFeed[page];
}

export function selectNewsFeedMessage<T extends GlobalState>(global: T, key: SearchResultKey) {
  return selectChatMessage(global, ...parseSearchResultKey(key));
}

export function selectNewsFeedRecommendation<T extends GlobalState>(
  global: T,
  page: NewsFeedPageType,
  key: SearchResultKey,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
) {
  return selectNewsFeedPage(global, page, tabId).recommendationByKey?.[key];
}

export function selectIsChannelActionPending<T extends GlobalState>(
  global: T,
  chatId: string,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
) {
  return Boolean(selectTabState(global, tabId).newsFeed.pendingChannelActionChatIds?.includes(chatId));
}

export function selectFeedPlace<T extends GlobalState>(
  global: T, chatId: string, threadId: ThreadId,
): ApiFeedSurface | undefined {
  const chat = selectChat(global, chatId);
  if (!chat) return undefined;
  if (isChatChannel(chat)) return 'channel';
  if (selectIsChatWithSelf(global, chatId)) return 'saved';

  if (isUserId(chatId)) {
    const user = selectUser(global, chatId);
    return user && isUserBot(user) ? 'bot' : 'chat';
  }

  const threadInfo = threadId !== MAIN_THREAD_ID ? selectThreadInfo(global, chatId, threadId) : undefined;
  return threadInfo && !threadInfo.isCommentsInfo && threadInfo.fromChannelId ? 'discussion' : 'group';
}

export function selectFeedPostTarget<T extends GlobalState>(
  global: T, chatId: string, messageId: number, place: ApiFeedSurface,
): FeedEventTarget | undefined {
  if (isLocalMessageId(messageId)) return undefined;

  const chat = selectChat(global, chatId);
  if (!chat) return undefined;
  if (place === 'channel') return { chat, messageId };

  const { fromId: sourceId, channelPostId } = selectChatMessage(global, chatId, messageId)?.forwardInfo || {};
  if (!sourceId || !channelPostId) return undefined;

  const source = selectChat(global, sourceId);
  if (!source || !isChatChannel(source)) return undefined;

  return {
    chat: source,
    messageId: channelPostId,
    via: { peer: chat, messageId },
  };
}

export function selectFeedVisitAttribution<T extends GlobalState>(
  global: T,
  chatId: string,
  messageId: number,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
): ApiFeedAttribution | undefined {
  const { visit } = selectTabState(global, tabId).newsFeed;
  if (visit?.chatId !== chatId) return undefined;

  return { recommendation: visit.recommendation, role: visit.messageIds.includes(messageId) ? 'opened' : 'neighbour' };
}
