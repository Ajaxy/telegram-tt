import type {
  ApiFeedItem, ApiFeedRecommendation, ApiFeedSettings, ApiMessage,
} from '../../../api/types';
import type { IconName } from '../../../types/icons';
import type {
  ActionReturnType, GlobalState, NewsFeedPage, NewsFeedPageType,
} from '../../types';

import { NEWS_FEED_SLICE, NEWS_HIDDEN_CHANNELS_SLICE } from '../../../config';
import { getCurrentTabId } from '../../../util/establishMultitabRole';
import generateUniqueId from '../../../util/generateUniqueId';
import { pickTruthy, unique } from '../../../util/iteratees';
import {
  buildSearchResultKey, getSearchResultKey, type SearchResultKey,
} from '../../../util/keys/searchResultKey';
import { getTranslationCacheKey } from '../../../util/keys/translationKey';
import { getTranslationFn } from '../../../util/localization';
import { callApi } from '../../../api/gramjs';
import {
  areFeedSourcesEqual, buildFeedPositionFromMessage, buildNewsFeedGroupIds, getChatTitle, isFeedPositionGreater,
  mergeNewsFeedMessages,
} from '../../helpers';
import { addActionHandler, getActions, getGlobal, setGlobal } from '../../index';
import {
  addNewsFeedMessages,
  removeNewsFeedInterestsItem,
  removeNewsFeedPosts,
  resetNewsFeedPage,
  updateChannelActionPending,
  updateChat,
  updateMessageTranslation,
  updateMessageTranslations,
  updateNewsFeedPage,
  updateNewsHiddenChannels,
  updateNewsInterests,
} from '../../reducers';
import {
  selectChat,
  selectIsChannelActionPending,
  selectIsCurrentUserFrozen,
  selectMessageTranslations,
  selectNewsFeedMessage,
  selectNewsFeedPage,
} from '../../selectors';
import { selectSharedSettings } from '../../selectors/sharedState';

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
    // Sources changed elsewhere make the loaded posts and offsets outdated, so they are not continued
    const currentSettings = global.newsFeed?.settings;
    const areSourcesChanged = !isRefresh && current.isLoaded && currentSettings
      && !areFeedSourcesEqual(response.settings, currentSettings);
    global = updateNewsInterests(global, { settings: response.settings });
    if (areSourcesChanged) {
      setGlobal(global);
      reloadNewsFeedAdded(global);
      return;
    }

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
  if (selectIsCurrentUserFrozen(global)) return;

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
  if (global.newsFeed?.selectedInterestIds?.length) {
    global = removeNewsFeedInterestsItem(global);
  }
  setGlobal(global);
});

addActionHandler('saveNewsInterests', async (global, actions, payload): Promise<void> => {
  const { categoryIds, tabId = getCurrentTabId() } = payload;
  if (global.newsFeed?.isSavingInterests) return;

  global = updateNewsInterests(global, { isSavingInterests: true });
  setGlobal(global);

  const result = await callApi('setInterestCategories', { categoryIds });

  global = getGlobal();
  global = updateNewsInterests(global, { isSavingInterests: undefined });
  if (result) {
    global = applySavedInterests(global, categoryIds);
  }
  setGlobal(global);

  actions.showNotification({
    message: { key: result ? 'NewsInterestsSaved' : 'NewsInterestsError' },
    icon: result ? 'check' : 'warning',
    tabId,
  });
});

addActionHandler('loadNewsFeedSettings', async (global, actions): Promise<void> => {
  const wasExpanded = selectSharedSettings(global).isNewsFeedExpanded;
  const settings = await callApi('fetchFeedSettings');

  global = getGlobal();
  const previousSettings = global.newsFeed?.settings;
  global = updateNewsInterests(global, settings
    ? { settings, hasSettingsError: undefined }
    : { hasSettingsError: true });
  setGlobal(global);

  // Sources changed elsewhere make the loaded Added posts and their offsets outdated
  if (
    settings && previousSettings && !areFeedSourcesEqual(settings, previousSettings)
  ) {
    reloadNewsFeedAdded(global);
  }

  // A mode chosen while the request ran is newer than its response
  const isExpanded = selectSharedSettings(global).isNewsFeedExpanded;
  if (
    settings && isExpanded === wasExpanded && Boolean(settings.isExpandedView) !== Boolean(isExpanded)
  ) {
    actions.setSharedSettingOption({ isNewsFeedExpanded: settings.isExpandedView });
  }
});

