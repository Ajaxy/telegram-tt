import type { ApiSavedStarGift, ApiStarGiftUnique } from '../../../api/types';
import type { ResaleGiftsRecentSearch, ResaleGiftsSortType } from '../../../types';
import type { ActionReturnType, GlobalState } from '../../types';

import { DEFAULT_RESALE_GIFTS_FILTER_OPTIONS, STARS_CURRENCY_CODE } from '../../../config';
import { getCurrentTabId } from '../../../util/establishMultitabRole';
import { RESALE_GIFTS_RECENT_SEARCHES_LIMIT } from '../../../limits';
import { addTabStateResetterAction } from '../../helpers/meta';
import { getPrizeStarsTransactionFromGiveaway, getStarsTransactionFromGift } from '../../helpers/payments';
import { getIsOnchainGiftLot } from '../../helpers/wallet';
import { addActionHandler, setGlobal } from '../../index';
import { clearStarPayment, openStarsTransactionModal } from '../../reducers';
import { removeGiftAuction } from '../../reducers/gifts';
import { updateTabState } from '../../reducers/tabs';
import {
  selectChatMessage, selectGiftOnchainSaleStatus, selectIsCurrentUserFrozen, selectIsWalletGift,
  selectShouldRemoveGiftAuction, selectStarsPayment, selectTabState, selectWalletAddress,
} from '../../selectors';
import { notifyWebAppInvoiceClosed } from '../api/payments';

function buildShortSavedGift(gift: ApiStarGiftUnique, fromId?: string): ApiSavedStarGift {
  return {
    gift,
    date: Math.floor(Date.now() / 1000),
    fromId,
  };
}

addActionHandler('processOriginStarsPayment', (global, actions, payload): ActionReturnType => {
  const { originData, status, tabId = getCurrentTabId() } = payload;
  const {
    originStarsPayment, originReaction, originGift, topup,
  } = originData || {};

  if (!originStarsPayment && !originReaction && !originGift && !topup) {
    return undefined;
  }

  global = updateTabState(global, { starsBalanceModal: undefined }, tabId);

  if (status !== 'paid') {
    if (originStarsPayment) notifyWebAppInvoiceClosed(actions, originStarsPayment, 'cancelled', tabId);
    return global;
  }

  // Re-open previous payment modal
  if (originStarsPayment) {
    global = updateTabState(global, {
      starsPayment: originStarsPayment,
    }, tabId);
  }

  if (originReaction) {
    actions.sendPaidReaction({
      chatId: originReaction.chatId,
      messageId: originReaction.messageId,
      forcedAmount: originReaction.amount,
      tabId,
    });
  }

  if (originGift) {
    actions.sendStarGift({
      ...originGift,
      tabId,
    });
  }

  return global;
});

addActionHandler('openGiftRecipientPicker', (global, actions, payload): ActionReturnType => {
  const {
    tabId = getCurrentTabId(),
  } = payload || {};

  if (selectIsCurrentUserFrozen(global)) {
    actions.openFrozenAccountModal({ tabId });
    return global;
  }

  return updateTabState(global, {
    isGiftRecipientPickerOpen: true,
  }, tabId);
});

addTabStateResetterAction('closeGiftRecipientPicker', 'isGiftRecipientPickerOpen');

addActionHandler('openStarsGiftingPickerModal', (global, actions, payload): ActionReturnType => {
  const {
    tabId = getCurrentTabId(),
  } = payload || {};

  return updateTabState(global, {
    starsGiftingPickerModal: {
      isOpen: true,
    },
  }, tabId);
});

addTabStateResetterAction('closeStarsGiftingPickerModal', 'starsGiftingPickerModal');

addActionHandler('openPrizeStarsTransactionFromGiveaway', (global, actions, payload): ActionReturnType => {
  const {
    chatId,
    messageId,
    tabId = getCurrentTabId(),
  } = payload || {};

  const message = selectChatMessage(global, chatId, messageId);
  if (!message) return undefined;

  const transaction = getPrizeStarsTransactionFromGiveaway(message);
  if (!transaction) return undefined;

  return openStarsTransactionModal(global, transaction, tabId);
});

