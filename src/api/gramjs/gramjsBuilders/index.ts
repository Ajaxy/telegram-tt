import { Api as GramJs } from '../../../lib/gramjs';
import { generateRandomBigInt, generateRandomBytes, readBigIntFromBuffer } from '../../../lib/gramjs/Helpers';

import type {
  ApiAiComposeStyle,
  ApiAudio,
  ApiBirthday,
  ApiBotApp,
  ApiChatAdminRights,
  ApiChatBannedRights,
  ApiChatFolder,
  ApiChatReactions,
  ApiDisallowedGiftsSettings,
  ApiDocument,
  ApiEmojiStatusType,
  ApiFeedPosition,
  ApiFormattedText,
  ApiGroupCall,
  ApiInputAiComposeTone,
  ApiInputPrivacyRules,
  ApiInputReplyInfo,
  ApiInputStorePaymentPurpose,
  ApiInputStoryMediaArea,
  ApiInputSuggestedPostInfo,
  ApiLocation,
  ApiMediaAreaCoordinates,
  ApiMessageEntity,
  ApiMessagePoll,
  ApiNewMediaTodo,
  ApiNewPoll,
  ApiPhoneCall,
  ApiPhoneCallDiscardReason,
  ApiPremiumGiftCodeOption,
  ApiPrivacyKey,
  ApiProfileTab,
  ApiReactionWithPaid,
  ApiReportReason,
  ApiRequestInputInvoice,
  ApiRequestInputSavedStarGift,
  ApiRequestInputShareTheme,
  ApiSendMessageAction,
  ApiSticker,
  ApiStory,
  ApiStorySkipped,
  ApiThemeParameters,
  ApiTypeCurrencyAmount,
  ApiVideo,
  ApiWalletCardSticker,
  MediaContent,
} from '../../types';
import {
  ApiMessageEntityTypes,
} from '../../types';

import { CHANNEL_ID_BASE, DEFAULT_STATUS_ICON_ID, STARS_CURRENCY_CODE } from '../../../config';
import { toBounceableAddress } from '../../../lib/ton/address';
import { writeUint32LE } from '../../../util/encoding/buffer';
import { getMtpEphemeralMessageId } from '../../../util/keys/messageKey';
import { deserializeBytes } from '../helpers/misc';
import localDb from '../localDb';
import { buildInputDocument, buildInputPhoto } from './media';
import { buildMtpRichText } from './richContent';

export { buildInputRichMessage } from './richContent';
export { buildInputDocument, buildInputPhoto } from './media';

export const DEFAULT_PRIMITIVES = {
  INT: 0,
  BIGINT: 0n,
  STRING: '',
} as const;

export function getEntityTypeById(peerId: string) {
  const n = BigInt(peerId);
  if (n > 0n) {
    return 'user';
  }

  if (n < -CHANNEL_ID_BASE) {
    return 'channel';
  }

  return 'chat';
}

export function buildPeer(chatOrUserId: string): GramJs.TypePeer {
  const type = getEntityTypeById(chatOrUserId);

  if (type === 'user') {
    return new GramJs.PeerUser({
      userId: buildMtpPeerId(chatOrUserId, 'user'),
    });
  } else if (type === 'channel') {
    return new GramJs.PeerChannel({
      channelId: buildMtpPeerId(chatOrUserId, 'channel'),
    });
  } else {
    return new GramJs.PeerChat({
      chatId: buildMtpPeerId(chatOrUserId, 'chat'),
    });
  }
}

export function buildInputPeer(chatOrUserId: string, accessHash?: string): GramJs.TypeInputPeer {
  const type = getEntityTypeById(chatOrUserId);

  if (type === 'user') {
    return new GramJs.InputPeerUser({
      userId: buildMtpPeerId(chatOrUserId, 'user'),
      accessHash: BigInt(accessHash!),
    });
  } else if (type === 'channel') {
    return new GramJs.InputPeerChannel({
      channelId: buildMtpPeerId(chatOrUserId, 'channel'),
      accessHash: BigInt(accessHash!),
    });
  } else {
    return new GramJs.InputPeerChat({
      chatId: buildMtpPeerId(chatOrUserId, 'chat'),
    });
  }
}

export function buildInputUser(userId: string, accessHash?: string): GramJs.TypeInputUser {
  if (!accessHash) {
    return new GramJs.InputUserEmpty();
  }

  return new GramJs.InputUser({
    userId: buildMtpPeerId(userId, 'user'),
    accessHash: BigInt(accessHash),
  });
}

export function buildInputChannel(channelId: string, accessHash?: string): GramJs.TypeInputChannel {
  if (!accessHash) {
    return new GramJs.InputChannelEmpty();
  }

  return new GramJs.InputChannel({
    channelId: buildMtpPeerId(channelId, 'channel'),
    accessHash: BigInt(accessHash),
  });
}

export function buildInputChat(chatId: string) {
  return BigInt(chatId.slice(1));
}

export function buildInputPaidReactionPrivacy(isPrivate?: boolean, peerId?: string): GramJs.TypePaidReactionPrivacy {
  if (isPrivate) return new GramJs.PaidReactionPrivacyAnonymous();
  if (peerId) {
    const peer = buildInputPeerFromLocalDb(peerId);
    if (peer) {
      return new GramJs.PaidReactionPrivacyPeer({
        peer,
      });
    }
  }
  return new GramJs.PaidReactionPrivacyDefault();
}

