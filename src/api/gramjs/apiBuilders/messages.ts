import { Api as GramJs } from '../../../lib/gramjs';

import type {
  ApiAiComposeStyle,
  ApiAttachment,
  ApiAudio,
  ApiBaseThreadInfo,
  ApiChat,
  ApiCommentsInfo,
  ApiContact,
  ApiDice,
  ApiDraft,
  ApiFactCheck,
  ApiInputMessageReplyInfo,
  ApiInputReplyInfo,
  ApiInputRichMessage,
  ApiInputSuggestedPostInfo,
  ApiMediaTodo,
  ApiMessage,
  ApiMessageEntity,
  ApiMessageForwardInfo,
  ApiMessagePoll,
  ApiMessageReportResult,
  ApiMessageThreadInfo,
  ApiNewMediaTodo,
  ApiNewPoll,
  ApiPeer,
  ApiPhoto,
  ApiPollResult,
  ApiPreparedInlineMessage,
  ApiQuickReply,
  ApiReplyInfo,
  ApiSavedAiComposeTone,
  ApiSearchPostsFlood,
  ApiSponsoredMessage,
  ApiSticker,
  ApiStory,
  ApiStorySkipped,
  ApiSuggestedPost,
  ApiThreadInfo,
  ApiVideo,
  MediaContent,
} from '../../types';
import type { ApiMessageAction } from '../../types/messageActions';
import { ApiMessageEntityTypes, MAIN_THREAD_ID } from '../../types';

import {
  DELETED_COMMENTS_CHANNEL_ID,
  LOCAL_MESSAGES_LIMIT,
  SERVICE_NOTIFICATIONS_USER_ID,
  SPONSORED_MESSAGE_CACHE_MS,
} from '../../../config';
import { getEmojiOnlyCountForMessage } from '../../../global/helpers/getEmojiOnlyCountForMessage';
import buildUploadingMedia from '../../../util/buildUploadingMedia';
import { addTimestampEntities } from '../../../util/dates/timestamp';
import { omitUndefined } from '../../../util/iteratees';
import { getEphemeralMessageId } from '../../../util/keys/messageKey';
import { toJSNumber } from '../../../util/numbers';
import { getServerTime } from '../../../util/serverTime';
import {
  buildApiCurrencyAmount,
} from '../apiBuilders/payments';
import { buildPeer, getEntityTypeById } from '../gramjsBuilders';
import {
  addDocumentToLocalDb,
  addPhotoToLocalDb,
  addWebDocumentToLocalDb,
  type MediaRepairContext,
} from '../helpers/localDb';
import { resolveMessageApiChatId, serializeBytes } from '../helpers/misc';
import {
  buildApiBotInlineMediaResult,
  buildApiBotInlineResult,
  buildApiInlineQueryPeerType,
  buildReplyButtons,
} from './bots';
import {
  buildApiFormattedText,
  buildApiPhoto,
} from './common';
import { type OmitVirtualFields } from './helpers';
import { buildApiRichText } from './instantView';
import { buildApiMessageAction } from './messageActions';
import {
  buildApiRichMessage,
  buildMessageContent,
  buildMessageMediaContent,
  buildMessageTextContent,
  buildWebPageFromMedia,
} from './messageContent';
import { buildApiRestrictionReasons } from './misc';
import { buildApiPeerColor, buildApiPeerId, getApiChatIdFromMtpPeer } from './peers';
import { buildMessageReactions } from './reactions';

const MIN_SCHEDULED_PERIOD = 10;

let localMessageCounter = 0;
function getNextLocalMessageId(lastMessageId = 0) {
  return lastMessageId + (++localMessageCounter / LOCAL_MESSAGES_LIMIT);
}

export function incrementLocalMessageCounter() {
  localMessageCounter++;
}

let currentUserId: string | undefined;

export function setMessageBuilderCurrentUserId(_currentUserId: string) {
  currentUserId = _currentUserId;
}

export function buildApiSponsoredMessage(
  mtpMessage: GramJs.SponsoredMessage, chatId: string,
): ApiSponsoredMessage | undefined {
  const {
    message, entities, randomId, recommended, sponsorInfo, additionalInfo, buttonText, canReport, title, url, color,
  } = mtpMessage;

  let photo: ApiPhoto | undefined;
  if (mtpMessage.photo instanceof GramJs.Photo) {
    addPhotoToLocalDb(mtpMessage.photo);
    photo = buildApiPhoto(mtpMessage.photo);
  }

  let media: MediaContent | undefined;
  if (mtpMessage.media) {
    media = buildMessageMediaContent(mtpMessage.media);
  }

  return {
    chatId,
    randomId: serializeBytes(randomId),
    expiresAt: Math.round(Date.now() / 1000) + SPONSORED_MESSAGE_CACHE_MS,
    isRecommended: recommended,
    sponsorInfo,
    additionalInfo,
    buttonText,
    canReport,
    title,
    url,
    peerColor: color && buildApiPeerColor(color),
    photo,
    content: {
      ...media,
      text: buildMessageTextContent(message, entities),
    },
  };
}

