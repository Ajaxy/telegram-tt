import { Api as GramJs } from '../../../lib/gramjs';

import type { ApiPhoneCallDiscardReason } from '../../types';
import type { ApiMessageAction } from '../../types/messageActions';

import { getBigIntAbs, toJSNumber } from '../../../util/numbers';
import { buildApiBotApp } from './bots';
import { buildApiFormattedText, buildApiPhoto } from './common';
import { buildApiStarGift } from './gifts';
import { buildPollAnswer, buildTodoItem } from './messageContent';
import { buildApiWallpaper } from './misc';
import { buildApiCurrencyAmount } from './payments';
import { buildApiPeerId, getApiChatIdFromMtpPeer } from './peers';
import { buildApiBirthday } from './users';

const UNSUPPORTED_ACTION: ApiMessageAction = {
  mediaType: 'action',
  type: 'unsupported',
};

export function buildApiMessageAction(action: GramJs.TypeMessageAction): ApiMessageAction {
  if (action instanceof GramJs.MessageActionChatCreate) {
    const { title, users } = action;
    return {
      mediaType: 'action',
      type: 'chatCreate',
      title,
      userIds: users.map((u) => buildApiPeerId(u, 'user')),
    };
  }
  if (action instanceof GramJs.MessageActionChatEditTitle) {
    const { title } = action;
    return {
      mediaType: 'action',
      type: 'chatEditTitle',
      title,
    };
  }
  if (action instanceof GramJs.MessageActionChatEditPhoto) {
    const { photo } = action;

    return {
      mediaType: 'action',
      type: 'chatEditPhoto',
      photo: photo instanceof GramJs.Photo ? buildApiPhoto(photo) : undefined,
    };
  }
  if (action instanceof GramJs.MessageActionChatDeletePhoto) {
    return {
      mediaType: 'action',
      type: 'chatDeletePhoto',
    };
  }
  if (action instanceof GramJs.MessageActionChatAddUser) {
    const { users } = action;
    return {
      mediaType: 'action',
      type: 'chatAddUser',
      userIds: users.map((u) => buildApiPeerId(u, 'user')),
    };
  }
  if (action instanceof GramJs.MessageActionChatDeleteUser) {
    const { userId } = action;
    return {
      mediaType: 'action',
      type: 'chatDeleteUser',
      userId: buildApiPeerId(userId, 'user'),
    };
  }
  if (action instanceof GramJs.MessageActionChatJoinedViaCommunity) {
    return {
      mediaType: 'action',
      type: 'chatJoinedViaCommunity',
      communityId: buildApiPeerId(action.communityId, 'channel'),
    };
  }
  if (action instanceof GramJs.MessageActionChatJoinedByLink) {
    const { inviterId } = action;
    return {
      mediaType: 'action',
      type: 'chatJoinedByLink',
      inviterId: buildApiPeerId(inviterId, 'user'),
    };
  }
  if (action instanceof GramJs.MessageActionChannelCreate) {
    const { title } = action;
    return {
      mediaType: 'action',
      type: 'channelCreate',
      title,
    };
  }
  if (action instanceof GramJs.MessageActionChatMigrateTo) {
    const { channelId } = action;
    return {
      mediaType: 'action',
      type: 'chatMigrateTo',
      channelId: buildApiPeerId(channelId, 'channel'),
    };
  }
  if (action instanceof GramJs.MessageActionChannelMigrateFrom) {
    const { title, chatId } = action;
    return {
      mediaType: 'action',
      type: 'channelMigrateFrom',
      title,
      chatId: buildApiPeerId(chatId, 'chat'),
    };
  }
  if (action instanceof GramJs.MessageActionChangeCommunity) {
    const { communityId } = action;
    return {
      mediaType: 'action',
      type: 'changeCommunity',
      communityId: communityId !== undefined ? buildApiPeerId(communityId, 'channel') : undefined,
    };
  }
  if (action instanceof GramJs.MessageActionPinMessage) {
    return {
      mediaType: 'action',
      type: 'pinMessage',
    };
  }
  if (action instanceof GramJs.MessageActionHistoryClear) {
    return {
      mediaType: 'action',
      type: 'historyClear',
    };
  }
  if (action instanceof GramJs.MessageActionSetMessagesTTL) {
    const { period, autoSettingFrom } = action;

    return {
      mediaType: 'action',
      type: 'setMessagesTtl',
      period,
      autoSettingFromId: autoSettingFrom?.toString(),
    };
  }
  if (action instanceof GramJs.MessageActionSetChatTheme) {
    const { theme } = action;
    if (theme instanceof GramJs.ChatTheme) {
      return {
        mediaType: 'action',
        type: 'setChatTheme',
        emoticon: theme.emoticon || undefined,
      };
    }
    const { gift } = theme;
    if (!(gift instanceof GramJs.StarGiftUnique)) return UNSUPPORTED_ACTION;

    return {
      mediaType: 'action',
      type: 'setChatTheme',
      gift: { title: gift.title, number: gift.num },
    };
  }
  if (action instanceof GramJs.MessageActionSetChatWallPaper) {
    return {
      mediaType: 'action',
      type: 'setChatWallpaper',
      isSame: action.same,
      isForBoth: action.forBoth,
      wallpaper: !action.same ? buildApiWallpaper(action.wallpaper) : undefined,
    };
  }
  if (action instanceof GramJs.MessageActionGameScore) {
    const { gameId, score } = action;
    return {
      mediaType: 'action',
      type: 'gameScore',
      gameId: gameId.toString(),
      score,
    };
  }
  if (action instanceof GramJs.MessageActionPaymentSent) {
    const {
      recurringInit, recurringUsed, currency, totalAmount, invoiceSlug, subscriptionUntilDate,
    } = action;
    return {
      mediaType: 'action',
      type: 'paymentSent',
      isRecurringInit: recurringInit,
      isRecurringUsed: recurringUsed,
      currency,
      totalAmount: toJSNumber(totalAmount),
      invoiceSlug,
      subscriptionUntilDate,
    };
  }
  if (action instanceof GramJs.MessageActionPhoneCall) {
    const {
      video, callId, reason, duration,
    } = action;
    return {
      mediaType: 'action',
      type: 'phoneCall',
      isVideo: video,
      callId: callId.toString(),
      reason: reason && buildApiPhoneCallDiscardReason(reason),
      duration,
    };
  }
  if (action instanceof GramJs.MessageActionScreenshotTaken) {
    return {
      mediaType: 'action',
      type: 'screenshotTaken',
    };
  }
  if (action instanceof GramJs.MessageActionCustomAction) {
    const { message } = action;
    return {
      mediaType: 'action',
      type: 'customAction',
      message,
    };
  }
  if (action instanceof GramJs.MessageActionBotAllowed) {
    const {
      attachMenu, fromRequest, domain, app,
    } = action;
    return {
      mediaType: 'action',
      type: 'botAllowed',
      isAttachMenu: attachMenu,
      isFromRequest: fromRequest,
      domain,
      app: app && buildApiBotApp(app),
    };
  }
  if (action instanceof GramJs.MessageActionRequestedPeer) {
    return {
      mediaType: 'action',
      type: 'requestedPeer',
      peerIds: action.peers.map(getApiChatIdFromMtpPeer),
    };
  }
  if (action instanceof GramJs.MessageActionManagedBotCreated) {
    return {
      mediaType: 'action',
      type: 'managedBotCreated',
      botId: buildApiPeerId(action.botId, 'user'),
    };
  }
  if (action instanceof GramJs.MessageActionBotInvite) {
    return {
      mediaType: 'action',
      type: 'botInvite',
      inviterId: buildApiPeerId(action.inviterId, 'user'),
    };
  }
  if (action instanceof GramJs.MessageActionBoostApply) {
    const { boosts } = action;
    return {
      mediaType: 'action',
      type: 'boostApply',
      boosts,
    };
  }
  if (action instanceof GramJs.MessageActionContactSignUp) {
    return {
      mediaType: 'action',
      type: 'contactSignUp',
    };
  }
  if (action instanceof GramJs.MessageActionGroupCall) {
    const { call, duration } = action;
    if (!(call instanceof GramJs.InputGroupCall)) {
      return UNSUPPORTED_ACTION;
    }
    return {
      mediaType: 'action',
      type: 'groupCall',
      call: {
        id: call.id.toString(),
        accessHash: call.accessHash.toString(),
      },
      duration,
    };
  }
  if (action instanceof GramJs.MessageActionInviteToGroupCall) {
    const { call, users } = action;
    if (!(call instanceof GramJs.InputGroupCall)) {
      return UNSUPPORTED_ACTION;
    }
    return {
      mediaType: 'action',
      type: 'inviteToGroupCall',
      call: {
        id: call.id.toString(),
        accessHash: call.accessHash.toString(),
      },
      userIds: users.map((u) => buildApiPeerId(u, 'user')),
    };
  }
  if (action instanceof GramJs.MessageActionGroupCallScheduled) {
    const { call, scheduleDate } = action;
    if (!(call instanceof GramJs.InputGroupCall)) {
      return UNSUPPORTED_ACTION;
    }
    return {
      mediaType: 'action',
      type: 'groupCallScheduled',
      call: {
        id: call.id.toString(),
        accessHash: call.accessHash.toString(),
      },
      scheduleDate,
    };
  }
  if (action instanceof GramJs.MessageActionChatJoinedByRequest) {
    return {
      mediaType: 'action',
      type: 'chatJoinedByRequest',
    };
  }
  if (action instanceof GramJs.MessageActionWebViewDataSent) {
    const { text } = action;
    return {
      mediaType: 'action',
      type: 'webViewDataSent',
      text,
    };
  }
  if (action instanceof GramJs.MessageActionGiftPremium) {
    const {
      currency, amount, days, cryptoCurrency, cryptoAmount, message,
    } = action;
    return {
      mediaType: 'action',
      type: 'giftPremium',
      currency,
      amount: toJSNumber(amount),
      days,
      cryptoCurrency,
      cryptoAmount,
      message: message && buildApiFormattedText(message),
    };
  }
  if (action instanceof GramJs.MessageActionTopicCreate) {
    const { title, iconColor, iconEmojiId } = action;
    return {
      mediaType: 'action',
      type: 'topicCreate',
      title,
      iconColor,
      iconEmojiId: iconEmojiId?.toString(),
    };
  }
  if (action instanceof GramJs.MessageActionTopicEdit) {
    const {
      title, iconEmojiId, closed, hidden,
    } = action;
    return {
      mediaType: 'action',
      type: 'topicEdit',
      title,
      iconEmojiId: iconEmojiId?.toString(),
      isClosed: closed,
      isHidden: hidden,
    };
  }
  if (action instanceof GramJs.MessageActionSuggestProfilePhoto) {
    const { photo } = action;

    if (!(photo instanceof GramJs.Photo)) return UNSUPPORTED_ACTION;

    return {
      mediaType: 'action',
      type: 'suggestProfilePhoto',
      photo: buildApiPhoto(photo),
    };
  }
  if (action instanceof GramJs.MessageActionSuggestBirthday) {
    return {
      mediaType: 'action',
      type: 'suggestBirthday',
      birthday: buildApiBirthday(action.birthday),
    };
  }
  if (action instanceof GramJs.MessageActionGiftCode) {
    const {
      viaGiveaway, unclaimed, boostPeer, days, slug, currency, amount, cryptoCurrency, cryptoAmount, message,
    } = action;
    return {
      mediaType: 'action',
      type: 'giftCode',
      isViaGiveaway: viaGiveaway,
      isUnclaimed: unclaimed,
      boostPeerId: boostPeer && getApiChatIdFromMtpPeer(boostPeer),
      days,
      slug,
      currency,
      amount: toJSNumber(amount),
      cryptoCurrency,
      cryptoAmount,
      message: message && buildApiFormattedText(message),
    };
  }
  if (action instanceof GramJs.MessageActionGiveawayLaunch) {
    const { stars } = action;
    return {
      mediaType: 'action',
      type: 'giveawayLaunch',
      stars: toJSNumber(stars),
    };
  }
  if (action instanceof GramJs.MessageActionGiveawayResults) {
    const { stars, winnersCount, unclaimedCount } = action;
    return {
      mediaType: 'action',
      type: 'giveawayResults',
      isStars: stars,
      winnersCount,
      unclaimedCount,
    };
  }
  if (action instanceof GramJs.MessageActionPaymentRefunded) {
    const {
      peer, currency, totalAmount,
    } = action;
    return {
      mediaType: 'action',
      type: 'paymentRefunded',
      peerId: getApiChatIdFromMtpPeer(peer),
      currency,
      totalAmount: toJSNumber(totalAmount),
    };
  }
  if (action instanceof GramJs.MessageActionGiftStars) {
    const {
      currency, amount, stars, cryptoCurrency, cryptoAmount, transactionId,
    } = action;
    return {
      mediaType: 'action',
      type: 'giftStars',
      currency,
      amount: toJSNumber(amount),
      stars: toJSNumber(stars),
      cryptoCurrency,
      cryptoAmount,
      transactionId,
    };
  }
  if (action instanceof GramJs.MessageActionGiftTon) {
    const {
      currency, amount, cryptoCurrency, cryptoAmount, transactionId,
    } = action;
    return {
      mediaType: 'action',
      type: 'giftTon',
      currency,
      amount: toJSNumber(amount),
      cryptoCurrency,
      cryptoAmount,
      transactionId,
    };
  }

  if (action instanceof GramJs.MessageActionWalletTonConnectRequest) {
    return {
      mediaType: 'action',
      type: 'walletTonConnectRequest',
      sessionId: action.sessionId.toString(),
      expires: action.expires,
      topic: action.topic,
      traceId: action.traceId,
      dappName: action.dappName,
      isAccepted: action.accepted,
      isDeclined: action.declined,
    };
  }

  if (action instanceof GramJs.MessageActionGramTransfer) {
    const {
      amount, peerAddress, transactionId, comment, commentEncrypted, onrampProviderName,
    } = action;

    // With the flag set, `comment` holds the base64 payload
    return {
      mediaType: 'action',
      type: 'gramTransfer',
      // The server signs the amount by direction, as in the wallet history
      amount: getBigIntAbs(amount),
      peerAddress,
      transactionId,
      onrampProviderName,
      comment: commentEncrypted ? undefined : comment,
      encryptedComment: commentEncrypted ? comment : undefined,
    };
  }

  if (action instanceof GramJs.MessageActionPrizeStars) {
    const {
      unclaimed, stars, transactionId, boostPeer, giveawayMsgId,
    } = action;
    return {
      mediaType: 'action',
      type: 'prizeStars',
      isUnclaimed: unclaimed,
      stars: toJSNumber(stars),
      transactionId,
      boostPeerId: getApiChatIdFromMtpPeer(boostPeer),
      giveawayMsgId,
    };
  }
  if (action instanceof GramJs.MessageActionStarGift) {
    const {
      nameHidden, saved, converted, upgraded, refunded, canUpgrade, prepaidUpgrade, auctionAcquired,
      gift, message, convertStars, upgradeMsgId, giftMsgId, upgradeStars, fromId, peer, savedId,
      prepaidUpgradeHash, toId, giftNum,
    } = action;

    const starGift = buildApiStarGift(gift);
    if (starGift.type !== 'starGift') return UNSUPPORTED_ACTION;

    return {
      mediaType: 'action',
      type: 'starGift',
      isNameHidden: nameHidden,
      isSaved: saved,
      isConverted: converted,
      isUpgraded: upgraded,
      isRefunded: refunded,
      canUpgrade,
      isPrepaidUpgrade: prepaidUpgrade,
      isAuctionAcquired: auctionAcquired,
      gift: starGift,
      message: message && buildApiFormattedText(message),
      starsToConvert: toJSNumber(convertStars),
      upgradeMsgId,
      giftMsgId,
      alreadyPaidUpgradeStars: toJSNumber(upgradeStars),
      fromId: fromId && getApiChatIdFromMtpPeer(fromId),
      peerId: peer && getApiChatIdFromMtpPeer(peer),
      savedId: savedId !== undefined ? buildApiPeerId(savedId, 'user') : undefined,
      prepaidUpgradeHash,
      toId: toId && getApiChatIdFromMtpPeer(toId),
      giftNumber: giftNum,
    };
  }
  if (action instanceof GramJs.MessageActionStarGiftUnique) {
    const {
      upgrade, transferred, saved, refunded, gift, canExportAt, transferStars, fromId, peer, savedId,
      resaleAmount, prepaidUpgrade, dropOriginalDetailsStars, fromOffer, assigned, canCraftAt, nameHidden, message,
    } = action;

    const starGift = buildApiStarGift(gift);
    if (starGift.type !== 'starGiftUnique') return UNSUPPORTED_ACTION;

    return {
      mediaType: 'action',
      type: 'starGiftUnique',
      isNameHidden: nameHidden,
      message: message && buildApiFormattedText(message),
      isUpgrade: upgrade,
      isTransferred: transferred,
      isSaved: saved,
      isRefunded: refunded,
      isPrepaidUpgrade: prepaidUpgrade,
      isFromOffer: fromOffer,
      isAssigned: assigned,
      gift: starGift,
      canExportAt,
      transferStars: toJSNumber(transferStars),
      fromId: fromId && getApiChatIdFromMtpPeer(fromId),
      peerId: peer && getApiChatIdFromMtpPeer(peer),
      savedId: savedId !== undefined ? buildApiPeerId(savedId, 'user') : undefined,
      resaleAmount: resaleAmount ? buildApiCurrencyAmount(resaleAmount) : undefined,
      dropOriginalDetailsStars: dropOriginalDetailsStars !== undefined
        ? toJSNumber(dropOriginalDetailsStars)
        : undefined,
      canCraftAt,
    };
  }
  if (action instanceof GramJs.MessageActionPaidMessagesPrice) {
    const {
      stars, broadcastMessagesAllowed,
    } = action;
    return {
      mediaType: 'action',
      type: 'paidMessagesPrice',
      isAllowedInChannel: broadcastMessagesAllowed,
      stars: toJSNumber(stars),
    };
  }
  if (action instanceof GramJs.MessageActionPaidMessagesRefunded) {
    const {
      stars, count,
    } = action;
    return {
      mediaType: 'action',
      type: 'paidMessagesRefunded',
      stars: toJSNumber(stars),
      count,
    };
  }
  if (action instanceof GramJs.MessageActionNoPaidMessagesTokenUsed) {
    return {
      mediaType: 'action',
      type: 'noPaidMessagesTokenUsed',
    };
  }
  if (action instanceof GramJs.MessageActionSuggestedPostApproval) {
    const {
      rejected, balanceTooLow, rejectComment, scheduleDate, price,
    } = action;
    return {
      mediaType: 'action',
      type: 'suggestedPostApproval',
      isRejected: Boolean(rejected),
      isBalanceTooLow: Boolean(balanceTooLow),
      rejectComment,
      scheduleDate,
      amount: price ? buildApiCurrencyAmount(price) : undefined,
    };
  }
  if (action instanceof GramJs.MessageActionSuggestedPostSuccess) {
    const { price } = action;
    return {
      mediaType: 'action',
      type: 'suggestedPostSuccess',
      amount: buildApiCurrencyAmount(price),
    };
  }
  if (action instanceof GramJs.MessageActionSuggestedPostRefund) {
    const { payerInitiated } = action;
    return {
      mediaType: 'action',
      type: 'suggestedPostRefund',
      payerInitiated: Boolean(payerInitiated),
    };
  }
  if (action instanceof GramJs.MessageActionTodoCompletions) {
    const {
      completed, incompleted,
    } = action;
    return {
      mediaType: 'action',
      type: 'todoCompletions',
      completedIds: completed,
      incompletedIds: incompleted,
    };
  }
  if (action instanceof GramJs.MessageActionTodoAppendTasks) {
    const { list } = action;
    return {
      mediaType: 'action',
      type: 'todoAppendTasks',
      items: list.map(buildTodoItem),
    };
  }
  if (action instanceof GramJs.MessageActionPollAppendAnswer) {
    const answer = buildPollAnswer(action.answer);
    if (!answer) return UNSUPPORTED_ACTION;

    return {
      mediaType: 'action',
      type: 'pollAppendAnswer',
      answer,
    };
  }
  if (action instanceof GramJs.MessageActionPollDeleteAnswer) {
    const answer = buildPollAnswer(action.answer);
    if (!answer) return UNSUPPORTED_ACTION;

    return {
      mediaType: 'action',
      type: 'pollDeleteAnswer',
      answer,
    };
  }
  if (action instanceof GramJs.MessageActionStarGiftPurchaseOffer) {
    const {
      accepted, declined, gift, price, expiresAt,
    } = action;

    const starGift = buildApiStarGift(gift);
    if (starGift.type !== 'starGiftUnique') return UNSUPPORTED_ACTION;

    return {
      mediaType: 'action',
      type: 'starGiftPurchaseOffer',
      isAccepted: accepted,
      isDeclined: declined,
      gift: starGift,
      price: buildApiCurrencyAmount(price),
      expiresAt,
    };
  }
  if (action instanceof GramJs.MessageActionStarGiftPurchaseOfferDeclined) {
    const { expired, gift, price } = action;

    const starGift = buildApiStarGift(gift);
    if (starGift.type !== 'starGiftUnique') return UNSUPPORTED_ACTION;

    return {
      mediaType: 'action',
      type: 'starGiftPurchaseOfferDeclined',
      isExpired: expired,
      gift: starGift,
      price: buildApiCurrencyAmount(price),
    };
  }
  if (action instanceof GramJs.MessageActionStarGiftOnchainOffer) {
    const starGift = buildApiStarGift(action.gift);
    if (starGift.type !== 'starGiftUnique') return UNSUPPORTED_ACTION;

    return {
      mediaType: 'action',
      type: 'starGiftOnchainOffer',
      offerId: action.offerId.toString(),
      gift: starGift,
      amount: action.amount,
      feeBps: action.feeBps,
      expiresAt: action.expiresAt,
      offerAddress: action.offerAddress,
      isBuyer: action.buyer,
      isAccepted: action.accepted,
      isSettled: action.settled,
      isDeclined: action.declined,
      isCancelled: action.cancelled,
      isExpired: action.expired,
      isCancelling: action.cancelling,
      buyerRefund: action.buyerRefund,
      fine: action.fine,
    };
  }
  if (action instanceof GramJs.MessageActionNewCreatorPending) {
    const { newCreatorId } = action;
    return {
      mediaType: 'action',
      type: 'newCreatorPending',
      newCreatorId: buildApiPeerId(newCreatorId, 'user'),
    };
  }
  if (action instanceof GramJs.MessageActionChangeCreator) {
    const { newCreatorId } = action;
    return {
      mediaType: 'action',
      type: 'changeCreator',
      newCreatorId: buildApiPeerId(newCreatorId, 'user'),
    };
  }
  if (action instanceof GramJs.MessageActionNoForwardsToggle) {
    const { prevValue, newValue } = action;
    return {
      mediaType: 'action',
      type: 'noForwardsToggle',
      prevValue: Boolean(prevValue),
      newValue: Boolean(newValue),
    };
  }
  if (action instanceof GramJs.MessageActionNoForwardsRequest) {
    const { expired, prevValue, newValue } = action;
    return {
      mediaType: 'action',
      type: 'noForwardsRequest',
      isExpired: expired,
      prevValue: Boolean(prevValue),
      newValue: Boolean(newValue),
    };
  }

  return UNSUPPORTED_ACTION;
}

export function buildApiPhoneCallDiscardReason(reason: GramJs.TypePhoneCallDiscardReason): ApiPhoneCallDiscardReason {
  if (reason instanceof GramJs.PhoneCallDiscardReasonBusy) {
    return 'busy';
  }
  if (reason instanceof GramJs.PhoneCallDiscardReasonHangup) {
    return 'hangup';
  }
  if (reason instanceof GramJs.PhoneCallDiscardReasonMissed) {
    return 'missed';
  }

  return 'disconnect';
}
