import type {
  ApiInputInvoice,
  ApiInputSavedStarGift,
  ApiInputSuggestedPostInfo,
  ApiMessage,
  ApiRequestInputInvoice,
  ApiRequestInputSavedStarGift,
  ApiStarsAmount,
  ApiStarsTransaction,
  ApiTonAmount,
  ApiTypeCurrencyAmount,
} from '../../api/types';
import type { CustomPeer, StarsTransactionHistory, StarsTransactionType } from '../../types';
import type { LangFn } from '../../util/localization';
import type { ActionPayloads, GlobalState } from '../types';

import { STARS_CURRENCY_CODE, TON_CURRENCY_CODE } from '../../config';
import { areRecordsShallowEqual } from '../../util/areShallowEqual';
import { convertTonFromNanos } from '../../util/formatCurrency';
import { selectChat, selectPeer, selectUser } from '../selectors';

// The balance modal a suggested post opens instead of being sent, when its price is above the balance
export function getSuggestedPostTopUp<T extends GlobalState>(
  global: T, info?: ApiInputSuggestedPostInfo,
): Pick<ActionPayloads['openStarsBalanceModal'], 'topup' | 'currency'> | undefined {
  const price = info?.price;
  if (!price?.amount) return undefined;

  if (price.currency === STARS_CURRENCY_CODE) {
    return price.amount > (global.stars?.balance?.amount || 0) ? { topup: { balanceNeeded: price.amount } } : undefined;
  }

  return price.amount > (global.ton?.balance?.amount || 0n) ? { currency: TON_CURRENCY_CODE } : undefined;
}

