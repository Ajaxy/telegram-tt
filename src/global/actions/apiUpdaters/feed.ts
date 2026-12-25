import type { SearchResultKey } from '../../../util/keys/searchResultKey';
import type { ActionReturnType } from '../../types';

import { getChatFolderIds } from '../../../util/folderManager';
import { isLocalMessageId } from '../../../util/keys/messageKey';
import {
  areFeedSourcesEqual, getIsNewsFeedAddedChannel, isChatArchived, isChatChannel, isFeedPositionGreater,
  mergeNewsFeedMessages,
} from '../../helpers';
import { addActionHandler, setGlobal } from '../../index';
import { removeNewsFeedPosts, updateNewsFeedPage } from '../../reducers';
import { selectChat, selectNewsFeedMessage, selectNewsFeedPage } from '../../selectors';
import { applyFeedSettingsUpdate } from '../api/feed';

addActionHandler('apiUpdate', (global, actions, update): ActionReturnType => {
  // Translation settings apply to the posts already shown, while the tab is not switched
  if (update['@type'] === 'updateNewsFeedSettings') {
    const current = global.newsFeed?.settings;
    global = applyFeedSettingsUpdate(global, update.settings);
    setGlobal(global);

    // Sources changed elsewhere make the loaded Added posts and their offsets outdated, so it is reloaded at once
    if (current && !areFeedSourcesEqual(current, update.settings)) {
      Object.values(global.byTabId).forEach(({ id: tabId }) => {
        const { isLoaded, isLoading } = selectNewsFeedPage(global, 'added', tabId);
        if (isLoaded || isLoading) actions.loadNewsFeed({ page: 'added', isRefresh: true, tabId });
      });
    }
    return undefined;
  }

  if (update['@type'] === 'updateReadFeed') {
    if (update.filterId !== 0) return undefined;

    Object.values(global.byTabId).forEach(({ id: tabId }) => {
      const { readMaxPosition } = selectNewsFeedPage(global, 'added', tabId);
      if (!isFeedPositionGreater(update.maxPosition, readMaxPosition)) return;

      global = updateNewsFeedPage(global, 'added', { readMaxPosition: update.maxPosition }, tabId);
    });

    return global;
  }

  // `updateChannel` comes as a leave for any change to a channel that is not joined
  if (update['@type'] === 'updateChatLeave') {
    const chat = selectChat(global, update.id);
    if (!chat || !isChatChannel(chat) || getIsNewsFeedAddedChannel(chat)) return undefined;

    return removeNewsFeedPosts(global, ['added'], (chatId) => chatId === chat.id);
  }

  if (update['@type'] !== 'newMessage') return undefined;

  const { chatId, message } = update;
  const chat = selectChat(global, chatId);
  if (
    !getIsNewsFeedAddedChannel(chat) || message.content.action || isLocalMessageId(message.id)
  ) {
    return undefined;
  }

  // Joined channels are in Added only when they match the chosen sources, unlike ones added to News
  const settings = global.newsFeed?.settings;
  if (!chat!.isInNews && settings) {
    if (settings.shouldExcludeArchive && isChatArchived(chat!)) return undefined;

    const folderIds = getChatFolderIds(chat!.id);
    if (settings.filterIds.length && !settings.filterIds.some((id) => folderIds?.includes(id))) return undefined;
  }

  const getMessage = (key: SearchResultKey) => selectNewsFeedMessage(global, key);

  Object.values(global.byTabId).forEach(({ id: tabId }) => {
    const page = selectNewsFeedPage(global, 'added', tabId);
    if (!page.isLoaded || page.isRefreshing) return;

    const { items, groupKeysByKey } = mergeNewsFeedMessages(page, [message], getMessage, true);
    global = updateNewsFeedPage(global, 'added', { items, groupKeysByKey }, tabId);
  });

  return global;
});
