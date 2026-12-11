import type { ApiFeedItem, ApiFeedRecommendation, ApiMessage } from '../../../api/types';
import type { IconName } from '../../../types/icons';
import type {
  ActionReturnType, GlobalState, NewsFeedPage, NewsFeedPageType,
} from '../../types';

import { NEWS_FEED_SLICE } from '../../../config';
import { getCurrentTabId } from '../../../util/establishMultitabRole';
import { pickTruthy } from '../../../util/iteratees';
import {
  buildSearchResultKey, getSearchResultKey, type SearchResultKey,
} from '../../../util/keys/searchResultKey';
import { getTranslationFn } from '../../../util/localization';
import { callApi } from '../../../api/gramjs';
import {
  buildFeedPositionFromMessage, buildNewsFeedGroupIds, getChatTitle, isFeedPositionGreater, mergeNewsFeedMessages,
} from '../../helpers';
import { addActionHandler, getActions, getGlobal, setGlobal } from '../../index';
import {
  addNewsFeedMessages,
  removeNewsFeedInterestsItem,
  removeNewsFeedPosts,
  resetNewsFeedPage,
  updateChannelActionPending,
  updateChat,
  updateNewsFeedPage,
  updateNewsInterests,
} from '../../reducers';
import {
  selectAreAdsEnabled,
  selectChat,
  selectIsChannelActionPending,
  selectIsCurrentUserFrozen,
  selectNewsFeedMessage,
  selectNewsFeedPage,
} from '../../selectors';

type ChannelNewsNotificationKey = 'ChannelAddedToNewsBulletin' | 'ChannelAddedToChatsBulletin'
  | 'ChannelRemovedFromNewsBulletin' | 'ChannelRemovedFromChatsBulletin';

const CHANNEL_NEWS_NOTIFICATION_ICONS: Record<ChannelNewsNotificationKey, IconName> = {
  ChannelAddedToNewsBulletin: 'news-added',
  ChannelRemovedFromNewsBulletin: 'news-removed',
  ChannelAddedToChatsBulletin: 'news-chats',
  ChannelRemovedFromChatsBulletin: 'news-chats',
};

export function showChannelNewsNotification<T extends GlobalState>(
  global: T, chatId: string, key: ChannelNewsNotificationKey, tabId: number,
) {
  const chat = selectChat(global, chatId);
  if (!chat) return;

  getActions().showNotification({
    message: {
      key,
      variables: { title: getChatTitle(getTranslationFn(), chat) },
      options: { withNodes: true, withMarkdown: true },
    },
    icon: CHANNEL_NEWS_NOTIFICATION_ICONS[key],
    tabId,
  });
}

const viewedAdRandomIds = new Set<string>();
// Disliked posts stay hidden for the session, as on iOS, also from pages requested before the dislike
const dislikedKeys = new Set<SearchResultKey>();
const MAX_EMPTY_BATCHES = 3;
const latestAdsRequestByPage: Record<string, number> = {};
let adsRequestCounter = 0;

addActionHandler('toggleChannelNews', async (global, actions, payload): Promise<void> => {
  const { chatId, isInNews, tabId = getCurrentTabId() } = payload;
  const chat = selectChat(global, chatId);
  if (!chat || selectIsChannelActionPending(global, chatId, tabId)) return;

  global = updateChannelActionPending(global, chatId, true, tabId);
  setGlobal(global);

  const result = await callApi('editChannelNews', { chat, isInNews });

  global = getGlobal();
  global = updateChannelActionPending(global, chatId, false, tabId);
  if (result) {
    global = updateChat(global, chatId, { isInNews: isInNews || undefined, isNotJoined: isInNews });
  }
  setGlobal(global);

  if (!result) return;

  showChannelNewsNotification(
    global, chatId, isInNews ? 'ChannelRemovedFromChatsBulletin' : 'ChannelAddedToChatsBulletin', tabId,
  );
});

