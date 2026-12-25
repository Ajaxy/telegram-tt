import type {
  ApiFeedItem, ApiFeedRecommendation, ApiFeedSettings, ApiMessage,
} from '../../../api/types';
import type { IconName } from '../../../types/icons';
import type {
  ActionReturnType, GlobalState, NewsFeedDismissal, NewsFeedPage, NewsFeedPageType,
} from '../../types';

import { NEWS_FEED_OUTDATED_AFTER, NEWS_FEED_SLICE, NEWS_HIDDEN_CHANNELS_SLICE } from '../../../config';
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
  areFeedSourcesEqual, buildFeedPositionFromMessage, buildNewsFeedGroupIds, getChatTitle, getIsNewsFeedPageExpired,
  isFeedPositionGreater, mergeNewsFeedMessages,
} from '../../helpers';
import { addActionHandler, getActions, getGlobal, setGlobal } from '../../index';
import {
  addNewsFeedMessages,
  removeNewsFeedInterestsItem,
  removeNewsFeedPosts,
  replaceSettings,
  resetNewsFeedPage,
  updateChannelActionPending,
  updateChat,
  updateMessageTranslation,
  updateMessageTranslations,
  updateNewsFeed,
  updateNewsFeedPage,
  updateNewsHiddenChannels,
  updateNewsInterests,
} from '../../reducers';
import {
  selectAreAdsEnabled,
  selectChat,
  selectIsChannelActionPending,
  selectIsCurrentUserFrozen,
  selectIsLoadingNewsHiddenChannels,
  selectIsNewsFeedAvailable,
  selectMessageTranslations,
  selectNewsFeedMessage,
  selectNewsFeedPage,
  selectSavingNewsInterestIds,
  selectTabState,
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
const seenForYouKeys = new Set<SearchResultKey>();
let forYouFeedbackCount = 0;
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
  // A feed left for too long is reset on its return, so the page it would go on with is not asked for
  if (!isRefresh && getIsNewsFeedPageExpired(current)) return;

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

  const sentChoices = captureChoices();
  const feedbackCount = forYouFeedbackCount;
  const response = page === 'added'
    ? await callApi('fetchFeed', {
      limit: NEWS_FEED_SLICE,
      offsetPosition: isRefresh ? undefined : current.nextOffset,
    })
    : await callApi('fetchForYouFeed', { limit, query, isRefresh: !isSearch && isRefresh });

  global = getGlobal();
  const { refreshCount, shouldRefreshAfterLoad, isOutdated } = selectNewsFeedPage(global, page, tabId);
  if (refreshCount !== current.refreshCount) return;

  global = updateNewsFeedPage(global, page, {
    isLoading: undefined,
    isRefreshing: undefined,
    isLoaded: true,
    hasError: !response || undefined,
    isRefreshFailed: (!response && isRefresh) || undefined,
    // A refresh of For You that failed leaves it as outdated as it found it
    isOutdated: !response && isRefresh && page === 'forYou' ? isOutdated || current.isOutdated : isOutdated,
  }, tabId);

  if (shouldRefreshAfterLoad) {
    actions.loadNewsFeed({ page, isRefresh: true, tabId });
  }

  if (!response) {
    setGlobal(global);
    return;
  }

  // A page picked before a dislike or a hidden channel is not shown, as the posts dropped then are not
  if (page === 'forYou' && !isRefresh && feedbackCount !== forYouFeedbackCount) {
    setGlobal(global);
    if (!shouldRefreshAfterLoad) actions.loadNewsFeed({ page, tabId });
    return;
  }

  // The server hands out each For You batch once, so a refresh keeps the posts already loaded, unless the reader
  // was away for long and gets a new feed in their place
  const previousPage = selectNewsFeedPage(global, page, tabId);
  const shouldKeepPosts = isRefresh && page === 'forYou' && current.isLoaded && !current.isOutdated;
  if (isRefresh) {
    global = resetNewsFeedPage(global, page, tabId);
    // The marks are those of this tab, while the page may be of another one
    if (page === 'forYou' && !shouldKeepPosts && tabId === getCurrentTabId()) seenForYouKeys.clear();
  }
  const base = shouldKeepPosts ? previousPage : selectNewsFeedPage(global, page, tabId);

  // A reset clears `isLoaded`, so both branches set it again
  if ('messages' in response) {
    // Sources changed elsewhere make the loaded posts and offsets outdated, so they are not continued
    const currentSettings = global.newsFeed?.settings;
    const areSourcesChanged = !isRefresh && current.isLoaded && currentSettings
      && !areFeedSourcesEqual(response.settings, currentSettings);
    global = applyFeedSettings(global, response.settings, sentChoices);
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
    if (
      (!isRefresh || !hasPosts) && !addedCount && !isEndReached && emptyBatchCount < MAX_EMPTY_BATCHES
      && selectIsNewsFeedAvailable(global)
    ) {
      actions.loadNewsFeed({ page, emptyBatchCount: emptyBatchCount + 1, tabId });
    }
    return;
  }

  setGlobal(global);
});

