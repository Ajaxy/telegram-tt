import { addCallback } from '../../../lib/teact/teactn';

import type { ThreadId } from '../../../types';
import type { RequiredGlobalActions } from '../../index';
import type { ActionReturnType, GlobalState } from '../../types';
import { MAIN_THREAD_ID } from '../../../api/types';

import { DEBUG, MESSAGE_LIST_SLICE, SERVICE_NOTIFICATIONS_USER_ID } from '../../../config';
import { getCurrentTabId } from '../../../util/establishMultitabRole';
import { init as initFolderManager } from '../../../util/folderManager';
import {
  buildCollectionByKey, mapValues, omitUndefined, pick, pickTruthy, unique,
} from '../../../util/iteratees';
import { isLocalMessageId } from '../../../util/keys/messageKey';
import { finishWebLogin } from '../../../util/webLogin';
import { callApi, reconnectApi } from '../../../api/gramjs';
import { buildChatThreadKey, getIsSavedDialog, getNewsFeedMessageKeys } from '../../helpers';
import {
  addActionHandler, getActions, getGlobal, setGlobal,
} from '../../index';
import {
  addChatMessagesById,
  batchMessageStoreUpdates,
  replaceChatMessages,
  safeReplaceViewportIds,
  updateChats,
  updateListedIds,
  updateUsers,
} from '../../reducers';
import { updateTabState } from '../../reducers/tabs';
import {
  replaceThreadLocalStateParam,
  updateTabThread,
  updateThreadInfo,
  updateThreadLocalState,
  updateThreadReadState,
} from '../../reducers/threads';
import {
  selectChat,
  selectChatMessages,
  selectCurrentMessageList,
  selectListedIds,
  selectNewsFeedMessage,
  selectTabState,
  selectTopic,
  selectTopics,
  selectViewportIds,
} from '../../selectors';
import { selectPlaybackMessage } from '../../selectors/audioPlayer';
import {
  selectThreadInfo,
  selectThreadReadState,
} from '../../selectors/threads';

const SYNC_RECOVERY_TIMEOUT_MS = 30000; // 30 sec

let syncRecoveryTimeout: number | undefined;
let globalBeforeSync: GlobalState | undefined;

addActionHandler('sync', (global, actions): ActionReturnType => {
  if (DEBUG) {
    // eslint-disable-next-line no-console
    console.log('>>> START SYNC');
  }

  if (syncRecoveryTimeout) {
    clearTimeout(syncRecoveryTimeout);
  }

  global = getGlobal();
  // A restarted sync also covers the gap of the one it replaces
  if (!global.isSyncing) globalBeforeSync = global;
  // Lists of a running session must not shrink while their pages load
  const shouldKeepList = global.isSynced;

  global = { ...global, isSyncing: true };
  setGlobal(global);

  const statusTimeout = window.setTimeout(() => {
    global = getGlobal();
    if (syncRecoveryTimeout !== statusTimeout) return;

    syncRecoveryTimeout = undefined;
    if (!global.isSyncing || global.passcode.isScreenLocked) return;

    global = { ...global, isSyncing: false };
    setGlobal(global);
    void reconnectApi();
  }, SYNC_RECOVERY_TIMEOUT_MS);
  syncRecoveryTimeout = statusTimeout;

  const {
    loadAllChats, preloadTopChatMessages, loadCommunities,
  } = actions;

  initFolderManager();

  const getIsCurrent = () => syncRecoveryTimeout === statusTimeout;

  loadAllChats({
    listType: 'active',
    shouldReload: true,
    shouldKeepList,
    whenFirstBatchDone: async () => {
      if (!getIsCurrent()) return;

      await loadAndReplaceMessages(globalBeforeSync || global, actions, getIsCurrent);
      if (!getIsCurrent()) return;

      clearTimeout(statusTimeout);
      syncRecoveryTimeout = undefined;
      globalBeforeSync = undefined;

      loadCommunities();

      global = getGlobal();
      global = {
        ...global,
        isSyncing: false,
        isSynced: true,
        isFetchingDifference: false,
      };
      setGlobal(global);
      if (global.currentUserId) finishWebLogin(global.currentUserId);

      if (DEBUG) {
        // eslint-disable-next-line no-console
        console.log('>>> FINISH SYNC');
      }

      loadAllChats({ listType: 'archived', shouldReload: true, shouldKeepList });
      if (getIsSavedListRequested(global)) loadAllChats({ listType: 'saved', shouldReload: true, shouldKeepList });
      preloadTopChatMessages();
    },
  });
});