export function getRequestInputInvoice<T extends GlobalState>(
  global: T, inputInvoice: ApiInputInvoice,
): ApiRequestInputInvoice | undefined {
  if (inputInvoice.type === 'slug') return inputInvoice;

  if (inputInvoice.type === 'stargiftResale') {
    const {
      slug,
      peerId,
    } = inputInvoice;
    const peer = selectPeer(global, peerId);

    if (!peer) return undefined;

    return {
      type: 'stargiftResale',
      slug,
      peer,
      currency: inputInvoice.currency,
      message: inputInvoice.message,
      shouldShowName: inputInvoice.shouldShowName,
    };
  }

  if (inputInvoice.type === 'stargift') {
    const {
      peerId, shouldHideName, giftId, message, shouldUpgrade,
    } = inputInvoice;
    const peer = selectPeer(global, peerId);

    if (!peer) return undefined;

    return {
      type: 'stargift',
      peer,
      shouldHideName,
      giftId,
      message,
      shouldUpgrade,
    };
  }

  if (inputInvoice.type === 'starsgift') {
    const {
      userId, stars, amount, currency,
    } = inputInvoice;
    const user = selectUser(global, userId);

    if (!user) return undefined;

    return {
      type: 'stars',
      purpose: {
        type: 'starsgift',
        user,
        stars,
        amount,
        currency,
      },
    };
  }

  if (inputInvoice.type === 'stars') {
    const {
      stars, amount, currency, spendPurposePeerId,
    } = inputInvoice;

    const spendPurposePeer = spendPurposePeerId ? selectPeer(global, spendPurposePeerId) : undefined;

    return {
      type: 'stars',
      purpose: {
        type: 'stars',
        stars,
        amount,
        currency,
        spendPurposePeer,
      },
    };
  }

  if (inputInvoice.type === 'chatInviteSubscription') {
    const { hash } = inputInvoice;

    return {
      type: 'chatInviteSubscription',
      hash,
    };
  }

  if (inputInvoice.type === 'message') {
    const chat = selectChat(global, inputInvoice.chatId);
    if (!chat) {
      return undefined;
    }
    return {
      type: 'message',
      chat,
      messageId: inputInvoice.messageId,
    };
  }

  if (inputInvoice.type === 'premiumGiftStars') {
    const {
      months, userId, message,
    } = inputInvoice;
    const user = selectUser(global, userId);

    if (!user) return undefined;

    return {
      type: 'premiumGiftStars',
      months,
      message,
      user,
    };
  }

  if (inputInvoice.type === 'giftcode') {
    const {
      userIds, boostChannelId, amount, currency, option, message,
    } = inputInvoice;
    const users = userIds.map((id) => selectUser(global, id)).filter(Boolean);
    const boostChannel = boostChannelId ? selectChat(global, boostChannelId) : undefined;

    return {
      type: 'giveaway',
      option,
      purpose: {
        type: 'giftcode',
        amount,
        currency,
        users,
        boostChannel,
        message,
      },
    };
  }

  if (inputInvoice.type === 'starsgiveaway') {
    const {
      chatId, additionalChannelIds, amount, currency, untilDate, areWinnersVisible, countries,
      isOnlyForNewSubscribers, prizeDescription, stars, users,
    } = inputInvoice;
    const chat = selectChat(global, chatId);
    if (!chat) {
      return undefined;
    }
    const additionalChannels = additionalChannelIds?.map((id) => selectChat(global, id)).filter(Boolean);

    return {
      type: 'starsgiveaway',
      purpose: {
        type: 'starsgiveaway',
        amount,
        currency,
        chat,
        additionalChannels,
        untilDate,
        areWinnersVisible,
        countries,
        isOnlyForNewSubscribers,
        prizeDescription,
        stars,
        users,
      },
    };
  }

  if (inputInvoice.type === 'giveaway') {
    const {
      chatId, additionalChannelIds, amount, currency, option, untilDate, areWinnersVisible, countries,
      isOnlyForNewSubscribers, prizeDescription,
    } = inputInvoice;
    const chat = selectChat(global, chatId);
    if (!chat) {
      return undefined;
    }
    const additionalChannels = additionalChannelIds?.map((id) => selectChat(global, id)).filter(Boolean);

    return {
      type: 'giveaway',
      option,
      purpose: {
        type: 'giveaway',
        amount,
        currency,
        chat,
        additionalChannels,
        untilDate,
        areWinnersVisible,
        countries,
        isOnlyForNewSubscribers,
        prizeDescription,
      },
    };
  }

  if (inputInvoice.type === 'stargiftUpgrade') {
    const { inputSavedGift, shouldKeepOriginalDetails } = inputInvoice;
    const savedGift = getRequestInputSavedStarGift(global, inputSavedGift);
    if (!savedGift) return undefined;

    return {
      type: 'stargiftUpgrade',
      inputSavedGift: savedGift,
      shouldKeepOriginalDetails,
    };
  }

  if (inputInvoice.type === 'stargiftTransfer') {
    const { inputSavedGift, recipientId } = inputInvoice;
    const savedGift = getRequestInputSavedStarGift(global, inputSavedGift);
    const peer = selectPeer(global, recipientId);
    if (!savedGift || !peer) return undefined;

    return {
      type: 'stargiftTransfer',
      inputSavedGift: savedGift,
      recipient: peer,
    };
  }

  if (inputInvoice.type === 'stargiftDropOriginalDetails') {
    const { inputSavedGift } = inputInvoice;
    const savedGift = getRequestInputSavedStarGift(global, inputSavedGift);
    if (!savedGift) return undefined;

    return {
      type: 'stargiftDropOriginalDetails',
      inputSavedGift: savedGift,
    };
  }

  if (inputInvoice.type === 'stargiftPrepaidUpgrade') {
    const { peerId, hash } = inputInvoice;
    const peer = selectPeer(global, peerId);
    if (!peer) return undefined;

    return {
      type: 'stargiftPrepaidUpgrade',
      peer,
      hash,
    };
  }

  if (inputInvoice.type === 'stargiftAuctionBid') {
    const {
      giftId, bidAmount, peerId, message, shouldHideName, isUpdateBid,
    } = inputInvoice;
    const peer = peerId ? selectPeer(global, peerId) : undefined;

    return {
      type: 'stargiftAuctionBid',
      giftId,
      bidAmount,
      peer,
      message,
      shouldHideName,
      isUpdateBid,
    };
  }

  return undefined;
}

export function getRequestInputSavedStarGift<T extends GlobalState>(
  global: T, inputGift: ApiInputSavedStarGift,
): ApiRequestInputSavedStarGift | undefined {
  if (inputGift.type === 'user') return inputGift;

  if (inputGift.type === 'chat') {
    const chat = selectChat(global, inputGift.chatId);
    if (!chat) return undefined;

    return {
      type: 'chat',
      chat,
      savedId: inputGift.savedId,
    };
  }

  return undefined;
}

const LOCAL_TON_WITHDRAWAL_ID_PREFIX = 'local-withdrawal-';

export function buildLocalTonWithdrawalId(index: number) {
  return `${LOCAL_TON_WITHDRAWAL_ID_PREFIX}${index}`;
}

export function getIsLocalTonWithdrawal(transaction: ApiStarsTransaction) {
  return Boolean(transaction.id?.startsWith(LOCAL_TON_WITHDRAWAL_ID_PREFIX));
}

