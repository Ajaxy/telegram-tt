import type {
  ApiAttachment,
  ApiChat,
  ApiChatType,
  ApiDraft,
  ApiError,
  ApiInputDraftReplyInfo,
  ApiInputMessageReplyInfo,
  ApiInputReplyInfo,
  ApiInputRichMessage,
  ApiInputStoryReplyInfo,
  ApiInputSuggestedPostInfo,
  ApiMessage,
  ApiMessageEntity,
  ApiMessageReadMetric,
  ApiOnProgress,
  ApiSticker,
  ApiStory,
  ApiUser,
  ApiVideo,
  ApiVoice,
  MediaContent,
} from '../../../api/types';
import type {
  ForwardMessagesParams,
  SendMessageParams,
  TextSummary,
  ThreadId,
} from '../../../types';
import type { MessageKey } from '../../../util/keys/messageKey';
import type { SpeechWord } from '../../../util/speech/types';
import type { RequiredGlobalActions } from '../../index';
import type { FeedEventTarget } from '../../selectors';
import type {
  ActionReturnType, GlobalState, ReportSection, TabArgs,
} from '../../types';
import { ApiMediaFormat, MAIN_THREAD_ID, MESSAGE_DELETED } from '../../../api/types';
import { LoadMoreDirection } from '../../../types';

import {
  GIF_MIME_TYPE,
  LOTTIE_STICKER_MIME_TYPE,
  MAX_MEDIA_FILES_FOR_ALBUM,
  MESSAGE_ID_REQUIRED_ERROR,
  MESSAGE_LIST_SLICE,
  RE_TELEGRAM_LINK,
  SERVICE_NOTIFICATIONS_USER_ID,
  STARS_CURRENCY_CODE,
  SUPPORTED_AUDIO_CONTENT_TYPES,
  SUPPORTED_PHOTO_CONTENT_TYPES,
  SUPPORTED_VIDEO_CONTENT_TYPES,
  TON_CURRENCY_CODE,
  VIDEO_PROCESSING_PROGRESS_SHARE,
} from '../../../config';
import { revokeAttachmentUrls } from '../../../util/attachments';
import { ensureProtocol } from '../../../util/browser/url';
import { IS_IOS } from '../../../util/browser/windowEnvironment';
import buildUploadingMedia from '../../../util/buildUploadingMedia';
import { copyTextToClipboardFromPromise } from '../../../util/clipboard';
import { isDeepLink, isWalletTransferLink } from '../../../util/deepLinkParser';
import { isUserId } from '../../../util/entities/ids';
import { getCurrentTabId } from '../../../util/establishMultitabRole';
import { fetchBlob } from '../../../util/files';
import generateUniqueId from '../../../util/generateUniqueId';
import {
  areSortedArraysIntersecting,
  buildCollectionByKey,
  omit,
  partition,
  pick,
  split,
  unique,
  uniqueByField,
} from '../../../util/iteratees';
import { getMessageKey, isLocalMessageId } from '../../../util/keys/messageKey';
import { parseTranslationCacheKey } from '../../../util/keys/translationKey';
import { getTranslationFn, type RegularLangFnParameters } from '../../../util/localization';
import { formatStarsAsText } from '../../../util/localization/format';
import * as mediaLoader from '../../../util/mediaLoader';
import { debounce, onTickEnd, rafPromise } from '../../../util/schedulers';
import { getServerTime } from '../../../util/serverTime';
import { decodeSpeechAudio } from '../../../util/speech/speechAudio';
import { joinWords, transcribeAudio as transcribeSpeech } from '../../../util/speech/speechRecognition';
import { cancelVideoAttachmentProcessing, processVideoAttachment } from '../../../util/videoProcessingQueue';
import { callApi, cancelApiProgress } from '../../../api/gramjs';
import {
  checkRichListItem,
  getIsSavedDialog,
  getOutgoingMessagesCount,
  getUserFullName,
  getVoiceMediaHash,
  groupMessageIdsByThreadId,
  isChatChannel,
  isChatSuperGroup,
  isDeletedUser,
  isEphemeralSendSupported,
  isMessageLocal,
  isServiceNotificationMessage,
  isUserBot,
  isUserRightBanned,
  resolveEphemeralCommand,
  runForFocusedTabs,
  splitMessagesForForwarding,
} from '../../helpers';
import { getSuggestedPostTopUp } from '../../helpers/payments';
import { isApiPeerUser } from '../../helpers/peers';
import { getRichMessagePreviewText } from '../../helpers/richMessage';
import {
  addActionHandler, getActions, getGlobal, getPromiseActions, setGlobal,
} from '../../index';
import { scheduleEphemeralExpiration } from '../../intervals';
import {
  addChatMessagesById,
  batchMessageStoreUpdates,
  clearMessageSummary,
  deleteSponsoredMessage,
  removeNewsFeedAd,
  removeOutlyingList,
  removeRequestedMessageTranslation,
  removeUnreadMentions,
  removeUnreadPollVotes,
  replaceSettings,
  replaceUserStatuses,
  safeReplacePinnedIds,
  safeReplaceViewportIds,
  updateChat,
  updateChatFullInfo,
  updateChatMessage,
  updateEphemeralMessage,
  updateGlobalSearch,
  updateListedIds,
  updateMessageSummary,
  updateMessageTranslation,
  updateOutlyingLists,
  updatePeerFullInfo,
  updateQuickReplies,
  updateQuickReplyMessages,
  updateRequestedAlbumKey,
  updateRequestedMessageTranslation,
  updateScheduledMessage,
  updateScheduledMessages,
  updateSponsoredMessage,
  updateTopicWithState,
  updateUnreadCounters,
  updateUploadByMessageKey,
  updateUserFullInfo,
} from '../../reducers';
import { updateComposerTargetRequest, updateTabState } from '../../reducers/tabs';
import {
  replaceThreadLocalStateParam,
  replaceThreadReadStateParam,
  updateThreadInfo,
  updateThreadInfoMessagesCount,
  updateThreadReadState,
} from '../../reducers/threads';
import {
  selectCanForwardMessage,
  selectCanForwardMessages,
  selectChat,
  selectChatFullInfo,
  selectChatLastMessageId,
  selectChatMessage,
  selectChatMessageOrEphemeral,
  selectChatMessages,
  selectCurrentChat,
  selectCurrentMessageList,
  selectCurrentViewedStory,
  selectCustomEmoji,
  selectEditingMessage,
  selectEphemeralMessage,
  selectFeedPlace,
  selectFeedPostTarget,
  selectFeedVisitAttribution,
  selectFirstMessageId,
  selectFirstUnreadId,
  selectFocusedMessageId,
  selectForwardsCanBeSentToChat,
  selectForwardsContainVoiceMessages,
  selectIsChatBotNotStarted,
  selectIsChatRestricted,
  selectIsChatWithSelf,
  selectIsCurrentUserFrozen,
  selectIsCurrentUserPremium,
  selectIsForceReplyPending,
  selectIsMonoforumAdmin,
  selectIsPeerPaidMessagesStarsUnknown,
  selectIsVoiceTranscriptionLocal,
  selectLanguageCode,
  selectListedIds,
  selectMessageAlbum,
  selectMessageIdsByGroupId,
  selectMessageReplyInfo,
  selectOutlyingListByMessageId,
  selectPeer,
  selectPeerPaidMessagesStars,
  selectPeerStory,
  selectPinnedIds,
  selectPollFromMessage,
  selectRealLastReadId,
  selectReplyCanBeSentToChat,
  selectScheduledMessage,
  selectSendAs,
  selectStoppableTypingDraftId,
  selectTabState,
  selectTranslationLanguage,
  selectUser,
  selectUserFullInfo,
  selectUserStatus,
  selectViewportIds,
  selectWebApp,
  selectWebPage,
} from '../../selectors';
import { makeTrackKeyFromItem, selectPlaybackMedia } from '../../selectors/audioPlayer';
import {
  selectDraft,
  selectEditingId,
  selectEditingScheduledId,
  selectNoWebPage,
  selectSavedDialogIdFromMessage,
  selectThreadIdFromMessage,
  selectThreadInfo,
  selectThreadLocalStateParam,
  selectThreadReadState,
} from '../../selectors/threads';
import {
  deleteEphemeralMessagesWithAnimation, deleteMessages, updateWithLocalMedia,
} from '../apiUpdaters/messages';

type SendEphemeralMessagesParams = {
  chat: ApiChat;
  receiver: ApiUser;
  text?: string;
  entities?: ApiMessageEntity[];
  richMessage?: ApiInputRichMessage;
  replyInfo?: ApiInputReplyInfo;
  attachments?: ApiAttachment[];
  sticker?: ApiSticker;
  gif?: ApiVideo;
  topMsgId?: number;
  tabId?: number;
};

const AUTOLOGIN_TOKEN_KEY = 'autologin_token';
const PAID_MESSAGE_PRICE_CHANGED_LOCAL_ID = 'paidMessagePriceChanged';

const SECOND_IN_MS = 1000;
// `setTimeout` overflows on delays over ~25 days, so long TTLs are awaited in day-long hops
const TTL_CLEANUP_MAX_DELAY = 24 * 60 * 60 * SECOND_IN_MS;
const TTL_CLEANUP_DELAY_BUFFER = SECOND_IN_MS;

const uploadProgressCallbacks = new Map<MessageKey, ApiOnProgress>();
const processedVideoMessageKeys = new Set<MessageKey>();
const VIDEO_PROCESSING_FAILED_ERROR = 'VIDEO_PROCESSING_FAILED';

const ttlCleanupTimersByChatId = new Map<string, { timer: number; expiresAt: number }>();
const chatIdsWithPriceRefresh = new Set<string>();
const audioForwardTokens = new Map<number, symbol>();
// Latest preview request per thread, so a slower older response can't overwrite a newer one or a clear
const webPagePreviewTokens = new Map<string, symbol>();

const runDebouncedForMarkRead = debounce((cb) => cb(), 500, false);

addActionHandler('loadViewportMessages', (global, actions, payload): ActionReturnType => {
  const {
    direction = LoadMoreDirection.Around,
    isBudgetPreload = false,
    shouldForceRender = false,
    forceLastSlice = false,
    onLoaded,
    onError,
    tabId = getCurrentTabId(),
  } = payload || {};

  let { chatId, threadId } = payload || {};

  if (!chatId || !threadId) {
    const currentMessageList = selectCurrentMessageList(global, tabId);
    if (!currentMessageList) {
      onError?.();
      return;
    }

    chatId = currentMessageList.chatId;
    threadId = currentMessageList.threadId;
  }

  const chat = selectChat(global, chatId);
  const isRestricted = selectIsChatRestricted(global, chatId);
  // TODO Revise if `isRestricted` check is needed
  if (!chat || isRestricted) {
    onError?.();
    return;
  }

  const viewportIds = selectViewportIds(global, chatId, threadId, tabId);
  const listedIds = selectListedIds(global, chatId, threadId);

  if (!viewportIds || !viewportIds.length || direction === LoadMoreDirection.Around) {
    const offsetId = !forceLastSlice ? (
      selectFocusedMessageId(global, chatId, tabId) || selectRealLastReadId(global, chatId, threadId)
    ) : undefined;
    const isOutlying = Boolean(offsetId && listedIds && !listedIds.includes(offsetId));
    const historyIds = (isOutlying
      ? selectOutlyingListByMessageId(global, chatId, threadId, offsetId!)
      : listedIds) || [];
    const {
      newViewportIds, areSomeLocal, areAllLocal,
    } = getViewportSlice(historyIds, offsetId, LoadMoreDirection.Around);

    if (areSomeLocal) {
      global = safeReplaceViewportIds(global, chatId, threadId, newViewportIds, tabId);
    }

    if (!areAllLocal) {
      onTickEnd(() => {
        void loadViewportMessages(
          global, chat, threadId, offsetId, LoadMoreDirection.Around, isOutlying, isBudgetPreload, onLoaded, tabId,
        );
      });
    } else {
      onLoaded?.();
    }
  } else {
    const offsetId = !forceLastSlice ? (
      direction === LoadMoreDirection.Backwards ? viewportIds[0] : viewportIds[viewportIds.length - 1]
    ) : undefined;

    // Prevent requests with local offsets
    if (offsetId && isLocalMessageId(offsetId)) return;

    // Prevent unnecessary requests in threads
    if (offsetId === threadId && direction === LoadMoreDirection.Backwards) return;

    if (direction === LoadMoreDirection.Forwards && offsetId) {
      const threadInfo = selectThreadInfo(global, chatId, threadId);
      if (threadInfo?.lastMessageId && offsetId >= threadInfo.lastMessageId) {
        return;
      }
    }

    const isOutlying = Boolean(listedIds && offsetId && !listedIds.includes(offsetId));
    const historyIds = (isOutlying
      ? selectOutlyingListByMessageId(global, chatId, threadId, offsetId!) : listedIds)!;
    if (historyIds?.length) {
      const {
        newViewportIds, areSomeLocal, areAllLocal,
      } = getViewportSlice(historyIds, offsetId, direction);

      if (areSomeLocal) {
        global = safeReplaceViewportIds(global, chatId, threadId, newViewportIds, tabId);
      }

      onTickEnd(() => {
        void loadWithBudget(
          global,
          actions,
          areAllLocal,
          isOutlying,
          isBudgetPreload,
          chat,
          threadId,
          direction,
          offsetId,
          onLoaded,
          tabId,
        );
      });
    }

    if (isBudgetPreload) {
      return;
    }
  }

  setGlobal(global, { forceOnHeavyAnimation: shouldForceRender });
});

addActionHandler('cleanupExpiredTtlMessages', (global, actions, payload): ActionReturnType => {
  const { chatId, messageIds } = payload || {};

  if (chatId) {
    cleanupExpiredMessagesForChat(actions, chatId, messageIds);
    return;
  }

  Object.keys(global.messages.byChatId).forEach((id) => {
    cleanupExpiredMessagesForChat(actions, id);
  });
});

async function loadWithBudget<T extends GlobalState>(
  global: T,
  actions: RequiredGlobalActions,
  areAllLocal: boolean, isOutlying: boolean, isBudgetPreload: boolean,
  chat: ApiChat, threadId: ThreadId, direction: LoadMoreDirection, offsetId?: number,
  onLoaded?: NoneToVoidFunction,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
) {
  if (!areAllLocal) {
    await loadViewportMessages(
      global, chat, threadId, offsetId, direction, isOutlying, isBudgetPreload, onLoaded, tabId,
    );
  }

  if (!isBudgetPreload) {
    actions.loadViewportMessages({
      chatId: chat.id, threadId, direction, isBudgetPreload: true, onLoaded, tabId,
    });
  }
}

addActionHandler('loadMessage', async (global, actions, payload): Promise<void> => {
  const {
    chatId, messageId, replyOriginForId,
  } = payload;

  const chat = selectChat(global, chatId);
  if (!chat) {
    return;
  }

  const result = await callApi('fetchMessage', { chat, messageId });
  if (!result) {
    return undefined;
  }

  if (result === MESSAGE_DELETED) {
    if (replyOriginForId) {
      global = getGlobal();
      const replyMessage = selectChatMessage(global, chat.id, replyOriginForId);
      global = updateChatMessage(global, chat.id, replyOriginForId, {
        ...replyMessage,
        replyInfo: undefined,
      });
      setGlobal(global);
    }

    return undefined;
  }

  global = getGlobal();
  global = updateChatMessage(global, chat.id, messageId, result.message);
  setGlobal(global);
});

let albumLoadQueue = Promise.resolve();

addActionHandler('loadMessageAlbum', async (global, actions, payload): Promise<void> => {
  const { chatId, messageId } = payload;
  const chat = selectChat(global, chatId);
  const groupedId = selectChatMessage(global, chatId, messageId)?.groupedId;
  // A local album is still being sent, so the server has nothing to add
  if (!chat || !groupedId || isLocalMessageId(messageId)) return;

  // The mark stays in the state, so tabs share it and deleted items are not requested again
  const albumKey = `${chatId}_${groupedId}`;
  if (global.messages.requestedAlbumKeys?.[albumKey]) return;

  global = updateRequestedAlbumKey(global, albumKey, true);
  setGlobal(global);

  const request = albumLoadQueue.then(() => {
    // Incoming albums arrive item by item, so the siblings may be here by now
    global = getGlobal();
    const message = selectChatMessage(global, chatId, messageId);
    if (!message || selectMessageAlbum(global, message)!.length > 1) return undefined;

    return callApi('fetchMessages', {
      chat,
      threadId: MAIN_THREAD_ID,
      // History starts below the offset, so the window covers the items on both sides of the message
      offsetId: messageId + MAX_MEDIA_FILES_FOR_ALBUM,
      limit: 2 * MAX_MEDIA_FILES_FOR_ALBUM - 1,
    });
  });
  // A failed request must not stop the next ones
  albumLoadQueue = request.then(() => undefined, () => undefined);

  // A rejected request is cleaned up as an empty one
  const result = await request.catch(() => undefined);
  global = getGlobal();

  if (!result) {
    global = updateRequestedAlbumKey(global, albumKey, false);
    setGlobal(global);
    return;
  }

  const albumMessages = result.messages.filter((message) => message.groupedId === groupedId);
  global = addChatMessagesById(global, chatId, buildCollectionByKey(albumMessages, 'id'));
  setGlobal(global);
});

const richMessageLoads = new Map<string, Promise<void>>();

addActionHandler('loadRichMessage', async (global, actions, payload): Promise<void> => {
  const { chatId, messageId, isScheduled } = payload;

  const chat = selectChat(global, chatId);
  if (!chat) {
    return;
  }

  // Several callers (expanding, copying, playing) may request the same message while a load is pending
  const loadKey = `${chatId}-${messageId}${isScheduled ? '-scheduled' : ''}`;
  let load = richMessageLoads.get(loadKey);
  if (!load) {
    load = fetchAndStoreRichMessage(chat, messageId, isScheduled).finally(() => richMessageLoads.delete(loadKey));
    richMessageLoads.set(loadKey, load);
  }
  await load;
});

async function fetchAndStoreRichMessage(chat: ApiChat, messageId: number, isScheduled?: boolean) {
  const result = await callApi('fetchRichMessage', { chat, messageId });
  if (!result) {
    return;
  }

  let global = getGlobal();
  const currentMessage = isScheduled
    ? selectScheduledMessage(global, chat.id, messageId)
    : selectChatMessage(global, chat.id, messageId);
  const partCutoff = currentMessage?.content.richMessage?.partCutoff;
  const richMessage = result.message.content.richMessage;

  const updatedMessage = {
    ...result.message,
    content: {
      ...result.message.content,
      richMessage: richMessage && partCutoff !== undefined ? {
        ...richMessage,
        partCutoff,
      } : richMessage,
    },
  };
  global = isScheduled
    ? updateScheduledMessage(global, chat.id, messageId, updatedMessage)
    : updateChatMessage(global, chat.id, messageId, updatedMessage);
  setGlobal(global);
}