addActionHandler('setNewsFeedSelectedTab', async (global, actions, payload): Promise<void> => {
  const { isAdded } = payload;
  const { settings } = global.newsFeed || {};
  // Without loaded settings the choice is still saved, and the response brings them
  if (settings) {
    if (Boolean(settings.isAddedOpen) === isAdded) return;

    global = updateNewsInterests(global, { settings: { ...settings, isAddedOpen: isAdded || undefined } });
    setGlobal(global);
  }

  const result = await callApi('setFeedSelectedTab', { isAdded });
  if (!result) return;

  global = getGlobal();
  // The tab in loaded settings is the latest choice already, which an earlier choice's response must not replace
  const currentSettings = settings && global.newsFeed?.settings;
  global = updateNewsInterests(global, {
    settings: currentSettings ? { ...result, isAddedOpen: currentSettings.isAddedOpen } : result,
  });
  setGlobal(global);
});

addActionHandler('setNewsFeedExpanded', async (global, actions, payload): Promise<void> => {
  const { isExpanded } = payload;

  const result = await callApi('setFeedExpandedView', { isExpanded });
  if (!result) return;

  global = getGlobal();
  global = updateNewsInterests(global, { settings: result });
  setGlobal(global);
});

// There is no single call to save all settings, so they are saved only when every changed part is
addActionHandler('saveNewsFeedSettings', async (global, actions, payload): Promise<void> => {
  const {
    interestIds, forYou, sources, tabId = getCurrentTabId(),
  } = payload;

  // Sources go first, so the For You response holds both changes
  const saveSettings = async () => {
    let settings: ApiFeedSettings | undefined;
    if (sources) {
      settings = (await callApi('fetchFeed', { limit: 1, sources }))?.settings;
      if (!settings) return { isSaved: false };
    }
    if (forYou) {
      const result = await callApi('setFeedForYouSettings', forYou);
      if (!result) return { isSaved: false, settings };
      settings = result;
    }

    return { isSaved: true, settings };
  };

  const [isInterestsSaved, { isSaved: isSettingsSaved, settings }] = await Promise.all([
    interestIds ? callApi('setInterestCategories', { categoryIds: interestIds }) : true,
    saveSettings(),
  ]);

  global = getGlobal();
  if (interestIds && isInterestsSaved) {
    global = applySavedInterests(global, interestIds);
  }
  if (settings) {
    global = updateNewsInterests(global, { settings });
  }
  setGlobal(global);

  if (settings && sources) {
    reloadNewsFeedAdded(global);
  }

  const isSaved = Boolean(isInterestsSaved) && isSettingsSaved;
  actions.showNotification({
    message: { key: isSaved ? 'NewsSettingsSaved' : 'NewsSettingsError' },
    icon: isSaved ? 'check' : 'warning',
    tabId,
  });
});

addActionHandler('loadNewsHiddenChannels', async (global, actions, payload): Promise<void> => {
  const { isRefresh } = payload;
  const current = global.newsFeed?.hiddenChannels;
  // Without a cursor the list is complete, unless its last request failed
  if (current?.isLoading || (!isRefresh && current && !current.hasError && !current.nextOffset)) return;

  global = updateNewsHiddenChannels(global, { isLoading: true });
  setGlobal(global);

  // Without a cursor the list starts over, so the rows of a failed refresh are not kept under it
  const isFirstPage = isRefresh || !current?.nextOffset;
  const result = await callApi('fetchFeedHiddenChannels', {
    offset: (!isFirstPage && current?.nextOffset) || '',
    limit: NEWS_HIDDEN_CHANNELS_SLICE,
  });

  global = getGlobal();
  const listedIds = global.newsFeed?.hiddenChannels?.chatIds || [];
  // Channels unhidden while the request ran may still be in its response
  const unhiddenIds = current?.chatIds.filter((id) => !listedIds.includes(id));
  const resultIds = result?.chatIds.filter((id) => !unhiddenIds?.includes(id)) || [];
  global = updateNewsHiddenChannels(global, result ? {
    chatIds: unique([...(isFirstPage ? [] : listedIds), ...resultIds]),
    count: Math.max(result.count - (result.chatIds.length - resultIds.length), 0),
    nextOffset: result.nextOffset,
    isLoading: undefined,
    hasError: undefined,
  } : { isLoading: undefined, hasError: true });
  setGlobal(global);
});

addActionHandler('toggleNewsChannelHidden', async (global, actions, payload): Promise<void> => {
  const { chatId, isHidden, tabId = getCurrentTabId() } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) return;

  // Only For You leaves out hidden channels. Their posts leave at once, inside the view transition that hides them,
  // and come back if the request fails
  const removedPages = isHidden ? removeHiddenChannelPosts(chatId) : undefined;

  const result = await callApi('setFeedChannelHidden', { chat, isHidden });
  global = getGlobal();
  if (!result) {
    if (removedPages) {
      global = restoreHiddenChannelPosts(global, removedPages);
      setGlobal(global);
    }
    return;
  }

  const hiddenChannels = global.newsFeed?.hiddenChannels;
  if (hiddenChannels) {
    const isListed = hiddenChannels.chatIds.includes(chatId);
    global = updateNewsHiddenChannels(global, isHidden ? {
      chatIds: isListed ? hiddenChannels.chatIds : [chatId, ...hiddenChannels.chatIds],
      count: hiddenChannels.count + (isListed ? 0 : 1),
    } : {
      chatIds: hiddenChannels.chatIds.filter((id) => id !== chatId),
      count: Math.max(hiddenChannels.count - (isListed ? 1 : 0), 0),
    });
    setGlobal(global);
  }

  if (isHidden) {
    actions.showNotification({
      message: {
        key: 'NewsChannelHidden',
        variables: { title: getChatTitle(getTranslationFn(), chat) },
        options: { withNodes: true, withMarkdown: true },
      },
      icon: 'eye-crossed-outline',
      tabId,
    });
  }
});