addActionHandler('loadNewsFeed', async (global, actions, payload): Promise<void> => {
  const {
    page, isRefresh, emptyBatchCount = 0, tabId = getCurrentTabId(),
  } = payload;
  const current = selectNewsFeedPage(global, page, tabId);
  if (current.isLoading) {
    if (isRefresh) {
      global = updateNewsFeedPage(global, page, { shouldRefreshAfterLoad: true }, tabId);
      setGlobal(global);
    }
    return;
  }

  const isSearch = page === 'search';
  const query = isSearch ? selectNewsFeedPage(global, 'search', tabId).query : undefined;
  if ((isSearch && !query) || (!isRefresh && current.isEndReached)) return;

  const limit = isSearch && !isRefresh ? (current.serverItemsCount ?? 0) + NEWS_FEED_SLICE : NEWS_FEED_SLICE;

  // Only a first page or a refresh brings the feed up to date, while an older page leaves it outdated
  global = updateNewsFeedPage(global, page, {
    isLoading: true,
    isRefreshing: isRefresh || undefined,
    isOutdated: isRefresh || !current.isLoaded ? undefined : current.isOutdated,
    shouldRefreshAfterLoad: undefined,
  }, tabId);
  setGlobal(global);

  if (!isSearch && (isRefresh || !current.isLoaded)) {
    actions.loadNewsFeedAds({ page, tabId });
  }

  const response = page === 'added'
    ? await callApi('fetchFeed', {
      limit: NEWS_FEED_SLICE,
      offsetPosition: isRefresh ? undefined : current.nextOffset,
    })
    : await callApi('fetchForYouFeed', { limit, query, isRefresh: !isSearch && isRefresh });

  global = getGlobal();
  const { refreshCount, shouldRefreshAfterLoad } = selectNewsFeedPage(global, page, tabId);
  if (refreshCount !== current.refreshCount) return;

  global = updateNewsFeedPage(global, page, {
    isLoading: undefined,
    isRefreshing: undefined,
    isLoaded: true,
    hasError: !response || undefined,
    isRefreshFailed: (!response && isRefresh) || undefined,
  }, tabId);

  if (shouldRefreshAfterLoad) {
    actions.loadNewsFeed({ page, isRefresh: true, tabId });
  }

  if (!response) {
    setGlobal(global);
    return;
  }

  // The server hands out each For You batch once, so a refresh keeps the posts already loaded
  const previousPage = selectNewsFeedPage(global, page, tabId);
  const shouldKeepPosts = isRefresh && page === 'forYou';
  if (isRefresh) {
    global = resetNewsFeedPage(global, page, tabId);
  }
  const base = shouldKeepPosts ? previousPage : selectNewsFeedPage(global, page, tabId);

  // A reset clears `isLoaded`, so both branches set it again
  if ('messages' in response) {
    global = addFeedMessages(global, response.messages);
    const merged = mergeNewsFeedMessages(base, response.messages, (key) => selectNewsFeedMessage(global, key));
    const lastMessage = response.messages[response.messages.length - 1];
    const lastPosition = lastMessage ? buildFeedPositionFromMessage(lastMessage) : base.nextOffset;
    const readMaxPosition = response.readMaxPosition
      && isFeedPositionGreater(response.readMaxPosition, base.readMaxPosition)
      ? response.readMaxPosition : base.readMaxPosition;

    global = updateNewsFeedPage(global, page, {
      items: merged.items,
      groupKeysByKey: merged.groupKeysByKey,
      nextOffset: response.minPosition || lastPosition,
      readMaxPosition,
      isEndReached: response.messages.length < NEWS_FEED_SLICE || !merged.addedCount,
      isLoaded: true,
    }, tabId);
  } else {
    const feedItems = omitDislikedPosts(response.items);
    global = addFeedMessages(global, feedItems.flatMap(getFeedItemMessages));
    const {
      items, groupKeysByKey, addedCount,
    } = mergeNewsFeedItems(global, page, base, feedItems, shouldKeepPosts);
    // The end is where the server ran out, as a batch of dismissed or known posts adds nothing but is not the end
    const isEndReached = !shouldKeepPosts && (!response.items.length || (isSearch && response.items.length < limit));

    global = updateNewsFeedPage(global, page, {
      items,
      groupKeysByKey,
      serverItemsCount: isSearch ? response.items.length : undefined,
      recommendationByKey: buildRecommendationByKey(
        base.recommendationByKey, feedItems, response.recommendationId, isRefresh,
      ),
      isEndReached,
      isLoaded: true,
    }, tabId);
    setGlobal(global);

    // Rows stay the same after such a batch, so no scroll would ask for the next one. A refresh continues only
    // when it left no posts, as otherwise the posts it kept can be scrolled to load more
    const hasPosts = items.some((item) => item !== 'interests');
    if ((!isRefresh || !hasPosts) && !addedCount && !isEndReached && emptyBatchCount < MAX_EMPTY_BATCHES) {
      actions.loadNewsFeed({ page, emptyBatchCount: emptyBatchCount + 1, tabId });
    }
    return;
  }

  setGlobal(global);
});