addActionHandler('syncChat', (global, actions, payload): ActionReturnType => {
  const { chatId } = payload;

  // The first sync resets all messages, but the open ones may be already loaded
  if (!global.isSynced) {
    const isOpen = Object.values(global.byTabId)
      .some(({ id: tabId }) => selectCurrentMessageList(global, tabId)?.chatId === chatId);
    if (isOpen) actions.sync();
    return;
  }

  void loadAndReplaceMessages(global, actions, () => true, chatId).then(() => {
    global = getGlobal();
    // A topic request sent before the recovery may miss the skipped updates
    if (selectChat(global, chatId)?.isForum) actions.loadTopics({ chatId, force: true });
  });
});

// `Main` starts the first load, as it depends on the current user
function getIsSavedListRequested<T extends GlobalState>(global: T) {
  const { isFullyLoaded, loadingParameters } = global.chats;
  return isFullyLoaded.saved !== undefined || Boolean(loadingParameters.saved.nextOffsetId);
}

async function loadAndReplaceMessages<T extends GlobalState>(
  staleGlobal: T, actions: RequiredGlobalActions, getIsCurrent: () => boolean, onlyChatId?: string,
) {
  let areMessagesLoaded = false;

  let global = getGlobal();

  const globalBeforeLoad = global;
  // After the first sync, unsent messages and the ones open outside message lists cannot be loaded again
  const shouldKeepMessages = Boolean(global.isSynced);
  const refreshedListKeys = new Set<string>();

  let wasReset = false;
  const preservedTabThreadsByTabId = preserveCurrentTabThreads(global);

  const currentTabId = getCurrentTabId();
  const tabs = Object.values(global.byTabId)
    .sort(({ id: leftId }, { id: rightId }) => {
      if (leftId === currentTabId) return -1;
      if (rightId === currentTabId) return 1;
      return 0;
    });

  for (const { id: tabId } of tabs) {
    global = getGlobal();
    const { chatId: currentChatId, threadId: currentThreadId } = selectCurrentMessageList(global, tabId) || {};
    if (onlyChatId && currentChatId !== onlyChatId) continue;

    const activeThreadId = currentThreadId || MAIN_THREAD_ID;
    const currentChat = currentChatId ? global.chats.byId[currentChatId] : undefined;
    const currentViewportIds = currentChatId
      ? selectViewportIds(global, currentChatId, activeThreadId, tabId)
      : undefined;
    const isSavedDialog = currentChatId
      ? getIsSavedDialog(currentChatId, activeThreadId, global.currentUserId)
      : false;
    if (currentChatId && currentChat) {
      const discussionChat = resolveDiscussionChat(global, currentChatId, activeThreadId);
      const lastStaleId = shouldKeepMessages
        ? selectListedIds(staleGlobal, currentChatId, activeThreadId)?.findLast((id) => !isLocalMessageId(id))
        : undefined;
      const isAtStaleEnd = Boolean(lastStaleId && currentViewportIds?.includes(lastStaleId));
      const [result, resultDiscussion, refreshedViewportMessages] = await Promise.all([
        loadTopMessages(
          global,
          currentChatId,
          activeThreadId,
          isAtStaleEnd ? lastStaleId : currentViewportIds?.[0],
        ),
        discussionChat
          ? callApi('fetchDiscussionMessage', {
            chat: discussionChat.chat,
            messageId: discussionChat.messageId,
          }) : undefined,
        currentViewportIds?.length && !isSavedDialog
          ? callApi('fetchMessagesById', {
            chat: currentChat,
            messageIds: currentViewportIds,
          }).catch(() => undefined)
          : undefined,
      ]);
      if (!getIsCurrent()) return;

      global = getGlobal();
      const { chatId: newCurrentChatId, threadId: newThreadId } = selectCurrentMessageList(global, tabId) || {};
      const listKey = buildChatThreadKey(currentChatId, activeThreadId);

      // A list that failed to load is better than none
      if (!result && newCurrentChatId === currentChatId && newThreadId === currentThreadId) {
        refreshedListKeys.add(listKey);
      }

      if (result && newCurrentChatId === currentChatId) {
        const currentChatMessages = selectChatMessages(global, currentChatId);
        const localMessages = currentChatId === SERVICE_NOTIFICATIONS_USER_ID
          ? global.serviceNotifications.filter(({ isDeleted }) => !isDeleted).map(({ message }) => message)
          : [];
        const topics = selectTopics(global, currentChatId);
        const topicLastMessages = topics ? Object.values(topics)
          .map(({ id }) => {
            const topicThreadInfo = selectThreadInfo(global, currentChatId, id);
            return topicThreadInfo?.lastMessageId ? currentChatMessages[topicThreadInfo.lastMessageId] : undefined;
          }).filter(Boolean) : [];

        const resultMessageIds = result.messages.map(({ id }) => id);
        // Can be missing when booting from a stripped cache with a chat already open
        const currentChatThreadsById = global.messages.byChatId[currentChatId]?.threadsById;
        const messagesThreads = currentChatThreadsById ? pick(currentChatThreadsById, resultMessageIds) : undefined;

        const isDiscussionStartLoaded = !result.messages.length
          || result.messages.some(({ id }) => id === resultDiscussion?.firstMessageId);
        const threadStartMessages = (isDiscussionStartLoaded && resultDiscussion?.topMessages) || [];
        const refreshedViewportIds = refreshedViewportMessages?.map(({ id }) => id) || [];
        const allMessages = threadStartMessages.concat(result.messages, refreshedViewportMessages || [], localMessages);
        const allMessagesWithTopicLastMessages = allMessages.concat(topicLastMessages);
        const byId = buildCollectionByKey(allMessagesWithTopicLastMessages, 'id');
        // A hole may precede the messages received after the last known one
        const staleThreadInfo = selectThreadInfo(staleGlobal, currentChatId, activeThreadId);
        const lastKnownId = Math.max(lastStaleId || 0, staleThreadInfo?.lastMessageId || 0, ...resultMessageIds);
        const listedIds = unique(refreshedViewportIds.concat(allMessages.map(({ id }) => id)))
          .filter((id) => !shouldKeepMessages || isLocalMessageId(id) || id <= lastKnownId);

        if (!shouldKeepMessages && !wasReset) {
          global = resetMessages(global, preserveThreads(global));

          Object.values(global.byTabId).forEach(({ id: otherTabId }) => {
            global = updateTabState(global, {
              tabThreads: preservedTabThreadsByTabId[otherTabId] || {},
            }, otherTabId);
          });
          wasReset = true;
        }

        global = replaceChatMessages(global, currentChatId, {
          ...selectChatMessages(global, currentChatId),
          ...byId,
        });
        if (resultDiscussion) {
          global = updateThreadInfo(global, resultDiscussion.threadInfo);
          global = updateThreadReadState(global, currentChatId, activeThreadId, resultDiscussion.threadReadState);
          global = replaceThreadLocalStateParam(
            global, currentChatId, activeThreadId, 'firstMessageId', resultDiscussion.firstMessageId,
          );
          global = addChatMessagesById(global, currentChatId, buildCollectionByKey(resultDiscussion.topMessages, 'id'));
        }
        if (shouldKeepMessages && !refreshedListKeys.has(listKey)) {
          const isNewestLoaded = result.messages.length <= MESSAGE_LIST_SLICE;
          // Unsent messages and the ones received during the request are missing in its result
          const keptIds = selectListedIds(global, currentChatId, activeThreadId)
            ?.filter((id) => isLocalMessageId(id) || (isNewestLoaded && id > lastKnownId));
          global = updateThreadLocalState(global, currentChatId, activeThreadId, {
            listedIds: keptIds,
            outlyingLists: undefined,
          });
          refreshedListKeys.add(listKey);
        }
        global = updateListedIds(global, currentChatId, activeThreadId, listedIds);

        if (messagesThreads) {
          Object.values(messagesThreads).forEach((thread) => {
            if (!thread?.threadInfo) return;
            global = updateThreadInfo(global, thread.threadInfo);
          });
        }

        Object.values(global.byTabId).forEach(({ id: otherTabId }) => {
          const { chatId: otherChatId, threadId: otherThreadId } = selectCurrentMessageList(global, otherTabId) || {};
          if (otherChatId === currentChatId && otherThreadId === activeThreadId) {
            const refreshedIds = selectListedIds(global, currentChatId, activeThreadId) || [];
            const viewportIds = selectViewportIds(global, currentChatId, activeThreadId, otherTabId) || [];
            const firstIndex = refreshedIds.findIndex((id) => viewportIds.includes(id));
            // Missed messages are shown after the last known one
            const lastIndex = lastStaleId && viewportIds.includes(lastStaleId)
              ? refreshedIds.length - 1
              : refreshedIds.findLastIndex((id) => viewportIds.includes(id));

            global = safeReplaceViewportIds(
              global,
              currentChatId,
              activeThreadId,
              firstIndex !== -1 ? refreshedIds.slice(firstIndex, lastIndex + 1) : listedIds,
              otherTabId,
            );
          }
        });
        global = updateChats(global, buildCollectionByKey(result.chats, 'id'));
        global = updateUsers(global, buildCollectionByKey(result.users, 'id'));

        areMessagesLoaded = true;
      }
    }

    setGlobal(global);

    if (currentChat?.isForum) {
      actions.loadTopics({ chatId: currentChatId!, force: true });
      if (currentThreadId && currentThreadId !== MAIN_THREAD_ID) {
        actions.loadTopicById({
          chatId: currentChatId!, topicId: Number(currentThreadId), shouldCloseChatOnError: true,
        });
      }
    }
  }

  global = getGlobal();

  if (shouldKeepMessages) {
    global = resetMessageLists(global, globalBeforeLoad, refreshedListKeys, onlyChatId);
  } else if (!areMessagesLoaded) {
    global = resetMessages(global, preserveThreads(global));

    Object.values(global.byTabId).forEach(({ id: otherTabId }) => {
      global = updateTabState(global, {
        tabThreads: preservedTabThreadsByTabId[otherTabId] || {},
      }, otherTabId);
    });
  }

  setGlobal(global);

  Object.values(global.byTabId).forEach(({ id: tabId }) => {
    const { activeItem } = selectTabState(global, tabId).audioPlayer;
    if (activeItem?.type === 'message' && !selectPlaybackMessage(global, activeItem)) {
      actions.closeAudioPlayer({ tabId });
    }
  });
}