export function buildApiMessage(mtpMessage: GramJs.TypeMessage): ApiMessage | undefined {
  const chatId = resolveMessageApiChatId(mtpMessage);
  if (
    !chatId
    || !(mtpMessage instanceof GramJs.Message || mtpMessage instanceof GramJs.MessageService)) {
    return undefined;
  }

  return buildApiMessageWithChatId(chatId, mtpMessage);
}

export function buildApiEphemeralMessage(mtpMessage: GramJs.EphemeralMessage): ApiMessage {
  const fromId = getApiChatIdFromMtpPeer(mtpMessage.fromId);
  const receiverId = buildApiPeerId(mtpMessage.receiverId, 'user');
  const peerId = mtpMessage.peerId || (mtpMessage.out ? buildPeer(receiverId) : mtpMessage.fromId);
  const chatId = getApiChatIdFromMtpPeer(peerId);
  const message = buildApiMessageWithChatId(chatId, {
    id: getEphemeralMessageId(mtpMessage.id),
    date: mtpMessage.date,
    peerId,
    fromId: mtpMessage.fromId,
    out: mtpMessage.out,
    message: mtpMessage.message,
    entities: mtpMessage.entities,
    media: mtpMessage.media,
    richMessage: mtpMessage.richMessage,
    replyMarkup: mtpMessage.replyMarkup,
    replyTo: mtpMessage.replyTo,
    invertMedia: mtpMessage.invertMedia,
    noforwards: mtpMessage.noforwards,
  });

  return {
    ...message,
    content: message.content.pollId ? {} : message.content,
    ephemeralBotId: mtpMessage.out ? receiverId : fromId,
    ephemeralReceiverId: receiverId,
    anchorMsgId: mtpMessage.anchorMsgId,
    ephemeralTopMsgId: mtpMessage.topMsgId,
    isEphemeral: true,
  };
}

export function buildApiMessageFromShort(mtpMessage: GramJs.UpdateShortMessage): ApiMessage {
  const chatId = buildApiPeerId(mtpMessage.userId, 'user');

  return buildApiMessageWithChatId(chatId, {
    ...mtpMessage,
    peerId: buildPeer(chatId),
  });
}

export function buildApiMessageFromShortChat(mtpMessage: GramJs.UpdateShortChatMessage): ApiMessage {
  const chatId = buildApiPeerId(mtpMessage.chatId, 'chat');

  return buildApiMessageWithChatId(chatId, {
    ...mtpMessage,
    fromId: buildPeer(buildApiPeerId(mtpMessage.fromId, 'user')),
    peerId: buildPeer(buildApiPeerId(mtpMessage.chatId, 'chat')),
  });
}

export function buildApiMessageFromNotification(
  notification: GramJs.UpdateServiceNotification,
  currentDate: number,
): ApiMessage {
  const localId = getNextLocalMessageId(currentDate);
  const content = buildMessageContent(notification);

  return {
    id: localId,
    chatId: SERVICE_NOTIFICATIONS_USER_ID,
    date: notification.inboxDate || currentDate,
    content,
    isInvertedMedia: notification.invertMedia,
    isOutgoing: false,
  };
}

type TypeMessageWithContent = OmitVirtualFields<GramJs.Message> & OmitVirtualFields<GramJs.MessageService>;
export type UniversalMessage = (
  Pick<TypeMessageWithContent, ('id' | 'date' | 'peerId')>
  & Partial<TypeMessageWithContent>
);