addActionHandler('openStarsBalanceModal', (global, actions, payload): ActionReturnType => {
  const {
    originStarsPayment,
    originReaction,
    originGift,
    topup,
    shouldIgnoreBalance,
    currency = STARS_CURRENCY_CODE,
    shouldReturnToWallet,
    tabId = getCurrentTabId(),
  } = payload || {};

  const starBalance = global.stars?.balance;

  if (!shouldIgnoreBalance && starBalance && topup && topup.balanceNeeded <= starBalance.amount) {
    actions.showNotification({
      message: {
        key: 'StarsTopupLinkEnough',
        options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
      },
      actionText: { key: 'StarsTopupLinkTopupAnyway' },
      action: {
        action: 'openStarsBalanceModal',
        payload: { topup, shouldIgnoreBalance: true, tabId },
      },
      icon: 'star',
      tabId,
    });
    return undefined;
  }

  global = clearStarPayment(global, tabId);

  // Always refresh status on opening
  actions.loadStarStatus();

  return updateTabState(global, {
    starsBalanceModal: {
      originStarsPayment,
      originReaction,
      originGift,
      topup,
      currency,
      shouldReturnToWallet,
    },
  }, tabId);
});

addActionHandler('closeStarsBalanceModal', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  const originStarsPayment = selectTabState(global, tabId).starsBalanceModal?.originStarsPayment;
  if (originStarsPayment) notifyWebAppInvoiceClosed(actions, originStarsPayment, 'cancelled', tabId);

  return updateTabState(global, { starsBalanceModal: undefined }, tabId);
});

addActionHandler('closeStarsPaymentModal', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  const starsPayment = selectStarsPayment(global, tabId);
  let status = starsPayment?.status;
  if (!status || status === 'pending') {
    status = 'cancelled';
  }
  notifyWebAppInvoiceClosed(actions, starsPayment, status, tabId);

  return updateTabState(global, {
    starsPayment: {
      status,
    },
  }, tabId);
});

addActionHandler('openStarsTransactionModal', (global, actions, payload): ActionReturnType => {
  const { transaction, tabId = getCurrentTabId() } = payload;
  return openStarsTransactionModal(global, transaction, tabId);
});

addActionHandler('openStarsTransactionFromGift', (global, actions, payload): ActionReturnType => {
  const {
    chatId,
    messageId,
    tabId = getCurrentTabId(),
  } = payload || {};

  const message = selectChatMessage(global, chatId, messageId);
  if (!message) return undefined;

  const transaction = getStarsTransactionFromGift(message);
  if (!transaction) return undefined;

  return openStarsTransactionModal(global, transaction, tabId);
});

addTabStateResetterAction('closeStarsTransactionModal', 'starsTransactionModal');

addActionHandler('openStarsSubscriptionModal', (global, actions, payload): ActionReturnType => {
  const { subscription, tabId = getCurrentTabId() } = payload;

  return updateTabState(global, {
    starsSubscriptionModal: {
      subscription,
    },
  }, tabId);
});

addTabStateResetterAction('closeStarsSubscriptionModal', 'starsSubscriptionModal');

addActionHandler('closeGiftModal', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  actions.resetResaleGifts({ tabId });

  return updateTabState(global, { giftModal: undefined }, tabId);
});

addActionHandler('setGiftModalSelectedGift', (global, actions, payload): ActionReturnType => {
  const { gift, tabId = getCurrentTabId() } = payload;

  const tabState = selectTabState(global, tabId);
  const giftModal = tabState?.giftModal;

  if (!gift) {
    const previousGift = giftModal?.selectedGift;
    const auctionGiftId = previousGift && 'id' in previousGift && previousGift.type === 'starGift'
      && previousGift.isAuction ? previousGift.id : undefined;

    if (auctionGiftId && selectShouldRemoveGiftAuction(global, auctionGiftId)) {
      global = removeGiftAuction(global, auctionGiftId);
    }
  }

  if (giftModal) {
    return updateTabState(global, {
      giftModal: {
        ...giftModal,
        selectedGift: gift,
      },
    }, tabId);
  }

  if (gift && 'id' in gift) {
    actions.openGiftModal({
      forUserId: global.currentUserId!,
      selectedGift: gift,
      tabId,
    });
  }

  return undefined;
});