addActionHandler('startEditingMessage', async (global, actions, payload): Promise<void> => {
  const { messageId, tabId = getCurrentTabId() } = payload;
  const messageList = selectCurrentMessageList(global, tabId);
  if (!messageList) {
    return;
  }

  const { chatId, threadId, type } = messageList;
  const isScheduled = type === 'scheduled' || undefined;
  const message = isScheduled
    ? selectScheduledMessage(global, chatId, messageId)
    : selectChatMessage(global, chatId, messageId);
  if (!message) {
    return;
  }

  if (message.content.richMessage?.isPart) {
    await getPromiseActions().loadRichMessage({ chatId, messageId, isScheduled });

    global = getGlobal();
    const currentMessageList = selectCurrentMessageList(global, tabId);
    const richMessage = (isScheduled
      ? selectScheduledMessage(global, chatId, messageId)
      : selectChatMessage(global, chatId, messageId))?.content.richMessage;
    const isSameMessageList = currentMessageList?.chatId === chatId
      && currentMessageList.threadId === threadId
      && currentMessageList.type === type;

    if (!isSameMessageList || !richMessage || richMessage.isPart) {
      return;
    }
  }

  actions.setEditingId({ messageId, tabId });
});

addActionHandler('loadMessagesById', async (global, actions, payload): Promise<void> => {
  const { chatId, messageIds } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) {
    return;
  }

  const messages = await callApi('fetchMessagesById', {
    chat,
    messageIds,
  });
  if (!messages) return;

  global = getGlobal();
  global = addChatMessagesById(global, chatId, buildCollectionByKey(messages, 'id'));
  setGlobal(global);
});

addActionHandler('sendMessage', async (global, actions, payload): Promise<void> => {
  const { messageList, noCurrentStoryReply, tabId = getCurrentTabId() } = payload;

  const { storyId, peerId: storyPeerId } = selectCurrentViewedStory(global, tabId);
  const storyReplyInfo = payload.storyReplyInfo || (!noCurrentStoryReply && storyId && storyPeerId ? {
    type: 'story',
    peerId: storyPeerId,
    storyId,
  } satisfies ApiInputStoryReplyInfo : undefined);
  const isStoryReply = Boolean(storyReplyInfo);

  if (!messageList && !isStoryReply) {
    return;
  }

  let { chatId, threadId, type } = messageList || {};
  if (storyReplyInfo) {
    chatId = storyReplyInfo.peerId;
    threadId = MAIN_THREAD_ID;
    type = 'thread';
  }

  const { confirmedStars, shouldSendForwards } = payload;
  payload = omit(payload, ['tabId', 'confirmedStars', 'storyReplyInfo', 'shouldSendForwards', 'noCurrentStoryReply']);

  if (type === 'scheduled' && !payload.scheduledAt) {
    global = updateTabState(global, {
      contentToBeScheduled: payload,
    }, tabId);
    setGlobal(global);
    return;
  }

  const chat = selectChat(global, chatId!)!;
  const user = selectUser(global, chatId!);
  const draft = selectDraft(global, chatId!, threadId!);
  const { forwardMessages } = selectTabState(global, tabId);
  const hasQueuedForwards = !isStoryReply && forwardMessages.toChatId === chatId
    && Boolean(forwardMessages.messageIds?.length);
  const forwardedCount = shouldSendForwards && hasQueuedForwards ? forwardMessages.messageIds!.length : undefined;
  const isForwarding = Boolean(forwardedCount);

  const draftReplyInfo = !hasQueuedForwards && !isStoryReply ? draft?.replyInfo : undefined;
  const draftSuggestedPostInfo = !hasQueuedForwards && !isStoryReply
    ? draft?.suggestedPostInfo : undefined;

  const commandText = payload.text || (payload.richMessage && getRichMessagePreviewText(payload.richMessage));
  const ephemeralCommand = draftReplyInfo?.type !== 'ephemeral' && commandText
    ? resolveEphemeralCommand(global, { chat, commandText }) : undefined;
  if (ephemeralCommand) {
    if (ephemeralCommand === 'ambiguous' || !isEphemeralSendSupported(payload)) return;

    const receiver = selectUser(global, ephemeralCommand.botId);
    if (!receiver) return;

    const replyInfo = draftReplyInfo
      ? selectMessageReplyInfo(global, chatId!, threadId!, draftReplyInfo)
      : undefined;
    void sendEphemeralMessages(global, {
      chat,
      receiver,
      text: payload.text,
      entities: payload.entities,
      richMessage: payload.richMessage,
      replyInfo,
      attachments: payload.attachments || (payload.attachment ? [payload.attachment] : undefined),
      sticker: payload.sticker,
      gif: payload.gif,
      topMsgId: threadId !== MAIN_THREAD_ID ? Number(threadId) : undefined,
      tabId,
    });
    if (!isStoryReply) {
      actions.resetDraftReplyInfo({ chatId: chatId!, threadId: threadId! });
      actions.clearWebPagePreview({ chatId: chatId!, threadId: threadId! });
    }
    return;
  }

  if (draftReplyInfo?.type === 'ephemeral') {
    if (!isEphemeralSendSupported(payload)) return;

    const replyMessage = selectEphemeralMessage(global, chatId!, draftReplyInfo.replyToMsgId);
    const receiver = replyMessage?.ephemeralBotId
      ? selectUser(global, replyMessage.ephemeralBotId) : undefined;
    if (!replyMessage || !receiver) return;

    void sendEphemeralMessages(global, {
      chat,
      receiver,
      text: payload.text,
      entities: payload.entities,
      richMessage: payload.richMessage,
      replyInfo: draftReplyInfo,
      attachments: payload.attachments || (payload.attachment ? [payload.attachment] : undefined),
      sticker: payload.sticker,
      gif: payload.gif,
      topMsgId: replyMessage.ephemeralTopMsgId,
      tabId,
    });
    actions.resetDraftReplyInfo({ chatId: chatId!, threadId: threadId! });
    actions.clearWebPagePreview({ chatId: chatId!, threadId: threadId! });
    return;
  }

  const messageReplyInfo = selectMessageReplyInfo(global, chatId!, threadId!, draftReplyInfo);

  const replyInfo = storyReplyInfo || messageReplyInfo;

  const threadInfo = selectThreadInfo(global, chatId!, threadId!);
  const lastMessageId = threadId === MAIN_THREAD_ID
    ? selectChatLastMessageId(global, chatId!) : threadInfo?.lastMessageId;

  const peerStars = await getPeerStarsForMessage(global, chatId!);

  if (peerStars && confirmedStars === undefined) {
    actions.requestPaidMessageConfirmation({
      chatId: chatId!,
      messagePriceInStars: peerStars,
      messagesCount: getOutgoingMessagesCount({
        attachmentsCount: payload.attachments?.length,
        hasText: Boolean(payload.text || payload.richMessage),
        isGrouped: payload.shouldGroupMessages,
        forwardedCount,
      }),
      onConfirm: {
        action: 'sendMessage',
        payload: {
          ...payload, storyReplyInfo, shouldSendForwards, noCurrentStoryReply: true,
        },
      },
      tabId,
    });
    return;
  }

  const messagePriceInStars = getStarsToPay(peerStars, confirmedStars);

  const suggestedPostTopUp = !draftReplyInfo ? getSuggestedPostTopUp(global, draftSuggestedPostInfo) : undefined;
  if (suggestedPostTopUp) {
    actions.openStarsBalanceModal({ ...suggestedPostTopUp, tabId });
    return;
  }

  const suggestedMessage = draftReplyInfo && draftSuggestedPostInfo
    ? selectChatMessage(global, chatId!, draftReplyInfo.replyToMsgId) : undefined;
  let suggestedMedia: MediaContent | undefined;
  if (draftSuggestedPostInfo && suggestedMessage?.content) {
    suggestedMedia = suggestedMessage.content;
  }

  if (chat.isBotForum && threadId === MAIN_THREAD_ID && replyInfo?.type === 'message'
    && user?.canManageBotForumTopics) {
    const replyMessage = selectChatMessage(global, chatId!, replyInfo.replyToMsgId);
    const replyThreadId = replyMessage && selectThreadIdFromMessage(global, replyMessage);
    actions.openThread({
      chatId: chatId!,
      threadId: replyThreadId || replyInfo?.replyToTopId || replyInfo?.replyToMsgId,
      tabId,
    });
  }

  const areStickersDisabled = isUserRightBanned(chat, 'sendStickers');

  const diceEmojies = global.appConfig.diceEmojies;
  let dice = payload.dice;
  if (!areStickersDisabled && payload.text && !payload.entities?.length && diceEmojies.includes(payload.text)) {
    dice = payload.text;
  }

  const params: SendMessageParams = {
    ...payload,
    chat,
    replyInfo,
    suggestedPostInfo: draftSuggestedPostInfo,
    suggestedMedia,
    noWebPage: selectNoWebPage(global, chatId!, threadId!),
    sendAs: selectSendAs(global, chatId!),
    lastMessageId,
    messagePriceInStars,
    isStoryReply,
    dice,
    text: !dice && !payload.richMessage ? payload.text : undefined,
    entities: payload.richMessage ? undefined : payload.entities,
    richMessage: payload.richMessage,
    isPending: messagePriceInStars ? true : undefined,
    sentAt: getServerTime(),
    ...suggestedMessage && { isInvertedMedia: suggestedMessage?.isInvertedMedia },
  };

  if (!isStoryReply) {
    actions.clearWebPagePreview({ chatId: chatId!, threadId: threadId! });
  }

  // Create new bot forum topic
  if (chat.isBotForum && user?.canManageBotForumTopics && threadId === MAIN_THREAD_ID
    && replyInfo?.type !== 'message'
  ) {
    const baseTitle = params.text ?? getTranslationFn()('BotForumTopicTitlePlaceholder');
    const title = baseTitle.length > 12 ? `${baseTitle.slice(0, 12)}...` : baseTitle;
    const topic = await callApi('createTopic', {
      chat,
      title,
      isTitleMissing: true,
      sendAs: params.sendAs,
    });
    if (topic) {
      threadId = topic;
      params.replyInfo = params.replyInfo?.type === 'message'
        ? { ...params.replyInfo, replyToTopId: topic }
        : { type: 'message', replyToMsgId: topic, replyToTopId: topic };
      getActions().openThread({ chatId: chat.id, threadId: topic });
    }
  }

  if (!payload.scheduledAt && !isStoryReply) {
    actions.animateMessageSending({ chatId: chatId!, threadId: threadId!, tabId });
  }

  const isSingle = (!payload.attachments || payload.attachments.length <= 1) && !isForwarding;
  const isGrouped = !isSingle && payload.shouldGroupMessages;
  const localMessages: SendMessageParams[] = [];
  const queuedSends: SendMessageParams[] = [];

  if (isSingle) {
    const { attachments, ...restParams } = params;
    const sendParams: SendMessageParams = {
      ...restParams,
      attachment: attachments ? attachments[0] : undefined,
      wasDrafted: Boolean(draft),
    };
    queuedSends.push(sendParams);
  } else if (isGrouped) {
    const {
      text, entities, attachments, ...commonParams
    } = params;
    const byType = splitAttachmentsByType(attachments!);
    // The caption goes to the leading group if it is media, otherwise to the last group:
    // on the first item of a media group and on the last item of other groups
    const captionGroupIndex = getIsMediaGroup(byType[0]) ? 0 : byType.length - 1;

    for (let groupIndex = 0; groupIndex < byType.length; groupIndex++) {
      const group = byType[groupIndex];
      const groupedAttachments = split(group, MAX_MEDIA_FILES_FOR_ALBUM);
      for (let i = 0; i < groupedAttachments.length; i++) {
        const groupedId = `${Date.now()}${groupIndex}${i}`;
        const isCaptionGroup = groupIndex === captionGroupIndex;

        if (getIsMediaGroup(group)) {
          const [firstAttachment, ...restAttachments] = groupedAttachments[i];
          const hasCaption = isCaptionGroup && i === 0;

          let sendParams: SendMessageParams = {
            ...commonParams,
            text: hasCaption ? text : undefined,
            entities: hasCaption ? entities : undefined,
            attachment: firstAttachment,
            groupedId: restAttachments.length > 0 ? groupedId : undefined,
            wasDrafted: Boolean(draft),
          };
          queuedSends.push(sendParams);

          for (const attachment of restAttachments) {
            sendParams = {
              ...commonParams,
              attachment,
              groupedId,
            };
            queuedSends.push(sendParams);
          }
        } else {
          const firstAttachments = groupedAttachments[i].slice(0, -1);
          const lastAttachment = groupedAttachments[i][groupedAttachments[i].length - 1];
          for (const attachment of firstAttachments) {
            const sendParams = {
              ...commonParams,
              attachment,
              groupedId,
            };
            queuedSends.push(sendParams);
          }

          const hasCaption = isCaptionGroup && i === groupedAttachments.length - 1;
          const sendParams = {
            ...commonParams,
            text: hasCaption ? text : undefined,
            entities: hasCaption ? entities : undefined,
            attachment: lastAttachment,
            groupedId: firstAttachments.length > 0 ? groupedId : undefined,
            wasDrafted: Boolean(draft),
          };
          queuedSends.push(sendParams);
        }
      }
    }
  } else {
    const {
      text, entities, richMessage, attachments, replyInfo: replyToForFirstMessage, ...commonParams
    } = params;

    if (text || richMessage) {
      const sendParams = {
        ...commonParams,
        text,
        entities,
        richMessage,
        replyInfo: replyToForFirstMessage,
        wasDrafted: Boolean(draft),
      };
      queuedSends.push(sendParams);
    }

    if (attachments) {
      for (const attachment of attachments) {
        const sendParams = {
          ...commonParams,
          attachment,
        };
        queuedSends.push(sendParams);
      }
    }
  }
  const forwardingGlobal = global;
  if (isForwarding) {
    global = getGlobal();
    global = updateTabState(global, { forwardMessages: {}, isShareMessageModalShown: false }, tabId);
    setGlobal(global);
  }
  await sendWithVideoProcessing(global, queuedSends, localMessages, tabId);
  if (isForwarding) {
    const localForwards = await executeForwardMessages(forwardingGlobal, params, tabId);
    if (localForwards) {
      localMessages.push(...localForwards);
    }
  }
  if (localMessages?.length) sendMessagesWithNotification(localMessages);
});

addActionHandler('sendInviteMessages', async (global, actions, payload): Promise<void> => {
  const { chatId, userIds, tabId = getCurrentTabId() } = payload;
  const chatFullInfo = selectChatFullInfo(global, chatId);
  if (!chatFullInfo?.inviteLink) {
    return undefined;
  }
  const userFullNames: string[] = [];
  await Promise.all(userIds.map((userId) => {
    const chat = selectChat(global, userId);
    if (!chat) {
      return Promise.resolve(undefined);
    }
    const userFullName = getUserFullName(getTranslationFn(), selectUser(global, userId));
    if (userFullName) {
      userFullNames.push(userFullName);
    }
    return sendMessage(global, {
      chat,
      text: chatFullInfo.inviteLink,
    });
  }));
  return actions.showNotification({
    message: {
      key: 'ConversationShareLinkTooltipChatOne',
      variables: {
        user: userFullNames.join(', '),
      },
      options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
    },
    tabId,
  });
});

addActionHandler('sendDiceInCurrentChat', (global, actions, payload): ActionReturnType => {
  const { emoji, tabId = getCurrentTabId() } = payload;
  const messageList = selectCurrentMessageList(global, tabId);
  if (!messageList) {
    return undefined;
  }

  actions.sendMessage({
    messageList,
    dice: emoji,
    tabId,
  });
});

addActionHandler('editMessage', (global, actions, payload): ActionReturnType => {
  const {
    messageList, text, entities, richMessage, attachments, tabId = getCurrentTabId(),
  } = payload;

  if (!messageList) {
    return;
  }

  const { chatId, threadId, type: messageListType } = messageList;
  const chat = selectChat(global, chatId);
  const message = selectEditingMessage(global, chatId, threadId, messageListType);
  if (!chat || !message) {
    return;
  }

  actions.setEditingId({ messageId: undefined, tabId });

  (async () => {
    let attachment = attachments?.[0];
    if (attachment?.videoProcessing) {
      setUploadProgress(getMessageKey(message), 0);
      try {
        attachment = await processMessageVideo(message, attachment);
      } catch {
        actions.showNotification({ message: { key: 'VideoProcessingFailed' }, tabId });
        return;
      }
      if (!attachment) return;
    }

    await sendWithUploadProgress(global, Boolean(attachments), (progressCallback) => callApi('editMessage', {
      chat,
      message,
      attachment,
      text,
      entities: richMessage ? undefined : entities,
      richMessage,
      noWebPage: selectNoWebPage(global, chatId, threadId),
    }, progressCallback), message);
  })();
});

addActionHandler('editTodo', (global, actions, payload): ActionReturnType => {
  const {
    chatId, todo, messageId,
  } = payload;

  const chat = selectChat(global, chatId);
  const message = selectChatMessage(global, chatId, messageId);
  if (!chat || !message) {
    return;
  }

  callApi('editTodo', {
    chat,
    message,
    todo,
  });
});

addActionHandler('cancelUploadMedia', (global, actions, payload): ActionReturnType => {
  const { chatId, messageId } = payload;

  const message = selectChatMessageOrEphemeral(global, chatId, messageId)
    ?? selectScheduledMessage(global, chatId, messageId);
  if (!message) return;

  if (message.isEphemeral) {
    actions.deleteEphemeralMessage({ chatId, messageId });
    return;
  }

  cancelMessageUpload(message);
  cancelVideoAttachmentProcessing(getMessageKey(message));

  if (isMessageLocal(message)) {
    actions.apiUpdate({
      '@type': message.isScheduled ? 'deleteScheduledMessages' : 'deleteMessages',
      ids: [messageId],
      chatId,
    });
  }
});

addActionHandler('saveDraft', (global, actions, payload): ActionReturnType => {
  const {
    chatId, threadId, text, richMessage,
  } = payload;
  const chat = selectChat(global, chatId);
  if ((!text && !richMessage) || !chat) {
    return;
  }

  const currentDraft = selectDraft(global, chatId, threadId);

  if (chat.isMonoforum && !currentDraft?.replyInfo && !currentDraft?.suggestedPostInfo) {
    return; // Monoforum doesn't support drafts outside threads
  }

  const newDraft: ApiDraft = {
    text: richMessage ? undefined : text,
    richMessage,
    replyInfo: currentDraft?.replyInfo,
    effectId: currentDraft?.effectId,
    suggestedPostInfo: currentDraft?.suggestedPostInfo,
  };

  saveDraft({
    global, chatId, threadId, draft: newDraft,
  });
});

