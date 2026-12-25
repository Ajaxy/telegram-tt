import { Api as GramJs } from '../../../lib/gramjs';

import type {
  ApiChat, ApiChatTopicsState, ApiMessagePoll, ApiThreadInfo, ApiUser,
  ApiWebPage,
} from '../../types';

import { buildCollectionByKey } from '../../../util/iteratees';
import { buildApiChatFromPreview } from '../apiBuilders/chats';
import { buildApiChatTopicsStates } from '../apiBuilders/forums';
import { buildMessagePollFromMedia, buildWebPagesFromMedia } from '../apiBuilders/messageContent';
import { buildApiThreadInfoFromMessage } from '../apiBuilders/messages';
import { buildApiUser } from '../apiBuilders/users';
import { addChatToLocalDb, addMessageToLocalDb, addUserToLocalDb } from '../helpers/localDb';
import { sendImmediateApiUpdate } from './apiUpdateEmitter';

const TYPE_USER = new Set(['User', 'UserEmpty']);
const TYPE_CHAT = new Set([
  'ChatEmpty', 'Chat', 'ChatForbidden', 'Channel', 'ChannelForbidden', 'Community', 'CommunityForbidden',
]);
const TYPE_MESSAGE = new Set(['Message', 'MessageEmpty', 'MessageService']);
const TYPE_TOPIC = new Set(['ForumTopic', 'ForumTopicDeleted']);

export function processAndUpdateEntities(response?: GramJs.AnyRequest['__response']) {
  if (!response || typeof response !== 'object') return;
  if (!('users' in response || 'chats' in response || 'messages' in response)) return;

  let userById: Record<string, ApiUser> | undefined;
  let chatById: Record<string, ApiChat> | undefined;
  const threadInfos: ApiThreadInfo[] | undefined = [];
  const polls: ApiMessagePoll[] | undefined = [];
  const webPages: ApiWebPage[] | undefined = [];
  let topics: ApiChatTopicsState[] | undefined;

  if ('users' in response && Array.isArray(response.users) && TYPE_USER.has(response.users[0]?.className)) {
    const users = response.users.map((user: GramJs.TypeUser) => {
      if (user instanceof GramJs.User) {
        addUserToLocalDb(user);
      }
      return buildApiUser(user);
    }).filter(Boolean);
    userById = buildCollectionByKey(users, 'id');
  }

  if ('chats' in response && Array.isArray(response.chats) && TYPE_CHAT.has(response.chats[0]?.className)) {
    const chats = response.chats.map((chat: GramJs.TypeChat) => {
      if (chat instanceof GramJs.Chat || chat instanceof GramJs.Channel || chat instanceof GramJs.Community) {
        addChatToLocalDb(chat);
      }
      return buildApiChatFromPreview(chat);
    }).filter(Boolean);
    chatById = buildCollectionByKey(chats, 'id');
  }

  const messages = getResponseMessages(response);
  if (messages) {
    messages.forEach((message) => {
      addMessageToLocalDb(message);

      const threadInfo = buildApiThreadInfoFromMessage(message);
      if (threadInfo) {
        threadInfos.push(threadInfo);
      }

      if ('media' in message && message.media) {
        const poll = buildMessagePollFromMedia(message.media);
        if (poll) {
          polls.push(poll);
        }

        const mediaWebPages = buildWebPagesFromMedia(message.media);
        if (mediaWebPages) {
          webPages.push(...mediaWebPages);
        }
      }
    });
  }

  // Callers store requested topics themselves, as they know what changed during the request
  if (!(response instanceof GramJs.messages.ForumTopics)
    && 'topics' in response && Array.isArray(response.topics) && TYPE_TOPIC.has(response.topics[0]?.className)) {
    const topicMessages: GramJs.TypeMessage[] = response instanceof GramJs.updates.Difference
      || response instanceof GramJs.updates.DifferenceSlice || response instanceof GramJs.updates.ChannelDifference
      ? response.newMessages
      : 'messages' in response && Array.isArray(response.messages) ? response.messages : [];
    topics = buildApiChatTopicsStates(response.topics, topicMessages);
  }

  if (!userById && !chatById && !threadInfos?.length && !polls?.length && !webPages?.length && !topics?.length) {
    return;
  }

  sendImmediateApiUpdate({
    '@type': 'updateEntities',
    users: userById,
    chats: chatById,
    threadInfos: threadInfos?.length ? threadInfos : undefined,
    polls: polls?.length ? polls : undefined,
    webPages: webPages?.length ? webPages : undefined,
    topics: topics?.length ? topics : undefined,
  });
}

function getResponseMessages(response: object): GramJs.TypeMessage[] | undefined {
  if (response instanceof GramJs.feed.ForYouFeed) {
    return response.items.flatMap((item) => {
      if (item instanceof GramJs.FeedItemMessage) return item.message;
      if (item instanceof GramJs.FeedItemMessageGroup) return item.messages;
      return [];
    });
  }

  if ('messages' in response && Array.isArray(response.messages) && TYPE_MESSAGE.has(response.messages[0]?.className)) {
    return response.messages;
  }

  return undefined;
}

export function processMessageAndUpdateThreadInfo(message: GramJs.TypeMessage) {
  addMessageToLocalDb(message);
  const threadInfo = buildApiThreadInfoFromMessage(message);
  if (!threadInfo) return;
  sendImmediateApiUpdate({
    '@type': 'updateThreadInfo',
    threadInfo,
  });
}