addActionHandler('closeStarsGiftModal', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  return updateTabState(global, {
    starsGiftModal: { isOpen: false },
  }, tabId);
});

addActionHandler('openGiftInfoModal', (global, actions, payload): ActionReturnType => {
  const {
    gift, craftSlotIndex, tabId = getCurrentTabId(),
  } = payload;

  const peerId = 'peerId' in payload ? payload.peerId : undefined;
  const recipientId = 'recipientId' in payload ? payload.recipientId : undefined;
  const isFromMessage = 'isFromMessage' in payload ? payload.isFromMessage : undefined;

  return updateTabState(global, {
    giftInfoModal: {
      peerId,
      gift,
      recipientId,
      craftSlotIndex,
      isFromMessage,
    },
  }, tabId);
});

addActionHandler('openLockedGiftModalInfo', (global, actions, payload): ActionReturnType => {
  const {
    untilDate, reason, tabId = getCurrentTabId(),
  } = payload;

  return updateTabState(global, {
    lockedGiftModal: {
      untilDate,
      reason,
    },
  }, tabId);
});

addTabStateResetterAction('closeLockedGiftModal', 'lockedGiftModal');

addActionHandler('openGiftResalePriceComposerModal', (global, actions, payload): ActionReturnType => {
  const {
    gift, peerId, tabId = getCurrentTabId(),
  } = payload;

  // An on-chain sale follows the rules of the Android app
  const uniqueGift = 'gift' in gift ? gift.gift : gift;
  const onchainSaleStatus = selectGiftOnchainSaleStatus(global, uniqueGift);

  if (onchainSaleStatus === 'disabled') {
    actions.showNotification({ message: { key: 'ErrorStarGiftOnchainDisabled' }, tabId });
    return undefined;
  }

  // Only a lot at a fixed price can change its price. A lot on Fragment must be removed from sale and listed again.
  if (onchainSaleStatus && uniqueGift.type === 'starGiftUnique' && getIsOnchainGiftLot(uniqueGift)
    && !uniqueGift.isFixedSale) {
    actions.showNotification({ message: { key: 'GiftWalletChangePriceUnlist' }, tabId });
    return undefined;
  }

  return updateTabState(global, {
    giftResalePriceComposerModal: {
      peerId,
      gift,
    },
  }, tabId);
});

addActionHandler('unlistGift', (global, actions, payload): ActionReturnType => {
  const { gift, tabId = getCurrentTabId() } = payload;

  const savedGift = 'gift' in gift ? gift : undefined;
  const uniqueGift = 'gift' in gift ? gift.gift : gift;
  if (uniqueGift.type !== 'starGiftUnique') return;

  // A lot of the on-chain market is removed from sale through the wallet
  if (selectGiftOnchainSaleStatus(global, uniqueGift) === 'available') {
    actions.openGiftWalletOperationModal({ gift: uniqueGift, operation: 'unlist', tabId });
    return;
  }

  if (!savedGift?.inputGift) return;

  actions.closeGiftInfoModal({ tabId });
  actions.updateStarGiftPrice({
    gift: savedGift.inputGift, price: { currency: STARS_CURRENCY_CODE, amount: 0, nanos: 0 }, tabId,
  });
  actions.showNotification({
    icon: 'unlist-outline',
    message: {
      key: 'NotificationGiftIsUnlist',
      variables: { gift: { key: 'GiftUnique', variables: { title: uniqueGift.title, number: uniqueGift.number } } },
    },
    tabId,
  });
});

