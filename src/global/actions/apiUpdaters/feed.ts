import type { SearchResultKey } from '../../../util/keys/searchResultKey';
import type { ActionReturnType } from '../../types';

import { isLocalMessageId } from '../../../util/keys/messageKey';
import {
  getIsNewsFeedAddedChannel, isChatChannel, isFeedPositionGreater, mergeNewsFeedMessages,
} from '../../helpers';
import { addActionHandler } from '../../index';
import { removeNewsFeedPosts, updateNewsFeedPage } from '../../reducers';
import { selectChat, selectNewsFeedMessage, selectNewsFeedPage } from '../../selectors';

addActionHandler('apiUpdate', (global, actions, update): ActionReturnType => {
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

  const getMessage = (key: SearchResultKey) => selectNewsFeedMessage(global, key);

  Object.values(global.byTabId).forEach(({ id: tabId }) => {
    const page = selectNewsFeedPage(global, 'added', tabId);
    if (!page.isLoaded || page.isRefreshing) return;

    const { items, groupKeysByKey } = mergeNewsFeedMessages(page, [message], getMessage, true);
    global = updateNewsFeedPage(global, 'added', { items, groupKeysByKey }, tabId);
  });

  return global;
});