export function buildInputPeerFromLocalDb(chatOrUserId: string): GramJs.TypeInputPeer | undefined {
  const type = getEntityTypeById(chatOrUserId);
  let accessHash: bigint | undefined;

  if (type === 'user') {
    accessHash = localDb.users[chatOrUserId]?.accessHash;
    if (!accessHash) {
      return undefined;
    }
  } else if (type === 'channel') {
    accessHash = (localDb.chats[chatOrUserId] as GramJs.Channel)?.accessHash;
    if (!accessHash) {
      return undefined;
    }
  }

  return buildInputPeer(chatOrUserId, String(accessHash));
}

export function buildInputUserFromLocalDb(userId: string): GramJs.TypeInputUser | undefined {
  const accessHash = localDb.users[userId]?.accessHash;
  if (!accessHash) {
    return undefined;
  }

  return buildInputUser(userId, String(accessHash));
}

export function buildInputChannelFromLocalDb(channelId: string): GramJs.TypeInputChannel | undefined {
  const channel = localDb.chats[channelId];

  if (!channel || !(channel instanceof GramJs.Channel)) {
    return undefined;
  }

  return buildInputChannel(channelId, String(channel.accessHash));
}

export function buildInputStickerSet(id: string, accessHash: string) {
  return new GramJs.InputStickerSetID({
    id: BigInt(id),
    accessHash: BigInt(accessHash),
  });
}

export function buildInputStickerSetShortName(shortName: string) {
  return new GramJs.InputStickerSetShortName({
    shortName,
  });
}

export function buildInputMediaDocument(media: ApiAudio | ApiSticker | ApiVideo | ApiDocument, spoiler?: true) {
  const inputDocument = buildInputDocument(media);

  if (!inputDocument) {
    return undefined;
  }

  return new GramJs.InputMediaDocument({ id: inputDocument, spoiler });
}

export function buildInputPoll(
  pollParams: ApiNewPoll,
  randomId: bigint,
  media?: {
    attachedMedia?: GramJs.TypeInputMedia;
    solutionMedia?: GramJs.TypeInputMedia;
  },
) {
  const { summary: poll, correctAnswers, solution, solutionEntities } = pollParams;

  const inputPoll = new GramJs.Poll({
    id: randomId,
    publicVoters: poll.isPublic,
    question: buildInputTextWithEntities(poll.question),
    answers: poll.answers.map(({ text, option }) => {
      return new GramJs.PollAnswer({
        text: buildInputTextWithEntities(text),
        option: deserializeBytes(option),
      });
    }),
    quiz: poll.isQuiz,
    closeDate: poll.closeDate,
    closePeriod: poll.closePeriod,
    hideResultsUntilClose: poll.shouldHideResultsUntilClose,
    revotingDisabled: poll.isRevoteDisabled,
    shuffleAnswers: poll.shouldShuffleAnswers,
    subscribersOnly: poll.isRestrictedToSubscribers,
    countriesIso2: poll.allowedCountryCodes,
    openAnswers: poll.canAddAnswers,
    multipleChoice: poll.isMultipleChoice,
    hash: DEFAULT_PRIMITIVES.BIGINT,
  });

  const inputSolutionEntities = solutionEntities?.map(buildMtpMessageEntity) || [];

  return new GramJs.InputMediaPoll({
    poll: inputPoll,
    correctAnswers,
    attachedMedia: media?.attachedMedia,
    solution,
    solutionEntities: solution !== undefined ? inputSolutionEntities : undefined,
    solutionMedia: media?.solutionMedia,
  });
}

export function buildInputPollFromExisting(poll: ApiMessagePoll, shouldClose = false) {
  return new GramJs.InputMediaPoll({
    poll: new GramJs.Poll({
      id: BigInt(poll.summary.id),
      publicVoters: poll.summary.isPublic,
      question: buildInputTextWithEntities(poll.summary.question),
      answers: poll.summary.answers.map(({ text, option }) => {
        return new GramJs.PollAnswer({
          text: buildInputTextWithEntities(text),
          option: deserializeBytes(option),
        });
      }),
      quiz: poll.summary.isQuiz,
      multipleChoice: poll.summary.isMultipleChoice,
      closeDate: poll.summary.closeDate,
      closePeriod: poll.summary.closePeriod,
      closed: shouldClose ? true : poll.summary.isClosed,
      creator: poll.summary.isCreator,
      subscribersOnly: poll.summary.isRestrictedToSubscribers,
      countriesIso2: poll.summary.allowedCountryCodes,
      revotingDisabled: poll.summary.isRevoteDisabled,
      shuffleAnswers: poll.summary.shouldShuffleAnswers,
      hideResultsUntilClose: poll.summary.shouldHideResultsUntilClose,
      openAnswers: poll.summary.canAddAnswers,
      hash: BigInt(poll.summary.hash),
    }),
    correctAnswers: poll.summary.answers.map((answer, index) => {
      const result = poll.results.resultByOption?.[answer.option];
      return result?.isCorrect ? index : -1;
    }).filter((i) => i !== -1),
    attachedMedia: buildInputMediaFromContent(poll.attachedMedia),
    solution: poll.results.solution,
    solutionEntities: poll.results.solutionEntities?.map(buildMtpMessageEntity),
    solutionMedia: buildInputMediaFromContent(poll.results.solutionMedia),
  });
}

