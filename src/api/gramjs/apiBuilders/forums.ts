import { Api as GramJs } from '../../../lib/gramjs';

import type { ApiChatTopicsState, ApiTopic, ApiTopicWithState } from '../../types';

import { GENERAL_TOPIC_ID } from '../../../config';
import { omitUndefined } from '../../../util/iteratees';
import { buildThreadReadState } from './chats';
import { buildApiPeerNotifySettings, getApiChatIdFromMtpPeer } from './peers';

function buildApiTopic(forumTopic: GramJs.TypeForumTopic): ApiTopic | undefined {
  if (forumTopic instanceof GramJs.ForumTopicDeleted) {
    return undefined;
  }

  const {
    id,
    my,
    closed,
    pinned,
    hidden,
    short,
    date,
    title,
    iconColor,
    iconEmojiId,
    fromId,
    notifySettings,
    titleMissing,
  } = forumTopic;

  return {
    id,
    isClosed: closed,
    isPinned: pinned,
    isHidden: hidden,
    isOwner: my,
    isMin: short,
    date,
    title,
    iconColor,
    iconEmojiId: iconEmojiId?.toString(),
    fromId: getApiChatIdFromMtpPeer(fromId),
    notifySettings: buildApiPeerNotifySettings(notifySettings),
    isTitleMissing: titleMissing,
  };
}

export function buildApiTopicEdit({
  title, iconEmojiId, closed, hidden,
}: GramJs.UpdateEditForumTopic): Partial<ApiTopic> {
  const topicEdit = omitUndefined<Partial<ApiTopic>>({ title, isClosed: closed, isHidden: hidden });

  // Only changed fields are set, and a zero icon id means that the icon is removed
  if (iconEmojiId !== undefined) {
    topicEdit.iconEmojiId = iconEmojiId ? iconEmojiId.toString() : undefined;
  }

  return topicEdit;
}

export function buildApiTopicWithState(forumTopic: GramJs.TypeForumTopic): ApiTopicWithState | undefined {
  if (forumTopic instanceof GramJs.ForumTopicDeleted) {
    return undefined;
  }

  const topic = buildApiTopic(forumTopic);
  if (!topic) return undefined;
  const isMin = topic.isMin;

  return {
    topic,
    readState: !isMin ? buildThreadReadState(forumTopic) : undefined,
    lastMessageId: !isMin ? forumTopic.topMessage : undefined,
  };
}

// Topics from dialogs and difference responses may belong to different chats
export function buildApiChatTopicsStates(
  forumTopics: GramJs.TypeForumTopic[], messages: GramJs.TypeMessage[],
): ApiChatTopicsState[] {
  const stateByChatId: Record<string, ApiChatTopicsState> = {};
  const getState = (chatId: string) => {
    stateByChatId[chatId] ??= { chatId, topics: [], deletedTopicIds: [] };
    return stateByChatId[chatId];
  };

  forumTopics.forEach((forumTopic) => {
    if (forumTopic instanceof GramJs.ForumTopic) {
      const topicWithState = buildApiTopicWithState(forumTopic);
      if (topicWithState) getState(getApiChatIdFromMtpPeer(forumTopic.peer)).topics.push(topicWithState);
      return;
    }

    // Deleted topic has no peer, attribute it by messages in the response like other clients do
    const chatId = getSingleChatIdReferringToTopic(messages, forumTopic.id);
    if (chatId) getState(chatId).deletedTopicIds.push(forumTopic.id);
  });

  return Object.values(stateByChatId);
}

function getSingleChatIdReferringToTopic(messages: GramJs.TypeMessage[], topicId: number) {
  let chatId: string | undefined;

  for (const message of messages) {
    if (message instanceof GramJs.MessageEmpty || getMtpMessageTopicId(message) !== topicId) continue;

    const messageChatId = getApiChatIdFromMtpPeer(message.peerId);
    if (chatId && chatId !== messageChatId) return undefined;
    chatId = messageChatId;
  }

  return chatId;
}

function getMtpMessageTopicId(message: GramJs.Message | GramJs.MessageService) {
  if (message instanceof GramJs.MessageService && message.action instanceof GramJs.MessageActionTopicCreate) {
    return message.id;
  }

  const { replyTo } = message;
  if (!(replyTo instanceof GramJs.MessageReplyHeader) || !replyTo.forumTopic) return GENERAL_TOPIC_ID;

  return replyTo.replyToTopId || replyTo.replyToMsgId || GENERAL_TOPIC_ID;
}