addActionHandler('refreshNewsFeed', (global, actions, payload): ActionReturnType => {
  const { page, isReload, tabId = getCurrentTabId() } = payload;
  const { isLoaded, isLoading, ads } = selectNewsFeedPage(global, page, tabId);
  if (isLoading && !isLoaded) return;

  // Seen ads keep their posts through a pull, while a reload drops them, so an old one shown meanwhile can't be
  // anchored again and outlive the new response
  if (isReload && ads) {
    global = updateNewsFeedPage(global, page, { ads: undefined }, tabId);
    setGlobal(global);
  }

  actions.loadNewsFeed({ page, isRefresh: true, tabId });
  if (page === 'forYou') {
    actions.loadNewsInterestCategories();
  }
});

addActionHandler('loadNewsFeedAds', async (global, actions, payload): Promise<void> => {
  const { page, tabId = getCurrentTabId() } = payload;
  if (!selectAreAdsEnabled(global) || selectIsCurrentUserFrozen(global)) return;

  // Only the latest request of a page counts, so an older one resolving after a reload can't replace its ads
  const requestKey = `${tabId}_${page}`;
  const requestId = ++adsRequestCounter;
  latestAdsRequestByPage[requestKey] = requestId;
  const result = await callApi('fetchFeedSponsoredMessages', { isForYou: page === 'forYou' });
  if (latestAdsRequestByPage[requestKey] !== requestId) return;

  global = getGlobal();
  // Seen ads stay with their posts through a pull even when the new response omits them, as on iOS,
  // while a reload has dropped them already
  const { messages: prevMessages = [], anchorByRandomId } = selectNewsFeedPage(global, page, tabId).ads || {};
  const newRandomIds = new Set(result?.messages.map(({ randomId }) => randomId));
  const seenMessages = anchorByRandomId
    ? prevMessages.filter(({ randomId }) => anchorByRandomId[randomId] && !newRandomIds.has(randomId)) : [];
  const messages = [...seenMessages, ...(result?.messages || [])];
  const ads = messages.length ? {
    ...result,
    messages,
    anchorByRandomId: anchorByRandomId && pickTruthy(anchorByRandomId, messages.map(({ randomId }) => randomId)),
  } : undefined;
  global = updateNewsFeedPage(global, page, { ads }, tabId);
  setGlobal(global);
});

addActionHandler('markNewsFeedAdSeen', (global, actions, payload): ActionReturnType => {
  const {
    page, randomId, anchor, tabId = getCurrentTabId(),
  } = payload;
  const { ads } = selectNewsFeedPage(global, page, tabId);
  // A seen ad that lost its posts shows in a new slot, which becomes its anchor
  if (!ads || ads.anchorByRandomId?.[randomId]?.key === anchor.key) return undefined;

  // An ad shown again after a reload still counts one impression
  if (!viewedAdRandomIds.has(randomId)) {
    viewedAdRandomIds.add(randomId);
    actions.viewSponsored({ randomId });
  }

  return updateNewsFeedPage(global, page, {
    ads: { ...ads, anchorByRandomId: { ...ads.anchorByRandomId, [randomId]: anchor } },
  }, tabId);
});

addActionHandler('markNewsFeedRead', (global, actions, payload): ActionReturnType => {
  const { position, tabId = getCurrentTabId() } = payload;
  const { readMaxPosition } = selectNewsFeedPage(global, 'added', tabId);
  if (!isFeedPositionGreater(position, readMaxPosition)) return undefined;

  void callApi('readFeed', { maxPosition: position });

  return updateNewsFeedPage(global, 'added', { readMaxPosition: position }, tabId);
});

addActionHandler('rateNewsFeedPost', async (global, actions, payload): Promise<void> => {
  const {
    chatId, messageId, isLike, groupMessageIds = [messageId], tabId = getCurrentTabId(),
  } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) return;

  if (!isLike) {
    groupMessageIds.forEach((id) => dislikedKeys.add(buildSearchResultKey(chatId, id)));
  }

  // There is no undo, so a disliked post leaves at once, even inside the view transition that hides it,
  // and leaves the other pages too, where a cached copy would stay until their refresh
  if (!isLike) {
    global = removeNewsFeedPosts(global, ['forYou', 'added', 'search'], (postChatId, postMessageId) => (
      postChatId === chatId && groupMessageIds.includes(postMessageId)
    ));
    setGlobal(global, { forceOnHeavyAnimation: true });
  }

  const result = await callApi('rateFeedPost', { chat, messageId, isLike });
  if (!result) return;

  actions.showNotification({ message: { key: 'NewsPostRated' }, tabId });
});

addActionHandler('loadNewsInterestCategories', async (global): Promise<void> => {
  const prevSelectedIds = global.newsFeed?.selectedInterestIds;
  const result = await callApi('fetchInterestCategories');

  global = getGlobal();
  const { selectedInterestIds, isSavingInterests } = global.newsFeed || {};
  const isSelectionChanged = isSavingInterests || selectedInterestIds !== prevSelectedIds;
  global = updateNewsInterests(global, result ? {
    interestCategories: result.categories,
    selectedInterestIds: isSelectionChanged ? selectedInterestIds : result.selectedIds,
    hasCategoriesError: undefined,
  } : { hasCategoriesError: true });
  setGlobal(global);
});