addActionHandler('openGiftWalletOperationModal', (global, actions, payload): ActionReturnType => {
  const {
    gift, operation, recipientId, price, message, shouldShowName, offerDuration, offerChatId, offerMessageId,
    tabId = getCurrentTabId(),
  } = payload;

  global = updateTabState(global, {
    giftWalletOperationModal: {
      gift,
      operation,
      recipientId,
      price,
      message,
      shouldShowName,
      offerDuration,
      offerChatId,
      offerMessageId,
      offerRandomId: operation === 'offer' ? crypto.getRandomValues(new BigInt64Array(1))[0] : undefined,
    },
  }, tabId);

  // A transfer uses `walletTransfer`. Clear it, or an old result of the wallet's send form shows as the result of this
  // transfer.
  if (operation === 'transfer') {
    global = updateTabState(global, { walletTransfer: undefined }, tabId);
  }
  setGlobal(global);

  actions.loadGiftWalletOperation({ tabId });
});

addTabStateResetterAction('closeGiftWalletOperationModal', 'giftWalletOperationModal');

// Only an error is cleared: a sale on its way keeps its status until the answer comes
addActionHandler('clearGiftWalletSaleTransfer', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  const modal = selectTabState(global, tabId).giftWalletOperationModal;
  if (modal?.saleTransfer?.status !== 'error') return undefined;

  return updateTabState(global, { giftWalletOperationModal: { ...modal, saleTransfer: undefined } }, tabId);
});

addActionHandler('openGiftWalletEarningsPasswordStep', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  const modal = selectTabState(global, tabId).giftWalletOperationModal;
  if (!modal) return undefined;

  actions.loadPasswordInfo();

  return updateTabState(global, {
    giftWalletOperationModal: { ...modal, earningsWithdrawal: { status: 'password' } },
  }, tabId);
});

addActionHandler('clearGiftWalletEarningsError', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  const modal = selectTabState(global, tabId).giftWalletOperationModal;
  if (modal?.earningsWithdrawal?.status !== 'password') return undefined;

  return updateTabState(global, {
    giftWalletOperationModal: { ...modal, earningsWithdrawal: { status: 'password' } },
  }, tabId);
});

addActionHandler('clearGiftWalletEarningsWithdrawal', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  const modal = selectTabState(global, tabId).giftWalletOperationModal;
  if (!modal?.earningsWithdrawal) return undefined;

  return updateTabState(global, { giftWalletOperationModal: { ...modal, earningsWithdrawal: undefined } }, tabId);
});

addActionHandler('openGiftInMarket', (global, actions, payload): ActionReturnType => {
  const { gift, tabId = getCurrentTabId() } = payload;

  const giftModal = selectTabState(global, tabId).giftModal;
  const giftId = 'regularGiftId' in gift ? gift.regularGiftId : gift.id;

  actions.closeGiftInfoValueModal({ tabId });
  actions.closeGiftInfoModal({ tabId });

  global = updateResaleGiftsFilterOnOpen(global, [giftId], DEFAULT_RESALE_GIFTS_FILTER_OPTIONS.sortType, tabId);

  if (giftModal) {
    return updateTabState(global, {
      giftModal: {
        ...giftModal,
        selectedResaleGift: gift,
      },
    }, tabId);
  }

  setGlobal(global);
  actions.openGiftModal({
    forUserId: global.currentUserId!,
    selectedResaleGift: gift,
    tabId,
  });

  return undefined;
});

addActionHandler('openGiftMarket', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  global = updateResaleGiftsFilterOnOpen(global, [], 'byDate', tabId);
  setGlobal(global);
  actions.openGiftModal({
    forUserId: global.currentUserId!,
    isGiftMarket: true,
    tabId,
  });

  return undefined;
});

addActionHandler('closeResaleGiftsMarket', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  const giftModal = selectTabState(global, tabId).giftModal;
  // The market opened from settings has no gift list to return to
  if (giftModal?.isGiftMarket) {
    actions.closeGiftModal({ tabId });
    return undefined;
  }

  actions.resetResaleGifts({ tabId });

  if (giftModal) {
    return updateTabState(global, {
      giftModal: {
        ...giftModal,
        selectedResaleGift: undefined,
      },
    }, tabId);
  }

  return undefined;
});