addActionHandler('clearDraft', (global, actions, payload): ActionReturnType => {
  const {
    chatId, threadId = MAIN_THREAD_ID, isLocalOnly, shouldKeepText, shouldKeepReply, shouldKeepSuggestedPost,
  } = payload;
  const currentDraft = selectDraft(global, chatId, threadId);
  if (!currentDraft) {
    return;
  }

  const currentReplyInfo = currentDraft.replyInfo;
  // Monoforum doesn't support drafts outside threads
  const textDraft = shouldKeepText && !selectChat(global, chatId)?.isMonoforum
    && (currentDraft.text || currentDraft.richMessage) ? currentDraft : undefined;

  const newDraft: ApiDraft | undefined = textDraft || (shouldKeepReply && currentReplyInfo)
    || (shouldKeepSuggestedPost && currentDraft.suggestedPostInfo) ? {
      text: textDraft?.text,
      richMessage: textDraft?.richMessage,
      effectId: textDraft?.effectId,
      replyInfo: shouldKeepReply ? currentReplyInfo : undefined,
      suggestedPostInfo: shouldKeepSuggestedPost ? currentDraft.suggestedPostInfo : undefined,
    } : undefined;

  saveDraft({
    global,
    chatId,
    threadId,
    draft: newDraft,
    isLocalOnly: isLocalOnly || currentReplyInfo?.type === 'ephemeral',
  });
});

addActionHandler('updateDraftReplyInfo', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId(), ...update } = payload;
  const currentMessageList = selectCurrentMessageList(global, tabId);
  if (!currentMessageList) {
    return;
  }

  const { chatId, threadId } = currentMessageList;

  const currentDraft = selectDraft(global, chatId, threadId);
  const isNewTarget = update.replyToMsgId !== undefined;

  let updatedReplyInfo: ApiInputDraftReplyInfo;
  if (update.type === 'ephemeral') {
    updatedReplyInfo = update;
  } else {
    const currentReplyInfo = currentDraft?.replyInfo?.type === 'message'
      ? currentDraft.replyInfo : undefined;
    const replyToMsgId = update.replyToMsgId || currentReplyInfo?.replyToMsgId;
    if (!replyToMsgId) return;

    // A new reply target, even with the same id in another chat, drops the previous quote and target
    const baseReplyInfo = currentReplyInfo && isNewTarget
      ? omit(currentReplyInfo, [
        'replyToPeerId', 'quoteText', 'quoteRich', 'quoteOffset', 'todoItemId', 'pollOption',
      ]) : currentReplyInfo;

    updatedReplyInfo = {
      type: 'message',
      ...baseReplyInfo,
      ...update,
      replyToMsgId,
    };
  }

  const newDraft: ApiDraft = {
    ...currentDraft,
    replyInfo: updatedReplyInfo,
    suggestedPostInfo: undefined,
  };

  if (isNewTarget) {
    global = updateComposerTargetRequest(global, 'reply', currentMessageList, tabId);
  }
  saveDraft({
    global, chatId, threadId, draft: newDraft, isLocalOnly: true, noLocalTimeUpdate: true,
  });
});

addActionHandler('resetDraftReplyInfo', (global, actions, payload): ActionReturnType => {
  const { chatId, threadId } = payload;
  const chat = selectChat(global, chatId);

  const currentDraft = selectDraft(global, chatId, threadId);
  if (chat?.isMonoforum && !currentDraft?.replyInfo && !currentDraft?.suggestedPostInfo) {
    return; // Monoforum doesn't support drafts outside threads
  }
  const newDraft: ApiDraft | undefined = !currentDraft?.text && !currentDraft?.richMessage ? undefined : {
    ...currentDraft,
    replyInfo: undefined,
  };

  saveDraft({
    global,
    chatId,
    threadId,
    draft: newDraft,
    isLocalOnly: Boolean(newDraft) || currentDraft?.replyInfo?.type === 'ephemeral',
  });
});

addActionHandler('applyForceReply', (global, actions, payload): ActionReturnType => {
  const {
    chatId, threadId, messageId, tabId = getCurrentTabId(),
  } = payload;
  const message = selectChatMessageOrEphemeral(global, chatId, messageId);
  if (!message || !selectIsForceReplyPending(global, threadId, message, tabId)) return undefined;

  global = replaceThreadLocalStateParam(global, chatId, threadId, 'handledForceReply', pick(message, ['id', 'date']));

  const isAnswered = selectListedIds(global, chatId, threadId)?.some((id) => {
    const answer = selectChatMessage(global, chatId, id);
    return answer?.isOutgoing && answer.replyInfo?.type === 'message' && answer.replyInfo.replyToMsgId === messageId;
  });
  if (isAnswered) return global;

  const draft = selectDraft(global, chatId, threadId);
  saveDraft({
    global,
    chatId,
    threadId,
    draft: {
      ...draft,
      replyInfo: { type: message.isEphemeral ? 'ephemeral' : 'message', replyToMsgId: messageId },
      // Opening a chat with an old request must not move it up in the chat list
      date: draft?.date || message.date,
    },
    isLocalOnly: true,
    noLocalTimeUpdate: true,
  });

  return undefined;
});

addActionHandler('updateDraftSuggestedPostInfo', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId(), ...update } = payload;
  const currentMessageList = selectCurrentMessageList(global, tabId);
  if (!currentMessageList) {
    return;
  }

  const { chatId, threadId } = currentMessageList;

  const currentDraft = selectDraft(global, chatId, threadId);

  const updatedSuggestedPostInfo = {
    ...currentDraft?.suggestedPostInfo,
    ...update,
  } satisfies ApiInputSuggestedPostInfo;

  const newDraft: ApiDraft = {
    ...currentDraft,
    suggestedPostInfo: updatedSuggestedPostInfo,
  };

  saveDraft({
    global, chatId, threadId, draft: newDraft, isLocalOnly: true, noLocalTimeUpdate: true,
  });
});

addActionHandler('resetDraftSuggestedPostInfo', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  const currentMessageList = selectCurrentMessageList(global, tabId);
  if (!currentMessageList) {
    return;
  }
  const { chatId, threadId } = currentMessageList;

  saveDraft({
    global, chatId, threadId, draft: undefined, isLocalOnly: false,
  });
});

addActionHandler('initDraftFromSuggestedMessage', (global, actions, payload): ActionReturnType => {
  const { chatId, messageId, tabId = getCurrentTabId() } = payload;
  const message = selectChatMessage(global, chatId, messageId);
  if (!message) {
    return;
  }

  const currentMessageList = selectCurrentMessageList(global, tabId);
  if (!currentMessageList) {
    return;
  }

  const { threadId } = currentMessageList;

  actions.clearDraft({
    chatId,
    threadId,
    isLocalOnly: true,
  });

  actions.updateDraftReplyInfo({
    replyToMsgId: messageId,
    monoforumPeerId: selectSavedDialogIdFromMessage(global, message),
    tabId,
  });

  if (message.suggestedPostInfo) {
    const { scheduleDate, ...messageSuggestedPost } = message.suggestedPostInfo;
    const now = getServerTime();
    const futureMin = global.appConfig.starsSuggestedPostFutureMin;

    const validScheduleDate = scheduleDate && scheduleDate > now + futureMin ? scheduleDate : undefined;

    actions.updateDraftSuggestedPostInfo({
      ...messageSuggestedPost,
      scheduleDate: validScheduleDate,
      tabId,
    });
  }

  actions.saveDraft({
    chatId,
    threadId,
    text: message.content.text,
  });
});

addActionHandler('saveEffectInDraft', (global, actions, payload): ActionReturnType => {
  const {
    chatId, threadId, effectId,
  } = payload;

  const chat = selectChat(global, chatId);
  const currentDraft = selectDraft(global, chatId, threadId);
  if (chat?.isMonoforum && !currentDraft?.replyInfo && !currentDraft?.suggestedPostInfo) {
    return; // Monoforum doesn't support drafts outside threads
  }

  const newDraft = {
    ...currentDraft,
    effectId,
  };

  saveDraft({
    global, chatId, threadId, draft: newDraft, isLocalOnly: true, noLocalTimeUpdate: true,
  });
});

addActionHandler('updateInsertingPeerIdMention', (global, actions, payload): ActionReturnType => {
  const { peerId, tabId = getCurrentTabId() } = payload || {};
  return updateTabState(global, {
    insertingPeerIdMention: peerId,
  }, tabId);
});

async function saveDraft<T extends GlobalState>({
  global, chatId, threadId, draft, isLocalOnly, noLocalTimeUpdate,
}: {
  global: T; chatId: string; threadId: ThreadId; draft?: ApiDraft; isLocalOnly?: boolean; noLocalTimeUpdate?: boolean;
}) {
  const chat = selectChat(global, chatId);
  const user = selectUser(global, chatId);
  if (!chat || (user && isDeletedUser(user))) return;

  const replyInfo = selectMessageReplyInfo(global, chatId, threadId, draft?.replyInfo);
  const prevReplyInfo = selectDraft(global, chatId, threadId)?.replyInfo;
  // Replies from Saved Messages carry the field too, but only direct messages have a draft per user
  const prevMonoforumPeerId = prevReplyInfo?.type === 'message' && selectIsMonoforumAdmin(global, chatId)
    ? prevReplyInfo.monoforumPeerId : undefined;

  const newDraft: ApiDraft | undefined = draft ? {
    ...draft,
    replyInfo,
    date: (noLocalTimeUpdate && draft.date) || getServerTime(),
    isLocal: true,
  } : undefined;

  global = replaceThreadLocalStateParam(global, chatId, threadId, 'draft', newDraft);

  setGlobal(global);

  if (isLocalOnly || draft?.replyInfo?.type === 'ephemeral') return;

  const result = await callApi('saveDraft', {
    chat,
    draft: newDraft,
    // `messages.saveDraft` has no other field for the topic or the user, so clearing their draft needs these too.
    // Elsewhere the server would keep an empty draft that replies to the thread.
    replyInfo: newDraft || chat.isForum ? replyInfo : undefined,
    monoforumPeer: !newDraft && prevMonoforumPeerId ? selectPeer(global, prevMonoforumPeerId) : undefined,
  });

  if (!result || !newDraft) return;

  global = getGlobal();
  if (selectDraft(global, chatId, threadId) !== newDraft) return;

  const savedDraft: ApiDraft = {
    ...newDraft,
    isLocal: false,
  };
  global = replaceThreadLocalStateParam(global, chatId, threadId, 'draft', savedDraft);

  setGlobal(global);
}

addActionHandler('toggleMessageWebPage', (global, actions, payload): ActionReturnType => {
  const { chatId, threadId, noWebPage } = payload;

  return replaceThreadLocalStateParam(global, chatId, threadId, 'noWebPage', noWebPage);
});

addActionHandler('pinMessage', (global, actions, payload): ActionReturnType => {
  const {
    chatId, messageId, isUnpin, isOneSide, isSilent,
  } = payload;

  const chat = selectChat(global, chatId);
  if (!chat) {
    return;
  }

  void callApi('pinMessage', {
    chat, messageId, isUnpin, isOneSide, isSilent,
  });
});

addActionHandler('unpinAllMessages', async (global, actions, payload): Promise<void> => {
  const { chatId, threadId } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) {
    return;
  }

  await callApi('unpinAllMessages', { chat, threadId });

  global = getGlobal();
  const pinnedIds = selectPinnedIds(global, chatId, threadId);
  pinnedIds?.forEach((id) => {
    global = updateChatMessage(global, chatId, id, { isPinned: false });
  });
  global = replaceThreadLocalStateParam(global, chat.id, threadId, 'pinnedIds', []);
  setGlobal(global);
});

addActionHandler('deleteMessages', (global, actions, payload): ActionReturnType => {
  const {
    messageIds, shouldDeleteForAll, messageList: payloadMessageList, tabId = getCurrentTabId(),
  } = payload;
  const currentMessageList = selectCurrentMessageList(global, tabId);
  const messageList = payloadMessageList || currentMessageList;
  if (!messageList) {
    return;
  }
  const { chatId, threadId } = messageList;
  const chat = selectChat(global, chatId)!;
  const messageIdsToDelete = messageIds.filter((id) => {
    const message = selectChatMessage(global, chatId, id);
    return message && !isMessageLocal(message);
  });

  // Only local messages
  if (!messageIdsToDelete.length && messageIds.length) {
    deleteMessages(global, isChatChannel(chat) || isChatSuperGroup(chat) ? chatId : undefined, messageIds, actions);
    return;
  }

  void callApi('deleteMessages', { chat, messageIds: messageIdsToDelete, shouldDeleteForAll });

  const editingId = selectEditingId(global, chatId, threadId);
  if (editingId && messageIds.includes(editingId)) {
    actions.setEditingId({ messageId: undefined, tabId });
  }
});

addActionHandler('deleteEphemeralMessage', async (global, actions, payload): Promise<void> => {
  const { chatId, messageId } = payload;
  const message = selectEphemeralMessage(global, chatId, messageId);
  if (!message) return;

  const isLocal = isLocalMessageId(message.id);
  const shouldDeleteOnServer = !isLocal && (message.isOutgoing || Boolean(message.anchorMsgId));
  const chat = shouldDeleteOnServer ? selectChat(global, chatId) : undefined;
  const receiverId = message.anchorMsgId ? message.ephemeralReceiverId : message.ephemeralBotId;
  const receiver = shouldDeleteOnServer && receiverId ? selectUser(global, receiverId) : undefined;
  if (shouldDeleteOnServer && (!chat || !receiver)) {
    runForFocusedTabs(global, (tabId) => {
      actions.showNotification({ message: { key: 'ErrorUnspecified' }, tabId });
    });
    return;
  }

  cancelMessageUpload(message);
  cancelVideoAttachmentProcessing(getMessageKey(message));
  deleteEphemeralMessagesWithAnimation(global, chatId, [message.id]);

  if (!shouldDeleteOnServer) return;

  try {
    const result = await callApi('deleteEphemeralMessage', {
      chat: chat!,
      receiver: receiver!,
      messageId: message.id,
    });
    if (!result) throw new Error();
  } catch {
    global = getGlobal();
    global = updateEphemeralMessage(global, {
      ...message,
      isDeleting: undefined,
    });
    setGlobal(global);
    scheduleEphemeralExpiration(global);
    runForFocusedTabs(global, (tabId) => {
      actions.showNotification({ message: { key: 'ErrorUnspecified' }, tabId });
    });
  }
});

addActionHandler('resetLocalPaidMessages', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  const notifications = selectTabState(global, tabId).notifications;
  if (!notifications || !notifications.length) return global;

  notifications.forEach((notification) => {
    if (notification.type === 'paidMessage') {
      const action = notification.dismissAction;
      if (action && !Array.isArray(action)) {
        // @ts-ignore
        actions[action.action](action.payload);
      }
      actions.dismissNotification({ localId: notification.localId, tabId });
    }
  });
  return global;
});

addActionHandler('deleteParticipantHistory', (global, actions, payload): ActionReturnType => {
  const {
    chatId, peerId,
  } = payload;
  const chat = selectChat(global, chatId)!;
  const peer = selectPeer(global, peerId)!;

  void callApi('deleteParticipantHistory', { chat, peer });
});

addActionHandler('deleteScheduledMessages', (global, actions, payload): ActionReturnType => {
  const { messageIds, tabId = getCurrentTabId() } = payload;
  const currentMessageList = selectCurrentMessageList(global, tabId);
  if (!currentMessageList) {
    return;
  }

  const { chatId, threadId } = currentMessageList;
  const chat = selectChat(global, chatId)!;

  void callApi('deleteScheduledMessages', { chat, messageIds });

  const editingId = selectEditingScheduledId(global, chatId, threadId);
  if (editingId && messageIds.includes(editingId)) {
    actions.setEditingId({ messageId: undefined, tabId });
  }
});

addActionHandler('deleteHistory', async (global, actions, payload): Promise<void> => {
  const { chatId, shouldDeleteForAll, tabId = getCurrentTabId() } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) {
    return;
  }

  await callApi('deleteHistory', { chat, shouldDeleteForAll });

  global = getGlobal();
  const activeChat = selectCurrentMessageList(global, tabId);
  if (activeChat && activeChat.chatId === chatId) {
    actions.openChat({ id: undefined, tabId });
  }

  // Delete chat from folders
  const folders = global.chatFolders.byId;
  Object.values(folders).forEach((folder) => {
    if (folder.includedChatIds.includes(chatId) || folder.pinnedChatIds?.includes(chatId)) {
      const newIncludedChatIds = folder.includedChatIds.filter((id) => id !== chatId);
      const newPinnedChatIds = folder.pinnedChatIds?.filter((id) => id !== chatId);

      const updatedFolder = {
        ...folder,
        includedChatIds: newIncludedChatIds,
        pinnedChatIds: newPinnedChatIds,
      };

      callApi('editChatFolder', {
        id: folder.id,
        folderUpdate: updatedFolder,
      });
    }
  });
});

addActionHandler('deleteSavedHistory', async (global, actions, payload): Promise<void> => {
  const { chatId, tabId = getCurrentTabId() } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) {
    return;
  }

  await callApi('deleteSavedHistory', { chat });

  global = getGlobal();
  const activeChat = selectCurrentMessageList(global, tabId);
  if (activeChat && activeChat.threadId === chatId) {
    actions.openChat({ id: undefined, tabId });
  }
});

