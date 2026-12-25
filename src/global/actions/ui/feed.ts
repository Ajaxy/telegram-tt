import type { ActionReturnType } from '../../types';
import { MAIN_THREAD_ID } from '../../../api/types';
import { NewChatMembersProgress, SettingsScreens } from '../../../types';

import { TMP_CHAT_ID } from '../../../config';
import { getCurrentTabId } from '../../../util/establishMultitabRole';
import { buildSearchResultKey } from '../../../util/keys/searchResultKey';
import { addActionHandler, getGlobal, setGlobal } from '../../index';
import { resetNewsFeedPage, updateNewsFeed, updateNewsFeedPage } from '../../reducers';
import { updateTabState } from '../../reducers/tabs';
import {
  selectCanAnimateInterface, selectCanOpenMessageList, selectCurrentMessageList, selectIsNewsFeedAvailable,
  selectNewsFeedRecommendation, selectTabState,
} from '../../selectors';

import { getIsMobile, getIsTablet } from '../../../hooks/useAppLayout';

addActionHandler('openNewsFeedPost', (global, actions, payload): ActionReturnType => {
  const {
    page, chatId, messageId, groupMessageIds, tabId = getCurrentTabId(),
  } = payload;
  const recommendation = selectNewsFeedRecommendation(global, page, buildSearchResultKey(chatId, messageId), tabId);

  actions.reportNewsFeedEvent({
    page, chatId, messageId, action: 'open_post', tabId,
  });

  global = updateNewsFeed(global, {
    isChatFromFeedPending: true,
    visit: recommendation ? {
      chatId, messageIds: groupMessageIds || [messageId], recommendation,
    } : undefined,
  }, tabId);
  setGlobal(global);

  actions.focusMessage({
    chatId, messageId, shouldReplaceHistory: true, tabId,
  });
});

addActionHandler('openNewsFeed', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  if (
    !selectIsNewsFeedAvailable(global)
    || !selectCanOpenMessageList(global, undefined, MAIN_THREAD_ID, undefined, tabId)
  ) {
    return undefined;
  }

  if (selectCurrentMessageList(global, tabId)) {
    // Panels of the right column look up the current chat, so they close before the history does
    actions.closeManagement({ tabId });
    actions.closePollResults({ tabId });
    actions.closeCreateTopicPanel({ tabId });
    actions.closeEditTopicPanel({ tabId });
    actions.setNewChatMembersDialogState({ newChatMembersProgress: NewChatMembersProgress.Closed, tabId });
    actions.openChat({ id: undefined, shouldReplaceHistory: true, tabId });
    global = getGlobal();
  }

  global = updateNewsFeed(global, { isOpen: true }, tabId);
  if (getIsMobile() || getIsTablet()) {
    global = updateTabState(global, { isLeftColumnShown: false }, tabId);
  }

  return global;
});

addActionHandler('closeNewsFeed', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  if (!selectTabState(global, tabId).newsFeed.isOpen) return undefined;

  global = updateNewsFeed(global, {
    isOpen: false, translationOffer: undefined, isChatAppearing: undefined, isChatFromFeedPending: undefined,
  }, tabId);
  if (getIsMobile() || getIsTablet()) {
    global = updateTabState(global, {
      isLeftColumnShown: !selectTabState(global, tabId).messageLists.length,
    }, tabId);
  }

  return global;
});

addActionHandler('openNewsFeedSettings', (global, actions, payload): ActionReturnType => {
  const { screen, tabId = getCurrentTabId() } = payload || {};

  actions.openSettingsScreen({ screen: SettingsScreens.News, tabId });

  global = getGlobal();
  if (screen) {
    global = updateNewsFeed(global, { settingsScreen: screen }, tabId);
  }
  if (getIsTablet()) {
    global = updateTabState(global, { isLeftColumnShown: true }, tabId);
  }

  return global;
});

addActionHandler('setNewsFeedTranslationOffer', (global, actions, payload): ActionReturnType => {
  const { languages, tabId = getCurrentTabId() } = payload;

  return updateNewsFeed(global, { translationOffer: languages }, tabId);
});

addActionHandler('resetNewsFeedSettingsScreen', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  if (!selectTabState(global, tabId).newsFeed.settingsScreen) return undefined;

  return updateNewsFeed(global, { settingsScreen: undefined }, tabId);
});

addActionHandler('setNewsFeedChatPending', (global, actions, payload): ActionReturnType => {
  const { isPending, tabId = getCurrentTabId() } = payload;
  if (Boolean(selectTabState(global, tabId).newsFeed.isChatFromFeedPending) === isPending) return undefined;

  return updateNewsFeed(global, { isChatFromFeedPending: isPending || undefined }, tabId);
});

addActionHandler('finishNewsFeedChatAppearance', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  if (!selectTabState(global, tabId).newsFeed.isChatAppearing) return undefined;

  return updateNewsFeed(global, { isChatAppearing: undefined }, tabId);
});

// The handler runs after the one in `ui/chats.ts`, so the history it sees is the new one
addActionHandler('processOpenChatOrThread', (global, actions, payload): ActionReturnType => {
  const { shouldReplaceHistory, tabId = getCurrentTabId() } = payload;
  const { messageLists, newsFeed } = selectTabState(global, tabId);
  const { openedFromFeedChatId, isChatFromFeedPending } = newsFeed;
  const firstChatId = messageLists[0]?.chatId;

  if (firstChatId && firstChatId === openedFromFeedChatId) {
    return isChatFromFeedPending ? updateNewsFeed(global, { isChatFromFeedPending: undefined }, tabId) : undefined;
  }

  // A chat opened by a link shows the temporary chat first, so the mark passes on to the chat replacing it,
  // unless the reader opened another chat meanwhile: a chat list click replaces the history, a link does not
  const isReplacingTemporaryChat = openedFromFeedChatId === TMP_CHAT_ID && !shouldReplaceHistory;
  const isFromFeed = Boolean(firstChatId) && (isChatFromFeedPending || isReplacingTemporaryChat);
  const canSlideOverFeed = isFromFeed && newsFeed.isOpen && messageLists.length === 1;

  // Only a chat opened from the feed leads back to it
  if (firstChatId && !isFromFeed && newsFeed.isOpen) {
    global = updateNewsFeed(global, { isOpen: false, translationOffer: undefined }, tabId);
  }

  return updateNewsFeed(global, {
    openedFromFeedChatId: isFromFeed ? firstChatId : undefined,
    isChatFromFeedPending: undefined,
    visit: isFromFeed ? newsFeed.visit : undefined,
    isChatAppearing: (canSlideOverFeed && selectCanAnimateInterface(global)) || undefined,
  }, tabId);
});

// A failed link leaves through here, not through `processOpenChatOrThread`, so the mark leaves with it
addActionHandler('openPreviousChat', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  const { messageLists, newsFeed } = selectTabState(global, tabId);
  if (messageLists.length || !newsFeed.openedFromFeedChatId) return undefined;

  return updateNewsFeed(global, {
    openedFromFeedChatId: undefined, isChatFromFeedPending: undefined, visit: undefined, isChatAppearing: undefined,
  }, tabId);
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