addActionHandler('refreshNewsFeed', (global, actions, payload): ActionReturnType => {
  const { page, isReload, tabId = getCurrentTabId() } = payload;
  const {
    isLoaded, isLoading, isRefreshing, ads,
  } = selectNewsFeedPage(global, page, tabId);
  if ((isLoading && !isLoaded) || isRefreshing) return;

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
  if (selectIsCurrentUserFrozen(global) || !selectAreAdsEnabled(global)) return;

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

addActionHandler('markNewsFeedSeen', (global, actions, payload): ActionReturnType => {
  payload.keys.forEach((key) => seenForYouKeys.add(key));
});

addActionHandler('setNewsFeedForYouShown', (global, actions, payload): ActionReturnType => {
  const { isShown, tabId = getCurrentTabId() } = payload;
  const page = selectNewsFeedPage(global, 'forYou', tabId);
  const { leftAt, isLoaded } = page;
  if (!isShown) {
    return leftAt ? undefined : updateNewsFeedPage(global, 'forYou', { leftAt: Date.now() }, tabId);
  }
  if (!leftAt) return undefined;

  const isOutdated = Date.now() - leftAt >= NEWS_FEED_OUTDATED_AFTER;
  const isExpired = getIsNewsFeedPageExpired(page);
  global = updateNewsFeedPage(global, 'forYou', { leftAt: undefined }, tabId);
  if (!isLoaded || !isOutdated) return global;

  if (!isExpired) {
    return updateNewsFeedPage(global, 'forYou', { isOutdated: true }, tabId);
  }

  // The answer to a request of the feed that leaves is not shown either
  seenForYouKeys.clear();
  global = resetNewsFeedPage(global, 'forYou', tabId);
  global = updateNewsFeedPage(global, 'forYou', {
    ads: undefined, isLoading: undefined, isRefreshing: undefined, shouldRefreshAfterLoad: undefined,
  }, tabId);
  setGlobal(global, { forceOnHeavyAnimation: true });
  actions.loadNewsFeed({ page: 'forYou', isRefresh: true, tabId });

  return undefined;
});

addActionHandler('markNewsFeedRead', (global, actions, payload): ActionReturnType => {
  const { position, tabId = getCurrentTabId() } = payload;
  const { readMaxPosition } = selectNewsFeedPage(global, 'added', tabId);
  if (!isFeedPositionGreater(position, readMaxPosition)) return undefined;

  void callApi('readFeed', { maxPosition: position });

  return updateNewsFeedPage(global, 'added', { readMaxPosition: position }, tabId);
});

addActionHandler('markNewsFeedAllRead', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  const { items, groupKeysByKey } = selectNewsFeedPage(global, 'added', tabId);
  const firstPostKey = items.find((item): item is SearchResultKey => item !== 'interests');
  if (!firstPostKey) return;

  // A post of a group is read up to its last message
  const lastKey = groupKeysByKey?.[firstPostKey]?.at(-1) || firstPostKey;
  const message = selectNewsFeedMessage(global, lastKey);
  if (!message) return;

  actions.markNewsFeedRead({ position: buildFeedPositionFromMessage(message), tabId });
});

addActionHandler('rateNewsFeedPost', async (global, actions, payload): Promise<void> => {
  const {
    chatId, messageId, isLike, groupMessageIds = [messageId], tabId = getCurrentTabId(),
  } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) return;

  const keys = groupMessageIds.map((id) => buildSearchResultKey(chatId, id));
  if (!isLike) keys.forEach((key) => dislikedKeys.add(key));

  // There is no undo, so a disliked post leaves at once, also from the other pages, where a cached copy would stay
  // until their refresh, and comes back only if the request fails
  const removedPages = isLike ? undefined : removePosts(['forYou', 'added', 'search'], (postChatId, postMessageId) => (
    postChatId === chatId && groupMessageIds.includes(postMessageId)
  ));

  const result = await callApi('rateFeedPost', { chat, messageId, isLike });
  if (result) {
    if (!isLike) dropUnseenForYouPosts(tabId);
    actions.showNotification({ message: { key: 'NewsPostRated' }, tabId });
    return;
  }
  if (!removedPages) return;

  keys.forEach((key) => dislikedKeys.delete(key));
  global = getGlobal();
  global = restoreRemovedPosts(global, removedPages);
  setGlobal(global);
  actions.showNotification({ message: { key: 'SomethingWentWrong' }, tabId });
});