addActionHandler('reportMessages', async (global, actions, payload): Promise<void> => {
  const {
    messageIds, description = '', option = '', chatId, tabId = getCurrentTabId(),
  } = payload;
  const chat = selectChat(global, chatId)!;
  const { selectedMessages, reportModal } = selectTabState(global, tabId);
  const reportContext = selectedMessages?.reportContext;
  const reportSections = reportContext?.sections || reportModal?.sections || [];
  const latestReportSection = reportSections[reportSections.length - 1];
  const selectedOption = latestReportSection?.type === 'options'
    ? latestReportSection.options.find((item) => item.option === option)
    : undefined;
  const reportTitle = reportContext?.title || selectedOption?.text || latestReportSection?.title;

  if (reportContext) {
    global = updateTabState(global, {
      selectedMessages: {
        ...selectedMessages,
        reportContext: {
          ...reportContext,
          isSubmitting: true,
        },
      },
    }, tabId);
    setGlobal(global);
  }

  let response;
  try {
    const ephemeralMessage = messageIds.length === 1
      ? selectEphemeralMessage(global, chatId, messageIds[0]) : undefined;
    if (ephemeralMessage) {
      const result = await callApi('reportEphemeralMessage', {
        chat,
        messageId: ephemeralMessage.id,
        description,
        option,
      });
      response = result ? { result, error: undefined } : undefined;
    } else {
      response = await callApi('reportMessages', {
        peer: chat, messageIds, description, option,
      });
    }
  } catch (err) {
    actions.closeReportModal({ tabId });
    if (reportContext) actions.exitMessageSelectMode({ tabId });
    throw err;
  }

  if (!response) {
    if (!reportContext) return;

    global = getGlobal();
    const currentSelectedMessages = selectTabState(global, tabId).selectedMessages;
    const currentReportContext = currentSelectedMessages?.reportContext;
    if (currentReportContext?.sections !== reportContext.sections) return;

    global = updateTabState(global, {
      selectedMessages: {
        ...currentSelectedMessages!,
        reportContext: {
          ...currentReportContext,
          isSubmitting: undefined,
        },
      },
    }, tabId);
    setGlobal(global);
    return;
  }

  if (reportContext) {
    global = getGlobal();
    if (selectTabState(global, tabId).selectedMessages?.reportContext?.sections !== reportContext.sections) {
      return;
    }
  }

  const { result, error } = response;

  if (error === MESSAGE_ID_REQUIRED_ERROR) {
    global = getGlobal();
    const currentSelectedMessages = selectTabState(global, tabId).selectedMessages;
    global = updateTabState(global, {
      reportModal: undefined,
      selectedMessages: {
        chatId,
        messageIds: reportContext ? currentSelectedMessages?.messageIds || [] : [],
        reportContext: {
          option,
          description,
          title: reportTitle,
          sections: reportSections,
        },
      },
    }, tabId);
    setGlobal(global);
    return;
  }

  if (!result) return;

  if (result.type === 'reported') {
    actions.showNotification({
      message: result
        ? {
          key: 'ReportPeerAlertSuccess',
          options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
        }
        : { key: 'ReportSubmitError' },
      tabId,
    });
    actions.closeReportModal({ tabId });
    if (reportContext) {
      actions.exitMessageSelectMode({ tabId });
    }
    return;
  }

  if (result.type === 'selectOption') {
    global = getGlobal();
    const newSection = {
      type: 'options',
      title: result.title,
      options: result.options,
      subtitle: reportTitle,
    } satisfies ReportSection;
    global = updateTabState(global, {
      selectedMessages: reportContext ? undefined : selectTabState(global, tabId).selectedMessages,
      reportModal: {
        chatId,
        messageIds,
        description,
        subject: 'message',
        sections: [...reportSections, newSection],
      },
    }, tabId);
    setGlobal(global);
  }

  if (result.type === 'comment') {
    global = getGlobal();
    const newSection = {
      type: 'comment',
      isOptional: result.isOptional,
      option: result.option,
      title: reportTitle,
    } satisfies ReportSection;
    global = updateTabState(global, {
      selectedMessages: reportContext ? undefined : selectTabState(global, tabId).selectedMessages,
      reportModal: {
        chatId,
        messageIds,
        description,
        subject: 'message',
        sections: [...reportSections, newSection],
      },
    }, tabId);
    setGlobal(global);
  }
});

addActionHandler('stopTypingDraft', async (global, actions, payload): Promise<void> => {
  const { chatId, threadId, randomId } = payload;
  const draftId = selectStoppableTypingDraftId(global, chatId, threadId);
  const peer = selectPeer(global, chatId);
  if (!peer || draftId !== randomId) return;

  actions.apiUpdate({ '@type': 'updateChatTypingDraftStopped', chatId, threadId, id: randomId });
  await callApi('sendMessageAction', { peer, threadId, action: { type: 'stopDraft', randomId } });
});

addActionHandler('sendMessageAction', async (global, actions, payload): Promise<void> => {
  const { action, chatId, threadId } = payload;
  if (global.connectionState !== 'connectionStateReady') return;
  if (selectIsChatWithSelf(global, chatId)) return;

  const chat = selectChat(global, chatId)!;
  if (!chat || chat.isMonoforum) return;
  const user = selectUser(global, chatId);
  if (user && (isUserBot(user) || isDeletedUser(user))) return;

  await callApi('sendMessageAction', {
    peer: chat, threadId, action,
  });
});

addActionHandler('reportChannelSpam', (global, actions, payload): ActionReturnType => {
  const { participantId, chatId, messageIds } = payload;
  const peer = selectPeer(global, participantId);
  const chat = selectChat(global, chatId);
  if (!peer || !chat) {
    return;
  }

  void callApi('reportChannelSpam', { peer, chat, messageIds });
});

addActionHandler('markMessageListRead', (global, actions, payload): ActionReturnType => {
  if (selectIsCurrentUserFrozen(global)) return undefined;
  const { maxId, tabId = getCurrentTabId() } = payload;
  if (isLocalMessageId(maxId)) return undefined;

  const currentMessageList = selectCurrentMessageList(global, tabId);
  if (!currentMessageList) {
    return undefined;
  }

  const { chatId, threadId } = currentMessageList;
  const chat = selectChat(global, chatId);
  if (!chat || getIsSavedDialog(chatId, threadId, global.currentUserId)) {
    return undefined;
  }

  runDebouncedForMarkRead(() => {
    void callApi('markMessageListRead', {
      chat, threadId, maxId,
    });
  });

  if (chatId === SERVICE_NOTIFICATIONS_USER_ID) {
    global = {
      ...global,
      serviceNotifications: global.serviceNotifications.map((notification) => {
        return notification.isUnread && notification.id <= maxId ? { ...notification, isUnread: false } : notification;
      }),
    };
  }

  const threadReadState = selectThreadReadState(global, chatId, threadId);
  global = replaceThreadReadStateParam(global, chatId, threadId, 'hasUnreadMark', undefined);

  const viewportIds = selectViewportIds(global, chatId, threadId, tabId);
  const minId = selectFirstUnreadId(global, chatId, threadId);

  if (!viewportIds || !minId || !threadReadState?.unreadCount) {
    return global;
  }

  const readCount = countSortedIds(viewportIds, minId, maxId);
  if (!readCount) {
    return global;
  }

  const newUnreadCount = Math.max(0, (threadReadState.unreadCount || 0) - readCount);
  global = replaceThreadReadStateParam(global, chatId, threadId, 'unreadCount', newUnreadCount);
  global = replaceThreadReadStateParam(global, chatId, threadId, 'lastReadInboxMessageId', maxId);

  return global;
});

const pendingMediaReadIdsByChat = new Map<string, Set<number>>();

addActionHandler('markMessagesRead', async (global, actions, payload): Promise<void> => {
  const { chatId, messageIds } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) {
    return;
  }

  const pendingIds = pendingMediaReadIdsByChat.get(chatId) || new Set<number>();
  const unreadIds = messageIds.filter((id) => !pendingIds.has(id));
  if (!unreadIds.length) return;

  pendingMediaReadIdsByChat.set(chatId, pendingIds);
  unreadIds.forEach((id) => pendingIds.add(id));
  try {
    await callApi('markMessagesRead', { chat, messageIds: unreadIds });
  } finally {
    unreadIds.forEach((id) => pendingIds.delete(id));
    if (!pendingIds.size) pendingMediaReadIdsByChat.delete(chatId);
  }
});

addActionHandler('loadWebPagePreview', async (global, actions, payload): Promise<void> => {
  const { chatId, threadId, text } = payload;
  const tokenKey = `${chatId}_${threadId}`;
  const token = Symbol('webPagePreview');
  webPagePreviewTokens.set(tokenKey, token);

  const webPagePreview = await callApi('fetchWebPagePreview', { text });
  if (webPagePreviewTokens.get(tokenKey) !== token) return;
  webPagePreviewTokens.delete(tokenKey);

  global = getGlobal();
  global = replaceThreadLocalStateParam(global, chatId, threadId, 'webPagePreviewId', webPagePreview?.id);
  setGlobal(global);

  if (!webPagePreview) return;

  actions.apiUpdate({
    '@type': 'updateWebPage',
    webPage: webPagePreview,
  });
});

addActionHandler('loadWebPage', async (global, actions, payload): Promise<void> => {
  const { url, hash } = payload;
  const webPage = await callApi('fetchWebPage', { url, hash });
  if (!webPage) return;

  actions.apiUpdate({
    '@type': 'updateWebPage',
    webPage,
  });
});

addActionHandler('clearWebPagePreview', (global, actions, payload): ActionReturnType => {
  const { chatId, threadId } = payload;
  webPagePreviewTokens.delete(`${chatId}_${threadId}`);

  return replaceThreadLocalStateParam(global, chatId, threadId, 'webPagePreviewId', undefined);
});

addActionHandler('sendPollVote', (global, actions, payload): ActionReturnType => {
  const { chatId, messageId, options } = payload;
  const chat = selectChat(global, chatId);

  if (chat) {
    void callApi('sendPollVote', { chat, messageId, options });
  }
});

addActionHandler('appendPollAnswer', async (global, actions, payload): Promise<void> => {
  const {
    chatId, messageId, text,
  } = payload;
  const chat = selectChat(global, chatId);

  if (!chat) {
    return;
  }

  await callApi('appendPollAnswer', { chat, messageId, text });
});

addActionHandler('toggleTodoCompleted', (global, actions, payload): ActionReturnType => {
  const { chatId, messageId, completedIds, incompletedIds } = payload;
  const chat = selectChat(global, chatId);
  const message = selectChatMessage(global, chatId, messageId);
  const currentUserId = global.currentUserId;

  const currentTodo = message?.content.todo;
  if (!currentTodo || !currentUserId || !chat) {
    return;
  }

  const currentCompletions = currentTodo.completions || [];
  const currentCompletionIds = currentCompletions.map((c) => c.itemId);

  const newCompletions = [...currentCompletions];
  const now = getServerTime();

  completedIds.forEach((itemId) => {
    if (!currentCompletionIds.includes(itemId)) {
      newCompletions.push({
        itemId,
        completedBy: currentUserId,
        completedAt: now,
      });
    }
  });

  const finalCompletions = newCompletions.filter((c) => !incompletedIds.includes(c.itemId));

  const newContent = {
    ...message.content,
    todo: {
      ...currentTodo,
      completions: finalCompletions,
    },
  };

  const messageUpdate: Partial<ApiMessage> = {
    ...message,
    content: newContent,
  };

  global = updateWithLocalMedia(global, chatId, message.id, false, messageUpdate);
  setGlobal(global);

  callApi('toggleTodoCompleted', { chat, messageId: message.id, completedIds, incompletedIds });
});
addActionHandler('toggleRichMessageListItem', (global, actions, payload): ActionReturnType => {
  const {
    chatId, messageId, isScheduled, item, isChecked,
  } = payload;
  const chat = selectChat(global, chatId);
  const message = isScheduled
    ? selectScheduledMessage(global, chatId, messageId)
    : selectChatMessage(global, chatId, messageId);
  const richMessage = message?.content.richMessage;
  if (!chat || !message || !richMessage || richMessage.isPart) return;

  const blocks = checkRichListItem(richMessage.blocks, item, isChecked);
  // Update locally first, as API updates are throttled and the next click must see this one
  const messageUpdate = { content: { ...message.content, richMessage: { ...richMessage, blocks } } };
  global = isScheduled
    ? updateScheduledMessage(global, chatId, messageId, messageUpdate)
    : updateChatMessage(global, chatId, messageId, messageUpdate);
  setGlobal(global);

  void callApi('editMessage', {
    chat,
    message,
    text: '',
    richMessage: { blocks, isRtl: richMessage.isRtl },
    isAppliedLocally: true,
  });
});

addActionHandler('appendTodoList', (global, actions, payload): ActionReturnType => {
  const {
    chatId, items, messageId,
  } = payload;

  const chat = selectChat(global, chatId);
  const message = selectChatMessage(global, chatId, messageId);
  if (!chat || !message) {
    return;
  }

  callApi('appendTodoList', {
    chat,
    message,
    items,
  });
});

addActionHandler('cancelPollVote', (global, actions, payload): ActionReturnType => {
  const { chatId, messageId } = payload;
  const chat = selectChat(global, chatId);

  if (chat) {
    void callApi('sendPollVote', { chat, messageId, options: [] });
  }
});

addActionHandler('closePoll', (global, actions, payload): ActionReturnType => {
  const { chatId, messageId } = payload;
  const chat = selectChat(global, chatId);
  const message = selectChatMessage(global, chatId, messageId);
  const poll = message && selectPollFromMessage(global, message);
  if (chat && poll) {
    void callApi('closePoll', { chat, messageId, poll });
  }
});

addActionHandler('loadPollOptionResults', async (global, actions, payload): Promise<void> => {
  const {
    chat, messageId, option, offset, limit, shouldResetVoters, tabId = getCurrentTabId(),
  } = payload;

  const result = await callApi('loadPollOptionResults', {
    chat, messageId, option, offset, limit,
  });

  if (!result) {
    return;
  }

  global = getGlobal();

  const tabState = selectTabState(global, tabId);
  const { pollResults } = tabState;
  const { votesByOption } = pollResults;

  const existingVotes = !shouldResetVoters && votesByOption?.[option] ? votesByOption[option] : [];
  const newVotes = uniqueByField([...existingVotes, ...result.votes], 'peerId');

  global = updateTabState(global, {
    pollResults: {
      ...pollResults,
      votesByOption: {
        ...votesByOption,
        [option]: newVotes,
      },
      offsets: {
        ...(pollResults.offsets ? pollResults.offsets : {}),
        [option]: result.nextOffset || '',
      },
    },
  }, tabId);
  setGlobal(global);
});

addActionHandler('loadExtendedMedia', (global, actions, payload): ActionReturnType => {
  const { chatId, ids } = payload;
  const chat = selectChat(global, chatId);
  if (chat) {
    void callApi('fetchExtendedMedia', { chat, ids });
  }
});

addActionHandler('loadScheduledHistory', async (global, actions, payload): Promise<void> => {
  if (selectIsCurrentUserFrozen(global)) return;

  const { chatId } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) {
    return;
  }

  const result = await callApi('fetchScheduledHistory', { chat });
  if (!result) {
    return;
  }

  const { messages } = result;

  const byId = buildCollectionByKey(messages, 'id');
  const ids = Object.keys(byId).map(Number).sort((a, b) => b - a);

  global = getGlobal();
  global = updateScheduledMessages(global, chat.id, byId);

  const idsByThreadId = groupMessageIdsByThreadId(global, chat.id, ids, true);
  if (!ids.length) {
    global = updatePeerFullInfo(global, chat.id, { hasScheduledMessages: false });
  }

  Object.entries(idsByThreadId).forEach(([tId, newThreadScheduledIds]) => {
    const threadId = tId as ThreadId;
    global = replaceThreadLocalStateParam(global, chat.id, threadId, 'scheduledIds', newThreadScheduledIds);
  });
  setGlobal(global);
});

addActionHandler('sendScheduledMessages', (global, actions, payload): ActionReturnType => {
  const {
    chatId, id,
  } = payload;

  const chat = selectChat(global, chatId);

  if (!chat) {
    return;
  }

  void callApi('sendScheduledMessages', {
    chat,
    ids: [id],
  });
});

addActionHandler('rescheduleMessage', (global, actions, payload): ActionReturnType => {
  const {
    chatId, messageId, scheduledAt, scheduleRepeatPeriod,
  } = payload;

  const chat = selectChat(global, chatId);
  const message = chat && selectScheduledMessage(global, chat.id, messageId);
  if (!chat || !message) {
    return;
  }

  void callApi('rescheduleMessage', {
    chat,
    message,
    scheduledAt,
    scheduleRepeatPeriod,
  });
});

addActionHandler('saveVoiceWaveform', (global, actions, payload): ActionReturnType => {
  const { chatId, messageId, waveform } = payload;

  const message = selectChatMessage(global, chatId, messageId);
  const voice = message?.content.voice;
  if (!voice || voice.waveform?.length) {
    return undefined;
  }

  return updateChatMessage(global, chatId, messageId, {
    content: {
      ...message.content,
      voice: { ...voice, waveform },
    },
  });
});

addActionHandler('transcribeAudio', async (global, actions, payload): Promise<void> => {
  const { messageId, chatId } = payload;

  const chat = selectChat(global, chatId);

  if (!chat) return;

  const message = selectChatMessage(global, chatId, messageId);
  const voice = message?.content.voice;
  if (voice && selectIsVoiceTranscriptionLocal(global)) {
    await transcribeVoiceOnDevice(chat, message, voice);
    return;
  }

  global = updateChatMessage(global, chatId, messageId, {
    transcriptionId: '',
  });

  setGlobal(global);

  const result = await callApi('transcribeAudio', { chat, messageId });

  global = getGlobal();
  global = updateChatMessage(global, chatId, messageId, {
    transcriptionId: result,
    isTranscriptionError: !result,
  });

  setGlobal(global);
});

async function transcribeVoiceOnDevice(chat: ApiChat, message: ApiMessage, voice: ApiVoice) {
  const { chatId, id: messageId } = message;
  const transcriptionId = `local-${chatId}-${messageId}`;
  const updateTranscription = (text: string, isPending: boolean, isError?: boolean) => {
    let global = getGlobal();
    global = updateChatMessage(global, chatId, messageId, { transcriptionId, isTranscriptionError: isError });
    global = {
      ...global,
      transcriptions: { ...global.transcriptions, [transcriptionId]: { transcriptionId, text, isPending } },
    };
    setGlobal(global);
  };

  updateTranscription('', true);

  const words: SpeechWord[] = [];
  const result = await (async () => {
    const url = await mediaLoader.fetch(getVoiceMediaHash(voice, 'inline')!, ApiMediaFormat.BlobUrl);
    const pcm = url ? await decodeSpeechAudio(await fetchBlob(url)) : undefined;
    return pcm && transcribeSpeech(pcm, {
      peer: chat,
      canDownload: true,
      onWords: (piece) => {
        words.push(...piece);
        updateTranscription(joinWords(words), true);
      },
    });
  })().catch(() => undefined);

  const text = result && !('error' in result) ? joinWords(result.words).trim() : '';
  updateTranscription(text, false, !text);
}

addActionHandler('loadCustomEmojis', async (global, actions, payload): Promise<void> => {
  const { ids, ignoreCache } = payload;
  const newCustomEmojiIds = ignoreCache ? ids
    : unique(ids.filter((documentId) => !selectCustomEmoji(global, documentId)));
  const customEmoji = await callApi('fetchCustomEmoji', {
    documentId: newCustomEmojiIds,
  });
  if (!customEmoji) return;

  global = getGlobal();
  global = {
    ...global,
    customEmojis: {
      ...global.customEmojis,
      byId: {
        ...global.customEmojis.byId,
        ...buildCollectionByKey(customEmoji, 'id'),
      },
    },
  };
  setGlobal(global);
});