addActionHandler('addRecentResaleGiftSearch', (global, actions, payload): ActionReturnType => {
  const { search } = payload;
  const recent = (global.recentResaleGiftSearches ?? []).filter((item) => !areResaleGiftsSearchesEqual(item, search));

  return {
    ...global,
    recentResaleGiftSearches: [search, ...recent].slice(0, RESALE_GIFTS_RECENT_SEARCHES_LIMIT),
  };
});

function areResaleGiftsSearchesEqual(first: ResaleGiftsRecentSearch, second: ResaleGiftsRecentSearch) {
  if (first.type === 'collection') return second.type === 'collection' && first.giftId === second.giftId;
  return second.type === 'query' && first.query === second.query;
}

function updateResaleGiftsFilterOnOpen<T extends GlobalState>(
  global: T, giftIds: string[], sortType: ResaleGiftsSortType, tabId: number,
): T {
  return updateTabState(global, {
    resaleGifts: {
      ...selectTabState(global, tabId).resaleGifts,
      filter: { ...DEFAULT_RESALE_GIFTS_FILTER_OPTIONS, sortType, giftIds },
      attributes: undefined,
      counters: undefined,
      attributesHash: undefined,
    },
  }, tabId);
}

addTabStateResetterAction('closeGiftInfoModal', 'giftInfoModal');

addTabStateResetterAction('closeGiftInfoValueModal', 'giftInfoValueModal');

addTabStateResetterAction('closeGiftResalePriceComposerModal', 'giftResalePriceComposerModal');

addActionHandler('openGiftOnchainOfferModal', (global, actions, payload): ActionReturnType => {
  const { gift, tabId = getCurrentTabId() } = payload;

  return updateTabState(global, { giftOnchainOfferModal: { gift } }, tabId);
});

addTabStateResetterAction('closeGiftOnchainOfferModal', 'giftOnchainOfferModal');

addActionHandler('openGiftOnchainOfferDeclineModal', (global, actions, payload): ActionReturnType => {
  const {
    messageId, gift, amount, tabId = getCurrentTabId(),
  } = payload;

  return updateTabState(global, { giftOnchainOfferDeclineModal: { messageId, gift, amount } }, tabId);
});

addTabStateResetterAction('closeGiftOnchainOfferDeclineModal', 'giftOnchainOfferDeclineModal');

addTabStateResetterAction('closeGiftUpgradeModal', 'giftUpgradeModal');

addTabStateResetterAction('closeGiftCraftModal', 'giftCraftModal');

addTabStateResetterAction('closeGiftCraftSelectModal', 'giftCraftSelectModal');

addActionHandler('openGiftCraftInfoModal', (global, _actions, payload): ActionReturnType => {
  const { gift, tabId = getCurrentTabId() } = payload;

  return updateTabState(global, {
    giftCraftInfoModal: { gift },
  }, tabId);
});

addTabStateResetterAction('closeGiftCraftInfoModal', 'giftCraftInfoModal');

addActionHandler('selectGiftForCraft', (global, _actions, payload): ActionReturnType => {
  const { gift, slotIndex, tabId = getCurrentTabId() } = payload;

  const tabState = selectTabState(global, tabId);
  const modal = tabState.giftCraftModal;

  if (!modal) return undefined;

  const slots = [modal.gift1, modal.gift2, modal.gift3, modal.gift4];
  slots[slotIndex] = gift;

  return updateTabState(global, {
    giftCraftModal: {
      ...modal,
      gift1: slots[0],
      gift2: slots[1],
      gift3: slots[2],
      gift4: slots[3],
    },
    giftCraftSelectModal: gift ? undefined : tabState.giftCraftSelectModal,
  }, tabId);
});

