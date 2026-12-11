import type { ActionReturnType } from '../../types';

import { getCurrentTabId } from '../../../util/establishMultitabRole';
import { buildSearchResultKey } from '../../../util/keys/searchResultKey';
import { addActionHandler, setGlobal } from '../../index';
import { resetNewsFeedPage, updateNewsFeed, updateNewsFeedPage } from '../../reducers';
import { selectNewsFeedRecommendation, selectTabState } from '../../selectors';

addActionHandler('openNewsFeedPost', (global, actions, payload): ActionReturnType => {
  const {
    page, chatId, messageId, groupMessageIds, tabId = getCurrentTabId(),
  } = payload;
  const recommendation = selectNewsFeedRecommendation(global, page, buildSearchResultKey(chatId, messageId), tabId);

  actions.reportNewsFeedEvent({
    page, chatId, messageId, action: 'open_post', tabId,
  });

  global = updateNewsFeed(global, {
    openedFromFeedChatId: chatId,
    visit: recommendation ? {
      chatId, messageIds: groupMessageIds || [messageId], recommendation,
    } : undefined,
  }, tabId);
  setGlobal(global);

  actions.focusMessage({
    chatId, messageId, shouldReplaceHistory: true, tabId,
  });
});

addActionHandler('processOpenChatOrThread', (global, actions, payload): ActionReturnType => {
  const { chatId, tabId = getCurrentTabId() } = payload;
  const { openedFromFeedChatId, visit } = selectTabState(global, tabId).newsFeed;
  if ((!openedFromFeedChatId && !visit) || openedFromFeedChatId === chatId) return undefined;

  return updateNewsFeed(global, { openedFromFeedChatId: undefined, visit: undefined }, tabId);
});

addActionHandler('invalidateNewsFeedAdded', (global): ActionReturnType => {
  Object.values(global.byTabId).forEach(({ id: tabId }) => {
    const { isLoaded, isLoading, isRefreshing } = selectTabState(global, tabId).newsFeed.added;
    if (!isLoaded && !isLoading) return;

    // A first page or refresh in flight may predate the change, while posts being read refresh once shown again
    const isReplacing = isLoading && (!isLoaded || isRefreshing);
    global = updateNewsFeedPage(
      global, 'added', isReplacing ? { shouldRefreshAfterLoad: true } : { isOutdated: true }, tabId,
    );
  });

  return global;
});

addActionHandler('setNewsFeedSearchQuery', (global, actions, payload): ActionReturnType => {
  const { query, tabId = getCurrentTabId() } = payload;

  global = resetNewsFeedPage(global, 'search', tabId);

  return updateNewsFeedPage(global, 'search', { query, isLoading: undefined }, tabId);
});