addActionHandler('forwardMessages', (global, actions, payload): ActionReturnType => {
  const {
    isSilent, scheduledAt, scheduleRepeatPeriod, tabId = getCurrentTabId(),
  } = payload;
  const { toChatId, toThreadId = MAIN_THREAD_ID } = selectTabState(global, tabId).forwardMessages;
  const toChat = toChatId ? selectChat(global, toChatId) : undefined;
  if (!toChat) return;

  // `sendMessage` advances the gradient for forwards-with-comment, which go through it instead
  if (!scheduledAt) {
    actions.animateMessageSending({ chatId: toChat.id, threadId: toThreadId, tabId });
  }

  executeForwardMessages(global, { chat: toChat, isSilent, scheduledAt, scheduleRepeatPeriod }, tabId);
});

async function executeForwardMessages(global: GlobalState, sendParams: SendMessageParams, tabId: number) {
  const { forwardMessages } = selectTabState(global, tabId);
  const {
    fromChatId, messageIds, toChatId, withMyScore, noAuthors, noCaptions, toThreadId = MAIN_THREAD_ID,
  } = forwardMessages;
  const { messagePriceInStars, isSilent, scheduledAt, scheduleRepeatPeriod, effectId, attachments } = sendParams;
  const isForwardOnly = !sendParams.text && !sendParams.richMessage && !attachments?.length;
  const forwardEffectId = isForwardOnly ? effectId : undefined;

  const isCurrentUserPremium = selectIsCurrentUserPremium(global);
  const isToMainThread = toThreadId === MAIN_THREAD_ID;

  const fromChat = fromChatId ? selectChat(global, fromChatId) : undefined;
  const toChat = toChatId ? selectChat(global, toChatId) : undefined;

  const messages = fromChatId && messageIds
    ? messageIds
      .sort((a, b) => a - b)
      .map((id) => selectChatMessageOrEphemeral(global, fromChatId, id)).filter(Boolean)
    : undefined;

  if (!fromChat || !toChat || !messages || (toThreadId && !isToMainThread && !toChat.isForum)) {
    return undefined;
  }

  const privateForwardName = selectUserFullInfo(global, fromChat.id)?.privateForwardName;
  const sendAs = selectSendAs(global, toChatId!);
  const draft = selectDraft(global, toChatId!, toThreadId || MAIN_THREAD_ID);
  const lastMessageId = selectChatLastMessageId(global, toChat.id);
  const localMessages: SendMessageParams[] = [];

  const [realMessages, serviceMessages] = partition(messages, (m) => !isServiceNotificationMessage(m));
  const forwardableRealMessages = realMessages.filter((message) => selectCanForwardMessage(global, message));
  const [ephemeralMessages, regularMessages] = partition(forwardableRealMessages, (message) => message.isEphemeral);
  for (const messagesToForward of [regularMessages, ephemeralMessages]) {
    if (!messagesToForward.length) continue;

    const messageSlices = global.config?.maxForwardedCount
      ? splitMessagesForForwarding(messagesToForward, global.config.maxForwardedCount)
      : [messagesToForward];
    for (const slice of messageSlices) {
      const forwardParams: ForwardMessagesParams = {
        fromChat,
        toChat,
        toThreadId,
        messages: slice,
        isSilent,
        scheduledAt,
        scheduleRepeatPeriod,
        sendAs,
        withMyScore,
        // A widget always shows which bot it is from: the server keeps its forward header (widget-sandbox sdk-v1 §5.11)
        noAuthors: noAuthors && !slice.some((message) => message.content.widget),
        noCaptions,
        privateForwardName,
        isCurrentUserPremium,
        wasDrafted: Boolean(draft),
        lastMessageId,
        messagePriceInStars,
        effectId: forwardEffectId,
      };

      if (!messagePriceInStars) {
        callApi('forwardMessages', forwardParams);
      } else {
        const forwardedLocalMessagesSlice = await callApi('forwardMessagesLocal', forwardParams);
        localMessages.push({
          ...sendParams,
          forwardParams: { ...forwardParams, forwardedLocalMessagesSlice },
          forwardedLocalMessagesSlice,
        });
      }
    }
  }

  for (const message of serviceMessages) {
    const { text, entities } = message.content.text || {};
    const { sticker } = message.content;

    const replyInfo = selectMessageReplyInfo(global, toChat.id, toThreadId);

    const params: SendMessageParams = {
      chat: toChat,
      replyInfo,
      text,
      entities,
      sticker,
      isSilent,
      scheduledAt,
      scheduleRepeatPeriod,
      sendAs,
      lastMessageId,
      messagePriceInStars,
    };

    await sendMessageOrReduceLocal(global, params, localMessages);
  }

  global = getGlobal();
  if (selectTabState(global, tabId).forwardMessages === forwardMessages) {
    global = updateTabState(global, {
      forwardMessages: {},
      isShareMessageModalShown: false,
    }, tabId);
    setGlobal(global);
  }
  return localMessages;
}

function cleanupExpiredMessagesForChat(
  actions: RequiredGlobalActions,
  chatId: string,
  messageIds?: number[],
) {
  const global = getGlobal();
  const byId = selectChatMessages(global, chatId);
  if (!byId) return;

  const serverTime = getServerTime();
  const messages = messageIds
    ? messageIds.map((id) => byId[id]).filter(Boolean)
    : Object.values(byId);

  const expiredIds: number[] = [];
  let closestExpiresAt: number | undefined;

  messages.forEach((message) => {
    if (!message.ttlPeriod) return;

    const expiresAt = message.date + message.ttlPeriod;
    if (expiresAt <= serverTime) {
      expiredIds.push(message.id);
    } else if (!closestExpiresAt || expiresAt < closestExpiresAt) {
      closestExpiresAt = expiresAt;
    }
  });

  if (expiredIds.length) {
    deleteMessages(global, chatId, expiredIds, actions);
  }

  const current = ttlCleanupTimersByChatId.get(chatId);

  if (messageIds) {
    // Incremental pass: only tighten the timer, the scheduled full pass covers the rest
    if (closestExpiresAt && (!current || closestExpiresAt < current.expiresAt)) {
      scheduleTtlCleanup(actions, chatId, closestExpiresAt, serverTime);
    }
    return;
  }

  if (current) {
    clearTimeout(current.timer);
    ttlCleanupTimersByChatId.delete(chatId);
  }

  if (closestExpiresAt === undefined) return;

  scheduleTtlCleanup(actions, chatId, closestExpiresAt, serverTime);
}

function scheduleTtlCleanup(
  actions: RequiredGlobalActions,
  chatId: string,
  expiresAt: number,
  serverTime: number,
) {
  const current = ttlCleanupTimersByChatId.get(chatId);
  if (current) {
    clearTimeout(current.timer);
  }

  const delay = Math.min(
    (expiresAt - serverTime) * SECOND_IN_MS + TTL_CLEANUP_DELAY_BUFFER,
    TTL_CLEANUP_MAX_DELAY,
  );
  const timer = window.setTimeout(() => {
    ttlCleanupTimersByChatId.delete(chatId);
    actions.cleanupExpiredTtlMessages({ chatId });
  }, delay);
  ttlCleanupTimersByChatId.set(chatId, { timer, expiresAt });
}

async function loadViewportMessages<T extends GlobalState>(
  global: T,
  chat: ApiChat,
  threadId: ThreadId,
  offsetId: number | undefined,
  direction: LoadMoreDirection,
  isOutlying = false,
  isBudgetPreload = false,
  onLoaded?: NoneToVoidFunction,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
) {
  const chatId = chat.id;

  let addOffset: number | undefined;
  let sliceSize = MESSAGE_LIST_SLICE;
  switch (direction) {
    case LoadMoreDirection.Backwards:
      if (offsetId) {
        addOffset = -1;
        sliceSize += 1;
      } else {
        addOffset = undefined;
      }
      break;
    case LoadMoreDirection.Around:
      addOffset = -(Math.round(MESSAGE_LIST_SLICE / 2) + 1);
      break;
    case LoadMoreDirection.Forwards:
      addOffset = -(MESSAGE_LIST_SLICE + 1);
      if (offsetId) {
        sliceSize += 1;
      }
      break;
  }

  global = getGlobal();

  const currentUserId = global.currentUserId!;
  const isSavedDialog = getIsSavedDialog(chatId, threadId, currentUserId);
  const realChatId = isSavedDialog ? String(threadId) : chatId;

  const result = await callApi('fetchMessages', {
    chat: selectChat(global, realChatId)!,
    offsetId,
    addOffset,
    limit: sliceSize,
    threadId,
    isSavedDialog,
  });

  if (!result) {
    return;
  }

  const {
    messages, count, topics,
  } = result;

  global = getGlobal();

  const localTypingDrafts = selectThreadLocalStateParam(global, chatId, threadId, 'typingDraftIdByRandomId');
  const typingDraftMessages = localTypingDrafts ? Object.values(localTypingDrafts)
    .map((id) => selectChatMessage(global, chatId, id))
    .filter(Boolean) : [];
  const localMessages = chatId === SERVICE_NOTIFICATIONS_USER_ID
    ? global.serviceNotifications.filter(({ isDeleted }) => !isDeleted).map(({ message }) => message)
    : typingDraftMessages;
  const allMessages = ([] as ApiMessage[]).concat(messages, localMessages);
  const byId = buildCollectionByKey(allMessages, 'id');
  const ids = Object.keys(byId).map(Number);

  if (threadId !== MAIN_THREAD_ID && !getIsSavedDialog(chatId, threadId, global.currentUserId)) {
    const threadFirstMessageId = selectFirstMessageId(global, chatId, threadId);
    if ((!ids[0] || threadFirstMessageId === ids[0]) && threadFirstMessageId !== threadId) {
      const threadTopMessage = selectChatMessage(global, chatId, Number(threadId));
      const groupedIds = threadTopMessage?.groupedId
        ? selectMessageIdsByGroupId(global, chatId, threadTopMessage.groupedId)
        : undefined;

      if (groupedIds && groupedIds.length > 1) {
        ids.unshift(...groupedIds);
      } else {
        ids.unshift(Number(threadId));
      }
    }
  }

  global = addChatMessagesById(global, chatId, byId);
  global = isOutlying
    ? updateOutlyingLists(global, chatId, threadId, ids)
    : updateListedIds(global, chatId, threadId, ids);

  let listedIds = selectListedIds(global, chatId, threadId);
  const outlyingList = offsetId ? selectOutlyingListByMessageId(global, chatId, threadId, offsetId) : undefined;

  if (isOutlying && listedIds && outlyingList) {
    if (!outlyingList.length || areSortedArraysIntersecting(listedIds, outlyingList)) {
      global = updateListedIds(global, chatId, threadId, outlyingList);
      listedIds = selectListedIds(global, chatId, threadId);
      global = removeOutlyingList(global, chatId, threadId, outlyingList);
      isOutlying = false;
    }
  }

  if (!isBudgetPreload) {
    const historyIds = isOutlying && outlyingList ? outlyingList : listedIds;
    if (historyIds) {
      const { newViewportIds } = getViewportSlice(historyIds, offsetId, direction);
      global = safeReplaceViewportIds(global, chatId, threadId, newViewportIds, tabId);
    }
  }

  if (count !== undefined) {
    global = updateThreadInfoMessagesCount(global, chat.id, threadId, count);
  }

  topics.forEach((topicState) => {
    global = updateTopicWithState(global, chat.id, topicState);
  });

  setGlobal(global);
  onLoaded?.();

  getActions().cleanupExpiredTtlMessages({ chatId, messageIds: ids });
}

function findClosestIndex(sourceIds: number[], offsetId: number) {
  if (offsetId < sourceIds[0]) {
    return 0;
  }

  if (offsetId > sourceIds[sourceIds.length - 1]) {
    return sourceIds.length - 1;
  }

  return sourceIds.findIndex((id, i) => (
    id === offsetId
    || (id < offsetId && sourceIds[i + 1] > offsetId)
  ));
}

function getViewportSlice(
  sourceIds: number[],
  offsetId: number | undefined,
  direction: LoadMoreDirection,
) {
  const { length } = sourceIds;
  const index = offsetId ? findClosestIndex(sourceIds, offsetId) : -1;
  const isBackwards = direction === LoadMoreDirection.Backwards;
  const isAround = direction === LoadMoreDirection.Around;
  const indexForDirection = isBackwards ? index : (index + 1) || length;
  const sliceSize = isAround ? Math.round(MESSAGE_LIST_SLICE / 2) : MESSAGE_LIST_SLICE;
  const from = indexForDirection - sliceSize;
  const to = indexForDirection + sliceSize - 1;
  const newViewportIds = sourceIds.slice(Math.max(0, from), to + 1);

  let areSomeLocal;
  let areAllLocal;
  switch (direction) {
    case LoadMoreDirection.Backwards:
      areSomeLocal = indexForDirection >= 0;
      areAllLocal = from >= 0;
      break;
    case LoadMoreDirection.Forwards:
      areSomeLocal = indexForDirection < length;
      areAllLocal = to <= length - 1;
      break;
    case LoadMoreDirection.Around:
    default:
      areSomeLocal = newViewportIds.length > 0;
      areAllLocal = newViewportIds.length === MESSAGE_LIST_SLICE;
      break;
  }

  return { newViewportIds, areSomeLocal, areAllLocal };
}

export async function getPeerStarsForMessage<T extends GlobalState>(
  global: T,
  peerId: string,
): Promise<number | undefined> {
  if (!selectIsPeerPaidMessagesStarsUnknown(global, peerId)) {
    return selectPeerPaidMessagesStars(global, peerId);
  }

  return callApi('fetchPaidMessagesStarsAmount', selectUser(global, peerId)!);
}

export function getStarsToPay(peerStars: number | undefined, confirmedStars = 0) {
  return Math.min(peerStars || 0, confirmedStars) || undefined;
}

export function handlePaidMessageSendError<T extends GlobalState>(
  global: T, actions: RequiredGlobalActions, chatId: string, error: string,
) {
  if (!error.startsWith('ALLOW_PAYMENT_REQUIRED_') || chatIdsWithPriceRefresh.has(chatId)) return;

  chatIdsWithPriceRefresh.add(chatId);
  onTickEnd(() => chatIdsWithPriceRefresh.delete(chatId));

  if (isUserId(chatId)) {
    actions.loadFullUser({ userId: chatId });
  } else {
    actions.loadFullChat({ chatId, force: true });
  }
  Object.values(global.byTabId).forEach(({ id: tabId }) => {
    actions.showNotification({
      localId: PAID_MESSAGE_PRICE_CHANGED_LOCAL_ID,
      message: { key: 'PaidMessagePriceChanged' },
      tabId,
    });
  });
}

async function sendMessageOrReduceLocal<T extends GlobalState>(
  global: T,
  sendParams: SendMessageParams,
  localMessages: SendMessageParams[],
) {
  if (!sendParams.messagePriceInStars) {
    sendMessage(global, sendParams);
  } else {
    const message = sendParams.localMessage || await callApi('sendMessageLocal', sendParams);
    if (message) {
      localMessages.push({
        ...sendParams,
        localMessage: message,
      });
    }
  }
}

async function sendWithVideoProcessing<T extends GlobalState>(
  global: T,
  sends: SendMessageParams[],
  localMessages: SendMessageParams[],
  tabId: number,
) {
  if (!sends.some(({ attachment }) => attachment?.videoProcessing)) {
    for (const sendParams of sends) {
      await sendMessageOrReduceLocal(global, sendParams, localMessages);
    }
    return;
  }

  const withLocalMessages: SendMessageParams[] = [];
  for (const sendParams of sends) {
    const localMessage = await callApi('sendMessageLocal', sendParams);
    if (localMessage) withLocalMessages.push({ ...sendParams, localMessage });
  }

  withLocalMessages.forEach(({ attachment, localMessage }) => {
    if (!attachment?.videoProcessing) return;
    setUploadProgress(getMessageKey(localMessage!), 0);
  });

  let pendingGroup: SendMessageParams[] = [];
  // A dropped item's caption moves to the next surviving singleton or to the last item of the next album
  let orphanSend: SendMessageParams | undefined;
  const dropSend = (sendParams: SendMessageParams) => {
    clearProcessedVideoProgress(getMessageKey(sendParams.localMessage!));
    if (sendParams.text && sendParams.attachment) orphanSend = sendParams;
  };
  const takeOrphanCaption = (sendParams: SendMessageParams): SendMessageParams => {
    if (!orphanSend) return sendParams;

    const { text, entities, localMessage: orphanMessage } = orphanSend;
    if (hasLocalMessage(orphanSend)) updateLocalMessageContent(orphanMessage!, omit(orphanMessage!.content, ['text']));
    orphanSend = undefined;
    const { localMessage } = sendParams;
    const content = { ...localMessage!.content, text: orphanMessage!.content.text };
    return { ...sendParams, text, entities, localMessage: updateLocalMessageContent(localMessage!, content) };
  };
  const flushPendingGroup = async () => {
    const group = pendingGroup.filter((sendParams) => {
      if (hasLocalMessage(sendParams)) return true;
      dropSend(sendParams);
      return false;
    });
    pendingGroup = [];

    const lastIndex = group.length - 1;
    if (lastIndex >= 0) group[lastIndex] = takeOrphanCaption(group[lastIndex]);
    if (group.length === 1) group[0] = { ...group[0], groupedId: undefined };

    for (const sendParams of group) {
      await sendMessageOrReduceLocal(global, sendParams, localMessages);
    }
  };

  for (const sendParams of withLocalMessages) {
    if (pendingGroup.length && pendingGroup[0].groupedId !== sendParams.groupedId) {
      await flushPendingGroup();
    }

    let prepared: SendMessageParams | undefined = hasLocalMessage(sendParams) ? sendParams : undefined;
    if (prepared && sendParams.attachment?.videoProcessing) {
      try {
        prepared = await processVideoSend(sendParams);
      } catch {
        prepared = undefined;
        const { chatId, id, isScheduled } = sendParams.localMessage!;
        getActions().apiUpdate({
          '@type': isScheduled ? 'updateScheduledMessageSendFailed' : 'updateMessageSendFailed',
          chatId,
          localId: id,
          error: VIDEO_PROCESSING_FAILED_ERROR,
        });
        getActions().showNotification({ message: { key: 'VideoProcessingFailed' }, tabId });
      }
    }
    if (!prepared || !hasLocalMessage(prepared)) {
      dropSend(sendParams);
      continue;
    }

    if (prepared.groupedId) {
      pendingGroup.push(prepared);
    } else {
      await sendMessageOrReduceLocal(global, takeOrphanCaption(prepared), localMessages);
    }
  }

  await flushPendingGroup();
}

function hasLocalMessage({ localMessage }: SendMessageParams) {
  return getIsMessageAlive(localMessage!);
}

function getIsMessageAlive({ chatId, id, isScheduled }: ApiMessage) {
  const global = getGlobal();
  const message = isScheduled
    ? selectScheduledMessage(global, chatId, id) : selectChatMessageOrEphemeral(global, chatId, id);
  return Boolean(message && !message.isDeleting);
}