let lastRatingId = 0;
// A post's ratings go one after another, so Undo cannot overtake the dislike it takes back
const ratingsByKey = new Map<SearchResultKey, Promise<boolean>>();
const dislikesByKey = new Map<SearchResultKey, Promise<boolean>>();

function queueRating(key: SearchResultKey, send: () => Promise<boolean>) {
  const sent = (ratingsByKey.get(key) || Promise.resolve(true)).then(send, send);
  ratingsByKey.set(key, sent);
  return sent;
}

addActionHandler('dismissNewsFeedPost', async (global, actions, payload): Promise<void> => {
  const {
    chatId, messageId, groupMessageIds = [messageId], tabId = getCurrentTabId(),
  } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) return;

  const key = buildSearchResultKey(chatId, messageId);
  const ratingId = ++lastRatingId;
  // The reader has seen the post dismissed, whether or not the list has told of it yet
  groupMessageIds.forEach((id) => {
    const groupKey = buildSearchResultKey(chatId, id);
    dislikedKeys.add(groupKey);
    seenForYouKeys.add(groupKey);
  });
  global = updateNewsFeedDismissal(global, key, {
    chatId, messageId, messageIds: groupMessageIds, ratingId,
  }, tabId);
  global = trackDismissalRequest(global, key, true, tabId);
  setGlobal(global);

  const sent = queueRating(key, async () => Boolean(await callApi('rateFeedPost', { chat, messageId, isLike: false })));
  dislikesByKey.set(key, sent);
  const isTaken = await sent;

  global = getGlobal();
  const dismissal = selectTabState(global, tabId).newsFeed.dismissals?.[key];
  // A failed dislike brings the post back, unless its channel is being hidden, whose answer decides then
  if (!isTaken && dismissal?.ratingId === ratingId && dismissal.reason !== 'channel') {
    global = restoreDismissedPost(global, key, tabId);
    actions.showNotification({ message: { key: 'SomethingWentWrong' }, tabId });
  }
  global = trackDismissalRequest(global, key, false, tabId);
  setGlobal(global);

  // Undo may have taken the dislike back while it was on its way
  if (isTaken && dislikedKeys.has(key)) dropUnseenForYouPosts(tabId);
});

addActionHandler('undoNewsFeedDismissal', async (global, actions, payload): Promise<void> => {
  const { key, tabId = getCurrentTabId() } = payload;
  const dismissal = selectTabState(global, tabId).newsFeed.dismissals?.[key];
  if (!dismissal) return;

  const { chatId, messageId, messageIds } = dismissal;
  const chat = selectChat(global, chatId);
  if (!chat) return;

  global = restoreDismissedPost(global, key, tabId);
  setGlobal(global);

  const dislike = dislikesByKey.get(key);
  // Only a dislike that was taken needs a like to take it back
  const sent = queueRating(key, async () => (
    !(await dislike) || Boolean(await callApi('rateFeedPost', { chat, messageId, isLike: true }))
  ));
  if (await sent) return;

  global = getGlobal();
  // The post may be hidden again meanwhile, which a failed Undo leaves as it is
  if (!selectTabState(global, tabId).newsFeed.dismissals?.[key]) {
    messageIds.forEach((id) => dislikedKeys.add(buildSearchResultKey(chatId, id)));
    global = updateNewsFeedDismissal(global, key, {
      ...dismissal, isPending: pendingDismissalRequests.has(key) || undefined, isFinishing: undefined,
    }, tabId);
    setGlobal(global);
  }
  actions.showNotification({ message: { key: 'SomethingWentWrong' }, tabId });
});