export function buildApiMessageWithChatId(
  chatId: string,
  mtpMessage: UniversalMessage,
): ApiMessage {
  const isPrivateChat = getEntityTypeById(chatId) === 'user';
  // Server can return `fromId` for our own messages in private chats, but not for incoming ones
  // This can break grouping logic, as we do not fill `fromId` for `UpdateShortMessage` case
  const fromId = mtpMessage.fromId && (!isPrivateChat || mtpMessage.guestchatViaFrom)
    ? getApiChatIdFromMtpPeer(mtpMessage.fromId) : undefined;

  const isChatWithSelf = !fromId && chatId === currentUserId;
  const forwardInfo = mtpMessage.fwdFrom && buildApiMessageForwardInfo(mtpMessage.fwdFrom, isChatWithSelf);

  const isSavedOutgoing = Boolean(!forwardInfo || forwardInfo.fromId === currentUserId || forwardInfo.isSavedOutgoing);

  const isOutgoing = !isChatWithSelf ? Boolean(mtpMessage.out && !mtpMessage.post)
    : isSavedOutgoing;
  const content = buildMessageContent(mtpMessage);
  const action = mtpMessage.action && buildApiMessageAction(mtpMessage.action);
  if (action) {
    content.action = action;
  }
  const isScheduled = mtpMessage.date > getServerTime() + MIN_SCHEDULED_PERIOD;

  const isInvoiceMedia = mtpMessage.media instanceof GramJs.MessageMediaInvoice
    && Boolean(mtpMessage.media.extendedMedia);

  const isEdited = Boolean(mtpMessage.editDate) && !mtpMessage.editHide;
  const {
    inlineButtons, keyboardButtons, shouldForceReply,
    keyboardPlaceholder, isKeyboardSingleUse, isKeyboardSelective, isKeyboardFullHeight,
  } = buildReplyButtons(mtpMessage.replyMarkup) || {};
  const { mediaUnread: isMediaUnread, postAuthor } = mtpMessage;
  const groupedId = mtpMessage.groupedId !== undefined ? String(mtpMessage.groupedId) : undefined;
  const isInAlbum = Boolean(groupedId) && !(content.document || content.audio || content.sticker);
  const shouldHideKeyboardButtons = mtpMessage.replyMarkup instanceof GramJs.ReplyKeyboardHide;
  const isHideKeyboardSelective = mtpMessage.replyMarkup instanceof GramJs.ReplyKeyboardHide
    && mtpMessage.replyMarkup.selective;
  const isProtected = mtpMessage.noforwards || isInvoiceMedia;
  const isForwardingAllowed = !mtpMessage.noforwards;
  const emojiOnlyCount = getEmojiOnlyCountForMessage(content, groupedId);
  if (content.text && emojiOnlyCount) content.text.emojiOnlyCount = emojiOnlyCount;

  const hasComments = mtpMessage.replies?.comments;
  const senderBoosts = mtpMessage.fromBoostsApplied;
  const factCheck = mtpMessage.factcheck && buildApiFactCheck(mtpMessage.factcheck);
  const isVideoProcessingPending = mtpMessage.videoProcessingPending;
  const areReactionsPossible = mtpMessage.reactionsArePossible;

  const isInvertedMedia = mtpMessage.invertMedia;

  const savedPeerId = mtpMessage.savedPeerId && getApiChatIdFromMtpPeer(mtpMessage.savedPeerId);

  const restrictionReasons = buildApiRestrictionReasons(mtpMessage.restrictionReason);

  return {
    id: mtpMessage.id,
    chatId,
    isOutgoing,
    content,
    date: mtpMessage.date,
    senderId: fromId,
    ttlPeriod: mtpMessage.ttlPeriod,
    viewsCount: mtpMessage.views,
    forwardsCount: mtpMessage.forwards,
    isScheduled,
    scheduleRepeatPeriod: mtpMessage.scheduleRepeatPeriod,
    isFromScheduled: mtpMessage.fromScheduled,
    isSilent: mtpMessage.silent,
    isPinned: mtpMessage.pinned,
    reactions: mtpMessage.reactions && buildMessageReactions(mtpMessage.reactions),
    ...(mtpMessage.replyTo && { replyInfo: buildApiReplyInfo(mtpMessage.replyTo, mtpMessage) }),
    ...(mtpMessage.suggestedPost && { suggestedPostInfo: buildApiSuggestedPost(mtpMessage.suggestedPost) }),
    forwardInfo,
    isEdited,
    editDate: mtpMessage.editDate,
    isMediaUnread,
    hasUnreadMention: mtpMessage.mentioned && isMediaUnread,
    areReactionsPossible,
    isMentioned: mtpMessage.mentioned,
    ...(groupedId && {
      groupedId,
      isInAlbum,
    }),
    inlineButtons,
    ...((keyboardButtons || shouldForceReply) && {
      keyboardButtons,
      shouldForceReply,
      keyboardPlaceholder,
      isKeyboardSingleUse,
      isKeyboardSelective,
      isKeyboardFullHeight,
    }),
    ...(shouldHideKeyboardButtons && { shouldHideKeyboardButtons, isHideKeyboardSelective }),
    ...(mtpMessage.viaBotId && { viaBotId: buildApiPeerId(mtpMessage.viaBotId, 'user') }),
    postAuthorTitle: postAuthor,
    isProtected,
    isForwardingAllowed,
    hasComments,
    savedPeerId,
    senderBoosts,
    viaBusinessBotId: mtpMessage.viaBusinessBotId?.toString(),
    factCheck,
    effectId: mtpMessage.effect?.toString(),
    isInvertedMedia,
    isVideoProcessingPending,
    reportDeliveryUntilDate: mtpMessage.reportDeliveryUntilDate,
    paidMessageStars: toJSNumber(mtpMessage.paidMessageStars),
    restrictionReasons,
    summaryLanguageCode: mtpMessage.summaryFromLanguage,
    fromRank: mtpMessage.fromRank,
    guestChatViaId: mtpMessage.guestchatViaFrom && getApiChatIdFromMtpPeer(mtpMessage.guestchatViaFrom),
  };
}