function resetMessages<T extends GlobalState>(
  global: T,
  preservedByChatId: GlobalState['messages']['byChatId'] = {},
) {
  global = {
    ...global,
    messages: {
      ...global.messages,
      byChatId: preservedByChatId,
      // The fetched album items are gone with the messages
      requestedAlbumKeys: undefined,
    },
  };

  return resetTopics(global);
}

// Only drops the lists, so they load again when opened
function resetMessageLists<T extends GlobalState>(
  global: T, globalBeforeLoad: T, refreshedListKeys: Set<string>, onlyChatId?: string,
) {
  const { byChatId } = globalBeforeLoad.messages;

  global = batchMessageStoreUpdates(global, (g) => {
    Object.entries(onlyChatId ? pickTruthy(byChatId, [onlyChatId]) : byChatId).forEach(([chatId, { threadsById }]) => {
      Object.entries(threadsById).forEach(([threadId, { localState }]) => {
        if (!localState.listedIds && !localState.outlyingLists) return;
        if (refreshedListKeys.has(buildChatThreadKey(chatId, threadId))) return;
        // Unsent messages are only known from the list
        if (selectListedIds(g, chatId, threadId)?.some(isLocalMessageId)) return;

        g = updateThreadLocalState(g, chatId, threadId, {
          listedIds: undefined, outlyingLists: undefined, lastScrollOffset: undefined,
        });
        Object.values(g.byTabId).forEach(({ id: tabId, tabThreads }) => {
          if (!tabThreads[chatId]?.[threadId]?.viewportIds) return;

          g = updateTabThread(g, chatId, threadId, { viewportIds: undefined, scrollOffset: undefined }, tabId);
        });
      });
    });

    return g;
  });

  return resetTopics(global, onlyChatId);
}

