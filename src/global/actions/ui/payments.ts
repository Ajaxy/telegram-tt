import type { ApiSavedGifts } from '../../../api/types';
import type { RequiredGlobalActions } from '../../index';
import type { ActionReturnType, GlobalState, PaidMessageAction } from '../../types';
import { PaymentStep } from '../../../types';

import { DEFAULT_GIFT_PROFILE_FILTER_OPTIONS } from '../../../config';
import { getCurrentTabId } from '../../../util/establishMultitabRole';
import { addActionHandler, setGlobal } from '../../index';
import {
  clearPayment,
  updatePayment,
} from '../../reducers';
import { updateTabState } from '../../reducers/tabs';
import { selectActiveGiftsCollectionId, selectTabState } from '../../selectors';
import { notifyWebAppInvoiceClosed } from '../api/payments';

const pendingPaidMessageActions = new Map<number, PaidMessageAction>();

addActionHandler('closePaymentModal', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  const payment = selectTabState(global, tabId).payment;
  const status = payment.status || 'cancelled';
  const starsBalanceModal = selectTabState(global, tabId).starsBalanceModal;

  notifyWebAppInvoiceClosed(actions, payment, status, tabId);
  actions.processOriginStarsPayment({
    originData: starsBalanceModal,
    status,
    tabId,
  });

  global = clearPayment(global, tabId);
  global = updatePayment(global, {
    status,
  }, tabId);

  return global;
});

addActionHandler('addPaymentError', (global, actions, payload): ActionReturnType => {
  const { error, tabId = getCurrentTabId() } = payload;
  const { step } = selectTabState(global, tabId).payment;

  return updatePayment(global, {
    // Shared constants are copied, so that a repeated error is noticed
    error: error && { ...error },
    // Checkout can't display field errors
    step: error?.field && step === PaymentStep.Checkout ? PaymentStep.ShippingInfo : step,
  }, tabId);
});

addActionHandler('closeGiveawayModal', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  return updateTabState(global, {
    giveawayModal: undefined,
  }, tabId);
});

addActionHandler('closeGiftCodeModal', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  return updateTabState(global, {
    giftCodeModal: undefined,
  }, tabId);
});

addActionHandler('updateGiftProfileFilter', (global, actions, payload): ActionReturnType => {
  const { filter, peerId, tabId = getCurrentTabId() } = payload || {};
  const tabState = selectTabState(global, tabId);

  const prevFilter = tabState.savedGifts.filter;
  let updatedFilter = {
    ...prevFilter,
    ...filter,
  };

  if (!updatedFilter.shouldIncludeUnlimited
    && !updatedFilter.shouldIncludeLimited
    && !updatedFilter.shouldIncludeUnique
    && !updatedFilter.shouldIncludeUpgradable) {
    updatedFilter = {
      ...prevFilter,
      shouldIncludeUnlimited: true,
      shouldIncludeLimited: true,
      shouldIncludeUnique: true,
      shouldIncludeUpgradable: true,
      ...filter,
    };
  }

  if (!updatedFilter.shouldIncludeDisplayed && !updatedFilter.shouldIncludeHidden) {
    updatedFilter = {
      ...prevFilter,
      shouldIncludeDisplayed: true,
      shouldIncludeHidden: true,
      ...filter,
    };
  }

  const activeCollectionId = selectActiveGiftsCollectionId(global, peerId, tabId);

  global = updateTabState(global, {
    savedGifts: {
      ...tabState.savedGifts,
      collectionsByPeerId: {
        [peerId]: {
          [activeCollectionId]: tabState.savedGifts.collectionsByPeerId[peerId]?.[activeCollectionId],
        } as Record<number | 'all', ApiSavedGifts>,
      },
      filter: updatedFilter,
    },
  }, tabId);
  setGlobal(global);

  actions.loadPeerSavedGifts({
    peerId, shouldRefresh: true, tabId: tabState.id,
  });
});