function clearProcessedVideoProgress(messageKey: MessageKey) {
  processedVideoMessageKeys.delete(messageKey);
  setUploadProgress(messageKey, undefined);
}

async function processVideoSend(sendParams: SendMessageParams) {
  const { attachment, localMessage } = sendParams;
  const processedAttachment = await processMessageVideo(localMessage!, attachment!);
  if (!processedAttachment) return undefined;

  return {
    ...sendParams,
    attachment: processedAttachment,
    localMessage: updateLocalMessageContent(localMessage!, buildProcessedContent(localMessage!, processedAttachment)),
  };
}

function buildProcessedContent(localMessage: ApiMessage, processedAttachment: ApiAttachment): MediaContent {
  const { video, ...media } = buildUploadingMedia(processedAttachment);

  return {
    ...omit(localMessage.content, ['photo', 'document']),
    ...media,
    video: video ? { ...video, previewBlobUrl: processedAttachment.previewBlobUrl } : undefined,
  };
}

async function processMessageVideo(message: ApiMessage, attachment: ApiAttachment) {
  const messageKey = getMessageKey(message);
  let processedAttachment: ApiAttachment | undefined;

  try {
    processedAttachment = await processVideoAttachment(messageKey, attachment, (progress) => (
      setUploadProgress(messageKey, progress * VIDEO_PROCESSING_PROGRESS_SHARE)
    ));
    if (processedAttachment && !getIsMessageAlive(message)) {
      revokeAttachmentUrls(processedAttachment, [attachment]);
      processedAttachment = undefined;
    }
    return processedAttachment;
  } finally {
    if (processedAttachment) processedVideoMessageKeys.add(messageKey);
    setUploadProgress(messageKey, processedAttachment ? VIDEO_PROCESSING_PROGRESS_SHARE : undefined);
  }
}

function updateLocalMessageContent(localMessage: ApiMessage, content: MediaContent): ApiMessage {
  getActions().apiUpdate({
    '@type': localMessage.isScheduled ? 'updateScheduledMessage' : 'updateMessage',
    chatId: localMessage.chatId,
    id: localMessage.id,
    message: { content },
    isFull: false,
  });

  return { ...localMessage, content };
}

function setUploadProgress(messageKey: MessageKey, progress: number | undefined) {
  let global = getGlobal();
  global = updateUploadByMessageKey(global, messageKey, progress);
  setGlobal(global);
}

async function sendMessage<T extends GlobalState>(global: T, params: SendMessageParams) {
  // @optimization
  if (params.replyInfo || IS_IOS) {
    await rafPromise();
  }

  await sendWithUploadProgress(global, Boolean(params.attachment), (progressCallback) => (
    callApi('sendMessage', params, progressCallback)
  ), params.localMessage);

  const {
    chat, attachment, messageList, shouldClearDraft, sentAt,
  } = params;
  if (!attachment || !messageList || !shouldClearDraft) return;

  // The request has cleared the server draft, which could already hold the text typed during the upload
  global = getGlobal();
  const draft = selectDraft(global, messageList.chatId, messageList.threadId);
  if ((!draft?.text && !draft?.richMessage) || draft.replyInfo?.type === 'ephemeral') return;
  if (draft.date! < sentAt!) return; // The sent caption, loaded again from the server during the upload

  await callApi('saveDraft', { chat: chat!, draft, replyInfo: draft.replyInfo });
}

export async function sendEphemeralMessages<T extends GlobalState>(
  global: T,
  {
    chat,
    receiver,
    text,
    entities,
    richMessage,
    replyInfo,
    attachments,
    sticker,
    gif,
    topMsgId,
    tabId,
  }: SendEphemeralMessagesParams,
) {
  if (sticker || gif || !attachments?.length) {
    await callApi('sendEphemeralMessage', {
      chat,
      receiver,
      text,
      entities,
      richMessage,
      replyInfo,
      sticker,
      gif,
      topMsgId,
    });
    return;
  }

  let hasSentCaption = false;
  let captionPlaceholder: ApiMessage | undefined;
  for (const attachment of attachments) {
    if (captionPlaceholder) {
      removeEphemeralCaption(captionPlaceholder);
      captionPlaceholder = undefined;
    }

    const sendParams = {
      chat,
      receiver,
      text: hasSentCaption ? undefined : text,
      entities: hasSentCaption ? undefined : entities,
      richMessage: hasSentCaption ? undefined : richMessage,
      replyInfo,
      attachment,
      topMsgId,
    };
    let localMessage: ApiMessage | undefined;
    let preparedAttachment: ApiAttachment | undefined = attachment;
    if (attachment.videoProcessing) {
      localMessage = await callApi('sendEphemeralMessageLocal', sendParams);
      if (!localMessage) continue;

      // A failed or cancelled item keeps its placeholder, and the caption moves to the next item
      preparedAttachment = await processEphemeralVideo(localMessage, attachment, tabId);
      if (!preparedAttachment) {
        if (sendParams.text || sendParams.richMessage) captionPlaceholder = localMessage;
        continue;
      }

      localMessage = { ...localMessage, content: buildProcessedContent(localMessage, preparedAttachment) };
      getActions().apiUpdate({ '@type': 'updateEphemeralMessage', message: localMessage });
    }

    const result = await sendWithUploadProgress(global, true, (progressCallback) => (
      callApi('sendEphemeralMessage', { ...sendParams, attachment: preparedAttachment, localMessage }, progressCallback)
    ), localMessage);
    if (!result) return;
    hasSentCaption = true;
  }
}

async function processEphemeralVideo(localMessage: ApiMessage, attachment: ApiAttachment, tabId?: number) {
  setUploadProgress(getMessageKey(localMessage), 0);

  try {
    return await processMessageVideo(localMessage, attachment);
  } catch {
    getActions().apiUpdate({
      '@type': 'updateEphemeralMessage',
      message: { ...localMessage, sendingState: 'messageSendingStateFailed' },
    });
    getActions().showNotification({ message: { key: 'VideoProcessingFailed' }, tabId });
    return undefined;
  }
}

function removeEphemeralCaption({ chatId, id }: ApiMessage) {
  const global = getGlobal();
  const message = selectEphemeralMessage(global, chatId, id);
  if (!message) return;

  getActions().apiUpdate({
    '@type': 'updateEphemeralMessage',
    message: { ...message, content: omit(message.content, ['text', 'richMessage']) },
  });
}

async function sendWithUploadProgress<T extends GlobalState, TResult>(
  global: T,
  hasAttachment: boolean,
  send: (progressCallback?: ApiOnProgress) => Promise<TResult>,
  message?: ApiMessage,
) {
  if (!hasAttachment) return send();

  let currentMessageKey = message && getMessageKey(message);
  const startProgress = currentMessageKey && processedVideoMessageKeys.delete(currentMessageKey)
    ? VIDEO_PROCESSING_PROGRESS_SHARE : 0;
  const progressCallback: ApiOnProgress = (progress, messageKey: MessageKey) => {
    if (!currentMessageKey) {
      currentMessageKey = messageKey;
      uploadProgressCallbacks.set(messageKey, progressCallback);
    }

    global = getGlobal();
    global = updateUploadByMessageKey(global, messageKey, startProgress + (1 - startProgress) * progress);
    setGlobal(global);
  };
  if (currentMessageKey) uploadProgressCallbacks.set(currentMessageKey, progressCallback);

  try {
    return await send(progressCallback);
  } finally {
    if (currentMessageKey) {
      global = getGlobal();
      global = updateUploadByMessageKey(global, currentMessageKey, undefined);
      setGlobal(global);

      if (uploadProgressCallbacks.get(currentMessageKey) === progressCallback) {
        uploadProgressCallbacks.delete(currentMessageKey);
      }
    }
  }
}

function cancelMessageUpload(message: ApiMessage) {
  const progressCallback = uploadProgressCallbacks.get(getMessageKey(message));
  if (progressCallback) cancelApiProgress(progressCallback);
}

function sendMessagesWithNotification(allSendParams: SendMessageParams[]) {
  if (!allSendParams[0]?.chat) return;
  const starsForOneMessage = allSendParams[0].messagePriceInStars;
  const sendParams = allSendParams.filter((params) => {
    if (!params.localMessage || hasLocalMessage(params)) return true;
    clearProcessedVideoProgress(getMessageKey(params.localMessage));
    return false;
  });
  if (!sendParams.length) return;
  if (!starsForOneMessage) {
    getActions().sendMessages({ sendParams });
    return;
  }
  const messageIdsForUndo = sendParams.reduce((ids, params) => {
    if (params.localMessage?.id) {
      ids.push(params.localMessage.id);
    } else if (params.forwardedLocalMessagesSlice?.localMessages) {
      const forwardedIds = Object.values(params.forwardedLocalMessagesSlice.localMessages)
        .map((forwardedMessage) => forwardedMessage.id)
        .filter(Boolean);
      ids.push(...forwardedIds);
    }
    return ids;
  }, [] as number[]);

  const localForwards = sendParams[0]?.forwardedLocalMessagesSlice?.localMessages;
  const firstMessage = sendParams[0]?.localMessage
    || (localForwards && Object.values(localForwards)[0]);
  if (!firstMessage) return;

  const messagesCount = messageIdsForUndo.length;

  const firstSendParam = sendParams[0];
  let storySendMessage: RegularLangFnParameters | undefined;
  if (sendParams.length === 1 && firstSendParam.isStoryReply) {
    const { gif, sticker, isReaction } = firstSendParam;

    if (gif) {
      storySendMessage = { key: 'MessageSentPaidToastTitle', variables: { count: 1 }, options: { pluralValue: 1 } };
    } else if (sticker) {
      storySendMessage = { key: 'StoryTooltipStickerSent' };
    } else if (isReaction) {
      storySendMessage = { key: 'StoryTooltipReactionSent' };
    }
  }

  const titleKey: RegularLangFnParameters = storySendMessage || {
    key: 'MessageSentPaidToastTitle',
    variables: { count: messagesCount },
    options: { pluralValue: messagesCount },
  };

  getActions().sendMessages({ sendParams });

  getActions().showNotification({
    localId: getMessageKey(firstMessage),
    title: titleKey,
    message: {
      key: 'MessageSentPaidToastText',
      variables: { amount: formatStarsAsText(getTranslationFn(), starsForOneMessage * messagesCount) },
    },
    icon: 'star',
    shouldUseCustomIcon: true,
    type: 'paidMessage',
  });
}

addActionHandler('sendMessages', async (global, actions, payload): Promise<void> => {
  const { sendParams } = payload;
  await Promise.all(sendParams.map(async (params) => {
    if (params.forwardedLocalMessagesSlice && params.forwardParams) {
      await rafPromise();
      await callApi('forwardApiMessages', params.forwardParams);
    } else {
      await sendMessage(global, params);
    }
  }));
  if (sendParams.length > 0 && sendParams[0].messagePriceInStars) actions.loadStarStatus();
});

addActionHandler('loadPinnedMessages', async (global, actions, payload): Promise<void> => {
  const { chatId, threadId } = payload;
  const chat = selectChat(global, chatId);
  if (!chat || getIsSavedDialog(chatId, threadId, global.currentUserId)) {
    return;
  }

  const result = await callApi('fetchPinnedMessages', { chat, threadId });
  if (!result) {
    return;
  }

  const { messages } = result;

  const byId = buildCollectionByKey(messages, 'id');
  const ids = Object.keys(byId).map(Number).sort((a, b) => b - a);

  global = getGlobal();
  global = addChatMessagesById(global, chat.id, byId);
  global = safeReplacePinnedIds(global, chat.id, threadId, ids);
  setGlobal(global);
});

addActionHandler('loadSeenBy', async (global, actions, payload): Promise<void> => {
  const { chatId, messageId } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) {
    return;
  }

  const result = await callApi('fetchSeenBy', { chat, messageId });
  if (!result) {
    return;
  }

  global = getGlobal();
  global = updateChatMessage(global, chatId, messageId, {
    seenByDates: result,
  });
  setGlobal(global);
});

addActionHandler('saveDefaultSendAs', (global, actions, payload): ActionReturnType => {
  const { chatId, sendAsId } = payload;
  const chat = selectChat(global, chatId);
  const sendAsChat = selectChat(global, sendAsId) || selectUser(global, sendAsId);
  if (!chat || !sendAsChat) {
    return undefined;
  }

  void callApi('saveDefaultSendAs', { sendAs: sendAsChat, chat });

  return updateChatFullInfo(global, chatId, { sendAsId });
});

addActionHandler('loadSendAs', async (global, actions, payload): Promise<void> => {
  const { chatId } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) {
    return;
  }

  const result = await callApi('fetchSendAs', { chat });
  if (!result) {
    global = getGlobal();
    global = updateChat(global, chatId, {
      sendAsPeerIds: [],
    });
    setGlobal(global);

    return;
  }

  global = getGlobal();
  global = updateChat(global, chatId, { sendAsPeerIds: result });
  setGlobal(global);
});

addActionHandler('loadSendPaidReactionsAs', async (global, actions, payload): Promise<void> => {
  const { chatId } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) {
    return;
  }

  const result = await callApi('fetchSendAs', { chat, isForPaidReactions: true });
  if (!result) {
    global = getGlobal();
    global = updateChat(global, chatId, {
      sendPaidReactionsAsPeerIds: [],
    });
    setGlobal(global);

    return;
  }

  global = getGlobal();
  global = updateChat(global, chatId, { sendPaidReactionsAsPeerIds: result });
  setGlobal(global);
});

addActionHandler('loadSponsoredMessages', async (global, actions, payload): Promise<void> => {
  if (selectIsCurrentUserFrozen(global)) return;

  const { peerId } = payload;
  const peer = selectPeer(global, peerId);
  if (!peer) {
    return;
  }

  if (isApiPeerUser(peer) && selectIsChatBotNotStarted(global, peer.id)) {
    return;
  }

  const result = await callApi('fetchSponsoredMessages', { peer });
  if (!result) {
    return;
  }

  global = getGlobal();
  global = updateSponsoredMessage(global, peerId, result.messages[0]);
  setGlobal(global);
});

addActionHandler('viewSponsored', (global, actions, payload): ActionReturnType => {
  const { randomId } = payload;

  void callApi('viewSponsoredMessage', { random: randomId });
});

addActionHandler('clickSponsored', (global, actions, payload): ActionReturnType => {
  const { randomId, isMedia, isFullscreen } = payload;

  void callApi('clickSponsoredMessage', {
    random: randomId, isMedia, isFullscreen,
  });
});

addActionHandler('reportSponsored', async (global, actions, payload): Promise<void> => {
  const {
    peerId, randomId, option = '', tabId = getCurrentTabId(),
  } = payload;

  const result = await callApi('reportSponsoredMessage', { randomId, option });

  if (!result) return;

  if (result.type === 'premiumRequired') {
    actions.openPremiumModal({ initialSection: 'no_ads', tabId });
    actions.closeReportAdModal({ tabId });
    return;
  }

  if (result.type === 'reported' || result.type === 'hidden') {
    actions.showNotification({
      message: {
        key: result.type === 'reported' ? 'AdReported' : 'AdHidden',
        options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
      },
      tabId,
    });
    actions.closeReportAdModal({ tabId });

    global = getGlobal();
    global = removeNewsFeedAd(global, randomId, tabId);
    if (peerId) {
      global = deleteSponsoredMessage(global, peerId);
    } else if (selectTabState(global, tabId).globalSearch.sponsoredPeer?.randomId === randomId) {
      global = updateGlobalSearch(global, {
        sponsoredPeer: undefined,
      }, tabId);
    }
    setGlobal(global);
    return;
  }

  if (result.type === 'selectOption') {
    global = getGlobal();
    const oldSections = selectTabState(global, tabId).reportAdModal?.sections;
    const selectedOption = oldSections?.[oldSections.length - 1]?.options.find((o) => o.option === option);
    const newSection = {
      title: result.title,
      options: result.options,
      subtitle: selectedOption?.text,
    };
    global = updateTabState(global, {
      reportAdModal: {
        chatId: peerId,
        randomId,
        sections: oldSections ? [...oldSections, newSection] : [newSection],
      },
    }, tabId);
    setGlobal(global);
  }
});

addActionHandler('hideSponsored', async (global, actions, payload): Promise<void> => {
  const { tabId = getCurrentTabId() } = payload || {};
  const isCurrentUserPremium = selectIsCurrentUserPremium(global);
  if (!isCurrentUserPremium) {
    actions.openPremiumModal({ initialSection: 'no_ads', tabId });
    return;
  }

  const result = await callApi('toggleSponsoredMessages', { enabled: false });
  if (!result) return;
  global = getGlobal();
  global = updateUserFullInfo(global, global.currentUserId!, {
    areAdsEnabled: false,
  });
  setGlobal(global);
  actions.showNotification({
    message: {
      key: 'AdHidden',
      options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
    },
    tabId,
  });
});

addActionHandler('loadUnreadMentions', async (global, actions, payload): Promise<void> => {
  const { chatId, threadId = MAIN_THREAD_ID, offsetId } = payload;

  const chat = selectChat(global, chatId);
  if (!chat) return;

  const result = await callApi('fetchUnreadMentions', {
    chat,
    threadId: threadId !== MAIN_THREAD_ID ? threadId : undefined,
    offsetId,
  });

  if (!result) return;

  const { messages, topics, totalCount } = result;

  global = getGlobal();
  global = updateUnreadCounters({
    global,
    chatId,
    threadId,
    messages,
    topics,
    totalCount,
    unreadCountKey: 'unreadMentionsCount',
  });

  setGlobal(global);
});

addActionHandler('loadUnreadPollVotes', async (global, actions, payload): Promise<void> => {
  const { chatId, threadId = MAIN_THREAD_ID, offsetId } = payload;

  const chat = selectChat(global, chatId);
  if (!chat) return;

  const result = await callApi('fetchUnreadPollVotes', {
    chat,
    threadId: threadId !== MAIN_THREAD_ID ? threadId : undefined,
    offsetId,
  });

  if (!result) return;

  const { messages, topics, totalCount } = result;

  global = getGlobal();
  global = updateUnreadCounters({
    global,
    chatId,
    threadId,
    messages,
    topics,
    totalCount,
    unreadCountKey: 'unreadPollVotesCount',
  });

  setGlobal(global);
});

