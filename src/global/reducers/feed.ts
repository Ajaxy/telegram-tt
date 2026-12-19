import type { ApiMessage } from '../../api/types';
import type {
  GlobalState, NewsFeedPageType, TabArgs, TabState,
} from '../types';

import { getCurrentTabId } from '../../util/establishMultitabRole';
import { parseSearchResultKey, type SearchResultKey } from '../../util/keys/searchResultKey';
import { removeNewsFeedKeys } from '../helpers';
import { selectChatMessage, selectNewsFeedMessage, selectTabState } from '../selectors';
import { addMessages, replaceMessages } from './messages';
import { updateTabState } from './tabs';
import { clearMessageTranslation } from './translations';

export function updateNewsFeed<T extends GlobalState>(
  global: T,
  update: Partial<TabState['newsFeed']>,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
): T {
  return updateTabState(global, {
    newsFeed: {
      ...selectTabState(global, tabId).newsFeed,
      ...update,
    },
  }, tabId);
}

export function updateNewsFeedPage<T extends GlobalState, P extends NewsFeedPageType>(
  global: T,
  page: P,
  update: Partial<TabState['newsFeed'][P]>,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
): T {
  const newsFeed = selectTabState(global, tabId).newsFeed;

  return updateNewsFeed(global, {
    [page]: {
      ...newsFeed[page],
      ...update,
    },
  }, tabId);
}

export function resetNewsFeedPage<T extends GlobalState>(
  global: T,
  page: NewsFeedPageType,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
): T {
  const current = selectTabState(global, tabId).newsFeed[page];

  return updateNewsFeedPage(global, page, {
    items: [],
    groupKeysByKey: undefined,
    isLoaded: undefined,
    isEndReached: undefined,
    hasError: undefined,
    isRefreshFailed: undefined,
    isOutdated: undefined,
    nextOffset: undefined,
    serverItemsCount: undefined,
    recommendationByKey: undefined,
    refreshCount: current.refreshCount + 1,
  }, tabId);
}

export function addNewsFeedMessages<T extends GlobalState>(global: T, messages: ApiMessage[]): T {
  const edited = messages.filter((message) => {
    const cached = selectChatMessage(global, message.chatId, message.id);
    return cached && (message.editDate || 0) > (cached.editDate || 0);
  });

  global = addMessages(global, messages);
  if (!edited.length) return global;

  // A newer version of a post needs its translations made again
  edited.forEach(({ chatId, id }) => {
    global = clearMessageTranslation(global, chatId, id);
  });

  return replaceMessages(global, edited);
}

export function removeNewsFeedAd<T extends GlobalState>(
  global: T,
  randomId: string,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
): T {
  (['forYou', 'added'] as const).forEach((page) => {
    const { ads } = selectTabState(global, tabId).newsFeed[page];
    if (!ads?.messages.some((ad) => ad.randomId === randomId)) return;

    global = updateNewsFeedPage(global, page, {
      ads: { ...ads, messages: ads.messages.filter((ad) => ad.randomId !== randomId) },
    }, tabId);
  });

  return global;
}

export function updateNewsHiddenChannels<T extends GlobalState>(
  global: T,
  update: Partial<NonNullable<NonNullable<GlobalState['newsFeed']>['hiddenChannels']>>,
): T {
  const current = global.newsFeed?.hiddenChannels;

  return updateNewsInterests(global, {
    hiddenChannels: { chatIds: [], count: 0, ...current, ...update },
  });
}

export function updateNewsInterests<T extends GlobalState>(
  global: T,
  update: Partial<NonNullable<GlobalState['newsFeed']>>,
): T {
  return {
    ...global,
    newsFeed: {
      ...global.newsFeed,
      ...update,
    },
  };
}

export function removeNewsFeedInterestsItem<T extends GlobalState>(global: T): T {
  Object.values(global.byTabId).forEach(({ id: tabId }) => {
    const { items } = selectTabState(global, tabId).newsFeed.forYou;
    if (!items.includes('interests')) return;

    global = updateNewsFeedPage(global, 'forYou', { items: items.filter((item) => item !== 'interests') }, tabId);
  });

  return global;
}

export function removeNewsFeedPosts<T extends GlobalState>(
  global: T,
  pages: NewsFeedPageType[],
  shouldRemove: (chatId: string, messageId: number) => boolean,
): T {
  const shouldRemoveKey = (key: SearchResultKey) => shouldRemove(...parseSearchResultKey(key));
  const getMessage = (key: SearchResultKey) => selectNewsFeedMessage(global, key);

  Object.values(global.byTabId).forEach(({ id: tabId }) => {
    pages.forEach((page) => {
      const update = removeNewsFeedKeys(selectTabState(global, tabId).newsFeed[page], shouldRemoveKey, getMessage);
      if (update) {
        global = updateNewsFeedPage(global, page, update, tabId);
      }
    });
  });

  return global;
}

export function updateChannelActionPending<T extends GlobalState>(
  global: T, chatId: string, isPending: boolean, tabId: number,
): T {
  const { pendingChannelActionChatIds = [] } = selectTabState(global, tabId).newsFeed;
  if (pendingChannelActionChatIds.includes(chatId) === isPending) return global;

  return updateNewsFeed(global, {
    pendingChannelActionChatIds: isPending
      ? [...pendingChannelActionChatIds, chatId]
      : pendingChannelActionChatIds.filter((id) => id !== chatId),
  }, tabId);
}