function resetTopics<T extends GlobalState>(global: T, onlyChatId?: string): T {
  return {
    ...global,
    chats: {
      ...global.chats,
      topicsInfoById: mapValues(global.chats.topicsInfoById, (topicsInfo, chatId) => (
        onlyChatId && chatId !== onlyChatId ? topicsInfo : { ...topicsInfo, isCache: true as const }
      )),
    },
  };
}

function preserveCurrentTabThreads<T extends GlobalState>(global: T) {
  return Object.values(global.byTabId).reduce<Record<number, GlobalState['byTabId'][number]['tabThreads']>>(
    (acc, { id: tabId }) => {
      const currentMessageList = selectCurrentMessageList(global, tabId);
      if (!currentMessageList) {
        return acc;
      }

      const { chatId, threadId = MAIN_THREAD_ID } = currentMessageList;
      const currentTabThread = selectTabState(global, tabId).tabThreads[chatId]?.[threadId];

      if (!currentTabThread) {
        return acc;
      }

      acc[tabId] = {
        [chatId]: {
          [threadId]: currentTabThread,
        },
      };

      return acc;
    },
    {},
  );
}

function preserveCurrentThreads<T extends GlobalState>(global: T) {
  return Object.values(global.byTabId).reduce<GlobalState['messages']['byChatId']>((acc, { id: tabId }) => {
    const currentMessageList = selectCurrentMessageList(global, tabId);
    if (!currentMessageList) {
      return acc;
    }

    const { chatId, threadId = MAIN_THREAD_ID } = currentMessageList;
    const messages = global.messages.byChatId[chatId];
    const currentThread = messages?.threadsById[threadId];
    if (!currentThread) {
      return acc;
    }

    const pinnedMessagesById = pickTruthy(
      messages.byId, currentThread.localState?.pinnedIds || [],
    );

    acc[chatId] = {
      byId: {
        ...acc[chatId]?.byId,
        ...pickTruthy(messages.byId, Object.keys(messages.anchoredById).map(Number)),
        ...pinnedMessagesById,
      },
      ephemeralById: messages.ephemeralById,
      anchoredById: messages.anchoredById,
      summaryById: {},
      threadsById: {
        ...acc[chatId]?.threadsById,
        [threadId]: {
          ...currentThread,
          localState: {
            ...currentThread.localState,
            listedIds: undefined,
            outlyingLists: undefined,
          },
        },
      },
    };

    return acc;
  }, {});
}