addActionHandler('selectPurchasedGiftForCraft', (global, actions, payload): ActionReturnType => {
  const { giftId, slotIndex, tabId = getCurrentTabId() } = payload;

  const tabState = selectTabState(global, tabId);
  const craftModal = tabState.giftCraftModal;
  const giftInfoModal = tabState.giftInfoModal;
  if (!craftModal) return undefined;

  const giftFromModal = giftInfoModal?.gift;
  const actualGift = giftFromModal && 'gift' in giftFromModal ? giftFromModal.gift : giftFromModal;

  if (!actualGift || actualGift.type !== 'starGiftUnique' || actualGift.id !== giftId) {
    return undefined;
  }

  const shortSavedGift = buildShortSavedGift(actualGift, global.currentUserId);

  const slots = [craftModal.gift1, craftModal.gift2, craftModal.gift3, craftModal.gift4];
  slots[slotIndex] = shortSavedGift;

  global = updateTabState(global, {
    giftCraftModal: {
      ...craftModal,
      gift1: slots[0],
      gift2: slots[1],
      gift3: slots[2],
      gift4: slots[3],
      shouldRefreshMyCraftableGifts: true,
    },
  }, tabId);

  actions.closeGiftCraftSelectModal({ tabId });

  return global;
});

addActionHandler('resetGiftCraftResult', (global, _actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  const modal = selectTabState(global, tabId).giftCraftModal;
  if (!modal) return undefined;

  return updateTabState(global, {
    giftCraftModal: {
      ...modal,
      craftResult: undefined,
      gift1: undefined,
      gift2: undefined,
      gift3: undefined,
      gift4: undefined,
    },
  }, tabId);
});
addTabStateResetterAction('closeGiftPreviewModal', 'giftPreviewModal');

addActionHandler('closeGiftAuctionModal', (global, _actions, payload): ActionReturnType => {
  const { shouldKeepAuction, tabId = getCurrentTabId() } = payload || {};
  const tabState = selectTabState(global, tabId);
  const giftId = tabState.giftAuctionModal?.auctionGiftId;

  global = updateTabState(global, {
    giftAuctionModal: undefined,
  }, tabId);

  if (!shouldKeepAuction && giftId && selectShouldRemoveGiftAuction(global, giftId)) {
    global = removeGiftAuction(global, giftId);
  }

  return global;
});

addActionHandler('openGiftAuctionBidModal', (global, _actions, payload): ActionReturnType => {
  const { auctionGiftId, peerId, message, shouldHideName, tabId = getCurrentTabId() } = payload;

  return updateTabState(global, {
    giftAuctionBidModal: { auctionGiftId, peerId, message, shouldHideName },
  }, tabId);
});

addActionHandler('closeGiftAuctionBidModal', (global, _actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  global = updateTabState(global, {
    giftAuctionBidModal: undefined,
  }, tabId);

  return global;
});

addActionHandler('openGiftAuctionInfoModal', (global, _actions, payload): ActionReturnType => {
  const { auctionGiftId, tabId = getCurrentTabId() } = payload;

  return updateTabState(global, {
    giftAuctionInfoModal: { auctionGiftId },
  }, tabId);
});

addActionHandler('closeGiftAuctionInfoModal', (global, _actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  global = updateTabState(global, {
    giftAuctionInfoModal: undefined,
  }, tabId);

  return global;
});

addTabStateResetterAction('closeAboutStarGiftModal', 'aboutStarGiftModal');

addActionHandler('openGiftAuctionChangeRecipientModal', (global, _actions, payload): ActionReturnType => {
  const {
    auctionGiftId, oldPeerId, newPeerId, message, shouldHideName, tabId = getCurrentTabId(),
  } = payload;

  return updateTabState(global, {
    giftAuctionChangeRecipientModal: {
      auctionGiftId, oldPeerId, newPeerId, message, shouldHideName,
    },
  }, tabId);
});

addTabStateResetterAction('closeGiftAuctionChangeRecipientModal', 'giftAuctionChangeRecipientModal');

addTabStateResetterAction('closeGiftAuctionAcquiredModal', 'giftAuctionAcquiredModal');

addActionHandler('openStarGiftPriceDecreaseInfoModal', (global, actions, payload): ActionReturnType => {
  const {
    prices, currentPrice, minPrice, maxPrice, tabId = getCurrentTabId(),
  } = payload;

  return updateTabState(global, {
    starGiftPriceDecreaseInfoModal: {
      prices,
      currentPrice,
      minPrice,
      maxPrice,
    },
  }, tabId);
});