addActionHandler('chooseNewsFeedDismissalReason', async (global, actions, payload): Promise<void> => {
  const { key, reason, tabId = getCurrentTabId() } = payload;
  const dismissal = selectTabState(global, tabId).newsFeed.dismissals?.[key];
  if (!dismissal || dismissal.reason) return;

  global = updateNewsFeedDismissal(global, key, { ...dismissal, reason }, tabId);
  if (reason !== 'channel') {
    setGlobal(global);
    return;
  }

  global = trackDismissalRequest(global, key, true, tabId);
  setGlobal(global);

  actions.reportNewsFeedEvent({
    page: 'forYou', chatId: dismissal.chatId, messageId: dismissal.messageId, action: 'hide_channel', tabId,
  });
  const chat = selectChat(global, dismissal.chatId);
  const dislike = dislikesByKey.get(key);
  const isHidden = Boolean(chat && await callApi('setFeedChannelHidden', { chat, isHidden: true }));
  const isDisliked = isHidden || await dislike;
  global = getGlobal();
  if (isHidden) {
    global = addHiddenChannel(global, dismissal.chatId);
  } else {
    const current = selectTabState(global, tabId).newsFeed.dismissals?.[key];
    if (current?.ratingId === dismissal.ratingId) {
      global = isDisliked
        ? updateNewsFeedDismissal(global, key, { ...current, reason: undefined, isFinishing: undefined }, tabId)
        : restoreDismissedPost(global, key, tabId);
    }
    actions.showNotification({ message: { key: 'SomethingWentWrong' }, tabId });
  }
  global = trackDismissalRequest(global, key, false, tabId);
  setGlobal(global);

  if (isHidden) dropUnseenForYouPosts(tabId);
});

addActionHandler('finishNewsFeedDismissals', (global, actions, payload): ActionReturnType => {
  const { keys, tabId = getCurrentTabId() } = payload;
  const { dismissals } = selectTabState(global, tabId).newsFeed;
  if (!dismissals) return undefined;

  const finishedKeys = (keys || Object.keys(dismissals) as SearchResultKey[]).filter((key) => dismissals[key]);
  if (!finishedKeys.length) return undefined;

  finishedKeys.forEach((key) => {
    const dismissal = dismissals[key];
    global = dismissal.isPending
      ? updateNewsFeedDismissal(global, key, { ...dismissal, isFinishing: true }, tabId)
      : finishNewsFeedDismissal(global, key, tabId);
  });

  return global;
});

addActionHandler('loadNewsInterestCategories', async (global): Promise<void> => {
  const prevSelectedIds = global.newsFeed?.selectedInterestIds;
  const result = await callApi('fetchInterestCategories');

  global = getGlobal();
  const selectedInterestIds = global.newsFeed?.selectedInterestIds;
  const isSelectionChanged = Boolean(selectSavingNewsInterestIds(global)) || selectedInterestIds !== prevSelectedIds;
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
  if (selectSavingNewsInterestIds(global)) return;

  const saveId = ++lastInterestsSaveId;
  global = updateNewsInterests(global, { savingInterests: { ids: categoryIds, ownerTabId: tabId } });
  setGlobal(global);

  const result = await callApi('setInterestCategories', { categoryIds });

  global = getGlobal();
  global = finishInterestsSave(global, categoryIds);
  if (result) {
    global = applyInterestsSave(global, saveId, categoryIds);
  }
  setGlobal(global);

  actions.showNotification({
    message: { key: result ? 'NewsInterestsSaved' : 'NewsInterestsError' },
    icon: result ? 'check' : 'warning',
    tabId,
  });
});

addActionHandler('loadNewsFeedSettings', async (global, actions, payload): Promise<void> => {
  const { shouldApplyView } = payload || {};
  const wasExpanded = selectSharedSettings(global).isNewsFeedExpanded;
  const sentChoices = captureChoices();
  const settings = await callApi('fetchFeedSettings');

  global = getGlobal();
  const previousSettings = global.newsFeed?.settings;
  global = settings
    ? applyFeedSettings(updateNewsInterests(global, { hasSettingsError: undefined }), settings, sentChoices)
    : updateNewsInterests(global, { hasSettingsError: true });
  setGlobal(global);

  // Sources changed elsewhere make the loaded Added posts and their offsets outdated
  if (
    settings && previousSettings && !areFeedSourcesEqual(settings, previousSettings)
  ) {
    reloadNewsFeedAdded(global);
  }

  // A mode chosen while the request ran is newer than its response, and one whose save failed stays until the feed
  // opens again
  const isExpanded = selectSharedSettings(global).isNewsFeedExpanded;
  if (
    shouldApplyView && settings && isExpanded === wasExpanded
    && Boolean(settings.isExpandedView) !== Boolean(isExpanded)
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
  }
  global = replaceSettings(global, { isNewsFeedAddedOpen: isAdded });
  setGlobal(global);

  const sentChoices = captureChoices();
  isAddedTabChosen = isAdded;
  tabChoice.version++;
  tabChoice.pendingSaves++;
  const result = await callApi('setFeedSelectedTab', { isAdded });
  tabChoice.pendingSaves--;
  if (!result) return;

  global = getGlobal();
  global = applyFeedSettings(global, result, sentChoices);
  setGlobal(global);
});