function buildApiSavedAiComposeTone(tone?: GramJs.TypeInputAiComposeTone): ApiSavedAiComposeTone | undefined {
  if (tone instanceof GramJs.InputAiComposeToneDefault) {
    return tone.tone ? { type: 'default', tone: tone.tone } : undefined;
  }

  if (tone instanceof GramJs.InputAiComposeToneID) {
    return { type: 'id', id: tone.id.toString(), accessHash: tone.accessHash.toString() };
  }

  if (tone instanceof GramJs.InputAiComposeToneSlug) {
    return { type: 'slug', slug: tone.slug };
  }

  return undefined;
}

export function buildApiAiComposeStyle(draft?: GramJs.TypeDraftMessage): ApiAiComposeStyle | undefined {
  const aiStyle = draft?.aiStyle;
  if (!aiStyle) return undefined;

  if (aiStyle.tone instanceof GramJs.InputAiComposeToneSingleUse) return undefined;

  const tone = buildApiSavedAiComposeTone(aiStyle.tone);
  const translateToLang = aiStyle.toLang || undefined;
  const isEmojify = aiStyle.emojify || undefined;
  const shouldProofread = aiStyle.proofread || undefined;

  if (!tone && !translateToLang && !isEmojify && !shouldProofread) return undefined;

  return {
    tone,
    translateToLang,
    isEmojify,
    shouldProofread,
  };
}

export function buildMessageDraft(draft: GramJs.TypeDraftMessage): ApiDraft | undefined {
  if (draft instanceof GramJs.DraftMessageEmpty) {
    return undefined;
  }

  const {
    message, entities, replyTo, date, effect, suggestedPost, richMessage,
  } = draft;

  const replyInfo = replyTo instanceof GramJs.InputReplyToMessage ? {
    type: 'message',
    replyToMsgId: replyTo.replyToMsgId,
    replyToTopId: replyTo.topMsgId,
    replyToPeerId: replyTo.replyToPeerId && getApiChatIdFromMtpPeer(replyTo.replyToPeerId),
    monoforumPeerId: replyTo.monoforumPeerId && getApiChatIdFromMtpPeer(replyTo.monoforumPeerId),
    quoteText: replyTo.quoteText ? buildMessageTextContent(replyTo.quoteText, replyTo.quoteEntities) : undefined,
    quoteRich: replyTo.quoteRich?.map((text) => buildApiRichText(text, { photosById: {}, documentsById: {} })),
    quoteOffset: replyTo.quoteOffset,
    todoItemId: replyTo.todoItemId,
    pollOption: replyTo.pollOption && serializeBytes(replyTo.pollOption),
  } satisfies ApiInputMessageReplyInfo : undefined;

  const suggestedPostInfo = suggestedPost instanceof GramJs.SuggestedPost ? {
    isAccepted: suggestedPost.accepted,
    isRejected: suggestedPost.rejected,
    price: suggestedPost.price ? buildApiCurrencyAmount(suggestedPost.price) : undefined,
    scheduleDate: suggestedPost.scheduleDate,
  } satisfies ApiInputSuggestedPostInfo : undefined;

  return {
    text: richMessage ? undefined : message ? buildMessageTextContent(message, entities) : undefined,
    richMessage: richMessage ? buildApiRichMessage(richMessage) : undefined,
    replyInfo,
    suggestedPostInfo,
    date,
    effectId: effect?.toString(),
  };
}

function buildApiSuggestedPost(suggestedPost: GramJs.SuggestedPost): ApiSuggestedPost {
  return {
    isAccepted: suggestedPost.accepted,
    isRejected: suggestedPost.rejected,
    price: suggestedPost.price ? buildApiCurrencyAmount(suggestedPost.price) : undefined,
    scheduleDate: suggestedPost.scheduleDate,
  };
}