function buildInputMediaFromContent(content?: MediaContent) {
  if (!content) {
    return undefined;
  }

  if (content.photo) {
    const inputPhoto = buildInputPhoto(content.photo);
    return inputPhoto ? new GramJs.InputMediaPhoto({
      id: inputPhoto,
      spoiler: content.photo.isSpoiler || undefined,
    }) : undefined;
  }

  if (content.video) {
    return buildInputMediaDocument(content.video, content.video.isSpoiler || undefined);
  }

  if (content.document) {
    return buildInputMediaDocument(content.document);
  }

  if (content.location) {
    return buildInputLocationMedia(content.location);
  }

  if (content.sticker) {
    return buildInputMediaDocument(content.sticker);
  }

  if (content.audio) {
    return buildInputMediaDocument(content.audio);
  }

  return undefined;
}

function buildInputLocationMedia(location: ApiLocation) {
  const geoPoint = buildInputGeoPoint(location.geo);

  if (!geoPoint) {
    return undefined;
  }

  if (location.mediaType === 'venue') {
    return new GramJs.InputMediaVenue({
      geoPoint,
      title: location.title,
      address: location.address,
      provider: location.provider,
      venueId: location.venueId,
      venueType: location.venueType,
    });
  }

  if (location.mediaType === 'geoLive') {
    return new GramJs.InputMediaGeoLive({
      geoPoint,
      heading: location.heading,
      period: location.period,
    });
  }

  return new GramJs.InputMediaGeoPoint({ geoPoint });
}

function buildInputGeoPoint(geo: ApiLocation['geo']) {
  return new GramJs.InputGeoPoint({
    lat: geo.lat,
    long: geo.long,
    accuracyRadius: geo.accuracyRadius,
  });
}

export function buildInputTodo(todo: ApiNewMediaTodo) {
  const { title, items } = todo.todo;

  const todoItems = items.map((item) => {
    return new GramJs.TodoItem({
      id: item.id,
      title: buildInputTextWithEntities(item.title),
    });
  });

  const todoList = new GramJs.TodoList({
    title: buildInputTextWithEntities(title),
    list: todoItems,
    othersCanAppend: todo.todo.othersCanAppend || undefined,
    othersCanComplete: todo.todo.othersCanComplete || undefined,
  });

  return new GramJs.InputMediaTodo({
    todo: todoList,
  });
}

export function buildFilterFromApiFolder(folder: ApiChatFolder): GramJs.DialogFilter | GramJs.DialogFilterChatlist {
  const {
    emoticon,
    contacts,
    nonContacts,
    groups,
    channels,
    bots,
    color,
    excludeArchived,
    excludeMuted,
    excludeRead,
    pinnedChatIds,
    includedChatIds,
    excludedChatIds,
    noTitleAnimations,
  } = folder;

  const pinnedPeers = pinnedChatIds
    ? pinnedChatIds.map(buildInputPeerFromLocalDb).filter(Boolean)
    : [];

  const includePeers = includedChatIds
    ? includedChatIds.map(buildInputPeerFromLocalDb).filter(Boolean)
    : [];

  const excludePeers = excludedChatIds
    ? excludedChatIds.map(buildInputPeerFromLocalDb).filter(Boolean)
    : [];

  if (folder.isChatList) {
    return new GramJs.DialogFilterChatlist({
      id: folder.id,
      title: buildInputTextWithEntities(folder.title),
      color,
      emoticon: emoticon || undefined,
      pinnedPeers,
      includePeers,
      hasMyInvites: folder.hasMyInvites,
      titleNoanimate: noTitleAnimations,
    });
  }

  return new GramJs.DialogFilter({
    id: folder.id,
    title: buildInputTextWithEntities(folder.title),
    emoticon: emoticon || undefined,
    contacts: contacts || undefined,
    nonContacts: nonContacts || undefined,
    groups: groups || undefined,
    bots: bots || undefined,
    color,
    excludeArchived: excludeArchived || undefined,
    excludeMuted: excludeMuted || undefined,
    excludeRead: excludeRead || undefined,
    broadcasts: channels || undefined,
    pinnedPeers,
    includePeers,
    excludePeers,
    titleNoanimate: noTitleAnimations,
  });
}

export function buildInputStory(story: ApiStory | ApiStorySkipped) {
  const peer = buildInputPeerFromLocalDb(story.peerId)!;
  return new GramJs.InputMediaStory({
    peer,
    id: story.id,
  });
}

export function generateRandomTimestampedBigInt() {
  // 32 bits for timestamp, 32 bits are random
  const buffer = generateRandomBytes(8);
  const timestampBuffer = new Uint8Array(4);
  writeUint32LE(timestampBuffer, Math.floor(Date.now() / 1000));
  buffer.set(timestampBuffer, 4);
  return readBigIntFromBuffer(buffer, true, true);
}

export function buildMessageFromUpdate(
  id: number,
  chatId: string,
  update: GramJs.UpdateShortSentMessage | GramJs.UpdateServiceNotification,
) {
  // This is not a proper message, but we only need these fields for downloading media through `localDb`.
  return new GramJs.Message({
    id,
    peerId: buildPeer(chatId),
    fromId: buildPeer(chatId),
    media: update.media,
  } as GramJs.Message);
}