addActionHandler('setNewsFeedExpanded', async (global, actions, payload): Promise<void> => {
  const { isExpanded } = payload;

  const sentChoices = captureChoices();
  const result = await callApi('setFeedExpandedView', { isExpanded });
  if (!result) return;

  global = getGlobal();
  global = applyFeedSettings(global, result, sentChoices);
  setGlobal(global);
});

// There is no single call to save all settings, so they are saved only when every changed part is
addActionHandler('saveNewsFeedSettings', async (global, actions, payload): Promise<void> => {
  const {
    interestIds, forYou, sources, tabId = getCurrentTabId(),
  } = payload;

  const sentChoices = captureChoices();
  // The feed's own interests save waits for this one, and the settings show it as the choice meanwhile
  const interestsSaveId = interestIds ? ++lastInterestsSaveId : undefined;
  if (interestIds) {
    global = updateNewsInterests(global, { savingInterests: { ids: interestIds, ownerTabId: tabId } });
  }
  const localSettings = global.newsFeed?.settings;
  // The choice shows at once, so a translation chip chosen before the response adds to it
  const version = forYou ? startTranslationChoice(localSettings) : undefined;
  if (forYou && localSettings) {
    global = updateNewsInterests(global, {
      settings: {
        ...localSettings,
        forYouTranslateToLang: forYou.translateToLang,
        forYouDoNotTranslateLangs: forYou.doNotTranslateLangs ?? localSettings.forYouDoNotTranslateLangs,
      },
    });
  }
  setGlobal(global);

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
      confirmedTranslation = pickTranslation(result);
    }

    return { isSaved: true, settings };
  };

  const [isInterestsSaved, { isSaved: isSettingsSaved, settings }] = await Promise.all([
    interestIds ? callApi('setInterestCategories', { categoryIds: interestIds }) : true,
    forYou ? queueTranslationSave(saveSettings) : saveSettings(),
  ]);

  global = getGlobal();
  if (interestIds) {
    global = finishInterestsSave(global, interestIds);
  }
  if (interestIds && isInterestsSaved) {
    global = applyInterestsSave(global, interestsSaveId!, interestIds);
  }
  if (settings) {
    // After a failed For You save, the sources response may hold an older translation than an update received since
    const sentTranslation = isSettingsSaved ? version ?? sentChoices.translation : undefined;
    global = applyFeedSettings(global, settings, { ...sentChoices, translation: sentTranslation });
  }
  if (forYou && !isSettingsSaved) {
    global = revertTranslation(global, version!);
  }
  setGlobal(global);

  // A translation turned on here answers the feed's question too
  if (forYou && isSettingsSaved && settings?.forYouTranslateToLang) {
    actions.setSharedSettingOption({ isNewsFeedTranslationAsked: true });
  }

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

addActionHandler('saveNewsFeedTranslation', async (global, actions, payload): Promise<void> => {
  const {
    translateToLang, doNotTranslateLangs, isAnswer, tabId = getCurrentTabId(),
  } = payload;
  const settings = global.newsFeed?.settings;
  if (!settings) return;

  const sentChoices = captureChoices();
  const version = startTranslationChoice(settings);
  global = updateNewsInterests(global, {
    settings: { ...settings, forYouTranslateToLang: translateToLang, forYouDoNotTranslateLangs: doNotTranslateLangs },
  });
  setGlobal(global);

  const result = await queueTranslationSave(() => (
    callApi('setFeedForYouSettings', { translateToLang, doNotTranslateLangs })
  ));

  global = getGlobal();
  if (result) {
    confirmedTranslation = pickTranslation(result);
    global = applyFeedSettings(global, result, { ...sentChoices, translation: version });
    setGlobal(global);
    // A language picked after a failed answer saves the translation, which answers the question too
    if (isAnswer || result.forYouTranslateToLang) {
      actions.setSharedSettingOption({ isNewsFeedTranslationAsked: true });
    }
    if (isAnswer) {
      actions.showNotification({ message: { key: 'NewsSettingsSaved' }, icon: 'check', tabId });
    }
    return;
  }

  global = revertTranslation(global, version);
  setGlobal(global);
  actions.showNotification({ message: { key: 'NewsSettingsError' }, icon: 'warning', tabId });
});