function buildApiMessageForwardInfo(
  fwdFrom: GramJs.MessageFwdHeader,
  isChatWithSelf = false,
): ApiMessageForwardInfo {
  const savedFromPeerId = fwdFrom.savedFromPeer && getApiChatIdFromMtpPeer(fwdFrom.savedFromPeer);
  const fromId = fwdFrom.fromId && getApiChatIdFromMtpPeer(fwdFrom.fromId);

  return {
    date: fwdFrom.date,
    savedDate: fwdFrom.savedDate,
    isImported: fwdFrom.imported,
    isChannelPost: Boolean(fwdFrom.channelPost),
    channelPostId: fwdFrom.channelPost,
    isLinkedChannelPost: Boolean(fwdFrom.channelPost && savedFromPeerId === fromId
      && fwdFrom.savedFromMsgId === fwdFrom.channelPost && !isChatWithSelf),
    savedFromPeerId,
    isSavedOutgoing: fwdFrom.savedOut,
    fromId,
    fromChatId: fromId || savedFromPeerId,
    fromMessageId: fwdFrom.savedFromMsgId || fwdFrom.channelPost,
    hiddenUserName: fwdFrom.fromName,
    postAuthorTitle: fwdFrom.postAuthor,
  };
}

function buildApiReplyInfo(
  replyHeader: GramJs.TypeMessageReplyHeader, context?: MediaRepairContext,
): ApiReplyInfo | undefined {
  if (replyHeader instanceof GramJs.MessageReplyStoryHeader) {
    return {
      type: 'story',
      peerId: getApiChatIdFromMtpPeer(replyHeader.peer),
      storyId: replyHeader.storyId,
    };
  }

  if (replyHeader instanceof GramJs.MessageReplyHeader) {
    const {
      replyFrom,
      replyToMsgId,
      replyToTopId,
      replyMedia,
      replyToPeerId,
      forumTopic,
      quote,
      quoteText,
      quoteEntities,
      quoteRich,
      quoteOffset,
      replyToEphemeral,
      todoItemId,
      pollOption,
    } = replyHeader;

    if (replyToEphemeral) {
      return {
        type: 'ephemeral',
        replyToMsgId: getEphemeralMessageId(replyToMsgId!),
      };
    }

    const replyWebPage = replyMedia && buildWebPageFromMedia(replyMedia);
    const serializedPollOption = pollOption && serializeBytes(pollOption);
    const replyPollAnswer = serializedPollOption !== undefined && replyMedia instanceof GramJs.MessageMediaPoll
      ? replyMedia.poll.answers.find((answer) => (
        answer instanceof GramJs.PollAnswer && serializeBytes(answer.option) === serializedPollOption
      )) : undefined;

    return {
      type: 'message',
      replyToMsgId,
      replyToTopId,
      isForumTopic: forumTopic,
      replyFrom: replyFrom && buildApiMessageForwardInfo(replyFrom),
      replyToPeerId: replyToPeerId && getApiChatIdFromMtpPeer(replyToPeerId),
      replyMedia: replyMedia && buildMessageMediaContent(replyMedia, context),
      replyWebPage: replyWebPage?.webpageType === 'full' ? replyWebPage : undefined,
      isQuote: quote,
      todoItemId,
      pollOption: serializedPollOption,
      replyOptionText: replyPollAnswer && buildApiFormattedText(replyPollAnswer.text),
      quoteText: quoteText ? buildMessageTextContent(quoteText, quoteEntities) : undefined,
      quoteRich: quoteRich?.map((text) => buildApiRichText(text, { photosById: {}, documentsById: {} })),
      quoteOffset,
    };
  }

  return undefined;
}

export function buildApiFactCheck(factCheck: GramJs.FactCheck): ApiFactCheck {
  return {
    shouldFetch: factCheck.needCheck,
    hash: factCheck.hash.toString(),
    text: factCheck.text && buildApiFormattedText(factCheck.text),
    countryCode: factCheck.country,
  };
}

function buildNewLocalPoll(poll: ApiNewPoll): ApiMessagePoll {
  const resultByOption = poll.correctAnswers?.length
    ? poll.summary.answers.reduce((acc, answer, index) => {
      const isCorrect = poll.correctAnswers?.includes(index);

      acc[answer.option] = {
        option: answer.option,
        votersCount: 0,
        isCorrect: isCorrect ? true : undefined,
      };

      return acc;
    }, {} as Record<string, ApiPollResult>)
    : undefined;

  return {
    mediaType: 'poll',
    summary: poll.summary,
    results: {
      resultByOption,
      solution: poll.solution,
      solutionEntities: poll.solutionEntities,
      solutionMedia: poll.solutionMedia ? buildUploadingMedia(poll.solutionMedia) : undefined,
    },
    attachedMedia: poll.attachedMedia ? buildUploadingMedia(poll.attachedMedia) : undefined,
  };
}