export function buildMtpMessageEntity(entity: ApiMessageEntity): GramJs.TypeMessageEntity {
  const {
    type, offset, length,
  } = entity;

  const user = 'userId' in entity ? localDb.users[entity.userId] : undefined;

  switch (type) {
    case ApiMessageEntityTypes.Bold:
      return new GramJs.MessageEntityBold({ offset, length });
    case ApiMessageEntityTypes.Italic:
      return new GramJs.MessageEntityItalic({ offset, length });
    case ApiMessageEntityTypes.Underline:
      return new GramJs.MessageEntityUnderline({ offset, length });
    case ApiMessageEntityTypes.Strike:
      return new GramJs.MessageEntityStrike({ offset, length });
    case ApiMessageEntityTypes.Code:
      return new GramJs.MessageEntityCode({ offset, length });
    case ApiMessageEntityTypes.Pre:
      return new GramJs.MessageEntityPre({ offset, length, language: entity.language || '' });
    case ApiMessageEntityTypes.Blockquote:
      return new GramJs.MessageEntityBlockquote({
        collapsed: entity.canCollapse ? true : undefined,
        offset,
        length,
      });
    case ApiMessageEntityTypes.TextUrl:
      return new GramJs.MessageEntityTextUrl({ offset, length, url: entity.url });
    case ApiMessageEntityTypes.Url:
      return new GramJs.MessageEntityUrl({ offset, length });
    case ApiMessageEntityTypes.Hashtag:
      return new GramJs.MessageEntityHashtag({ offset, length });
    case ApiMessageEntityTypes.MentionName:
      return new GramJs.InputMessageEntityMentionName({
        offset,
        length,
        userId: new GramJs.InputUser({ userId: BigInt(user!.id), accessHash: user!.accessHash! }),
      });
    case ApiMessageEntityTypes.Spoiler:
      return new GramJs.MessageEntitySpoiler({ offset, length });
    case ApiMessageEntityTypes.CustomEmoji:
      return new GramJs.MessageEntityCustomEmoji({ offset, length, documentId: BigInt(entity.documentId) });
    case ApiMessageEntityTypes.FormattedDate:
      return new GramJs.MessageEntityFormattedDate({
        offset,
        length,
        date: entity.date,
        relative: entity.relative,
        shortTime: entity.shortTime,
        longTime: entity.longTime,
        shortDate: entity.shortDate,
        longDate: entity.longDate,
        dayOfWeek: entity.dayOfWeek,
      });
    default:
      return new GramJs.MessageEntityUnknown({ offset, length });
  }
}

export function buildChatPhotoForLocalDb(photo: GramJs.TypePhoto) {
  if (photo instanceof GramJs.PhotoEmpty) {
    return new GramJs.ChatPhotoEmpty();
  }

  const { dcId, id: photoId } = photo;

  return new GramJs.ChatPhoto({
    dcId,
    photoId,
  });
}

export function buildInputBirthday(birthday: ApiBirthday) {
  return new GramJs.Birthday({
    day: birthday.day,
    month: birthday.month,
    year: birthday.year,
  });
}

export function buildInputContact({
  phone,
  firstName,
  lastName,
}: {
  phone: string;
  firstName: string;
  lastName: string;
}) {
  return new GramJs.InputPhoneContact({
    clientId: 1n,
    phone,
    firstName,
    lastName,
  });
}

export function buildChatBannedRights(
  bannedRights: ApiChatBannedRights,
  untilDate = 0,
) {
  return new GramJs.ChatBannedRights({
    ...bannedRights,
    untilDate,
  });
}

export function buildChatAdminRights(
  adminRights: ApiChatAdminRights,
) {
  return new GramJs.ChatAdminRights(adminRights);
}

export function buildShippingInfo(info: GramJs.PaymentRequestedInfo) {
  const { shippingAddress } = info;
  return new GramJs.PaymentRequestedInfo({
    ...info,
    shippingAddress: shippingAddress
      ? new GramJs.PostAddress(shippingAddress)
      : undefined,
  });
}

export function buildInputPrivacyKey(privacyKey: ApiPrivacyKey) {
  switch (privacyKey) {
    case 'phoneNumber':
      return new GramJs.InputPrivacyKeyPhoneNumber();

    case 'addByPhone':
      return new GramJs.InputPrivacyKeyAddedByPhone();

    case 'lastSeen':
      return new GramJs.InputPrivacyKeyStatusTimestamp();

    case 'profilePhoto':
      return new GramJs.InputPrivacyKeyProfilePhoto();

    case 'forwards':
      return new GramJs.InputPrivacyKeyForwards();

    case 'chatInvite':
      return new GramJs.InputPrivacyKeyChatInvite();

    case 'phoneCall':
      return new GramJs.InputPrivacyKeyPhoneCall();

    case 'phoneP2P':
      return new GramJs.InputPrivacyKeyPhoneP2P();

    case 'voiceMessages':
      return new GramJs.InputPrivacyKeyVoiceMessages();

    case 'bio':
      return new GramJs.InputPrivacyKeyAbout();

    case 'birthday':
      return new GramJs.InputPrivacyKeyBirthday();

    case 'gifts':
      return new GramJs.InputPrivacyKeyStarGiftsAutoSave();

    case 'noPaidMessages':
      return new GramJs.InputPrivacyKeyNoPaidMessages();

    case 'savedMusic':
      return new GramJs.InputPrivacyKeySavedMusic();
  }

  return undefined;
}