addActionHandler('resetGiftProfileFilter', (global, actions, payload): ActionReturnType => {
  const { peerId, tabId = getCurrentTabId() } = payload || {};
  const tabState = selectTabState(global, tabId);

  const activeCollectionId = selectActiveGiftsCollectionId(global, peerId, tabId);

  global = updateTabState(global, {
    savedGifts: {
      ...tabState.savedGifts,
      collectionsByPeerId: {
        [peerId]: {
          [activeCollectionId]: tabState.savedGifts.collectionsByPeerId[peerId]?.[activeCollectionId],
        } as Record<number | 'all', ApiSavedGifts>,
      },
      filter: {
        ...DEFAULT_GIFT_PROFILE_FILTER_OPTIONS,
      },
    },
  }, tabId);
  setGlobal(global);

  actions.loadPeerSavedGifts({
    peerId, shouldRefresh: true, tabId: tabState.id,
  });
});

addActionHandler('openPaymentMessageConfirmDialogOpen', (global, actions, payload): ActionReturnType => {
  const { dialogKey, tabId = getCurrentTabId() } = payload;

  return updateTabState(global, {
    paymentMessageConfirmDialogKey: dialogKey,
  }, tabId);
});

addActionHandler('closePaymentMessageConfirmDialogOpen', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  return updateTabState(global, {
    paymentMessageConfirmDialogKey: undefined,
  }, tabId);
});

addActionHandler('requestPaidMessageConfirmation', (global, actions, payload): ActionReturnType => {
  const { onConfirm, tabId = getCurrentTabId(), ...modal } = payload;

  pendingPaidMessageActions.set(tabId, onConfirm);
  global = updateTabState(global, {
    paidMessageConfirmModal: modal,
  }, tabId);

  const totalStars = modal.messagePriceInStars * modal.messagesCount;
  if (!global.settings.byKey.shouldPaidMessageAutoApprove || totalStars > (global.stars?.balance?.amount || 0)) {
    return global;
  }

  return sendPendingPaidMessage(global, actions, tabId);
});

addActionHandler('sendConfirmedPaidMessage', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  return sendPendingPaidMessage(global, actions, tabId);
});

addActionHandler('closePaidMessageConfirmModal', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  pendingPaidMessageActions.delete(tabId);

  return updateTabState(global, {
    paidMessageConfirmModal: undefined,
  }, tabId);
});

function sendPendingPaidMessage<T extends GlobalState>(global: T, actions: RequiredGlobalActions, tabId: number) {
  const modal = selectTabState(global, tabId).paidMessageConfirmModal;
  const onConfirm = pendingPaidMessageActions.get(tabId);

  if (modal && onConfirm) {
    const confirmedStars = modal.messagePriceInStars;
    switch (onConfirm.action) {
      case 'sendMessage':
        actions.sendMessage({ ...onConfirm.payload, confirmedStars, tabId });
        break;
      case 'sendInlineBotResult':
        actions.sendInlineBotResult({ ...onConfirm.payload, confirmedStars, tabId });
        break;
      case 'forwardAudio':
        actions.forwardAudio({ ...onConfirm.payload, confirmedStars, tabId });
        break;
    }
  }

  pendingPaidMessageActions.delete(tabId);

  return updateTabState(global, {
    paidMessageConfirmModal: undefined,
  }, tabId);
}

addActionHandler('openPriceConfirmModal', (global, actions, payload): ActionReturnType => {
  const {
    originalAmount,
    newAmount,
    directInfo,
    tabId = getCurrentTabId(),
  } = payload;

  return updateTabState(global, {
    priceConfirmModal: {
      originalAmount,
      newAmount,
      directInfo,
    },
  }, tabId);
});

addActionHandler('closePriceConfirmModal', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  return updateTabState(global, {
    priceConfirmModal: undefined,
  }, tabId);
});