function buildNewLocalTodo(todo: ApiNewMediaTodo): ApiMediaTodo {
  return {
    mediaType: 'todo',
    todo: todo.todo,
  };
}

export function buildLocalMessage({
  chat,
  lastMessageId,
  text,
  entities,
  richMessage,
  replyInfo,
  suggestedPostInfo,
  attachment,
  sticker,
  gif,
  audio,
  poll,
  todo,
  contact,
  groupedId,
  scheduledAt,
  scheduleRepeatPeriod,
  sendAs,
  story,
  isInvertedMedia,
  effectId,
  isPending,
  messagePriceInStars,
  dice,
  action,
}: {
  chat: ApiChat;
  lastMessageId?: number;
  text?: string;
  entities?: ApiMessageEntity[];
  richMessage?: ApiInputRichMessage;
  replyInfo?: ApiInputReplyInfo;
  suggestedPostInfo?: ApiInputSuggestedPostInfo;
  attachment?: ApiAttachment;
  sticker?: ApiSticker;
  gif?: ApiVideo;
  audio?: ApiAudio;
  poll?: ApiNewPoll;
  todo?: ApiNewMediaTodo;
  contact?: ApiContact;
  groupedId?: string;
  scheduledAt?: number;
  scheduleRepeatPeriod?: number;
  sendAs?: ApiPeer;
  story?: ApiStory | ApiStorySkipped;
  isInvertedMedia?: true;
  effectId?: string;
  isPending?: true;
  messagePriceInStars?: number;
  dice?: string;
  action?: ApiMessageAction;
}) {
  const localId = getNextLocalMessageId(lastMessageId);
  const media = attachment && buildUploadingMedia(attachment);
  const isChannel = chat.type === 'chatTypeChannel';

  const resultReplyInfo = replyInfo && buildReplyInfo(replyInfo, chat.isForum);

  const localPoll = poll && buildNewLocalPoll(poll);
  const localTodo = todo && buildNewLocalTodo(todo);

  const localDice = dice ? {
    mediaType: 'dice',
    value: -1,
    emoticon: dice,
  } satisfies ApiDice : undefined;

  const formattedText = text && !dice ? addTimestampEntities(
    { text, entities, emojiOnlyCount: undefined },
  ) : undefined;

  const message = {
    id: localId,
    chatId: chat.id,
    content: omitUndefined({
      text: formattedText,
      richMessage,
      ...media,
      sticker: sticker || media?.sticker,
      video: gif || media?.video,
      audio: audio || media?.audio,
      contact,
      storyData: story && { mediaType: 'storyData', ...story },
      pollId: localPoll?.summary.id,
      todo: localTodo,
      dice: localDice,
      action,
    }),
    date: scheduledAt || getServerTime(),
    isOutgoing: !isChannel,
    senderId: chat.type !== 'chatTypePrivate' ? (sendAs?.id || currentUserId) : undefined,
    replyInfo: resultReplyInfo,
    suggestedPostInfo,
    ...(groupedId && {
      groupedId,
      ...(media && (media.photo || media.video) && { isInAlbum: true }),
    }),
    ...(scheduledAt && { isScheduled: true }),
    scheduleRepeatPeriod,
    isForwardingAllowed: true,
    isInvertedMedia,
    effectId,
    ...(isPending && { sendingState: 'messageSendingStatePending' }),
    ...(messagePriceInStars && { paidMessageStars: messagePriceInStars }),
  } satisfies ApiMessage;

  const emojiOnlyCount = getEmojiOnlyCountForMessage(message.content, message.groupedId);
  if (emojiOnlyCount && message.content.text) message.content.text.emojiOnlyCount = emojiOnlyCount;

  return {
    message,
    poll: localPoll,
  };
}

