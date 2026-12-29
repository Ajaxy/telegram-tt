import type { ApiChatTopicsState, ApiTopic, ApiTopicWithState } from '../../api/types';
import type { TopicsInfo } from '../../types';
import type { GlobalState } from '../types';

import { GENERAL_TOPIC_ID } from '../../config';
import { isUserId } from '../../util/entities/ids';
import { omit, pick, unique } from '../../util/iteratees';
import {
  selectChat, selectTopic, selectTopics,
  selectTopicsInfo,
} from '../selectors';
import {
  updateThreadInfo,
  updateThreadLocalState,
  updateThreadReadState,
} from './threads';

const SAFE_MIN_PROPERTIES: (keyof ApiTopic)[] = [
  'id',
  'title',
  'iconColor',
  'iconEmojiId',
  'date',
  'fromId',
  'isOwner',
  'isClosed',
  'isHidden',
];

export function updateTopicsInfo<T extends GlobalState>(
  global: T, chatId: string, update: Partial<TopicsInfo>,
) {
  const info = global.chats.topicsInfoById[chatId] || { topicsById: {} };

  global = {
    ...global,
    chats: {
      ...global.chats,
      topicsInfoById: {
        ...global.chats.topicsInfoById,
        [chatId]: {
          ...info,
          ...update,
        },
      },
    },
  };

  return global;
}

export function updateListedTopicIds<T extends GlobalState>(
  global: T, chatId: string, topicIds: number[],
): T {
  const listedIds = selectTopicsInfo(global, chatId)?.listedTopicIds || [];
  return updateTopicsInfo(global, chatId, {
    listedTopicIds: unique([
      ...listedIds,
      ...topicIds,
    ]),
  });
}

export function updateTopic<T extends GlobalState>(
  global: T, chatId: string, topicId: number, update: Partial<ApiTopic>,
): T {
  const chat = selectChat(global, chatId);

  if (!chat) return global;

  const topic = selectTopic(global, chatId, topicId);
  const oldTopics = selectTopics(global, chatId);

  const safeUpdate = update.isMin ? pick(update, SAFE_MIN_PROPERTIES) : update;

  const updatedTopic = {
    ...topic,
    ...safeUpdate,
    notifySettings: safeUpdate.notifySettings || topic?.notifySettings || update.notifySettings,
  } as ApiTopic;

  if (!updatedTopic.id || !updatedTopic.notifySettings) return global;

  global = updateTopicsInfo(global, chatId, {
    topicsById: {
      ...oldTopics,
      [topicId]: updatedTopic,
    },
  });

  global = updateThreadLocalState(global, chatId, updatedTopic.id, {
    firstMessageId: updatedTopic.id,
  });

  return global;
}

export function updateTopicWithState<T extends GlobalState>(
  global: T, chatId: string, topicWithState: ApiTopicWithState,
): T {
  const topicId = topicWithState.topic.id;

  global = updateTopic(global, chatId, topicId, topicWithState.topic);
  if (!topicWithState.topic.isMin) {
    global = updateThreadInfo(global, {
      isCommentsInfo: false,
      chatId,
      threadId: topicId,
      lastMessageId: topicWithState.lastMessageId,
    });
  }
  if (topicWithState.readState) {
    global = updateThreadReadState(global, chatId, topicId, topicWithState.readState);
  }

  return global;
}

export function deleteBotTopicsByMessageIds<T extends GlobalState>(global: T, ids: number[]) {
  // A private bot topic's root ID can outlive its message in the common box
  Object.keys(global.chats.topicsInfoById).forEach((chatId) => {
    if (!isUserId(chatId) || !selectChat(global, chatId)?.isBotForum) return;

    ids.forEach((id) => {
      if (id > GENERAL_TOPIC_ID && selectTopic(global, chatId, id)) {
        global = deleteTopic(global, chatId, id);
      }
    });
  });

  return global;
}

export function deleteTopic<T extends GlobalState>(
  global: T, chatId: string, topicId: number,
) {
  const topicsInfo = selectTopicsInfo(global, chatId);
  if (!topicsInfo) return global;

  global = updateTopicsInfo(global, chatId, {
    topicsById: omit(topicsInfo.topicsById, [topicId]),
    listedTopicIds: topicsInfo.listedTopicIds?.filter((id) => id !== topicId),
  });

  return global;
}

export function updateChatTopicsState<T extends GlobalState>(
  global: T, { chatId, topics, deletedTopicIds }: ApiChatTopicsState,
): T {
  topics.forEach((topicWithState) => {
    global = updateTopicWithState(global, chatId, topicWithState);
  });
  deletedTopicIds.forEach((topicId) => {
    global = deleteTopic(global, chatId, topicId);
  });

  return global;
}

export function replacePinnedTopicIds<T extends GlobalState>(
  global: T, chatId: string, pinnedTopicIds: number[],
) {
  return updateTopicsInfo(global, chatId, {
    orderedPinnedTopicIds: pinnedTopicIds,
  });
}