addActionHandler('saveNewsInterests', async (global, actions, payload): Promise<void> => {
  const { categoryIds, tabId = getCurrentTabId() } = payload;
  if (global.newsFeed?.isSavingInterests) return;

  global = updateNewsInterests(global, { isSavingInterests: true });
  setGlobal(global);

  const result = await callApi('setInterestCategories', { categoryIds });

  global = getGlobal();
  global = updateNewsInterests(global, {
    isSavingInterests: undefined,
    selectedInterestIds: result ? categoryIds : global.newsFeed?.selectedInterestIds,
    isSavedInSession: result || global.newsFeed?.isSavedInSession,
  });
  if (result) {
    global = removeNewsFeedInterestsItem(global);
  }
  setGlobal(global);

  if (result) {
    Object.values(global.byTabId).forEach(({ id }) => {
      const { isLoaded, isLoading, items } = selectNewsFeedPage(global, 'forYou', id);
      if ((isLoaded || isLoading) && !items.length) {
        actions.loadNewsFeed({ page: 'forYou', isRefresh: true, tabId: id });
      }
    });
  }

  actions.showNotification({
    message: { key: result ? 'NewsInterestsSaved' : 'NewsInterestsError' },
    icon: result ? 'check' : 'warning',
    tabId,
  });
});

function addFeedMessages<T extends GlobalState>(global: T, messages: ApiMessage[]) {
  global = addNewsFeedMessages(global, messages);

  const ttlIdsByChatId: Record<string, number[]> = {};
  messages.forEach(({ chatId, id, ttlPeriod }) => {
    if (ttlPeriod) (ttlIdsByChatId[chatId] ??= []).push(id);
  });
  Object.entries(ttlIdsByChatId).forEach(([chatId, messageIds]) => {
    getActions().cleanupExpiredTtlMessages({ chatId, messageIds });
  });

  return global;
}

function omitDislikedPosts(items: ApiFeedItem[]): ApiFeedItem[] {
  if (!dislikedKeys.size) return items;

  return items.flatMap((item): ApiFeedItem[] => {
    if (item.type !== 'messages') return [item];

    const messages = item.messages.filter((message) => !dislikedKeys.has(getSearchResultKey(message)));
    return messages.length ? [{ ...item, messages }] : [];
  });
}

function getFeedItemMessages(item: ApiFeedItem) {
  return item.type === 'messages' ? item.messages : [];
}

function buildRecommendationByKey(
  current: Record<SearchResultKey, ApiFeedRecommendation> | undefined,
  feedItems: ApiFeedItem[],
  recommendationId?: string,
  shouldReplace?: boolean,
) {
  const result = { ...current };
  let rank = 0;
  feedItems.forEach((item) => {
    if (item.type === 'interestCategories') return;

    rank++;
    getFeedItemMessages(item).forEach((message) => {
      const key = getSearchResultKey(message);
      // A refresh attributes repeated posts to its own answer, while a next page keeps their first one
      if (shouldReplace || !result[key]) result[key] = { id: recommendationId, rank };
    });
  });

  return result;
}

// A prepend puts new posts on top in one batch, while repeated posts and album members stay on their cards
function mergeNewsFeedItems<T extends GlobalState>(
  global: T, page: NewsFeedPageType, pageState: NewsFeedPage, feedItems: ApiFeedItem[], isPrepend?: boolean,
) {
  const getMessage = (key: SearchResultKey) => selectNewsFeedMessage(global, key);
  const groupIdByKey = buildNewsFeedGroupIds(feedItems.map(getFeedItemMessages));
  const canShowInterests = page === 'forYou' && !global.newsFeed?.isSavedInSession;
  let { items, groupKeysByKey } = pageState;
  let addedCount = 0;

  (isPrepend ? [feedItems] : feedItems.map((item) => [item])).forEach((batch) => {
    const merged = mergeNewsFeedMessages(
      { ...pageState, items, groupKeysByKey }, batch.flatMap(getFeedItemMessages), getMessage, isPrepend, groupIdByKey,
    );
    items = merged.items;
    groupKeysByKey = merged.groupKeysByKey;
    addedCount += merged.addedCount;

    if (canShowInterests && !items.includes('interests') && batch.some((item) => item.type === 'interestCategories')) {
      items = isPrepend ? ['interests', ...items] : [...items, 'interests'];
    }
  });

  return { items, groupKeysByKey, addedCount };
}