export function buildInputReportReason(reason: ApiReportReason): GramJs.TypeReportReason {
  switch (reason) {
    case 'spam':
      return new GramJs.InputReportReasonSpam();
    case 'violence':
      return new GramJs.InputReportReasonViolence();
    case 'childAbuse':
      return new GramJs.InputReportReasonChildAbuse();
    case 'pornography':
      return new GramJs.InputReportReasonPornography();
    case 'copyright':
      return new GramJs.InputReportReasonCopyright();
    case 'fake':
      return new GramJs.InputReportReasonFake();
    case 'geoIrrelevant':
      return new GramJs.InputReportReasonGeoIrrelevant();
    case 'illegalDrugs':
      return new GramJs.InputReportReasonIllegalDrugs();
    case 'personalDetails':
      return new GramJs.InputReportReasonPersonalDetails();
    case 'other':
    default:
      return new GramJs.InputReportReasonOther();
  }
}

export function buildSendMessageAction(action: ApiSendMessageAction) {
  switch (action.type) {
    case 'stopDraft':
      return new GramJs.SendMessageStopDraftAction({ randomId: BigInt(action.randomId) });
    case 'cancel':
      return new GramJs.SendMessageCancelAction();
    case 'typing':
      return new GramJs.SendMessageTypingAction();
    case 'recordAudio':
      return new GramJs.SendMessageRecordAudioAction();
    case 'recordRound':
      return new GramJs.SendMessageRecordRoundAction();
    case 'chooseSticker':
      return new GramJs.SendMessageChooseStickerAction();
    case 'playingGame':
      return new GramJs.SendMessageGamePlayAction();
  }
  return undefined;
}

export function buildInputThemeParams(params: ApiThemeParameters) {
  return new GramJs.DataJSON({
    data: JSON.stringify(params),
  });
}

export function buildMtpPeerId(id: string, type: 'user' | 'chat' | 'channel') {
  const n = BigInt(id);
  if (type === 'user') {
    return n;
  }

  if (type === 'channel') {
    return -n - CHANNEL_ID_BASE;
  }

  return n * -1n;
}

export function buildInputGroupCall(groupCall: Partial<ApiGroupCall>) {
  return new GramJs.InputGroupCall({
    id: BigInt(groupCall.id!),
    accessHash: BigInt(groupCall.accessHash!),
  });
}

export function buildInputPhoneCall({ id, accessHash }: ApiPhoneCall) {
  return new GramJs.InputPhoneCall({
    id: BigInt(id),
    accessHash: BigInt(accessHash!),
  });
}

export function buildInputPhoneCallDiscardReason(reason: ApiPhoneCallDiscardReason) {
  switch (reason) {
    case 'missed':
      return new GramJs.PhoneCallDiscardReasonMissed();
    case 'busy':
      return new GramJs.PhoneCallDiscardReasonBusy();
    case 'disconnect':
      return new GramJs.PhoneCallDiscardReasonDisconnect();
    default:
      return new GramJs.PhoneCallDiscardReasonHangup();
  }
}

export function buildInputStorePaymentPurpose(
  purpose: ApiInputStorePaymentPurpose,
): GramJs.TypeInputStorePaymentPurpose {
  if (purpose.type === 'stars') {
    return new GramJs.InputStorePaymentStarsTopup({
      stars: BigInt(purpose.stars),
      currency: purpose.currency,
      amount: BigInt(purpose.amount),
      spendPurposePeer: purpose.spendPurposePeer
        ? buildInputPeer(purpose.spendPurposePeer.id, purpose.spendPurposePeer.accessHash)
        : undefined,
    });
  }

  if (purpose.type === 'starsgift') {
    return new GramJs.InputStorePaymentStarsGift({
      userId: buildInputUser(purpose.user.id, purpose.user.accessHash),
      stars: BigInt(purpose.stars),
      currency: purpose.currency,
      amount: BigInt(purpose.amount),
    });
  }

  if (purpose.type === 'giftcode') {
    return new GramJs.InputStorePaymentPremiumGiftCode({
      users: purpose.users.map((user) => buildInputUser(user.id, user.accessHash)),
      boostPeer: purpose.boostChannel
        ? buildInputPeer(purpose.boostChannel.id, purpose.boostChannel.accessHash)
        : undefined,
      currency: purpose.currency,
      amount: BigInt(purpose.amount),
      message: purpose.message && buildInputTextWithEntities(purpose.message),
    });
  }

  const randomId = generateRandomBigInt();

  if (purpose.type === 'starsgiveaway') {
    return new GramJs.InputStorePaymentStarsGiveaway({
      boostPeer: buildInputPeer(purpose.chat.id, purpose.chat.accessHash),
      additionalPeers: purpose.additionalChannels?.map((chat) => buildInputPeer(chat.id, chat.accessHash)),
      stars: BigInt(purpose.stars!),
      countriesIso2: purpose.countries,
      prizeDescription: purpose.prizeDescription,
      onlyNewSubscribers: purpose.isOnlyForNewSubscribers || undefined,
      winnersAreVisible: purpose.areWinnersVisible || undefined,
      untilDate: purpose.untilDate,
      currency: purpose.currency,
      amount: BigInt(purpose.amount),
      users: purpose.users,
      randomId,
    });
  }

  return new GramJs.InputStorePaymentPremiumGiveaway({
    boostPeer: buildInputPeer(purpose.chat.id, purpose.chat.accessHash),
    additionalPeers: purpose.additionalChannels?.map((chat) => buildInputPeer(chat.id, chat.accessHash)),
    countriesIso2: purpose.countries,
    prizeDescription: purpose.prizeDescription,
    onlyNewSubscribers: purpose.isOnlyForNewSubscribers || undefined,
    winnersAreVisible: purpose.areWinnersVisible || undefined,
    untilDate: purpose.untilDate,
    currency: purpose.currency,
    amount: BigInt(purpose.amount),
    randomId,
  });
}