addActionHandler('loadNewsHiddenChannels', async (global, actions, payload): Promise<void> => {
  const { isRefresh, tabId = getCurrentTabId() } = payload;
  const current = global.newsFeed?.hiddenChannels;
  if (selectIsLoadingNewsHiddenChannels(global)) return;
  // Without a cursor the list is complete, unless its last request failed
  if (!isRefresh && current && !current.hasError && !current.nextOffset) return;

  global = updateNewsHiddenChannels(global, { loadingTabId: tabId });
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
    loadingTabId: undefined,
    hasError: undefined,
  } : { loadingTabId: undefined, hasError: true });
  setGlobal(global);
});

addActionHandler('toggleNewsChannelHidden', async (global, actions, payload): Promise<void> => {
  const { chatId, isHidden, tabId = getCurrentTabId() } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) return;

  // Only For You leaves out hidden channels. Their posts leave at once, inside the view transition that hides them,
  // and come back if the request fails
  const removedPages = isHidden
    ? removePosts(['forYou', 'search'], (postChatId) => postChatId === chatId) : undefined;

  const result = await callApi('setFeedChannelHidden', { chat, isHidden });
  global = getGlobal();
  if (!result) {
    if (removedPages) {
      global = restoreRemovedPosts(global, removedPages);
      setGlobal(global);
    }
    return;
  }

  global = isHidden ? addHiddenChannel(global, chatId) : removeHiddenChannel(global, chatId);
  setGlobal(global);

  if (isHidden) {
    dropUnseenForYouPosts(tabId);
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

// A response that comes after the one to a later save is older than what the server holds
function applyInterestsSave<T extends GlobalState>(global: T, saveId: number, categoryIds: number[]) {
  if (saveId < lastAppliedInterestsSaveId) return global;

  lastAppliedInterestsSaveId = saveId;
  return applySavedInterests(global, categoryIds);
}

// A save that started later is still on its way
function finishInterestsSave<T extends GlobalState>(global: T, categoryIds: number[]) {
  return global.newsFeed?.savingInterests?.ids === categoryIds
    ? updateNewsInterests(global, { savingInterests: undefined })
    : global;
}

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

// Local choices count up, so responses to requests sent before a choice, or while its save was on the way, keep it
type LocalChoice = { version: number; pendingSaves: number };
// The versions a request was sent at, none for a choice whose save was on the way
type SentChoices = { translation?: number; tab?: number };

const translationChoice: LocalChoice = { version: 0, pendingSaves: 0 };
const tabChoice: LocalChoice = { version: 0, pendingSaves: 0 };
let isAddedTabChosen: boolean | undefined;
let translationSaving: Promise<unknown> = Promise.resolve();
let lastInterestsSaveId = 0;
let lastAppliedInterestsSaveId = 0;
// The translation fields the server last confirmed, which a failed save comes back to
let confirmedTranslation: ReturnType<typeof pickTranslation> | undefined;

function captureChoices(): SentChoices {
  return {
    translation: translationChoice.pendingSaves ? undefined : translationChoice.version,
    tab: tabChoice.pendingSaves ? undefined : tabChoice.version,
  };
}

function getIsChoiceNewer(choice: LocalChoice, sentVersion?: number) {
  return sentVersion !== choice.version || choice.pendingSaves > 0;
}

// Every tab changes the settings, so without a save of its own on the way this one takes the shared ones as confirmed
function startTranslationChoice(settings?: ApiFeedSettings) {
  if (!translationChoice.pendingSaves) confirmedTranslation = settings && pickTranslation(settings);
  return ++translationChoice.version;
}

// Translation saves, from the prompt and from the settings, go one after another in the order of the choices
async function queueTranslationSave<R>(save: () => Promise<R>) {
  translationChoice.pendingSaves++;
  const saving = translationSaving.then(save);
  translationSaving = saving.catch(() => undefined);
  try {
    return await saving;
  } finally {
    translationChoice.pendingSaves--;
  }
}

// Settings changed in another window are newer than the responses to requests sent before them, unless a choice
// of this window is still being saved
export function applyFeedSettingsUpdate<T extends GlobalState>(global: T, settings: ApiFeedSettings) {
  global = applyFeedSettings(global, settings, captureChoices());
  confirmedTranslation = pickTranslation(settings);
  if (!translationChoice.pendingSaves) translationChoice.version++;
  if (!tabChoice.pendingSaves) {
    isAddedTabChosen = Boolean(settings.isAddedOpen);
    tabChoice.version++;
  }
  return global;
}

function applyFeedSettings<T extends GlobalState>(
  global: T, settings: ApiFeedSettings, sentChoices: SentChoices,
) {
  const current = global.newsFeed?.settings;
  const isTranslationNewer = Boolean(current) && getIsChoiceNewer(translationChoice, sentChoices.translation);
  const isTabNewer = isAddedTabChosen !== undefined && getIsChoiceNewer(tabChoice, sentChoices.tab);

  const isAddedOpen = isTabNewer ? isAddedTabChosen || undefined : settings.isAddedOpen;
  global = replaceSettings(global, { isNewsFeedAddedOpen: Boolean(isAddedOpen) });

  return updateNewsInterests(global, {
    settings: {
      ...settings,
      ...pickTranslation(isTranslationNewer ? current : settings),
      isAddedOpen,
    },
  });
}

// Earlier saves are done by then, so the server holds what it last confirmed, unless a newer choice is on the way
function revertTranslation<T extends GlobalState>(global: T, version: number) {
  const current = global.newsFeed?.settings;
  if (version !== translationChoice.version || !current) return global;

  return updateNewsInterests(global, { settings: { ...current, ...confirmedTranslation } });
}

function pickTranslation(settings: ApiFeedSettings) {
  const { forYouTranslateToLang, forYouDoNotTranslateLangs } = settings;
  return { forYouTranslateToLang, forYouDoNotTranslateLangs };
}

type RemovedPage = {
  tabId: number;
  page: NewsFeedPageType;
  before: Pick<NewsFeedPage, 'items' | 'groupKeysByKey'>;
  after: NewsFeedPage['items'];
  refreshCount: number;
};

function addHiddenChannel<T extends GlobalState>(global: T, chatId: string) {
  const hiddenChannels = global.newsFeed?.hiddenChannels;
  if (!hiddenChannels || hiddenChannels.chatIds.includes(chatId)) return global;

  return updateNewsHiddenChannels(global, {
    chatIds: [chatId, ...hiddenChannels.chatIds],
    count: hiddenChannels.count + 1,
  });
}

function removeHiddenChannel<T extends GlobalState>(global: T, chatId: string) {
  const hiddenChannels = global.newsFeed?.hiddenChannels;
  if (!hiddenChannels) return global;

  const isListed = hiddenChannels.chatIds.includes(chatId);
  return updateNewsHiddenChannels(global, {
    chatIds: hiddenChannels.chatIds.filter((id) => id !== chatId),
    count: Math.max(hiddenChannels.count - (isListed ? 1 : 0), 0),
  });
}

const pendingDismissalRequests = new Map<SearchResultKey, number>();

function trackDismissalRequest<T extends GlobalState>(
  global: T, key: SearchResultKey, isStarted: boolean, tabId: number,
) {
  const count = (pendingDismissalRequests.get(key) || 0) + (isStarted ? 1 : -1);
  if (count) {
    pendingDismissalRequests.set(key, count);
  } else {
    pendingDismissalRequests.delete(key);
  }

  const dismissal = selectTabState(global, tabId).newsFeed.dismissals?.[key];
  if (!dismissal) return global;
  if (!count && dismissal.isFinishing) return finishNewsFeedDismissal(global, key, tabId);

  return updateNewsFeedDismissal(global, key, { ...dismissal, isPending: count ? true : undefined }, tabId);
}

function restoreDismissedPost<T extends GlobalState>(global: T, key: SearchResultKey, tabId: number) {
  const { chatId, messageIds } = selectTabState(global, tabId).newsFeed.dismissals![key];
  messageIds.forEach((id) => dislikedKeys.delete(buildSearchResultKey(chatId, id)));

  return updateNewsFeedDismissal(global, key, undefined, tabId);
}

function finishNewsFeedDismissal<T extends GlobalState>(global: T, key: SearchResultKey, tabId: number) {
  const { chatId, messageIds, reason } = selectTabState(global, tabId).newsFeed.dismissals![key];
  global = removeNewsFeedPosts(global, ['forYou', 'added', 'search'], (postChatId, postMessageId) => (
    postChatId === chatId && messageIds.includes(postMessageId)
  ));
  if (reason === 'channel') {
    global = removeNewsFeedPosts(global, ['forYou', 'search'], (postChatId) => postChatId === chatId);
  }

  return updateNewsFeedDismissal(global, key, undefined, tabId);
}

function updateNewsFeedDismissal<T extends GlobalState>(
  global: T, key: SearchResultKey, dismissal: NewsFeedDismissal | undefined, tabId: number,
) {
  const { dismissals } = selectTabState(global, tabId).newsFeed;
  const { [key]: removed, ...rest } = dismissals || {};
  return updateNewsFeed(global, { dismissals: dismissal ? { ...rest, [key]: dismissal } : rest }, tabId);
}

function removePosts(
  pages: NewsFeedPageType[], shouldRemove: (chatId: string, messageId: number) => boolean,
): RemovedPage[] {
  let global = getGlobal();
  const pagesBefore = Object.values(global.byTabId).flatMap(({ id: tabId }) => pages.map((page) => {
    const { items, groupKeysByKey, refreshCount } = selectNewsFeedPage(global, page, tabId);
    return {
      tabId, page, before: { items, groupKeysByKey }, refreshCount,
    };
  }));

  global = removeNewsFeedPosts(global, pages, shouldRemove);
  setGlobal(global, { forceOnHeavyAnimation: true });

  return pagesBefore.map((removed) => ({
    ...removed, after: selectNewsFeedPage(global, removed.page, removed.tabId).items,
  }));
}

// A page reloaded since the removal keeps the server's posts. One changed otherwise, as by another removal,
// gets the posts back among those it has now.
function restoreRemovedPosts<T extends GlobalState>(global: T, removedPages: RemovedPage[]) {
  removedPages.forEach(({
    tabId, page, before, after, refreshCount,
  }) => {
    const current = selectNewsFeedPage(global, page, tabId);
    if (before.items === after || current.refreshCount !== refreshCount) return;
    if (current.items === after) {
      global = updateNewsFeedPage(global, page, before, tabId);
      return;
    }

    const items = [...current.items];
    const restoredKeys: SearchResultKey[] = [];
    before.items.forEach((item, index) => {
      if (item === 'interests' || after.includes(item) || items.includes(item)) return;

      const previousItem = before.items.slice(0, index).findLast((earlier) => items.includes(earlier));
      items.splice(previousItem ? items.indexOf(previousItem) + 1 : 0, 0, item);
      restoredKeys.push(item);
    });

    global = updateNewsFeedPage(global, page, {
      items,
      groupKeysByKey: before.groupKeysByKey
        ? { ...current.groupKeysByKey, ...pickTruthy(before.groupKeysByKey, restoredKeys) }
        : current.groupKeysByKey,
    }, tabId);
  });

  return global;
}

// Posts loaded before a dislike or a hidden channel were picked without it, so the ones not shown yet give way
// to those the server picks next
function dropUnseenForYouPosts(tabId: number) {
  forYouFeedbackCount++;

  let global = getGlobal();
  const { items, groupKeysByKey, recommendationByKey } = selectNewsFeedPage(global, 'forYou', tabId);
  const lastSeenIndex = items.findLastIndex((item) => (
    item !== 'interests' && (groupKeysByKey?.[item] || [item]).some((key) => seenForYouKeys.has(key))
  ));
  const seenPostsCount = lastSeenIndex + 1;
  // The interests block is not a post, so right after the last seen one it may be on screen as well
  const seenCount = items[seenPostsCount] === 'interests' ? seenPostsCount + 1 : seenPostsCount;
  if (seenCount === items.length) return;

  const seenItems = items.slice(0, seenCount);
  const seenPosts = seenItems.filter((item): item is SearchResultKey => item !== 'interests');
  const seenGroupKeysByKey = groupKeysByKey && pickTruthy(groupKeysByKey, seenPosts);
  const seenKeys = seenPosts.flatMap((key) => seenGroupKeysByKey?.[key] || [key]);
  global = updateNewsFeedPage(global, 'forYou', {
    items: seenItems,
    groupKeysByKey: seenGroupKeysByKey,
    recommendationByKey: recommendationByKey && pickTruthy(recommendationByKey, seenKeys),
    isEndReached: undefined,
  }, tabId);
  setGlobal(global);

  getActions().loadNewsFeed({ page: 'forYou', tabId });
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