export function buildLocalForwardedMessage({
  toChat,
  toThreadId,
  message,
  scheduledAt,
  scheduleRepeatPeriod,
  noAuthors,
  noCaptions,
  privateForwardName,
  isCurrentUserPremium,
  lastMessageId,
  sendAs,
  effectId,
}: {
  toChat: ApiChat;
  toThreadId?: number;
  message: ApiMessage;
  scheduledAt?: number;
  scheduleRepeatPeriod?: number;
  noAuthors?: boolean;
  noCaptions?: boolean;
  privateForwardName?: string;
  isCurrentUserPremium?: boolean;
  lastMessageId?: number;
  sendAs?: ApiPeer;
  effectId?: string;
}): ApiMessage {
  const localId = getNextLocalMessageId(lastMessageId);
  const {
    content,
    chatId: fromChatId,
    groupedId,
    isInAlbum,
    isInvertedMedia,
  } = message;

  const asIncomingInChatWithSelf = (
    toChat.id === currentUserId && (fromChatId !== toChat.id || message.forwardInfo)
  );
  const shouldHideText = Object.keys(content).length > 1 && content.text && noCaptions;
  const shouldDropCustomEmoji = !isCurrentUserPremium;
  const strippedText = content.text?.entities && shouldDropCustomEmoji ? {
    text: content.text.text,
    entities: content.text.entities.filter((entity) => entity.type !== ApiMessageEntityTypes.CustomEmoji),
  } : content.text;
  const textWithTimestamps = strippedText && addTimestampEntities(strippedText);
  const emojiOnlyCount = getEmojiOnlyCountForMessage(content, groupedId);
  if (emojiOnlyCount && textWithTimestamps) textWithTimestamps.emojiOnlyCount = emojiOnlyCount;
  const forwardInfo = buildLocalForwardInfo(message, privateForwardName, noAuthors);

  const updatedContent = {
    ...content,
    text: !shouldHideText ? textWithTimestamps : undefined,
    // A forward is a copy: no queries and no chat state, its shared state and widget id stay (tgw-format.md)
    widget: content.widget ? {
      ...content.widget,
      isCopy: true as const,
      canQuery: undefined,
      canBackgroundQuery: undefined,
      chatData: undefined,
    } : undefined,
  };

  // TODO Prepare reply info between forwarded messages locally, to prevent height jumps
  const isToMainThread = toThreadId === MAIN_THREAD_ID;
  const replyInfo: ApiReplyInfo | undefined = toThreadId && !isToMainThread ? {
    type: 'message',
    replyToMsgId: toThreadId,
    replyToTopId: toThreadId,
    isForumTopic: toChat.isForum || undefined,
  } : undefined;

  return {
    id: localId,
    chatId: toChat.id,
    content: updatedContent,
    date: scheduledAt || getServerTime(),
    scheduleRepeatPeriod,
    isOutgoing: !asIncomingInChatWithSelf && toChat.type !== 'chatTypeChannel',
    senderId: toChat.type !== 'chatTypePrivate' ? (sendAs?.id || currentUserId) : undefined,
    sendingState: 'messageSendingStatePending',
    groupedId,
    isInAlbum,
    isForwardingAllowed: true,
    replyInfo,
    isInvertedMedia,
    effectId,
    forwardInfo,
    ...(toThreadId && toChat?.isForum && { isTopicReply: true }),
    ...(scheduledAt && { isScheduled: true }),
  };
}

function buildLocalForwardInfo(
  message: ApiMessage,
  privateForwardName?: string,
  noAuthors?: boolean,
): ApiMessageForwardInfo | undefined {
  if (noAuthors || message.isOutgoing) return undefined;
  if (message.chatId === currentUserId) return message.forwardInfo;

  const date = message.forwardInfo?.date || message.date;
  if (privateForwardName !== undefined) {
    return {
      date,
      savedDate: message.date,
      isChannelPost: false,
      hiddenUserName: privateForwardName,
    };
  }

  return {
    date,
    savedDate: message.date,
    isChannelPost: false,
    fromChatId: message.chatId,
    fromMessageId: message.id,
    fromId: message.senderId,
    savedFromPeerId: message.chatId,
  };
}

function buildReplyInfo(inputInfo: ApiInputReplyInfo, isForum?: boolean): ApiReplyInfo {
  if (inputInfo.type === 'story') {
    return {
      type: 'story',
      peerId: inputInfo.peerId,
      storyId: inputInfo.storyId,
    };
  }

  if (inputInfo.type === 'ephemeral') {
    return {
      type: 'ephemeral',
      replyToMsgId: inputInfo.replyToMsgId,
    };
  }

  return {
    type: 'message',
    replyToMsgId: inputInfo.replyToMsgId,
    replyToTopId: inputInfo.replyToTopId,
    replyToPeerId: inputInfo.replyToPeerId,
    quoteText: inputInfo.quoteText,
    quoteRich: inputInfo.quoteRich,
    quoteOffset: inputInfo.quoteOffset,
    todoItemId: inputInfo.todoItemId,
    pollOption: inputInfo.pollOption,
    isForumTopic: isForum && inputInfo.replyToTopId ? true : undefined,
    isQuote: inputInfo.quoteText || inputInfo.quoteRich?.length ? true : undefined,
  };
}