function buildPremiumGiftCodeOption(optionData: ApiPremiumGiftCodeOption) {
  return new GramJs.PremiumGiftCodeOption({
    users: optionData.users,
    months: optionData.months,
    currency: optionData.currency,
    amount: BigInt(optionData.amount),
  });
}

export function buildDisallowedGiftsSettings(disallowedGifts: ApiDisallowedGiftsSettings) {
  return new GramJs.DisallowedGiftsSettings({
    disallowUnlimitedStargifts: disallowedGifts.shouldDisallowLimitedStarGifts,
    disallowLimitedStargifts: disallowedGifts.shouldDisallowUnlimitedStarGifts,
    disallowUniqueStargifts: disallowedGifts.shouldDisallowUniqueStarGifts,
    disallowPremiumGifts: disallowedGifts.shouldDisallowPremiumGifts,
  });
}

export function buildInputInvoice(invoice: ApiRequestInputInvoice) {
  switch (invoice.type) {
    case 'message': {
      return new GramJs.InputInvoiceMessage({
        peer: buildInputPeer(invoice.chat.id, invoice.chat.accessHash),
        msgId: invoice.messageId,
      });
    }

    case 'slug': {
      return new GramJs.InputInvoiceSlug({
        slug: invoice.slug,
      });
    }

    case 'stargiftResale': {
      const {
        peer, slug,
      } = invoice;
      return new GramJs.InputInvoiceStarGiftResale({
        toId: buildInputPeer(peer.id, peer.accessHash),
        slug,
        ton: invoice.currency === 'TON' || undefined,
        showName: invoice.shouldShowName,
        message: invoice.message && buildInputTextWithEntities(invoice.message),
      });
    }

    case 'stargift': {
      const {
        peer, shouldHideName, giftId, message, shouldUpgrade,
      } = invoice;
      return new GramJs.InputInvoiceStarGift({
        peer: buildInputPeer(peer.id, peer.accessHash),
        hideName: shouldHideName || undefined,
        giftId: BigInt(giftId),
        message: message && buildInputTextWithEntities(message),
        includeUpgrade: shouldUpgrade,
      });
    }

    case 'stars': {
      const purpose = buildInputStorePaymentPurpose(invoice.purpose);
      return new GramJs.InputInvoiceStars({
        purpose,
      });
    }

    case 'premiumGiftStars': {
      const {
        user, message, months,
      } = invoice;
      return new GramJs.InputInvoicePremiumGiftStars({
        months,
        userId: buildInputUser(user.id, user.accessHash),
        message: message && buildInputTextWithEntities(message),
      });
    }

    case 'starsgiveaway': {
      const purpose = buildInputStorePaymentPurpose(invoice.purpose);
      return new GramJs.InputInvoiceStars({
        purpose,
      });
    }

    case 'chatInviteSubscription': {
      return new GramJs.InputInvoiceChatInviteSubscription({
        hash: invoice.hash,
      });
    }

    case 'stargiftUpgrade': {
      return new GramJs.InputInvoiceStarGiftUpgrade({
        stargift: buildInputSavedStarGift(invoice.inputSavedGift),
        keepOriginalDetails: invoice.shouldKeepOriginalDetails,
      });
    }

    case 'stargiftTransfer': {
      return new GramJs.InputInvoiceStarGiftTransfer({
        stargift: buildInputSavedStarGift(invoice.inputSavedGift),
        toId: buildInputPeer(invoice.recipient.id, invoice.recipient.accessHash),
      });
    }

    case 'stargiftDropOriginalDetails': {
      return new GramJs.InputInvoiceStarGiftDropOriginalDetails({
        stargift: buildInputSavedStarGift(invoice.inputSavedGift),
      });
    }

    case 'stargiftPrepaidUpgrade': {
      return new GramJs.InputInvoiceStarGiftPrepaidUpgrade({
        peer: buildInputPeer(invoice.peer.id, invoice.peer.accessHash),
        hash: invoice.hash,
      });
    }

    case 'stargiftAuctionBid': {
      const {
        giftId, bidAmount, peer, message, shouldHideName, isUpdateBid,
      } = invoice;
      return new GramJs.InputInvoiceStarGiftAuctionBid({
        giftId: BigInt(giftId),
        bidAmount: BigInt(bidAmount),
        peer: peer && buildInputPeer(peer.id, peer.accessHash || ''),
        message: message && buildInputTextWithEntities(message),
        hideName: shouldHideName || undefined,
        updateBid: isUpdateBid || undefined,
      });
    }

    case 'giveaway':
    default: {
      const purpose = buildInputStorePaymentPurpose(invoice.purpose);
      const option = buildPremiumGiftCodeOption(invoice.option);

      return new GramJs.InputInvoicePremiumGiftCode({
        purpose,
        option,
      });
    }
  }
}

export function buildInputReaction(reaction?: ApiReactionWithPaid) {
  switch (reaction?.type) {
    case 'emoji':
      return new GramJs.ReactionEmoji({
        emoticon: reaction.emoticon,
      });
    case 'custom':
      return new GramJs.ReactionCustomEmoji({
        documentId: BigInt(reaction.documentId),
      });
    case 'paid':
      return new GramJs.ReactionPaid();
    default:
      return new GramJs.ReactionEmpty();
  }
}