addActionHandler('translateNewsFeedPosts', async (global, actions, payload): Promise<void> => {
  const { toLanguageCode } = payload;
  // A post without its chat is left out, so that it doesn't hold back the others
  const posts = payload.posts.filter(({ chatId }) => selectChat(global, chatId));
  if (!posts.length) return;
  const chats = posts.map(({ chatId }) => selectChat(global, chatId)!);

  const requestId = generateUniqueId();
  posts.forEach(({ chatId, messageId }) => {
    global = updateMessageTranslation(global, chatId, messageId, toLanguageCode, { isPending: true, requestId });
  });
  setGlobal(global);

  const texts = await callApi('translateFeedPosts', {
    posts: posts.map(({ messageId }, index) => ({ chat: chats[index], messageId })),
    toLanguageCode,
  });

  global = getGlobal();
  posts.forEach(({ chatId, messageId }, index) => {
    const text = texts?.[index];
    if (text?.text) {
      global = updateMessageTranslations(global, chatId, [messageId], toLanguageCode, [{ text }], requestId);
      return;
    }

    // A failed or empty result is not kept, so that Translate in the channel can still ask for it
    const entry = selectMessageTranslations(global, chatId, getTranslationCacheKey(toLanguageCode))[messageId];
    if (entry?.requestId === requestId) {
      global = updateMessageTranslation(
        global, chatId, messageId, toLanguageCode, { isPending: undefined, requestId: undefined },
      );
    }
  });
  setGlobal(global);
});

function applySavedInterests<T extends GlobalState>(global: T, categoryIds: number[]) {
  global = updateNewsInterests(global, { selectedInterestIds: categoryIds, isSavedInSession: true });
  global = removeNewsFeedInterestsItem(global);

  Object.values(global.byTabId).forEach(({ id }) => {
    const { isLoaded, isLoading, items } = selectNewsFeedPage(global, 'forYou', id);
    if ((isLoaded || isLoading) && !items.length) {
      getActions().loadNewsFeed({ page: 'forYou', isRefresh: true, tabId: id });
    }
  });

  return global;
}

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

type RemovedPage = {
  tabId: number;
  page: NewsFeedPageType;
  before: Pick<NewsFeedPage, 'items' | 'groupKeysByKey'>;
  after: NewsFeedPage['items'];
};

function removeHiddenChannelPosts(chatId: string): RemovedPage[] {
  const pages = ['forYou', 'search'] as const;
  let global = getGlobal();
  const pagesBefore = Object.values(global.byTabId).flatMap(({ id: tabId }) => pages.map((page) => {
    const { items, groupKeysByKey } = selectNewsFeedPage(global, page, tabId);
    return { tabId, page, before: { items, groupKeysByKey } };
  }));

  global = removeNewsFeedPosts(global, [...pages], (postChatId) => postChatId === chatId);
  setGlobal(global, { forceOnHeavyAnimation: true });

  return pagesBefore.map((removed) => ({
    ...removed, after: selectNewsFeedPage(global, removed.page, removed.tabId).items,
  }));
}

// Only a page left as the removal made it gets its posts back, as a reload or another change is newer
function restoreHiddenChannelPosts<T extends GlobalState>(global: T, removedPages: RemovedPage[]) {
  removedPages.forEach(({
    tabId, page, before, after,
  }) => {
    if (before.items === after || selectNewsFeedPage(global, page, tabId).items !== after) return;

    global = updateNewsFeedPage(global, page, before, tabId);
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

// Added is reloaded at once, also when shown, as its posts no longer match the sources
function reloadNewsFeedAdded<T extends GlobalState>(global: T) {
  Object.values(global.byTabId).forEach(({ id }) => {
    const { isLoaded, isLoading } = selectNewsFeedPage(global, 'added', id);
    if (isLoaded || isLoading) getActions().loadNewsFeed({ page: 'added', isRefresh: true, tabId: id });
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
  // Chosen interests are changed in News Settings, so the feed asks only those who have none, as Telegram Desktop
  const canShowInterests = page === 'forYou' && !global.newsFeed?.isSavedInSession
    && !global.newsFeed?.selectedInterestIds?.length;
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