addTabStateResetterAction('closeStarGiftPriceDecreaseInfoModal', 'starGiftPriceDecreaseInfoModal');

addActionHandler('openGiftWithdrawModal', (global, actions, payload): ActionReturnType => {
  const { gift, tabId = getCurrentTabId() } = payload || {};

  return updateTabState(global, {
    giftWithdrawModal: {
      gift,
    },
  }, tabId);
});

addTabStateResetterAction('closeGiftWithdrawModal', 'giftWithdrawModal');

addActionHandler('openGiftMoveToWalletModal', (global, actions, payload): ActionReturnType => {
  const { gift, tabId = getCurrentTabId() } = payload;

  // The dialog shows the address when there is one: without a wallet the server creates it during the move
  if (!selectWalletAddress(global)) {
    actions.loadWalletState();
  }
  actions.loadPasswordInfo();

  return updateTabState(global, {
    giftMoveToWalletModal: {
      gift,
    },
  }, tabId);
});

addTabStateResetterAction('closeGiftMoveToWalletModal', 'giftMoveToWalletModal');

addActionHandler('closeGiftMoveToWalletPasswordStep', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  const giftMoveToWalletModal = selectTabState(global, tabId).giftMoveToWalletModal;
  if (!giftMoveToWalletModal) return undefined;

  return updateTabState(global, {
    giftMoveToWalletModal: {
      ...giftMoveToWalletModal,
      isPasswordStep: undefined,
      errorKey: undefined,
      passwordErrorKey: undefined,
    },
  }, tabId);
});

addActionHandler('clearGiftMoveToWalletError', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  const giftMoveToWalletModal = selectTabState(global, tabId).giftMoveToWalletModal;
  if (!giftMoveToWalletModal) return undefined;

  return updateTabState(global, {
    giftMoveToWalletModal: {
      ...giftMoveToWalletModal,
      errorKey: undefined,
      passwordErrorKey: undefined,
    },
  }, tabId);
});

addActionHandler('openGramWithdrawModal', (global, actions, payload): ActionReturnType => {
  const { amount, tabId = getCurrentTabId() } = payload;

  actions.loadPasswordInfo();

  return updateTabState(global, {
    gramWithdrawModal: {
      amount,
    },
  }, tabId);
});

addTabStateResetterAction('closeGramWithdrawModal', 'gramWithdrawModal');

addActionHandler('openGramWithdrawPasswordStep', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  const gramWithdrawModal = selectTabState(global, tabId).gramWithdrawModal;
  if (!gramWithdrawModal) return undefined;

  return updateTabState(global, {
    gramWithdrawModal: {
      ...gramWithdrawModal,
      isPasswordStep: true,
    },
  }, tabId);
});

addActionHandler('closeGramWithdrawPasswordStep', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  const gramWithdrawModal = selectTabState(global, tabId).gramWithdrawModal;
  if (!gramWithdrawModal) return undefined;

  return updateTabState(global, {
    gramWithdrawModal: {
      ...gramWithdrawModal,
      isPasswordStep: undefined,
      errorKey: undefined,
      passwordErrorKey: undefined,
    },
  }, tabId);
});

addActionHandler('clearGramWithdrawError', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  const gramWithdrawModal = selectTabState(global, tabId).gramWithdrawModal;
  if (!gramWithdrawModal) return undefined;

  return updateTabState(global, {
    gramWithdrawModal: {
      ...gramWithdrawModal,
      errorKey: undefined,
      passwordErrorKey: undefined,
    },
  }, tabId);
});

addActionHandler('openGiftStatusInfoModal', (global, actions, payload): ActionReturnType => {
  const { emojiStatus, tabId = getCurrentTabId() } = payload || {};

  return updateTabState(global, {
    giftStatusInfoModal: {
      emojiStatus,
    },
  }, tabId);
});