addActionHandler('approveSuggestedPost', async (global, actions, payload): Promise<void> => {
  const { chatId, messageId, scheduleDate, tabId = getCurrentTabId() } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) return;

  const message = selectChatMessage(global, chatId, messageId);

  const isAdmin = selectIsMonoforumAdmin(global, chatId);

  const price = message?.suggestedPostInfo?.price;
  if (!isAdmin && price?.amount) {
    if (price.currency === STARS_CURRENCY_CODE) {
      const currentBalance = global.stars?.balance?.amount || 0;
      if (price.amount > currentBalance) {
        actions.openStarsBalanceModal({
          topup: {
            balanceNeeded: price.amount,
          },
          tabId,
        });
        return;
      }
    } else {
      const currentTonBalance = global.ton?.balance?.amount || 0n;
      if (price.amount > currentTonBalance) {
        actions.openStarsBalanceModal({
          currency: TON_CURRENCY_CODE,
          tabId,
        });
        return;
      }
    }
  }

  const result = await callApi('toggleSuggestedPostApproval', {
    chat,
    messageId,
    reject: false,
    scheduleDate,
  });

  if (!result) return;

  actions.showNotification({
    message: { key: 'SuggestedPostApproved' },
    tabId,
  });
});

addActionHandler('rejectSuggestedPost', async (global, actions, payload): Promise<void> => {
  const { chatId, messageId, rejectComment, tabId = getCurrentTabId() } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) return;

  const result = await callApi('toggleSuggestedPostApproval', {
    chat,
    messageId,
    reject: true,
    rejectComment,
  });

  if (!result) return;

  actions.showNotification({
    message: { key: 'SuggestedPostRejectedNotification' },
    tabId,
  });
});

addActionHandler('markMentionsRead', (global, actions, payload): ActionReturnType => {
  const { chatId, messageIds } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) return;

  global = removeUnreadMentions({
    global,
    chatId,
    ids: messageIds,
  });
  setGlobal(global);

  actions.markMessagesRead({ chatId, messageIds });
});

addActionHandler('markPollVotesRead', (global, actions, payload): ActionReturnType => {
  const { chatId, messageIds } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) return;

  global = removeUnreadPollVotes({
    global,
    chatId,
    ids: messageIds,
  });
  setGlobal(global);

  actions.markMessagesRead({ chatId, messageIds });
});

addActionHandler('focusNextMention', async (global, actions, payload): Promise<void> => {
  const { chatId, threadId = MAIN_THREAD_ID, tabId = getCurrentTabId() } = payload;

  let readState = selectThreadReadState(global, chatId, threadId);

  if (!readState?.unreadMentions) {
    await getPromiseActions().loadUnreadMentions({ chatId, threadId });

    global = getGlobal();
    readState = selectThreadReadState(global, chatId, threadId);
    if (!readState?.unreadMentions) return;
  }

  actions.focusMessage({ chatId, messageId: readState.unreadMentions[0], tabId });
});

addActionHandler('focusNextPollVote', async (global, actions, payload): Promise<void> => {
  const { chatId, threadId = MAIN_THREAD_ID, tabId = getCurrentTabId() } = payload;

  let readState = selectThreadReadState(global, chatId, threadId);

  if (!readState?.unreadPollVotes?.length) {
    await getPromiseActions().loadUnreadPollVotes({ chatId, threadId });

    global = getGlobal();
    readState = selectThreadReadState(global, chatId, threadId);
    if (!readState?.unreadPollVotes?.length) return;
  }

  actions.focusMessage({
    chatId,
    threadId,
    messageId: readState.unreadPollVotes[0],
    tabId,
    scrollTargetPosition: 'end',
  });
});

addActionHandler('readAllMentions', (global, actions, payload): ActionReturnType => {
  const { chatId, threadId = MAIN_THREAD_ID } = payload;

  const chat = selectChat(global, chatId);
  if (!chat) return undefined;

  callApi('readAllMentions', { chat, threadId: threadId !== MAIN_THREAD_ID ? threadId : undefined });

  global = updateThreadReadState(global, chatId, threadId, {
    unreadMentionsCount: 0,
    unreadMentions: undefined,
  });
  return global;
});

addActionHandler('readAllPollVotes', (global, actions, payload): ActionReturnType => {
  const { chatId, threadId = MAIN_THREAD_ID } = payload;

  const chat = selectChat(global, chatId);
  if (!chat) return undefined;

  callApi('readAllPollVotes', { chat, threadId: threadId !== MAIN_THREAD_ID ? threadId : undefined });

  global = updateThreadReadState(global, chatId, threadId, {
    unreadPollVotesCount: 0,
    unreadPollVotes: undefined,
  });
  return global;
});

addActionHandler('openUrl', async (global, actions, payload): Promise<void> => {
  const {
    url, shouldSkipModal, ignoreDeepLinks, tryInstant, previewId, linkContext, tabId = getCurrentTabId(),
  } = payload;
  const urlWithProtocol = ensureProtocol(url);
  const parsedUrl = new URL(urlWithProtocol);

  if (linkContext?.type === 'message') {
    const { chatId, threadId, messageId } = linkContext;
    actions.reportFeedMessageEvent({
      chatId,
      threadId,
      messageId,
      action: tryInstant ? 'open_iv' : 'open_link',
      kind: tryInstant ? undefined : isDeepLink(urlWithProtocol) && !ignoreDeepLinks ? 'in_app' : 'external',
      tabId,
    });
  }

  // A cached article opens as Instant View even under a `t.me` link
  const localWebPage = tryInstant && previewId ? selectWebPage(global, previewId) : undefined;
  if (localWebPage?.webpageType === 'full' && localWebPage.cachedPage) {
    actions.openBrowserTab({ tab: { type: 'instantView', webPageId: localWebPage.id }, tabId });
    return;
  }

  if (!ignoreDeepLinks && isDeepLink(urlWithProtocol)) {
    // A transfer link hidden under other text is first shown to the user for confirmation, as in the native apps
    if (!shouldSkipModal && isWalletTransferLink(urlWithProtocol)) {
      actions.toggleSafeLinkModal({ url: urlWithProtocol, tabId });
      return;
    }

    actions.closeStoryViewer({ tabId });
    actions.closePaymentModal({ tabId });

    actions.openTelegramLink({ url, linkContext, tabId });
    return;
  }

  if (tryInstant) {
    const webPage = await callApi('fetchWebPage', { url: urlWithProtocol });
    if (webPage) {
      actions.apiUpdate({
        '@type': 'updateWebPage',
        webPage,
      });
    }

    if (webPage?.webpageType === 'full' && webPage.cachedPage) {
      actions.openBrowserTab({ tab: { type: 'instantView', webPageId: webPage.id }, tabId });
      return;
    }
  }

  const { appConfig, config } = global;
  if (
    parsedUrl.protocol === 'https:'
    && config?.autologinToken
    && appConfig.autologinDomains.includes(parsedUrl.hostname)
  ) {
    parsedUrl.searchParams.set(AUTOLOGIN_TOKEN_KEY, config.autologinToken);
    window.open(parsedUrl.href, '_blank', 'noopener');
    return;
  }

  if (appConfig.urlAuthDomains.includes(parsedUrl.hostname)) {
    actions.closeStoryViewer({ tabId });

    actions.requestLinkUrlAuth({ url, tabId });
    return;
  }

  const isWhitelisted = appConfig.whitelistedDomains.includes(parsedUrl.hostname);

  const shouldDisplayModal = !urlWithProtocol.match(RE_TELEGRAM_LINK) && !shouldSkipModal && !isWhitelisted;

  if (shouldDisplayModal) {
    actions.toggleSafeLinkModal({ url: urlWithProtocol, tabId });
  } else {
    window.open(parsedUrl, '_blank', 'noopener');
  }
});

async function checkIfVoiceMessagesAllowed<T extends GlobalState>(
  global: T,
  user: ApiUser,
  chatId: string,
): Promise<boolean> {
  let fullInfo = selectUserFullInfo(global, chatId);
  if (!fullInfo) {
    const { accessHash } = user;
    const result = await callApi('fetchFullUser', { id: chatId, accessHash });
    fullInfo = result?.fullInfo;
  }
  return Boolean(!fullInfo?.noVoiceMessages);
}

function moveReplyToNewDraft<T extends GlobalState>(
  global: T,
  threadId: ThreadId,
  replyInfo: ApiInputMessageReplyInfo,
  toChatId: string,
) {
  const currentDraft = selectDraft(global, toChatId, threadId);

  if (!replyInfo.replyToMsgId) return;

  const newDraft: ApiDraft = {
    ...currentDraft,
    replyInfo,
  };

  saveDraft({
    global, chatId: toChatId, threadId, draft: newDraft, isLocalOnly: true, noLocalTimeUpdate: true,
  });
}
addActionHandler('openChatOrTopicWithReplyInDraft', (global, actions, payload): ActionReturnType => {
  const { chatId: toChatId, topicId, tabId = getCurrentTabId() } = payload;

  global = getGlobal();

  const tabState = selectTabState(global, tabId);
  const replyingInfo = tabState.replyingMessage;

  global = updateTabState(global, {
    isShareMessageModalShown: false,
    replyingMessage: {},
  }, tabId);
  setGlobal(global);
  global = getGlobal();

  const currentChat = selectCurrentChat(global, tabId);
  const currentThreadId = selectCurrentMessageList(global, tabId)?.threadId;

  if (!currentChat || !currentThreadId) return;

  const threadId = topicId || MAIN_THREAD_ID;
  const currentChatId = currentChat.id;

  const newReplyInfo = {
    type: 'message',
    replyToMsgId: replyingInfo.messageId,
    replyToTopId: replyingInfo.toThreadId,
    replyToPeerId: currentChatId,
    monoforumPeerId: replyingInfo.toThreadId,
    quoteText: replyingInfo.quoteText,
    quoteRich: replyingInfo.quoteRich,
    quoteOffset: replyingInfo.quoteOffset,
  } as ApiInputMessageReplyInfo;

  const currentReplyInfo = replyingInfo.messageId
    ? newReplyInfo : selectDraft(global, currentChatId, currentThreadId)?.replyInfo;
  if (!currentReplyInfo) return;
  if (currentReplyInfo.type === 'ephemeral') return;

  if (!selectReplyCanBeSentToChat(global, toChatId, currentChatId, currentReplyInfo)) {
    actions.showNotification({ message: {
      key: 'ChatSendNotAllowedText',
      options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
    }, tabId });
    return;
  }

  if (!currentReplyInfo.replyToPeerId && toChatId === currentChat.id) return;

  const getPeerId = () => {
    if (!currentReplyInfo?.replyToPeerId) return currentChatId;
    return currentReplyInfo.replyToPeerId === toChatId ? undefined : currentReplyInfo.replyToPeerId;
  };
  const replyToPeerId = getPeerId();
  const newReply: ApiInputMessageReplyInfo = {
    ...currentReplyInfo,
    replyToPeerId,
    type: 'message',
  };

  moveReplyToNewDraft(global, threadId, newReply, toChatId);
  actions.openThread({ chatId: toChatId, threadId, tabId });
  actions.closeMediaViewer({ tabId });
  actions.exitMessageSelectMode({ tabId });
  actions.clearDraft({ chatId: currentChatId, threadId: currentThreadId, shouldKeepText: true });
});

addActionHandler('setForwardChatOrTopic', async (global, actions, payload): Promise<void> => {
  const { chatId, topicId, tabId = getCurrentTabId() } = payload;
  const user = selectUser(global, chatId);
  const isSelectForwardsContainVoiceMessages = selectForwardsContainVoiceMessages(global, tabId);
  if (isSelectForwardsContainVoiceMessages && user && !await checkIfVoiceMessagesAllowed(global, user, chatId)) {
    actions.showDialog({
      data: {
        type: 'localized',
        text: {
          key: 'NoVoiceMessagesAllowed',
          variables: {
            user: getUserFullName(getTranslationFn(), user),
          },
          options: {
            withNodes: true,
            withMarkdown: true,
          },
        },
      },
      tabId,
    });
    return;
  }
  global = getGlobal();

  if (!selectForwardsCanBeSentToChat(global, chatId, tabId)) {
    actions.showAllowedMessageTypesNotification({ chatId, tabId });
    return;
  }

  global = updateTabState(global, {
    forwardMessages: {
      ...selectTabState(global, tabId).forwardMessages,
      toChatId: chatId,
      toThreadId: topicId,
    },
    isShareMessageModalShown: false,
  }, tabId);
  setGlobal(global);
  actions.openThread({ chatId, threadId: topicId || MAIN_THREAD_ID, tabId });
  actions.closeMediaViewer({ tabId });
  actions.exitMessageSelectMode({ tabId });
});

addActionHandler('forwardToSavedMessages', (global, actions, payload): ActionReturnType => {
  const { scheduledAt, tabId = getCurrentTabId() } = payload || {};
  global = updateTabState(global, {
    forwardMessages: {
      ...selectTabState(global, tabId).forwardMessages,
      toChatId: global.currentUserId,
    },
  }, tabId);
  setGlobal(global);

  actions.exitMessageSelectMode({ tabId });
  actions.forwardMessages({ isSilent: true, scheduledAt, tabId });
});

interface ForwardToChatOptions {
  global: GlobalState;
  fromChat: ApiChat;
  toChat: ApiChat;
  toThreadId?: ThreadId;
  realMessages: ApiMessage[];
  serviceMessages: ApiMessage[];
  comment?: string;
  withMyScore?: boolean;
  noAuthors?: boolean;
  noCaptions?: boolean;
  isCurrentUserPremium: boolean;
}

function forwardMessagesToChat({
  global,
  fromChat,
  toChat,
  toThreadId = MAIN_THREAD_ID,
  realMessages,
  serviceMessages,
  comment,
  withMyScore,
  noAuthors,
  noCaptions,
  isCurrentUserPremium,
}: ForwardToChatOptions) {
  const privateForwardName = selectUserFullInfo(global, fromChat.id)?.privateForwardName;
  const sendAs = selectSendAs(global, toChat.id);
  const threadInfo = toThreadId !== MAIN_THREAD_ID ? selectThreadInfo(global, toChat.id, toThreadId) : undefined;
  const lastMessageId = toThreadId === MAIN_THREAD_ID
    ? selectChatLastMessageId(global, toChat.id)
    : threadInfo?.lastMessageId;
  const messagePriceInStars = selectPeerPaidMessagesStars(global, toChat.id);
  const targetMessageList = {
    chatId: toChat.id,
    threadId: toThreadId,
    type: 'thread',
  } as const;

  if (comment) {
    sendMessage(global, {
      chat: toChat,
      messageList: targetMessageList,
      text: comment,
      sendAs,
      lastMessageId,
      messagePriceInStars,
    });
  }

  if (realMessages.length) {
    const [ephemeralMessages, regularMessages] = partition(realMessages, (message) => message.isEphemeral);
    const messageGroups = [regularMessages, ephemeralMessages].filter((messages) => messages.length);

    for (const messagesToForward of messageGroups) {
      const messageSlices = global.config?.maxForwardedCount
        ? splitMessagesForForwarding(messagesToForward, global.config.maxForwardedCount)
        : [messagesToForward];

      for (const slice of messageSlices) {
        const forwardParams: ForwardMessagesParams = {
          fromChat,
          toChat,
          toThreadId,
          messages: slice,
          isSilent: true,
          sendAs,
          withMyScore,
          noAuthors,
          noCaptions,
          privateForwardName,
          isCurrentUserPremium,
          wasDrafted: false,
          lastMessageId,
          messagePriceInStars,
        };

        callApi('forwardMessages', forwardParams);
      }
    }
  }

  for (const message of serviceMessages) {
    const { text, entities } = message.content.text || {};
    const { sticker } = message.content;

    sendMessage(global, {
      chat: toChat,
      messageList: targetMessageList,
      text,
      entities,
      sticker,
      isSilent: true,
      sendAs,
      lastMessageId,
      messagePriceInStars,
    });
  }
}

addActionHandler('forwardToMultipleChats', (global, actions, payload): ActionReturnType => {
  const { targets, comment, tabId = getCurrentTabId() } = payload;

  const {
    fromChatId, messageIds, withMyScore, noAuthors, noCaptions,
  } = selectTabState(global, tabId).forwardMessages;

  const fromChat = fromChatId ? selectChat(global, fromChatId) : undefined;
  const isCurrentUserPremium = selectIsCurrentUserPremium(global);

  const messages = fromChatId && messageIds
    ? messageIds
      .sort((a, b) => a - b)
      .map((id) => selectChatMessageOrEphemeral(global, fromChatId, id)).filter(Boolean)
    : undefined;

  if (!fromChat || !messages?.length) {
    actions.exitForwardMode({ tabId });
    return;
  }

  const [realMessages, serviceMessages] = partition(messages, (m) => !isServiceNotificationMessage(m));
  const forwardableRealMessages = realMessages.filter((message) => selectCanForwardMessage(global, message));

  if (!forwardableRealMessages.length && !serviceMessages.length) {
    actions.exitForwardMode({ tabId });
    return;
  }

  const hasUnconfirmedPrice = targets.some(({ chatId, confirmedStars = 0 }) => (
    (selectPeerPaidMessagesStars(global, chatId) || 0) > confirmedStars
  ));
  if (hasUnconfirmedPrice) {
    actions.showNotification({ message: { key: 'PaidMessagePriceChanged' }, tabId });
    return;
  }

  for (const { chatId, topicId } of targets) {
    const toChat = selectChat(global, chatId);
    if (!toChat) continue;

    forwardMessagesToChat({
      global,
      fromChat,
      toChat,
      toThreadId: topicId || MAIN_THREAD_ID,
      realMessages: forwardableRealMessages,
      serviceMessages,
      comment,
      withMyScore,
      noAuthors,
      noCaptions,
      isCurrentUserPremium,
    });
  }

  actions.showNotification({
    message: {
      key: 'FwdMessagesToChats',
      variables: { count: targets.length },
      options: {
        pluralValue: targets.length,
        withNodes: true,
        withMarkdown: true,
        renderTextFilters: ['br', 'links'],
      },
    },
    tabId,
  });

  actions.exitForwardMode({ tabId });
  actions.exitMessageSelectMode({ tabId });

  return undefined;
});

addActionHandler('forwardStory', (global, actions, payload): ActionReturnType => {
  const { toChatId, tabId = getCurrentTabId() } = payload || {};

  const { fromChatId, storyId } = selectTabState(global, tabId).forwardMessages;
  const fromChat = fromChatId ? selectChat(global, fromChatId) : undefined;
  const toChat = toChatId ? selectChat(global, toChatId) : undefined;
  const story = fromChatId && storyId
    ? selectPeerStory(global, fromChatId, storyId)
    : undefined;

  if (!fromChat || !toChat || !story || 'isDeleted' in story) {
    return;
  }

  const lastMessageId = selectChatLastMessageId(global, toChatId);

  const { text, entities } = (story as ApiStory).content.text || {};
  void sendMessage(global, {
    chat: toChat,
    text,
    entities,
    story,
    lastMessageId,
  });

  global = getGlobal();
  global = updateTabState(global, {
    forwardMessages: {},
    isShareMessageModalShown: false,
  }, tabId);
  setGlobal(global);
});