export function buildInputMediaArea(area: ApiInputStoryMediaArea): GramJs.TypeMediaArea {
  const coordinates = buildMediaAreaCoordinates(area.coordinates);

  switch (area.type) {
    case 'url':
      return new GramJs.MediaAreaUrl({ coordinates, url: area.url });
    case 'suggestedReaction':
      return new GramJs.MediaAreaSuggestedReaction({
        coordinates,
        reaction: buildInputReaction(area.reaction),
        dark: area.isDark || undefined,
        flipped: area.isFlipped || undefined,
      });
    case 'weather':
      return new GramJs.MediaAreaWeather({
        coordinates,
        emoji: area.emoji,
        temperatureC: area.temperatureC,
        color: area.color,
      });
    case 'channelPost':
      return new GramJs.InputMediaAreaChannelPost({
        coordinates,
        channel: buildInputChannel(area.channel.id, area.channel.accessHash),
        msgId: area.messageId,
      });
  }
}

export function buildMediaAreaCoordinates({
  x, y, width, height, rotation, radius,
}: ApiMediaAreaCoordinates) {
  return new GramJs.MediaAreaCoordinates({
    x,
    y,
    w: width,
    h: height,
    rotation,
    radius,
  });
}

export function buildInputChatReactions(chatReactions?: ApiChatReactions) {
  if (chatReactions?.type === 'all') {
    return new GramJs.ChatReactionsAll({
      allowCustom: chatReactions.areCustomAllowed,
    });
  }

  if (chatReactions?.type === 'some') {
    return new GramJs.ChatReactionsSome({
      reactions: chatReactions.allowed.map(buildInputReaction),
    });
  }

  return new GramJs.ChatReactionsNone();
}

export function buildInputEmojiStatus(emojiStatus: ApiEmojiStatusType) {
  if (emojiStatus.type === 'collectible') {
    return new GramJs.InputEmojiStatusCollectible({
      collectibleId: BigInt(emojiStatus.collectibleId),
      until: emojiStatus.until,
    });
  }

  if (emojiStatus.documentId === DEFAULT_STATUS_ICON_ID) {
    return new GramJs.EmojiStatusEmpty();
  }

  return new GramJs.EmojiStatus({
    documentId: BigInt(emojiStatus.documentId),
    until: emojiStatus.until,
  });
}

export function buildInputAiComposeTone(tone: ApiInputAiComposeTone): GramJs.TypeInputAiComposeTone {
  switch (tone.type) {
    case 'default':
      return new GramJs.InputAiComposeToneDefault({ tone: tone.tone });
    case 'id':
      return new GramJs.InputAiComposeToneID({ id: BigInt(tone.id), accessHash: BigInt(tone.accessHash) });
    case 'slug':
      return new GramJs.InputAiComposeToneSlug({ slug: tone.slug });
    case 'singleUse':
      return new GramJs.InputAiComposeToneSingleUse({ customPrompt: tone.customPrompt });
  }
}

export function buildInputAiComposeStyle(style: ApiAiComposeStyle) {
  return new GramJs.InputAiComposeStyle({
    tone: style.tone ? buildInputAiComposeTone(style.tone) : undefined,
    toLang: style.translateToLang,
    emojify: style.isEmojify,
    proofread: style.shouldProofread,
  });
}

export function buildInputTextWithEntities(formatted: ApiFormattedText) {
  return new GramJs.TextWithEntities({
    text: formatted.text,
    entities: formatted.entities?.map(buildMtpMessageEntity) || [],
  });
}

export function buildInputBotApp(app: ApiBotApp) {
  return new GramJs.InputBotAppID({
    id: BigInt(app.id),
    accessHash: BigInt(app.accessHash),
  });
}

export function buildInputReplyTo(replyInfo: ApiInputReplyInfo) {
  if (replyInfo.type === 'story') {
    return new GramJs.InputReplyToStory({
      peer: buildInputPeerFromLocalDb(replyInfo.peerId)!,
      storyId: replyInfo.storyId,
    });
  }

  if (replyInfo.type === 'ephemeral') {
    return new GramJs.InputReplyToEphemeralMessage({
      id: getMtpEphemeralMessageId(replyInfo.replyToMsgId),
    });
  }

  if (replyInfo.type === 'message') {
    const {
      replyToMsgId, replyToTopId, replyToPeerId, quoteText, quoteRich, quoteOffset, monoforumPeerId, todoItemId,
      pollOption,
    } = replyInfo;
    const mtpQuoteRich = quoteRich?.map(buildMtpRichText);
    const validQuoteRich = mtpQuoteRich?.length && mtpQuoteRich.every((text) => text !== undefined)
      ? mtpQuoteRich : undefined;
    return new GramJs.InputReplyToMessage({
      replyToMsgId,
      topMsgId: replyToTopId,
      replyToPeerId: replyToPeerId ? buildInputPeerFromLocalDb(replyToPeerId)! : undefined,
      monoforumPeerId: monoforumPeerId ? buildInputPeerFromLocalDb(monoforumPeerId)! : undefined,
      quoteText: validQuoteRich ? undefined : quoteText?.text,
      quoteEntities: validQuoteRich ? undefined : quoteText?.entities?.map(buildMtpMessageEntity),
      quoteRich: validQuoteRich,
      quoteOffset: validQuoteRich || quoteText ? quoteOffset : undefined,
      todoItemId,
      pollOption: pollOption !== undefined ? deserializeBytes(pollOption) : undefined,
    });
  }

  return undefined;
}