addActionHandler('closeGiftStatusInfoModal', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  return updateTabState(global, {
    giftStatusInfoModal: undefined,
  }, tabId);
});

addActionHandler('clearGiftWithdrawError', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  const tabState = selectTabState(global, tabId);
  const giftWithdrawModal = tabState?.giftWithdrawModal;
  if (!giftWithdrawModal) return undefined;

  return updateTabState(global, {
    giftWithdrawModal: {
      ...giftWithdrawModal,
      errorKey: undefined,
    },
  }, tabId);
});

addActionHandler('openGiftTransferModal', (global, actions, payload): ActionReturnType => {
  const { gift, tabId = getCurrentTabId() } = payload;

  return updateTabState(global, {
    giftTransferModal: {
      gift,
    },
  }, tabId);
});

addTabStateResetterAction('closeGiftTransferModal', 'giftTransferModal');

addActionHandler('openGiftTransferConfirmModal', (global, actions, payload): ActionReturnType => {
  const {
    gift, recipientId, tabId = getCurrentTabId(),
  } = payload;

  // A gift in the wallet goes to the recipient through the wallet, from every place that offers the transfer
  if (gift.gift.type === 'starGiftUnique' && selectIsWalletGift(global, gift.gift)) {
    actions.openGiftWalletOperationModal({ gift: gift.gift, operation: 'transfer', recipientId, tabId });
    return undefined;
  }

  return updateTabState(global, {
    giftTransferConfirmModal: {
      gift,
      recipientId,
    },
  }, tabId);
});

addTabStateResetterAction('closeGiftTransferConfirmModal', 'giftTransferConfirmModal');

addActionHandler('openGiftDescriptionRemoveModal', (global, actions, payload): ActionReturnType => {
  const {
    gift, price, details, tabId = getCurrentTabId(),
  } = payload;

  return updateTabState(global, {
    giftDescriptionRemoveModal: {
      gift,
      price,
      details,
    },
  }, tabId);
});

addTabStateResetterAction('closeGiftDescriptionRemoveModal', 'giftDescriptionRemoveModal');

addActionHandler('openGiftOfferAcceptModal', (global, actions, payload): ActionReturnType => {
  const {
    peerId, messageId, gift, price, tabId = getCurrentTabId(),
  } = payload;

  return updateTabState(global, {
    giftOfferAcceptModal: {
      peerId,
      messageId,
      gift,
      price,
    },
  }, tabId);
});

addTabStateResetterAction('closeGiftOfferAcceptModal', 'giftOfferAcceptModal');

addActionHandler('updateSelectedGiftCollection', (global, actions, payload): ActionReturnType => {
  const { peerId, collectionId, tabId = getCurrentTabId() } = payload;
  const tabState = selectTabState(global, tabId);

  global = updateTabState(global, {
    savedGifts: {
      ...tabState.savedGifts,
      activeCollectionByPeerId: {
        ...tabState.savedGifts.activeCollectionByPeerId,
        [peerId]: collectionId,
      },
    },
  }, tabId);
  setGlobal(global);

  actions.loadPeerSavedGifts({
    peerId, shouldRefresh: true, tabId: tabState.id,
  });
});

addActionHandler('resetSelectedGiftCollection', (global, actions, payload): ActionReturnType => {
  const { peerId, tabId = getCurrentTabId() } = payload;
  const tabState = selectTabState(global, tabId);

  global = updateTabState(global, {
    savedGifts: {
      ...tabState.savedGifts,
      activeCollectionByPeerId: {
        ...tabState.savedGifts.activeCollectionByPeerId,
        [peerId]: undefined,
      },
    },
  }, tabId);
  setGlobal(global);

  actions.loadPeerSavedGifts({
    peerId, shouldRefresh: true, tabId: tabState.id,
  });
});

addActionHandler('openActiveGiftAuctionsModal', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  return updateTabState(global, {
    activeGiftAuctionsModal: true,
  }, tabId);
});

addTabStateResetterAction('closeActiveGiftAuctionsModal', 'activeGiftAuctionsModal');