export function buildApiThreadInfoFromMessage(
  mtpMessage: GramJs.TypeMessage,
): ApiThreadInfo | undefined {
  const chatId = resolveMessageApiChatId(mtpMessage);
  if (
    !chatId
    || !(mtpMessage instanceof GramJs.Message)
    || !mtpMessage.replies) {
    return undefined;
  }

  return buildApiThreadInfo(chatId, mtpMessage.id, mtpMessage.replies, mtpMessage.fwdFrom);
}

export function buildApiThreadInfo(
  chatId: string,
  messageId: number,
  messageReplies: GramJs.TypeMessageReplies,
  messageForwardInfo?: GramJs.MessageFwdHeader,
): ApiThreadInfo | undefined {
  const {
    channelId, replies, maxId = messageId, recentRepliers, comments, readMaxId,
  } = messageReplies;

  const {
    fromId, channelPost, savedFromPeer, savedFromMsgId,
  } = messageForwardInfo || {};
  const fromChannelPeer = savedFromPeer || fromId;
  const fromMessageId = savedFromMsgId || channelPost;

  const apiChannelId = channelId ? buildApiPeerId(channelId, 'channel') : undefined;
  if (apiChannelId === DELETED_COMMENTS_CHANNEL_ID) {
    return undefined;
  }

  const baseThreadInfo: Partial<ApiBaseThreadInfo> = {
    messagesCount: replies,
    lastMessageId: maxId,
    recentReplierIds: recentRepliers?.map(getApiChatIdFromMtpPeer),
  };

  if (comments) {
    return omitUndefined<ApiCommentsInfo>({
      ...baseThreadInfo,
      isCommentsInfo: true,
      chatId: apiChannelId!,
      originChannelId: chatId,
      originMessageId: messageId,
      hasUnread: Boolean(readMaxId && maxId && readMaxId < maxId),
    });
  }

  return omitUndefined<ApiMessageThreadInfo>({
    ...baseThreadInfo,
    isCommentsInfo: false,
    chatId,
    threadId: messageId,
    fromChannelId: fromChannelPeer && fromMessageId ? getApiChatIdFromMtpPeer(fromChannelPeer) : undefined,
    fromMessageId,
  });
}

export function buildApiQuickReply(reply: GramJs.TypeQuickReply): ApiQuickReply {
  const { shortcutId, shortcut, topMessage } = reply;
  return {
    id: shortcutId,
    shortcut,
    topMessageId: topMessage,
  };
}

export function buildApiReportResult(
  result: GramJs.TypeReportResult,
): ApiMessageReportResult {
  if (result instanceof GramJs.ReportResultReported) {
    return {
      type: 'reported',
    };
  }

  if (result instanceof GramJs.ReportResultAddComment) {
    return {
      type: 'comment',
      isOptional: result.optional,
      option: serializeBytes(result.option),
    };
  }

  const title = result.title;
  const options = result.options.map((option) => ({
    text: option.text,
    option: serializeBytes(option.option),
  }));

  return {
    type: 'selectOption',
    title,
    options,
  };
}

function processInlineBotResult(queryId: string, result: GramJs.TypeBotInlineResult) {
  if (result.sendMessage instanceof GramJs.BotInlineMessageMediaInvoice && result.sendMessage.photo) {
    addWebDocumentToLocalDb(result.sendMessage.photo);
  }

  if (result instanceof GramJs.BotInlineMediaResult) {
    if (result.document instanceof GramJs.Document) {
      addDocumentToLocalDb(result.document);
    }

    if (result.photo instanceof GramJs.Photo) {
      addPhotoToLocalDb(result.photo);
    }

    return buildApiBotInlineMediaResult(result, queryId);
  }

  if (result.thumb) {
    addWebDocumentToLocalDb(result.thumb);
  }

  if (result.content) {
    addWebDocumentToLocalDb(result.content);
  }

  return buildApiBotInlineResult(result, queryId);
}

export function buildPreparedInlineMessage(
  result: GramJs.messages.TypePreparedInlineMessage,
): ApiPreparedInlineMessage {
  const queryId = result.queryId.toString();

  return {
    queryId,
    result: processInlineBotResult(queryId, result.result),
    peerTypes: result.peerTypes?.map(buildApiInlineQueryPeerType),
    cacheTime: result.cacheTime,
  };
}

export function buildApiSearchPostsFlood(
  searchFlood: GramJs.SearchPostsFlood,
  query?: string,
): ApiSearchPostsFlood {
  return {
    query,
    queryIsFree: searchFlood.queryIsFree,
    totalDaily: searchFlood.totalDaily,
    remains: searchFlood.remains,
    waitTill: searchFlood.waitTill,
    starsAmount: toJSNumber(searchFlood.starsAmount),
  };
}