export function getIsTonWithdrawal(
  transaction: ApiStarsTransaction,
): transaction is ApiStarsTransaction & { amount: ApiTonAmount } {
  return transaction.amount.currency === TON_CURRENCY_CODE && transaction.amount.amount < 0n
    && transaction.peer.type === 'fragment';
}

export function shouldUseCustomPeer(transaction: ApiStarsTransaction) {
  return transaction.peer.type !== 'peer' || Boolean(transaction.isPostsSearch);
}

export function buildStarsTransactionCustomPeer(
  transaction: ApiStarsTransaction,
): CustomPeer {
  const { peer } = transaction;
  const isForTon = transaction.amount.currency === TON_CURRENCY_CODE;

  if (transaction.isPostsSearch) {
    return {
      avatarIcon: 'search',
      isCustomPeer: true,
      title: '',
      peerColorId: 5,
    };
  }

  if (peer.type === 'appStore') {
    return {
      avatarIcon: 'star',
      isCustomPeer: true,
      titleKey: 'StarsIntroTransactionAppleTopUpTitle',
      subtitleKey: 'StarsIntroTransactionAppleTopUpSubtitle',
      peerColorId: 5,
    };
  }

  if (peer.type === 'playMarket') {
    return {
      avatarIcon: 'star',
      isCustomPeer: true,
      titleKey: 'StarsIntroTransactionGoogleTopUpTitle',
      subtitleKey: 'StarsIntroTransactionGoogleTopUpSubtitle',
      peerColorId: 3,
    };
  }

  if (peer.type === 'fragment') {
    if (isForTon) {
      return {
        avatarIcon: 'fragment',
        isCustomPeer: true,
        titleKey: 'StarsGiftReceivedTitle',
        subtitleKey: 'StarsIntroTransactionGiftUnknownUser',
        customPeerAvatarColor: '#000000',
      };
    }
    return {
      avatarIcon: 'fragment',
      isCustomPeer: true,
      titleKey: 'StarsIntroTransactionFragmentTopUpTitle',
      subtitleKey: 'StarsIntroTransactionFragmentTopUpSubtitle',
      customPeerAvatarColor: '#000000',
    };
  }

  if (peer.type === 'premiumBot') {
    return {
      avatarIcon: 'star',
      isCustomPeer: true,
      titleKey: 'StarsIntroTransactionPremiumBotTopUpTitle',
      subtitleKey: 'StarsIntroTransactionPremiumBotTopUpSubtitle',
      peerColorId: 1,
      withPremiumGradient: true,
    };
  }

  if (peer.type === 'ads') {
    return {
      avatarIcon: 'star',
      isCustomPeer: true,
      titleKey: 'StarsIntroTransactionTelegramAdsTitle',
      subtitleKey: 'StarsIntroTransactionTelegramAdsSubtitle',
      peerColorId: 2,
    };
  }

  if (peer.type === 'api') {
    return {
      avatarIcon: 'bots',
      isCustomPeer: true,
      titleKey: 'StarsIntroTransactionTelegramBotApiTitle',
      subtitleKey: 'StarsIntroTransactionTelegramBotApiSubtitle',
      peerColorId: 4,
    };
  }

  return {
    avatarIcon: 'star',
    isCustomPeer: true,
    titleKey: 'StarsIntroTransactionUnsupportedTitle',
    subtitleKey: 'StarsIntroTransactionUnsupportedTitle',
    peerColorId: 0,
  };
}

export function formatStarsTransactionAmount(lang: LangFn, currencyAmount: ApiTypeCurrencyAmount) {
  if (currencyAmount.currency === STARS_CURRENCY_CODE) {
    const amount = currencyAmount.amount + currencyAmount.nanos / 1e9;
    if (amount < 0) {
      return `- ${lang.number(Math.abs(amount))}`;
    }

    return `+ ${lang.number(amount)}`;
  }

  if (currencyAmount.currency === TON_CURRENCY_CODE) {
    const amount = convertTonFromNanos(currencyAmount.amount);
    const absAmount = Math.abs(amount);

    if (amount < 0) {
      return `- ${lang.preciseNumber(absAmount)}`;
    }

    return `+ ${lang.preciseNumber(absAmount)}`;
  }

  return undefined;
}

export function formatStarsAmount(lang: LangFn, starsAmount: ApiStarsAmount) {
  return lang.number(starsAmount.amount + starsAmount.nanos / 1e9);
}