function preserveThreads<T extends GlobalState>(global: T) {
  const preservedByChatId = preserveCurrentThreads(global);

  Object.entries(global.messages.byChatId).forEach(([chatId, messages]) => {
    Object.entries(messages.threadsById).forEach(([stringThreadId, thread]) => {
      const threadId = Number(stringThreadId);
      if (preservedByChatId[chatId]?.threadsById[threadId]) return;

      const { draft, editingId, editingDraft, handledForceReply } = thread.localState;
      const hasLocalComposerState = Boolean(draft || editingId || editingDraft || handledForceReply);
      // Forum unread counters use the last known topic states until the topics are loaded again
      const isTopic = Boolean(selectTopic(global, chatId, threadId));
      if (threadId !== MAIN_THREAD_ID && !hasLocalComposerState && !isTopic) return;

      preservedByChatId[chatId] = {
        byId: {
          ...preservedByChatId[chatId]?.byId,
          ...pickTruthy(messages.byId, Object.keys(messages.anchoredById).map(Number)),
        },
        ephemeralById: messages.ephemeralById,
        anchoredById: messages.anchoredById,
        summaryById: {},
        threadsById: {
          ...preservedByChatId[chatId]?.threadsById,
          [threadId]: {
            ...thread,
            localState: omitUndefined({
              draft, editingId, editingDraft, handledForceReply,
            }),
          },
        },
      };
    });
  });

  return preserveNewsFeedMessages(global, preservedByChatId);
}

function preserveNewsFeedMessages<T extends GlobalState>(
  global: T, preservedByChatId: GlobalState['messages']['byChatId'],
) {
  // `byId` objects of preserved threads are fresh spreads, so they take news posts in place
  Object.values(global.byTabId).forEach(({ newsFeed }) => {
    getNewsFeedMessageKeys(newsFeed).forEach((key) => {
      const message = selectNewsFeedMessage(global, key);
      if (!message) return;

      preservedByChatId[message.chatId] ??= {
        byId: {}, ephemeralById: {}, anchoredById: {}, summaryById: {}, threadsById: {},
      };
      preservedByChatId[message.chatId].byId[message.id] = message;
    });
  });

  return preservedByChatId;
}