export function buildInputStarsAmount(amount: ApiTypeCurrencyAmount): GramJs.TypeStarsAmount {
  if (amount.currency === STARS_CURRENCY_CODE) {
    return new GramJs.StarsAmount({
      amount: BigInt(amount.amount),
      nanos: amount.nanos,
    });
  }

  return new GramJs.StarsTonAmount({
    amount: amount.amount,
  });
}

export function buildInputSuggestedPost(suggestedPostInfo: ApiInputSuggestedPostInfo): GramJs.SuggestedPost {
  return new GramJs.SuggestedPost({
    price: suggestedPostInfo.price && buildInputStarsAmount(suggestedPostInfo.price),
    scheduleDate: suggestedPostInfo.scheduleDate,
  });
}

export function buildInputPrivacyRules(
  rules: ApiInputPrivacyRules,
) {
  const privacyRules: GramJs.TypeInputPrivacyRule[] = [];

  if (rules.allowedUsers?.length) {
    privacyRules.push(new GramJs.InputPrivacyValueAllowUsers({
      users: rules.allowedUsers.map(({ id, accessHash }) => buildInputUser(id, accessHash)),
    }));
  }
  if (rules.allowedChats?.length) {
    privacyRules.push(new GramJs.InputPrivacyValueAllowChatParticipants({
      chats: rules.allowedChats.map(({ id, type }) => (
        buildMtpPeerId(id, type === 'chatTypeBasicGroup' ? 'chat' : 'channel')
      )),
    }));
  }
  if (rules.blockedUsers?.length) {
    privacyRules.push(new GramJs.InputPrivacyValueDisallowUsers({
      users: rules.blockedUsers.map(({ id, accessHash }) => buildInputUser(id, accessHash)),
    }));
  }
  if (rules.blockedChats?.length) {
    privacyRules.push(new GramJs.InputPrivacyValueDisallowChatParticipants({
      chats: rules.blockedChats.map(({ id, type }) => (
        buildMtpPeerId(id, type === 'chatTypeBasicGroup' ? 'chat' : 'channel')
      )),
    }));
  }
  if (rules.shouldAllowPremium) {
    privacyRules.push(new GramJs.InputPrivacyValueAllowPremium());
  }

  if (rules.botsPrivacy === 'allow') {
    privacyRules.push(new GramJs.InputPrivacyValueAllowBots());
  }

  if (rules.botsPrivacy === 'disallow') {
    privacyRules.push(new GramJs.InputPrivacyValueDisallowBots());
  }

  if (!rules.isUnspecified) {
    switch (rules.visibility) {
      case 'everybody':
        privacyRules.push(new GramJs.InputPrivacyValueAllowAll());
        break;

      case 'contacts':
        privacyRules.push(new GramJs.InputPrivacyValueAllowContacts());
        break;

      case 'closeFriends':
        privacyRules.push(new GramJs.InputPrivacyValueAllowCloseFriends());
        break;

      case 'nonContacts':
        privacyRules.push(new GramJs.InputPrivacyValueDisallowContacts());
        break;

      case 'nobody':
        privacyRules.push(new GramJs.InputPrivacyValueDisallowAll());
        break;
    }
  }

  return privacyRules;
}

export function buildInputSavedStarGift(inputGift: ApiRequestInputSavedStarGift) {
  if (inputGift.type === 'user') {
    return new GramJs.InputSavedStarGiftUser({
      msgId: inputGift.messageId,
    });
  }

  return new GramJs.InputSavedStarGiftChat({
    peer: buildInputPeer(inputGift.chat.id, inputGift.chat.accessHash),
    savedId: BigInt(inputGift.savedId),
  });
}

export function buildInputShareTheme(theme?: ApiRequestInputShareTheme) {
  switch (theme?.type) {
    case 'emojiBackdrop':
      return new GramJs.ShareThemeEmojiBackdrop({
        backdropId: theme.backdropId,
        emojis: theme.emojis.length ? theme.emojis.map(buildInputReaction) : undefined,
      });
    case 'gift':
      return new GramJs.InputShareThemeGift({
        stargift: buildInputSavedStarGift(theme.inputGift),
      });
    default:
      return new GramJs.ShareThemeDefault();
  }
}

export function buildInputProfileTab(profileTab: ApiProfileTab) {
  switch (profileTab) {
    case 'stories':
      return new GramJs.ProfileTabPosts();
    case 'gifts':
      return new GramJs.ProfileTabGifts();
    case 'media':
      return new GramJs.ProfileTabMedia();
    case 'documents':
      return new GramJs.ProfileTabFiles();
    case 'audio':
      return new GramJs.ProfileTabMusic();
    case 'voice':
      return new GramJs.ProfileTabVoice();
    case 'links':
      return new GramJs.ProfileTabLinks();
    case 'gif':
      return new GramJs.ProfileTabGifs();
    default: {
      const _exhaustiveCheck: never = profileTab;
      return _exhaustiveCheck;
    }
  }
}

export function buildInputFeedPosition(position: ApiFeedPosition) {
  return new GramJs.FeedPosition({
    date: position.date,
    peer: buildPeer(position.chatId),
    id: position.messageId,
  });
}

export function buildInputWalletCardSticker({ address, coordinates }: ApiWalletCardSticker) {
  const {
    x, y, width, height, rotation, radius,
  } = coordinates;

  return new GramJs.InputWalletCardSticker({
    coordinates: new GramJs.MediaAreaCoordinates({
      x, y, w: width, h: height, rotation, radius,
    }),
    nftAddress: toBounceableAddress(address),
  });
}