export function getStarsTransactionFromGift(message: ApiMessage): ApiStarsTransaction | undefined {
  const { action } = message.content;

  if (action?.type === 'giftStars') {
    const { transactionId, stars } = action;

    return {
      id: transactionId,
      amount: {
        currency: STARS_CURRENCY_CODE,
        amount: stars,
        nanos: 0,
      },
      peer: {
        type: 'peer',
        id: message.isOutgoing ? message.chatId : (message.senderId || message.chatId),
      },
      date: message.date,
      isGift: true,
      isMyGift: message.isOutgoing || undefined,
    };
  }

  if (action?.type === 'giftTon') {
    const { transactionId, cryptoAmount } = action;

    return {
      id: transactionId,
      amount: {
        currency: TON_CURRENCY_CODE,
        amount: cryptoAmount,
      },
      peer: {
        type: 'fragment',
      },
      date: message.date,
      isGift: true,
      isMyGift: message.isOutgoing || undefined,
    };
  }

  return undefined;
}

export function getPrizeStarsTransactionFromGiveaway(message: ApiMessage): ApiStarsTransaction | undefined {
  const { action } = message.content;

  if (action?.type !== 'prizeStars') return undefined;

  const { transactionId, stars, boostPeerId } = action;

  return {
    id: transactionId,
    amount: {
      currency: STARS_CURRENCY_CODE,
      amount: stars,
      nanos: 0,
    },
    peer: {
      type: 'peer',
      id: boostPeerId,
    },
    date: message.date,
    giveawayPostId: message.id,
  };
}

export function areInputSavedGiftsEqual(one: ApiInputSavedStarGift, two: ApiInputSavedStarGift) {
  return areRecordsShallowEqual(one, two);
}

export function buildStarsAmount(amount: number): ApiStarsAmount {
  return { currency: STARS_CURRENCY_CODE, amount, nanos: 0 };
}

export function isNegativeAmount(currencyAmount: ApiTypeCurrencyAmount) {
  if (currencyAmount.currency === STARS_CURRENCY_CODE) {
    if (currencyAmount.amount) return currencyAmount.amount < 0;
    return currencyAmount.nanos < 0;
  }
  return currencyAmount.amount < 0;
}

export function getStarsTransactionKey({ id, isRefund }: ApiStarsTransaction) {
  return `${id}-${isRefund}`;
}

export function buildStarsTransactionHistory(
  currentHistory?: StarsTransactionHistory, transactions?: ApiStarsTransaction[], nextOffset?: string,
): StarsTransactionHistory {
  if (!transactions) return { all: undefined, inbound: undefined, outbound: undefined };

  // The status comes with each opening of the balance, and the lists already loaded stay while nothing is new
  const currentTransactions = currentHistory?.all?.transactions;
  if (currentTransactions && transactions.every((transaction, i) => (
    areStarsTransactionsEqual(transaction, currentTransactions[i])
  ))) {
    return {
      all: refreshTransactions(currentHistory.all, transactions),
      inbound: refreshTransactions(currentHistory.inbound, transactions),
      outbound: refreshTransactions(currentHistory.outbound, transactions),
    };
  }

  const all = { transactions, nextOffset };
  // The server counts an offset within its own list, so the other lists cannot load on from this one
  if (nextOffset) return { all, inbound: undefined, outbound: undefined };

  return {
    all,
    inbound: { transactions: transactions.filter(({ amount }) => !isNegativeAmount(amount)) },
    outbound: { transactions: transactions.filter(({ amount }) => isNegativeAmount(amount)) },
  };
}

function refreshTransactions(
  list: StarsTransactionHistory[StarsTransactionType], freshTransactions: ApiStarsTransaction[],
) {
  if (!list) return undefined;

  const freshByKey = new Map(freshTransactions.map((fresh) => [getStarsTransactionKey(fresh), fresh]));
  return {
    ...list,
    transactions: list.transactions.map((current) => freshByKey.get(getStarsTransactionKey(current)) || current),
  };
}

// Gifts in transactions carry live counters, so a deep comparison would find changes in an unchanged list
function areStarsTransactionsEqual(one: ApiStarsTransaction, two?: ApiStarsTransaction) {
  if (!two) return false;

  return getStarsTransactionKey(one) === getStarsTransactionKey(two)
    && one.isPending === two.isPending && one.hasFailed === two.hasFailed;
}

export function areCurrencyAmountsEqual(one?: ApiTypeCurrencyAmount, two?: ApiTypeCurrencyAmount) {
  if (one?.currency === STARS_CURRENCY_CODE && two?.currency === STARS_CURRENCY_CODE) {
    return one.amount === two.amount && one.nanos === two.nanos;
  }

  return one?.currency === two?.currency && one?.amount === two?.amount;
}