function resolveDiscussionChat<T extends GlobalState>(
  global: T,
  chatId: string,
  threadId: ThreadId,
) {
  if (threadId === MAIN_THREAD_ID) return undefined;

  const chat = selectChat(global, chatId);
  if (!chat || chat.isForum || getIsSavedDialog(chatId, threadId, global.currentUserId)) return undefined;

  const threadInfo = selectThreadInfo(global, chatId, threadId);
  if (threadInfo?.isCommentsInfo === false && threadInfo.fromChannelId) {
    const originChannel = selectChat(global, threadInfo.fromChannelId);
    if (originChannel && threadInfo.fromMessageId) {
      return { chat: originChannel, messageId: threadInfo.fromMessageId };
    }
  }

  return { chat, messageId: Number(threadId) };
}

function loadTopMessages<T extends GlobalState>(
  global: T,
  chatId: string,
  threadId: ThreadId,
  viewportAnchorId?: number,
) {
  const currentUserId = global.currentUserId!;
  const isSavedDialog = getIsSavedDialog(chatId, threadId, currentUserId);
  const realChatId = isSavedDialog ? String(threadId) : chatId;

  const chat = selectChat(global, realChatId);
  if (!chat) return undefined;

  const readState = selectThreadReadState(global, chatId, threadId);
  const shouldRestoreViewport = Boolean(viewportAnchorId && !getIsSavedDialog(chatId, threadId, currentUserId));

  return callApi('fetchMessages', {
    chat,
    threadId,
    offsetId: shouldRestoreViewport ? viewportAnchorId
      : (!isSavedDialog ? readState?.lastReadInboxMessageId : undefined),
    addOffset: shouldRestoreViewport ? -(MESSAGE_LIST_SLICE + 1) : -(Math.round(MESSAGE_LIST_SLICE / 2) + 1),
    limit: shouldRestoreViewport ? (MESSAGE_LIST_SLICE + 1) : MESSAGE_LIST_SLICE,
    isSavedDialog,
  });
}

let previousGlobal: GlobalState | undefined;
// RAF can be unreliable when device goes into sleep mode, so sync logic is handled outside any component
addCallback((global: GlobalState) => {
  const {
    connectionState, auth, isSynced, isSyncing,
  } = global;
  const { isMasterTab } = selectTabState(global);
  if (!isMasterTab || (previousGlobal?.connectionState === connectionState
    && previousGlobal?.auth.state === auth.state)) {
    previousGlobal = global;
    return;
  }

  if (connectionState === 'connectionStateReady' && auth.state === 'authorizationStateReady') {
    const { sync, loadAllChats, loadChatFolders } = getActions();

    if (!isSynced || !global.chatFolders.orderedIds) loadChatFolders();

    if (!isSynced || isSyncing) {
      sync();
    } else {
      // Lists stop loading when the connection is lost
      loadAllChats({ listType: 'active' });
      loadAllChats({ listType: 'archived' });
      if (getIsSavedListRequested(global)) loadAllChats({ listType: 'saved' });
    }
  }

  previousGlobal = global;
});

let previousListIds: GlobalState['chats']['listIds'] | undefined;
let wereTopicsLoadable = false;
// Forum unread counters come only from topics, so they load with the list instead of when the row is shown
addCallback((global: GlobalState) => {
  const { listIds, topicsInfoById } = global.chats;
  const areTopicsLoadable = Boolean(global.isSynced && !global.isSyncing
    && global.connectionState === 'connectionStateReady' && selectTabState(global).isMasterTab);
  if (listIds === previousListIds && areTopicsLoadable === wereTopicsLoadable) return;

  previousListIds = listIds;
  wereTopicsLoadable = areTopicsLoadable;
  if (!areTopicsLoadable) return;

  [...listIds.active || [], ...listIds.archived || []].forEach((chatId) => {
    const topicsInfo = topicsInfoById[chatId];
    if (!selectChat(global, chatId)?.isForum || (topicsInfo?.listedTopicIds && !topicsInfo.isCache)) return;

    getActions().loadTopics({ chatId });
  });
});