addActionHandler('forwardAudio', async (global, actions, payload): Promise<void> => {
  const {
    toChatId, toThreadId = MAIN_THREAD_ID, confirmedStars, tabId = getCurrentTabId(),
  } = payload;

  const { audioItem } = selectTabState(global, tabId).forwardMessages;
  const toChat = selectChat(global, toChatId);
  if (!toChat || !audioItem) {
    return;
  }

  const forwardToken = Symbol('audioForward');
  audioForwardTokens.set(tabId, forwardToken);

  const peerStars = await getPeerStarsForMessage(global, toChatId);

  global = getGlobal();
  if (audioForwardTokens.get(tabId) !== forwardToken) {
    return;
  }
  const currentItem = selectTabState(global, tabId).forwardMessages.audioItem;
  if (!currentItem || makeTrackKeyFromItem(currentItem) !== makeTrackKeyFromItem(audioItem)) {
    return;
  }
  audioForwardTokens.delete(tabId);

  // Resolved after the await, since the source message may have changed meanwhile
  const media = selectPlaybackMedia(global, audioItem);
  const audio = media?.mediaType === 'audio' ? media : undefined;
  const canForward = audioItem.type !== 'message'
    || selectCanForwardMessages(global, audioItem.chatId, [audioItem.messageId]);
  if (!audio || !canForward) {
    return;
  }

  if (peerStars && confirmedStars === undefined) {
    actions.requestPaidMessageConfirmation({
      chatId: toChatId,
      messagePriceInStars: peerStars,
      messagesCount: 1,
      onConfirm: { action: 'forwardAudio', payload: { toChatId, toThreadId } },
      tabId,
    });
    return;
  }

  const messagePriceInStars = getStarsToPay(peerStars, confirmedStars);

  const lastMessageId = selectChatLastMessageId(global, toChatId);
  const topicId = typeof toThreadId === 'number' && toThreadId !== MAIN_THREAD_ID ? toThreadId : undefined;
  void sendMessage(global, {
    chat: toChat,
    audio,
    lastMessageId,
    messagePriceInStars,
    isPending: messagePriceInStars ? true : undefined,
    replyInfo: topicId ? { type: 'message', replyToMsgId: topicId, replyToTopId: topicId } : undefined,
  });

  actions.showNotification({
    message: toChatId === global.currentUserId ? {
      key: 'AudioForwardedToSaved',
      options: { withNodes: true, withMarkdown: true },
    } : { key: 'AudioForwardedToChat' },
    tabId,
  });

  global = getGlobal();
  global = updateTabState(global, {
    forwardMessages: {},
    isShareMessageModalShown: false,
  }, tabId);
  setGlobal(global);
});

addActionHandler('sendAudioToSavedMessages', (global, actions, payload): ActionReturnType => {
  const { audio, tabId = getCurrentTabId() } = payload;

  const chat = selectChat(global, global.currentUserId!);
  if (!chat) return;

  void sendMessage(global, {
    chat,
    audio,
    lastMessageId: selectChatLastMessageId(global, chat.id),
  });

  actions.showNotification({
    message: { key: 'AudioForwardedToSaved', options: { withNodes: true, withMarkdown: true } },
    tabId,
  });
});

addActionHandler('requestMessageTranslation', (global, actions, payload): ActionReturnType => {
  const {
    chatId, id, toLanguageCode = selectTranslationLanguage(global), tone, tabId = getCurrentTabId(),
  } = payload;

  global = updateRequestedMessageTranslation(global, chatId, id, toLanguageCode, tone, tabId);

  if (!tone) {
    global = replaceSettings(global, {
      translationLanguage: toLanguageCode,
    });
  }

  return global;
});

addActionHandler('showOriginalMessage', (global, actions, payload): ActionReturnType => {
  const {
    chatId, id, tabId = getCurrentTabId(),
  } = payload;

  global = removeRequestedMessageTranslation(global, chatId, id, tabId);

  return global;
});

addActionHandler('markMessagesTranslationPending', (global, actions, payload): ActionReturnType => {
  const {
    chatId, messageIds, requestId, toLanguageCode = selectLanguageCode(global), tone,
  } = payload;

  messageIds.forEach((id) => {
    global = updateMessageTranslation(global, chatId, id, toLanguageCode, {
      isPending: true,
      requestId,
    }, tone);
  });

  return global;
});

addActionHandler('translateMessages', (global, actions, payload): ActionReturnType => {
  const {
    chatId, messageIds, toLanguageCode = selectLanguageCode(global), tone,
  } = payload;

  const chat = selectChat(global, chatId);
  if (!chat) return undefined;

  const requestId = generateUniqueId();
  actions.markMessagesTranslationPending({ chatId, messageIds, requestId, toLanguageCode, tone });

  const [richMessageIds, textMessageIds] = partition(
    messageIds, (id) => Boolean(selectChatMessage(global, chatId, id)?.content.richMessage),
  );

  if (textMessageIds.length) {
    callApi('translateText', {
      chat,
      messageIds: textMessageIds,
      requestId,
      toLanguageCode,
      tone,
    });
  }
  if (richMessageIds.length) {
    callApi('translateRichMessage', {
      chat,
      messageIds: richMessageIds,
      requestId,
      toLanguageCode,
      tone,
    });
  }

  return global;
});

addActionHandler('summarizeMessage', async (global, actions, payload): Promise<void> => {
  const {
    chatId, id, toLanguageCode, onError,
  } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) return;

  const { languageCode, tone } = toLanguageCode
    ? parseTranslationCacheKey(toLanguageCode)
    : { languageCode: undefined, tone: undefined };
  const apiTone = tone === 'neutral' ? undefined : tone;

  const placeholderSummary: TextSummary = {
    isPending: true,
    text: undefined,
  };

  global = updateMessageSummary(global, chatId, id, placeholderSummary, toLanguageCode);
  setGlobal(global);

  const result = await callApi('fetchMessageSummary', { chat, id, toLanguageCode: languageCode, tone: apiTone });
  if (!result) {
    global = getGlobal();
    global = clearMessageSummary(global, chatId, id, toLanguageCode);
    setGlobal(global);
    onError?.();
    return;
  }

  const summary: TextSummary = {
    isPending: false,
    text: result,
  };

  global = getGlobal();
  global = updateMessageSummary(global, chatId, id, summary, toLanguageCode);
  setGlobal(global);
});

// https://github.com/telegramdesktop/tdesktop/blob/11906297d82b6ff57b277da5251d2e6eb3d8b6d0/Telegram/SourceFiles/api/api_views.cpp#L22
const SEND_VIEWS_TIMEOUT = 1000;
let viewsIncrementTimeout: number | undefined;
let idsToIncrementViews: Record<string, Set<number>> = {};

function incrementViews() {
  if (viewsIncrementTimeout) {
    clearTimeout(viewsIncrementTimeout);
    viewsIncrementTimeout = undefined;
  }

  const { loadMessageViews } = getActions();
  Object.entries(idsToIncrementViews).forEach(([chatId, ids]) => {
    loadMessageViews({ chatId, ids: Array.from(ids), shouldIncrement: true });
  });

  idsToIncrementViews = {};
}
addActionHandler('scheduleForViewsIncrement', (global, actions, payload): ActionReturnType => {
  const { ids, chatId } = payload;

  if (!viewsIncrementTimeout) {
    setTimeout(incrementViews, SEND_VIEWS_TIMEOUT);
  }

  if (!idsToIncrementViews[chatId]) {
    idsToIncrementViews[chatId] = new Set();
  }

  ids.forEach((id) => {
    idsToIncrementViews[chatId].add(id);
  });
});

addActionHandler('loadMessageViews', async (global, actions, payload): Promise<void> => {
  const { chatId, ids, shouldIncrement } = payload;

  if (selectIsCurrentUserFrozen(global)) return;

  const chat = selectChat(global, chatId);
  if (!chat) return;

  const result = await callApi('fetchMessageViews', {
    chat,
    ids,
    shouldIncrement,
  });

  if (!result) return;

  global = getGlobal();
  global = batchMessageStoreUpdates(global, (batchGlobal) => {
    result.viewsInfo.forEach((update) => {
      batchGlobal = updateChatMessage(batchGlobal, chatId, update.id, {
        viewsCount: update.views,
        forwardsCount: update.forwards,
      }, true);

      if (update.threadInfo) {
        batchGlobal = updateThreadInfo(batchGlobal, update.threadInfo);
      }
    });
    return batchGlobal;
  });

  setGlobal(global);
});

const SEND_READ_METRICS_TIMEOUT = 1000;
let readMetricsReportTimeout: number | undefined;
let readMetricsToReport: Record<string, FeedEventTarget & { metrics: ApiMessageReadMetric[] }> = {};

function reportMessageReadMetrics() {
  if (readMetricsReportTimeout) {
    clearTimeout(readMetricsReportTimeout);
    readMetricsReportTimeout = undefined;
  }

  const currentReadMetricsToReport = readMetricsToReport;
  readMetricsToReport = {};

  const global = getGlobal();
  if (selectIsCurrentUserFrozen(global)) return;

  Object.values(currentReadMetricsToReport).forEach(({ chat, via, metrics }) => {
    void callApi('reportMessageReadMetrics', { chat, via, metrics });
  });
}

addActionHandler('scheduleMessageReadMetricsReport', (global, actions, payload): ActionReturnType => {
  const {
    chatId, threadId = MAIN_THREAD_ID, metrics, tabId = getCurrentTabId(),
  } = payload;

  if (!metrics.length) return undefined;

  const eventTime = getServerTime();
  const place = metrics.some((metric) => !metric.surface) ? selectFeedPlace(global, chatId, threadId) : undefined;

  metrics.forEach((metric) => {
    let target: FeedEventTarget | undefined;
    let feedMetric = metric;
    if (metric.surface) {
      const chat = selectChat(global, chatId);
      target = chat && { chat, messageId: metric.messageId };
    } else if (place && place !== 'saved') {
      target = selectFeedPostTarget(global, chatId, metric.messageId, place);
      feedMetric = {
        ...metric,
        messageId: target?.messageId ?? metric.messageId,
        surface: place,
        attribution: place === 'channel'
          ? selectFeedVisitAttribution(global, chatId, metric.messageId, tabId) : undefined,
      };
    }
    if (!target) return;

    // `inputPeerChannelFromMessage` names one message, so such reads go in separate requests
    const via = target.chat.accessHash ? undefined : target.via;
    const key = via ? `${target.chat.id}/${via.peer.id}_${via.messageId}` : target.chat.id;
    readMetricsToReport[key] ??= { ...target, via, metrics: [] };
    readMetricsToReport[key].metrics.push({ ...feedMetric, eventTime });
  });

  if (!readMetricsReportTimeout) {
    readMetricsReportTimeout = window.setTimeout(reportMessageReadMetrics, SEND_READ_METRICS_TIMEOUT);
  }

  return undefined;
});

addActionHandler('loadFactChecks', async (global, actions, payload): Promise<void> => {
  const { chatId, ids } = payload;

  const chat = selectChat(global, chatId);
  if (!chat) return;

  const result = await callApi('fetchFactChecks', {
    chat,
    ids,
  });

  if (!result) return;

  global = getGlobal();
  result.forEach((factCheck, i) => {
    global = updateChatMessage(global, chatId, ids[i], {
      factCheck,
    });
  });

  setGlobal(global);
});

addActionHandler('loadPaidReactionPrivacy', (): ActionReturnType => {
  callApi('fetchPaidReactionPrivacy');
  return undefined;
});

addActionHandler('loadOutboxReadDate', async (global, actions, payload): Promise<void> => {
  const { chatId, messageId } = payload;

  const chat = selectChat(global, chatId);
  if (!chat) return;

  try {
    const result = await callApi('fetchOutboxReadDate', { chat, messageId });
    if (result?.date) {
      global = getGlobal();
      global = updateChatMessage(global, chatId, messageId, { readDate: result.date });
      setGlobal(global);
    }
  } catch (error) {
    const { message } = error as ApiError;

    if (message === 'USER_PRIVACY_RESTRICTED' || message === 'YOUR_PRIVACY_RESTRICTED') {
      global = getGlobal();

      const user = selectUser(global, chatId);
      if (!user) return;
      const userStatus = selectUserStatus(global, chatId);
      if (!userStatus) return;

      const updateStatus = message === 'USER_PRIVACY_RESTRICTED'
        ? { isReadDateRestricted: true }
        : { isReadDateRestrictedByMe: true };

      global = replaceUserStatuses(global, {
        [chatId]: { ...userStatus, ...updateStatus },
      });
      // Need to reset `readDate` to `undefined` after click on "Show my Read Time" button
      global = updateChatMessage(global, chatId, messageId, { readDate: undefined });
      setGlobal(global);
    }
  }
});

addActionHandler('loadQuickReplies', async (global): Promise<void> => {
  const result = await callApi('fetchQuickReplies');
  if (!result) return;

  global = getGlobal();
  global = updateQuickReplyMessages(global, buildCollectionByKey(result.messages, 'id'));
  global = updateQuickReplies(global, result.quickReplies);

  setGlobal(global);
});

addActionHandler('sendQuickReply', (global, actions, payload): ActionReturnType => {
  const { chatId, quickReplyId } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) return global;
  callApi('sendQuickReply', {
    chat,
    shortcutId: quickReplyId,
  });

  return global;
});

addActionHandler('copyMessageLink', async (global, actions, payload): Promise<void> => {
  const {
    chatId, messageId, shouldIncludeThread, shouldIncludeGrouped, tabId = getCurrentTabId(),
  } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) {
    actions.showNotification({
      message: {
        key: 'GeneralError',
        options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
      },
      tabId,
    });
    return;
  }
  const showErrorOccurredNotification = () => actions.showNotification({
    message: {
      key: 'GeneralError',
      options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
    },
    tabId,
  });

  if (!isChatChannel(chat) && !isChatSuperGroup(chat)) {
    showErrorOccurredNotification();
    return;
  }
  const showLinkCopiedNotification = () => actions.showNotification({
    message: {
      key: 'LinkCopied',
      options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
    },
    tabId,
  });
  const callApiExportMessageLinkPromise = callApi('exportMessageLink', {
    chat, id: messageId, shouldIncludeThread, shouldIncludeGrouped,
  });
  await copyTextToClipboardFromPromise(
    callApiExportMessageLinkPromise, showLinkCopiedNotification, showErrorOccurredNotification,
  );
});

const MESSAGES_TO_REPORT_DELIVERY = new Map<string, number[]>();
let reportDeliveryTimeout: number | undefined;
addActionHandler('reportMessageDelivery', (global, actions, payload): ActionReturnType => {
  const { chatId, messageId } = payload;
  const currentIds = MESSAGES_TO_REPORT_DELIVERY.get(chatId) || [];
  currentIds.push(messageId);
  MESSAGES_TO_REPORT_DELIVERY.set(chatId, currentIds);

  if (!reportDeliveryTimeout) {
    // Slightly unsafe in the multitab environment, but there is no better way to do it now.
    // Not critical if user manages to close the tab in a show window before the report is sent.
    reportDeliveryTimeout = window.setTimeout(() => {
      reportDeliveryTimeout = undefined;

      MESSAGES_TO_REPORT_DELIVERY.forEach((messageIds, cId) => {
        const chat = selectChat(global, cId);
        if (!chat) return;

        callApi('reportMessagesDelivery', { chat, messageIds });
      });
      MESSAGES_TO_REPORT_DELIVERY.clear();
    }, 500);
  }
});

addActionHandler('openPreparedInlineMessageModal', async (global, actions, payload): Promise<void> => {
  const {
    botId, messageId, webAppKey, tabId = getCurrentTabId(),
  } = payload;

  const bot = selectUser(global, botId);
  if (!bot) return;

  const result = await callApi('fetchPreparedInlineMessage', {
    bot,
    id: messageId,
  });
  if (!result) {
    actions.sendWebAppEvent({
      webAppKey,
      event: {
        eventType: 'prepared_message_failed',
        eventData: { error: 'MESSAGE_EXPIRED' },
      },
      tabId,
    });
    return;
  }

  global = getGlobal();
  // The Mini App can be closed while the link preview is loading
  if (!selectWebApp(global, webAppKey, tabId)) return;

  global = updateTabState(global, {
    preparedMessageModal: {
      message: result,
      webAppKey,
      botId,
    },
  }, tabId);
  setGlobal(global);
});

addActionHandler('openSharePreparedMessageModal', (global, actions, payload): ActionReturnType => {
  const {
    webAppKey, message, tabId = getCurrentTabId(),
  } = payload;

  const supportedFilters = message.peerTypes?.filter((type): type is ApiChatType => type !== 'self');

  global = getGlobal();
  global = updateTabState(global, {
    sharePreparedMessageModal: {
      webAppKey,
      filter: supportedFilters,
      message,
    },
  }, tabId);
  setGlobal(global);
});

function countSortedIds(ids: number[], from: number, to: number) {
  // If ids are outside viewport, we cannot get correct count
  if (ids.length === 0 || from < ids[0] || to > ids[ids.length - 1]) return undefined;

  let count = 0;

  for (let i = 0, l = ids.length; i < l; i++) {
    if (ids[i] >= from && ids[i] <= to) {
      count++;
    }

    if (ids[i] >= to) {
      break;
    }
  }

  return count;
}

function splitAttachmentsByType(attachments: ApiAttachment[]) {
  return attachments.reduce((acc, attachment, index, arr) => {
    if (index === 0) {
      acc.push([attachment]);
      return acc;
    }

    // GIFs and stickers are never grouped, so each one stays a separate message in its place
    const type = getAttachmentType(attachment);
    const previousType = getAttachmentType(arr[index - 1]);
    if (type === previousType && type !== 'gif' && type !== 'sticker') {
      acc[acc.length - 1].push(attachment);
    } else {
      acc.push([attachment]);
    }

    return acc;
  }, [] as ApiAttachment[][]);
}

function getIsMediaGroup(group: ApiAttachment[]) {
  return Boolean(group[0].quick && !group[0].shouldSendAsFile);
}

function getAttachmentType(attachment: ApiAttachment) {
  const {
    shouldSendAsFile, mimeType,
  } = attachment;
  if (SUPPORTED_AUDIO_CONTENT_TYPES.has(mimeType)) return 'audio';
  if (shouldSendAsFile) return 'file';
  if (mimeType === LOTTIE_STICKER_MIME_TYPE) return 'sticker';
  if (mimeType === GIF_MIME_TYPE || attachment.shouldSendAsGif || attachment.gif) return 'gif';
  if (SUPPORTED_PHOTO_CONTENT_TYPES.has(mimeType) || SUPPORTED_VIDEO_CONTENT_TYPES.has(mimeType)) return 'media';
  if (attachment.voice) return 'voice';
  return 'file';
}
