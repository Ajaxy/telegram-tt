import type {
  ApiInputSavedStarGift,
  ApiRequestInputSavedStarGift,
  ApiSavedStarGift,
  ApiStarGiftAttribute,
  ApiStarGiftUnique,
  ApiTonAmount,
} from '../../../api/types';
import type { RegularLangKey } from '../../../types/language';
import type { RegularLangFnParameters } from '../../../util/localization';
import type { RequiredGlobalActions } from '../../index';
import type { ActionReturnType } from '../../types';

import {
  DEFAULT_RESALE_GIFTS_FILTER_OPTIONS,
  GIFT_PASSWORD_ERRORS,
  GRAM_TRANSFER_FEE_RESERVE,
  STARS_CURRENCY_CODE,
  TON_CURRENCY_CODE,
} from '../../../config';
import { areRecordsShallowEqual } from '../../../util/areShallowEqual';
import { getCurrentTabId } from '../../../util/establishMultitabRole';
import { getTonPluralValue } from '../../../util/formatCurrency';
import {
  areSortedArraysEqual, buildCollectionByCallback, buildCollectionByKey, uniqueByField,
} from '../../../util/iteratees';
import { getTranslationFn } from '../../../util/localization';
import { formatTonNumber } from '../../../util/localization/format';
import { pause } from '../../../util/schedulers';
import { getServerTime } from '../../../util/serverTime';
import { callApi } from '../../../api/gramjs';
import { preloadGiftAttributeStickers } from '../../../components/common/helpers/gifts';
import { RESALE_GIFTS_LIMIT } from '../../../limits';
import {
  areInputSavedGiftsEqual, buildLocalTonWithdrawalId, getIsTonWithdrawal, getRequestInputSavedStarGift,
} from '../../helpers/payments';
import { getIsMergedResaleRequest } from '../../helpers/stars';
import { addActionHandler, getGlobal, getPromiseActions, setGlobal } from '../../index';
import {
  appendStarsSubscriptions,
  appendStarsTransactions,
  removePeerSavedGift,
  replaceGiftAuction,
  replacePeerSavedGifts,
  replaceTonWithdrawal,
  updateChats,
  updatePeerFullInfo,
  updatePeerStarGiftCollections,
  updateResaleGiftsForLoad,
  updateStarsBalance,
  updateStarsSubscriptionLoading,
  updateUsers,
} from '../../reducers';
import { updateTabState } from '../../reducers/tabs';
import {
  selectActiveGiftsCollectionId,
  selectChat,
  selectChatMessage,
  selectGiftProfileFilter,
  selectIsResaleMarketOpen,
  selectPeer,
  selectPeerCollectionSavedGifts,
  selectPeerFullInfo,
  selectPeerSavedGifts,
  selectPeerStarGiftCollections,
  selectResaleGiftsRequestFilter,
  selectTabState,
} from '../../selectors';
import { clearOnchainOfferBusy, markOnchainOfferBusy } from './wallet';

const loadingQrCodeGiftsKeys = new Set<string>();

const GRAM_WITHDRAW_ERROR_KEYS: Record<string, RegularLangKey> = {
  AVAILABLE_BALANCE_TOO_SMALL: 'GramWithdrawNothing',
  AMOUNT_TOO_SMALL: 'GramWithdrawNothing',
  API_WITHDRAWAL_FEATURE_DISABLED: 'GramWithdrawUnavailable',
  FEATURE_DISABLED: 'GramWithdrawUnavailable',
  STARS_REVENUE_ONLY_TON: 'GramWithdrawOnlyTon',
  WALLET_CREATING: 'ErrorWalletCreating',
  WALLET_UNAVAILABLE: 'WalletUnavailable',
  PASSWORD_MISSING: 'GramWithdrawNoPassword',
};
const GRAM_WITHDRAWAL_FIRST_CHECK_DELAY = 1000;
const GRAM_WITHDRAWAL_CHECK_INTERVAL = 4000;
const GRAM_WITHDRAWAL_TRACKING_DURATION = 600;
const GRAM_WITHDRAWAL_DATE_MARGIN = 120;
const GRAM_WITHDRAWAL_HISTORY_LIMIT = 10;
const WALLET_TOP_UP_CHECK_INTERVAL = 2000;
const WALLET_TOP_UP_RELOAD_STEP = 5;
const WALLET_TOP_UP_WAIT_DURATION = 180000;
const GIFT_EARNINGS_NOTIFICATION_DURATION = 5000;

let lastGramWithdrawalTrackingId = 0;

addActionHandler('loadStarStatus', async (global): Promise<void> => {
  const currentStarsStatus = global.stars;
  const needsTopupOptions = !currentStarsStatus?.topupOptions;

  const [starsStatus, tonStatus, topupOptions] = await Promise.all([
    callApi('fetchStarsStatus'),
    callApi('fetchStarsStatus', { isTon: true }),
    needsTopupOptions ? callApi('fetchStarsTopupOptions') : undefined,
  ]);

  if (!(starsStatus || tonStatus) || (needsTopupOptions && !topupOptions)) {
    return;
  }

  global = getGlobal();

  if (starsStatus && starsStatus.balance.currency === STARS_CURRENCY_CODE) {
    global = {
      ...global,
      stars: {
        ...currentStarsStatus,
        balance: starsStatus.balance,
        topupOptions: topupOptions || currentStarsStatus!.topupOptions,
        history: {
          all: undefined,
          inbound: undefined,
          outbound: undefined,
        },
        subscriptions: undefined,
      },
    };

    if (starsStatus.history) {
      global = appendStarsTransactions(global, 'all', starsStatus.history, starsStatus.nextHistoryOffset);
    }

    if (starsStatus.subscriptions) {
      global = appendStarsSubscriptions(global, starsStatus.subscriptions, starsStatus.nextSubscriptionOffset);
    }
  }

  if (tonStatus?.balance.currency === TON_CURRENCY_CODE) {
    global = {
      ...global,
      ton: {
        ...tonStatus,
        balance: tonStatus.balance,
        history: {
          all: undefined,
          inbound: undefined,
          outbound: undefined,
        },
      },
    };

    global = updateStarsBalance(global, tonStatus.balance);

    if (tonStatus.history) {
      global = appendStarsTransactions(global, 'all', tonStatus.history, tonStatus.nextHistoryOffset, true);
    }
  }

  setGlobal(global);
});

addActionHandler('checkGramWithdrawal', async (global, actions, payload): Promise<void> => {
  const { tabId = getCurrentTabId() } = payload || {};

  const modal = selectTabState(global, tabId).starsBalanceModal;
  if (!modal || modal.isWithdrawalChecking) return;

  const checkingModal = { ...modal, isWithdrawalChecking: true };
  global = updateTabState(global, { starsBalanceModal: checkingModal }, tabId);
  setGlobal(global);

  const availableBalance = await callApi('fetchTonAvailableBalance');

  global = getGlobal();

  // The screen may have been closed, and opened again, during the request
  if (selectTabState(global, tabId).starsBalanceModal !== checkingModal) return;

  global = updateTabState(global, {
    starsBalanceModal: { ...checkingModal, isWithdrawalChecking: undefined },
  }, tabId);
  setGlobal(global);

  if (!availableBalance) {
    actions.showNotification({ message: { key: 'GramWithdrawError' }, tabId });
    return;
  }

  if (!availableBalance.amount) {
    actions.showNotification({ message: { key: 'GramWithdrawNothing' }, tabId });
    return;
  }

  actions.openGramWithdrawModal({ amount: availableBalance, tabId });
});

addActionHandler('withdrawGramEarnings', async (global, actions, payload): Promise<void> => {
  const { password, tabId = getCurrentTabId() } = payload;

  let modal = selectTabState(global, tabId).gramWithdrawModal;
  if (!modal) return;

  const { amount } = modal;

  global = updateTabState(global, {
    gramWithdrawModal: {
      ...modal,
      isLoading: true,
      errorKey: undefined,
      passwordErrorKey: undefined,
    },
  }, tabId);
  setGlobal(global);

  const { result, sentAt, knownTransactionIds } = await sendGramWithdrawal(password);

  global = getGlobal();

  // The dialog may have been closed, and opened again, during the request
  modal = selectTabState(global, tabId).gramWithdrawModal;
  const isOwnModal = modal?.amount === amount;

  if (result === true) {
    if (isOwnModal) actions.closeGramWithdrawModal({ tabId });
    trackGramWithdrawal(actions, amount, sentAt, knownTransactionIds, tabId);
    return;
  }

  if (!modal || !isOwnModal) return;

  global = updateTabState(global, {
    gramWithdrawModal: {
      ...modal,
      isLoading: false,
      ...getGramWithdrawErrorKeys(result || undefined),
    },
  }, tabId);
  setGlobal(global);
});

addActionHandler('loadGiftWalletEarnings', async (global, actions, payload): Promise<void> => {
  const { tabId = getCurrentTabId() } = payload || {};

  if (!selectTabState(global, tabId).giftWalletOperationModal) return;

  // The earnings are offered against a fresh wallet balance, which may already cover the purchase. A failed balance
  // reload leaves the stored one.
  const [availableBalance] = await Promise.all([
    callApi('fetchTonAvailableBalance'),
    getPromiseActions().loadWalletState().catch(() => undefined),
  ]);

  global = getGlobal();

  // A preparation in flight drops its answer once the window state is replaced, so the earnings wait for it
  const modal = selectTabState(global, tabId).giftWalletOperationModal;
  if (!modal || modal.isLoading) return;

  // Earnings that failed to load are not offered, so the window falls back to the top-up
  global = updateTabState(global, {
    giftWalletOperationModal: { ...modal, earningsAmount: availableBalance?.amount ?? 0n },
  }, tabId);
  setGlobal(global);
});

addActionHandler('withdrawGiftWalletEarnings', async (global, actions, payload): Promise<void> => {
  const { password, tabId = getCurrentTabId() } = payload;

  let modal = selectTabState(global, tabId).giftWalletOperationModal;
  const amount = modal?.earningsAmount;
  if (modal?.earningsWithdrawal?.status !== 'password' || !amount) return;

  const previousBalance = global.wallet?.state?.balance ?? 0n;

  // The answers belong to this withdrawal only while the window still waits for them
  const pending = { status: 'pending' } as const;
  global = updateTabState(global, { giftWalletOperationModal: { ...modal, earningsWithdrawal: pending } }, tabId);
  setGlobal(global);

  const { result, sentAt, knownTransactionIds } = await sendGramWithdrawal(password);

  global = getGlobal();
  modal = selectTabState(global, tabId).giftWalletOperationModal;
  const isOwnWithdrawal = modal?.earningsWithdrawal === pending;

  if (result !== true) {
    if (!isOwnWithdrawal) return;

    // A wrong password is typed again. Other errors leave the earnings out of this window, so the next confirmation
    // offers a top-up.
    const { errorKey, passwordErrorKey } = getGramWithdrawErrorKeys(result || undefined);
    global = updateTabState(global, {
      giftWalletOperationModal: {
        ...modal!,
        earningsAmount: passwordErrorKey ? amount : 0n,
        earningsWithdrawal: passwordErrorKey ? { status: 'password', passwordErrorKey } : undefined,
      },
    }, tabId);
    setGlobal(global);

    if (errorKey) actions.showNotification({ message: errorKey, tabId });
    return;
  }

  const waiting = { status: 'waiting' } as const;
  if (isOwnWithdrawal) {
    global = updateTabState(global, { giftWalletOperationModal: { ...modal!, earningsWithdrawal: waiting } }, tabId);
    setGlobal(global);
  }

  // The history shows the withdrawal on its way and reports a failure. The Gram are awaited in the wallet itself, and
  // the window reports their arrival instead of the history.
  let hasFailed = false;
  void trackGramWithdrawal(
    actions, { currency: TON_CURRENCY_CODE, amount }, sentAt, knownTransactionIds, tabId, true,
  ).then((withdrawal) => {
    hasFailed = Boolean(withdrawal?.hasFailed);
  });

  // As in the Android app, the wallet balance is checked every 2 s and reloaded every 10 s, for up to 3 min. The wait
  // ends when the withdrawn Gram arrive; whether they cover the purchase is up to its preparation.
  const hasArrived = await waitForWalletTopUp(actions, previousBalance, amount, () => hasFailed);

  global = getGlobal();
  modal = selectTabState(global, tabId).giftWalletOperationModal;
  const isStillWaiting = modal?.earningsWithdrawal === waiting;

  if (!hasFailed && !hasArrived) {
    actions.showNotification({
      message: { key: 'GiftWalletEarningsPending' }, duration: GIFT_EARNINGS_NOTIFICATION_DURATION, tabId,
    });
  } else if (hasArrived && !isStillWaiting) {
    actions.showNotification({
      message: { key: 'GiftWalletEarningsArrived' }, duration: GIFT_EARNINGS_NOTIFICATION_DURATION, tabId,
    });
  }

  if (!isStillWaiting) return;

  // The user confirms the purchase again; a window the wallet was short for prepares it once the balance changes. The
  // earnings are loaded again if the wallet still lacks Gram.
  global = updateTabState(global, {
    giftWalletOperationModal: { ...modal!, earningsAmount: undefined, earningsWithdrawal: undefined },
  }, tabId);
  setGlobal(global);
});

async function waitForWalletTopUp(
  actions: RequiredGlobalActions, previousBalance: bigint, amount: bigint, getHasFailed: () => boolean,
) {
  const startedAt = Date.now();
  // The withdrawal reaches the wallet without its network fee
  const expectedBalance = previousBalance + amount - GRAM_TRANSFER_FEE_RESERVE;

  for (let checkCount = 0; Date.now() - startedAt < WALLET_TOP_UP_WAIT_DURATION; checkCount++) {
    if (getHasFailed()) return false;

    const global = getGlobal();
    const balance = global.wallet?.state?.balance;
    if (balance !== undefined && balance > previousBalance && balance >= expectedBalance) return true;

    if (checkCount % WALLET_TOP_UP_RELOAD_STEP === 0) actions.loadWalletState();
    await pause(WALLET_TOP_UP_CHECK_INTERVAL);
  }

  return false;
}

async function sendGramWithdrawal(password: string) {
  const baseline = await callApi('fetchStarsTransactions', {
    isTon: true,
    isOutbound: true,
    limit: GRAM_WITHDRAWAL_HISTORY_LIMIT,
    shouldIgnoreErrors: true,
  });

  const global = getGlobal();
  const knownTransactionIds = new Set([
    ...(global.ton?.history.all?.transactions || []),
    ...(baseline?.history || []),
  ].map(({ id }) => id));
  const sentAt = getServerTime();
  const result = await callApi('withdrawTonRevenueToWallet', { password });

  return { result, sentAt, knownTransactionIds };
}

function getGramWithdrawErrorKeys(error?: { errorMessage?: string; messageKey: RegularLangFnParameters }) {
  const errorKey = getGramWithdrawErrorKey(error);
  const isPasswordError = Boolean(error?.errorMessage && GIFT_PASSWORD_ERRORS.has(error.errorMessage));

  return {
    errorKey: isPasswordError ? undefined : errorKey,
    passwordErrorKey: isPasswordError ? errorKey : undefined,
  };
}

function getGramWithdrawErrorKey(
  error?: { errorMessage?: string; messageKey: RegularLangFnParameters },
): RegularLangFnParameters {
  const key = error?.errorMessage && GRAM_WITHDRAW_ERROR_KEYS[error.errorMessage];
  if (key) return { key };

  return error && error.messageKey.key !== 'ErrorUnexpectedMessage' ? error.messageKey : { key: 'GramWithdrawError' };
}

async function trackGramWithdrawal(
  actions: RequiredGlobalActions,
  amount: ApiTonAmount,
  sentAt: number,
  knownTransactionIds: Set<string | undefined>,
  tabId: number,
  noSentNotification?: boolean,
) {
  const trackingId = ++lastGramWithdrawalTrackingId;
  const localId = buildLocalTonWithdrawalId(trackingId);

  let global = getGlobal();
  global = replaceTonWithdrawal(global, localId, {
    id: localId,
    amount: { currency: TON_CURRENCY_CODE, amount: -amount.amount },
    date: sentAt,
    peer: { type: 'fragment' },
    isPending: true,
  });
  setGlobal(global);

  let delay = GRAM_WITHDRAWAL_FIRST_CHECK_DELAY;

  while (getServerTime() - sentAt < GRAM_WITHDRAWAL_TRACKING_DURATION) {
    await pause(delay);
    delay = GRAM_WITHDRAWAL_CHECK_INTERVAL;

    const result = await callApi('fetchStarsTransactions', {
      isTon: true,
      isOutbound: true,
      limit: GRAM_WITHDRAWAL_HISTORY_LIMIT,
      shouldIgnoreErrors: true,
    });
    if (trackingId !== lastGramWithdrawalTrackingId) break;
    if (!result) continue;

    global = getGlobal();
    if (result.balance.amount !== global.ton?.balance.amount) {
      global = updateStarsBalance(global, result.balance);
    }

    const withdrawal = result.history?.filter(getIsTonWithdrawal).find(({ id, date }) => (
      id && !knownTransactionIds.has(id) && date >= sentAt - GRAM_WITHDRAWAL_DATE_MARGIN
    ));
    if (!withdrawal || withdrawal.isPending) {
      setGlobal(global);
      continue;
    }

    global = replaceTonWithdrawal(global, localId, withdrawal);
    setGlobal(global);

    actions.loadWalletState();
    actions.loadWalletTransactions({ shouldRefresh: true });

    if (withdrawal.hasFailed) {
      actions.showNotification({
        title: { key: 'WalletSendFailedTitle' },
        message: { key: 'GramWithdrawError' },
        tabId,
      });
      return withdrawal;
    }

    if (noSentNotification) return withdrawal;

    const nanos = -withdrawal.amount.amount;
    actions.showNotification({
      title: {
        key: 'GramWithdrawSent',
        variables: { amount: formatTonNumber(getTranslationFn(), nanos, true) },
        options: { pluralValue: getTonPluralValue(nanos, true) },
      },
      message: { key: 'GramWithdrawSentText' },
      actionText: { key: 'Open' },
      action: { action: 'openWalletModal', payload: { tabId } },
      tabId,
    });

    return withdrawal;
  }

  global = getGlobal();
  global = replaceTonWithdrawal(global, localId);
  setGlobal(global);

  return undefined;
}

addActionHandler('loadStarsTransactions', async (global, actions, payload): Promise<void> => {
  const { type, isTon } = payload;

  const history = isTon ? global.ton?.history[type] : global.stars?.history[type];
  const offset = history?.nextOffset;
  if (history && !offset) return; // Already loaded all

  const result = await callApi('fetchStarsTransactions', {
    isInbound: type === 'inbound',
    isOutbound: type === 'outbound',
    offset: offset || '',
    isTon,
  });

  if (!result) {
    return;
  }

  global = getGlobal();

  global = updateStarsBalance(global, result.balance);
  if (result.history) {
    global = appendStarsTransactions(global, type, result.history, result.nextOffset, isTon);
  }
  setGlobal(global);
});

addActionHandler('loadStarGifts', async (global): Promise<void> => {
  const result = await callApi('fetchStarGifts');

  if (!result) {
    return;
  }

  global = getGlobal();

  const byId = buildCollectionByKey(result.gifts, 'id');

  const allStarGiftIds = Object.keys(byId);
  const allStarGifts = Object.values(byId);

  const collectibleStarGiftIds = allStarGifts.map((gift) => (
    (gift.availabilityResale || (gift.isLimited && !gift.isSoldOut)) ? gift.id : undefined))
    .filter(Boolean);

  global = {
    ...global,
    starGifts: {
      byId,
      idsByCategory: {
        all: allStarGiftIds,
        collectible: collectibleStarGiftIds,
        myUnique: [],
      },
    },
  };
  setGlobal(global);
});

addActionHandler('loadMyUniqueGifts', async (global, actions, payload): Promise<void> => {
  const { shouldRefresh } = payload || {};
  const currentUserId = global.currentUserId;
  if (!currentUserId) return;

  const currentMyUniqueGifts = global.myUniqueGifts;
  const localNextOffset = currentMyUniqueGifts?.nextOffset;

  if (currentMyUniqueGifts && !localNextOffset && !shouldRefresh) return;

  const peer = selectPeer(global, currentUserId);
  if (!peer) return;

  const result = await callApi('fetchSavedStarGifts', {
    peer,
    offset: !shouldRefresh ? localNextOffset : undefined,
    filter: {
      sortType: 'byDate',
      shouldIncludeUnique: true,
      shouldIncludeUnlimited: false,
      shouldIncludeUpgradable: false,
      shouldIncludeLimited: false,
      shouldIncludeDisplayed: true,
      shouldIncludeHidden: true,
    },
  });

  if (!result) return;

  global = getGlobal();

  const gifts = result.gifts;

  const byId = buildCollectionByCallback(gifts, (savedGift) => (
    [savedGift.gift.id, savedGift]
  ));

  const ids = gifts.map((gift) => gift.gift.id);

  global = {
    ...global,
    myUniqueGifts: {
      byId: {
        ...!shouldRefresh && (global.myUniqueGifts?.byId || {}),
        ...byId,
      },
      ids: [
        ...!shouldRefresh ? (global.myUniqueGifts?.ids || []) : [],
        ...ids,
      ],
      nextOffset: result.nextOffset,
    },
  };

  setGlobal(global);
});

addActionHandler('updateResaleGiftsFilter', (global, actions, payload): ActionReturnType => {
  const { filter, tabId = getCurrentTabId() } = payload;
  const { resaleGifts } = selectTabState(global, tabId);
  const isCollectionsChange = filter.giftIds !== undefined && !areSortedArraysEqual(
    filter.giftIds, resaleGifts.filter.giftIds ?? [],
  );
  const newFilter = { ...resaleGifts.filter, ...filter };
  if (!isCollectionsChange && areRecordsShallowEqual(newFilter, resaleGifts.filter)) return undefined;
  if (isCollectionsChange) {
    newFilter.modelAttributes = [];
    newFilter.backdropAttributes = [];
    newFilter.patternAttributes = [];
  }
  global = updateTabState(global, {
    resaleGifts: {
      ...resaleGifts,
      filter: newFilter,
      attributes: isCollectionsChange ? undefined : resaleGifts.attributes,
      counters: isCollectionsChange ? undefined : resaleGifts.counters,
      attributesHash: isCollectionsChange ? undefined : resaleGifts.attributesHash,
    },
  }, tabId);
  setGlobal(global);
  if (selectIsResaleMarketOpen(global, tabId)) actions.loadResaleGifts({ shouldRefresh: true, tabId });
});

addActionHandler('loadResaleGifts', async (global, actions, payload): Promise<void> => {
  const { tabId = getCurrentTabId() } = payload || {};
  if (!selectIsResaleMarketOpen(global, tabId)) return;

  let tabState = selectTabState(global, tabId);
  const filter = selectResaleGiftsRequestFilter(global, tabId);
  const { requestFilter } = tabState.resaleGifts;
  // A config update rebuilds the filter with the same values, which must not restart the pages
  const isNewFilter = !requestFilter || !areRecordsShallowEqual(filter, requestFilter);
  const shouldRefresh = Boolean(payload?.shouldRefresh || isNewFilter);
  if (!shouldRefresh && (tabState.resaleGifts.isLoading || tabState.resaleGifts.isAllLoaded)) return;

  const forPeerId = tabState.giftModal?.forPeerId;
  global = updateResaleGiftsForLoad(global, filter, shouldRefresh, tabId);
  const request = selectTabState(global, tabId).resaleGifts;
  // Without a selected source the market stays empty instead of showing every source
  if (!filter.starsOnly && !filter.tonOnly && !filter.fragmentOnly) {
    global = updateTabState(global, {
      resaleGifts: {
        ...request,
        gifts: [],
        count: 0,
        isLoading: false,
        isAllLoaded: true,
        updateIteration: request.updateIteration + 1,
      },
    }, tabId);
    setGlobal(global);
    return;
  }

  setGlobal(global);

  const giftIds = filter.giftIds ?? [];
  const result = getIsMergedResaleRequest(filter)
    ? await callApi('fetchMergedResaleGifts', {
      giftIds,
      offset: request.nextOffset,
      limit: RESALE_GIFTS_LIMIT,
      attributesHash: request.attributesHash,
      filter,
    })
    : await callApi('fetchResaleGifts', {
      giftId: giftIds[0],
      offset: request.nextOffset,
      limit: RESALE_GIFTS_LIMIT,
      attributesHash: request.attributesHash,
      filter,
    });

  global = getGlobal();
  tabState = selectTabState(global, tabId);
  if (tabState?.resaleGifts !== request || tabState.giftModal?.forPeerId !== forPeerId) return;
  if (!areRecordsShallowEqual(selectResaleGiftsRequestFilter(global, tabId), filter)) {
    actions.loadResaleGifts({ shouldRefresh: true, tabId });
    return;
  }
  // The server declines some filters, such as a symbol across all collections, so the market shows no lots for them.
  // Other failures keep the lots shown for the same filter, and without them the market offers to retry
  if (!result || 'error' in result) {
    const isDeclined = Boolean(result && 'error' in result && result.errorMessage === 'STARGIFT_ATTRIBUTE_INVALID');
    if (!isDeclined && !isNewFilter && request.gifts.length) {
      global = updateTabState(global, { resaleGifts: { ...request, isLoading: false } }, tabId);
      setGlobal(global);
      return;
    }

    global = updateTabState(global, {
      resaleGifts: {
        ...request,
        gifts: [],
        count: 0,
        nextOffset: undefined,
        isLoading: false,
        isAllLoaded: true,
        isLoadFailed: isDeclined ? undefined : true,
        updateIteration: request.updateIteration + 1,
      },
    }, tabId);
    setGlobal(global);
    return;
  }

  if (!result.gifts.length && request.nextOffset && result.nextOffset === request.nextOffset) {
    actions.loadResaleGifts({ shouldRefresh: true, tabId });
    return;
  }

  const {
    chats,
    users,
  } = result;

  global = getGlobal();
  tabState = selectTabState(global, tabId);

  // A request without a cursor loads the first page, which replaces the gifts shown while it loaded
  const isFirstPage = !request.nextOffset;
  const currentGifts = tabState.resaleGifts.gifts;
  // Lots move between pages while the market changes, so a page can repeat a lot already shown
  const newGifts = uniqueByField(isFirstPage ? result.gifts : currentGifts.concat(result.gifts), 'id');
  const currentUpdateIteration = tabState.resaleGifts.updateIteration;
  const updateIteration = isFirstPage ? currentUpdateIteration + 1 : currentUpdateIteration;
  const hasCursorMoved = result.nextOffset && result.nextOffset !== request.nextOffset;
  const isRepeatedPage = !isFirstPage && newGifts.length === currentGifts.length;
  global = updateTabState(global, {
    resaleGifts: {
      ...tabState.resaleGifts,
      count: result.count,
      gifts: newGifts,
      attributes: result.attributes || tabState.resaleGifts.attributes,
      counters: result.counters || tabState.resaleGifts.counters,
      attributesHash: result.attributesHash ?? tabState.resaleGifts.attributesHash,
      nextOffset: result.nextOffset,
      isLoading: false,
      // A repeated page on the same cursor would come back the same, so the list ends there
      isAllLoaded: !result.nextOffset || (isRepeatedPage && !hasCursorMoved),
      updateIteration,
    },
  }, tabId);

  global = updateUsers(global, buildCollectionByKey(users, 'id'));
  global = updateChats(global, buildCollectionByKey(chats, 'id'));

  setGlobal(global);

  // A page of only repeated lots leaves the grid as it was, so no scroll asks for the next one
  if (isRepeatedPage && hasCursorMoved) {
    actions.loadResaleGifts({ tabId });
  }
});

addActionHandler('resetResaleGifts', (global, actions, payload): ActionReturnType => {
  const {
    tabId = getCurrentTabId(),
  } = payload || {};

  const tabState = selectTabState(global, tabId);
  return updateTabState(global, {
    resaleGifts: {
      updateIteration: tabState.resaleGifts.updateIteration + 1,
      filter: DEFAULT_RESALE_GIFTS_FILTER_OPTIONS,
      count: 0,
      gifts: [],
    },
  }, tabId);
});

addActionHandler('loadQrCodeUniqueGifts', async (global, actions, payload): Promise<void> => {
  const { tabId = getCurrentTabId() } = payload || {};

  const modal = selectTabState(global, tabId).qrCodeModal;
  if (!modal || (modal.uniqueGifts && !modal.uniqueGiftsNextOffset)) return;

  const loadingKey = `${tabId}_${modal.peerId}`;
  const peer = selectPeer(global, modal.peerId);
  if (!peer || loadingQrCodeGiftsKeys.has(loadingKey)) return;

  loadingQrCodeGiftsKeys.add(loadingKey);
  const result = await callApi('fetchSavedStarGifts', {
    peer,
    offset: modal.uniqueGiftsNextOffset,
    filter: {
      sortType: 'byDate',
      shouldIncludeUnique: true,
      shouldIncludeUnlimited: false,
      shouldIncludeUpgradable: false,
      shouldIncludeLimited: false,
      shouldIncludeDisplayed: true,
      shouldIncludeHidden: true,
    },
  });
  loadingQrCodeGiftsKeys.delete(loadingKey);
  if (!result) return;

  global = getGlobal();
  const currentModal = selectTabState(global, tabId).qrCodeModal;
  if (currentModal?.peerId !== modal.peerId) return;
  // The modal was reopened while a later page was loading
  if (currentModal.uniqueGiftsNextOffset !== modal.uniqueGiftsNextOffset) {
    actions.loadQrCodeUniqueGifts({ tabId });
    return;
  }

  // A gift without an input can't be set as a theme
  const gifts = result.gifts.filter(({ gift, inputGift }) => (
    gift.type === 'starGiftUnique' && !gift.isBurned && Boolean(inputGift)
  ));
  const giftsById = buildCollectionByCallback((currentModal.uniqueGifts || []).concat(gifts), (savedGift) => (
    [savedGift.gift.id, savedGift]
  ));

  global = updateTabState(global, {
    qrCodeModal: {
      ...currentModal,
      uniqueGifts: Object.values(giftsById),
      uniqueGiftsNextOffset: result.nextOffset,
    },
  }, tabId);
  setGlobal(global);
});

addActionHandler('loadPeerSavedGifts', async (global, actions, payload): Promise<void> => {
  const {
    peerId, shouldRefresh, tabId = getCurrentTabId(),
  } = payload;

  const peer = selectPeer(global, peerId);
  if (!peer) return;

  global = getGlobal();

  const fetchingCollectionId = selectActiveGiftsCollectionId(global, peerId, tabId);
  const currentGifts = selectPeerCollectionSavedGifts(global, peerId, fetchingCollectionId, tabId);
  const localNextOffset = currentGifts?.nextOffset;

  if (!shouldRefresh && currentGifts && !localNextOffset) return; // Already loaded all

  const fetchingFilter = selectGiftProfileFilter(global, peerId, tabId);

  const result = await callApi('fetchSavedStarGifts', {
    peer,
    offset: !shouldRefresh ? localNextOffset : '',
    filter: fetchingFilter,
    collectionId: fetchingCollectionId === 'all' ? undefined : fetchingCollectionId,
  });

  global = getGlobal();
  const currentFilter = selectGiftProfileFilter(global, peerId, tabId);
  const currentCollectionId = selectActiveGiftsCollectionId(global, peerId, tabId);

  if (!result || currentCollectionId !== fetchingCollectionId || currentFilter !== fetchingFilter) {
    return;
  }

  const newGifts = currentGifts && !shouldRefresh ? currentGifts.gifts.concat(result.gifts) : result.gifts;

  global = replacePeerSavedGifts(global, peerId, newGifts, result.nextOffset, tabId);
  setGlobal(global);
});

addActionHandler('reloadPeerSavedGifts', (global, actions, payload): ActionReturnType => {
  const {
    peerId,
  } = payload;

  Object.values(global.byTabId).forEach((tabState) => {
    const activeCollectionId = selectActiveGiftsCollectionId(global, peerId, tabState.id);
    if (selectPeerCollectionSavedGifts(global, peerId, activeCollectionId, tabState.id)) {
      actions.loadPeerSavedGifts({ peerId, shouldRefresh: true, tabId: tabState.id });
    }
  });
  if (peerId === global.currentUserId) {
    actions.loadMyUniqueGifts({ shouldRefresh: true });
  }
});

addActionHandler('loadStarsSubscriptions', async (global): Promise<void> => {
  const subscriptions = global.stars?.subscriptions;
  const offset = subscriptions?.nextOffset;
  if (subscriptions && !offset) return; // Already loaded all

  global = updateStarsSubscriptionLoading(global, true);
  setGlobal(global);

  const result = await callApi('fetchStarsSubscriptions', {
    offset: offset || '',
  });

  if (!result || result.balance.currency !== STARS_CURRENCY_CODE) {
    return;
  }

  global = getGlobal();

  global = updateStarsBalance(global, result.balance);
  global = appendStarsSubscriptions(global, result.subscriptions, result.nextOffset);
  setGlobal(global);
});

addActionHandler('changeStarsSubscription', async (global, actions, payload): Promise<void> => {
  const { peerId, id, isCancelled } = payload;

  const peer = peerId ? selectPeer(global, peerId) : undefined;

  if (peerId && !peer) return;

  await callApi('changeStarsSubscription', {
    peer,
    subscriptionId: id,
    isCancelled,
  });

  actions.loadStarStatus();
});

addActionHandler('fulfillStarsSubscription', async (global, actions, payload): Promise<void> => {
  const { peerId, id } = payload;

  const peer = peerId ? selectPeer(global, peerId) : undefined;

  if (peerId && !peer) return;

  await callApi('fulfillStarsSubscription', {
    peer,
    subscriptionId: id,
  });

  actions.loadStarStatus();
});

addActionHandler('changeGiftVisibility', async (global, actions, payload): Promise<void> => {
  const { gift, shouldUnsave, tabId = getCurrentTabId() } = payload;

  const peerId = gift.type === 'user' ? global.currentUserId! : gift.chatId;

  const requestInputGift = getRequestInputSavedStarGift(global, gift);
  if (!requestInputGift) return;

  const activeCollectionId = selectActiveGiftsCollectionId(global, peerId, tabId);
  const oldGifts = selectTabState(global, tabId).savedGifts.collectionsByPeerId[peerId]?.[activeCollectionId];
  if (oldGifts?.gifts?.length) {
    const newGifts = oldGifts.gifts.map((g) => {
      if (g.inputGift && areInputSavedGiftsEqual(g.inputGift, gift)) {
        return {
          ...g,
          isUnsaved: shouldUnsave,
        } satisfies ApiSavedStarGift;
      }
      return g;
    });
    global = replacePeerSavedGifts(global, peerId, newGifts, oldGifts.nextOffset, tabId);
    setGlobal(global);
  }

  const result = await callApi('saveStarGift', {
    inputGift: requestInputGift,
    shouldUnsave,
  });
  global = getGlobal();

  if (!result) {
    global = replacePeerSavedGifts(global, peerId, oldGifts.gifts, oldGifts.nextOffset, tabId);
    setGlobal(global);
    return;
  }

  actions.reloadPeerSavedGifts({ peerId });
});

addActionHandler('convertGiftToStars', async (global, actions, payload): Promise<void> => {
  const { gift, tabId = getCurrentTabId() } = payload;

  const requestInputGift = getRequestInputSavedStarGift(global, gift);
  if (!requestInputGift) return;

  const result = await callApi('convertStarGift', {
    inputSavedGift: requestInputGift,
  });

  if (!result) {
    return;
  }

  const peerId = gift.type === 'user' ? global.currentUserId! : gift.chatId;
  actions.reloadPeerSavedGifts({ peerId });
  actions.openStarsBalanceModal({ tabId });
});

addActionHandler('deleteSavedGift', async (global, actions, payload): Promise<void> => {
  const { gift, tabId = getCurrentTabId() } = payload;
  const inputGift = gift.inputGift!;

  const requestInputGift = getRequestInputSavedStarGift(global, inputGift);
  if (!requestInputGift) return;

  const result = await callApi('deleteStarGift', {
    inputSavedGift: requestInputGift,
  });

  if (!result) {
    return;
  }

  global = getGlobal();
  const peerId = inputGift.type === 'user' ? global.currentUserId! : inputGift.chatId;
  Object.values(global.byTabId).forEach(({ id }) => {
    global = removePeerSavedGift(global, peerId, inputGift, id);
  });

  // User profiles count only displayed gifts, while channel owners see all of them
  const isCounted = inputGift.type === 'chat' || !gift.isUnsaved;
  const starGiftCount = selectPeerFullInfo(global, peerId)?.starGiftCount;
  if (isCounted && starGiftCount) {
    global = updatePeerFullInfo(global, peerId, { starGiftCount: starGiftCount - 1 });
  }
  setGlobal(global);

  // Collection icons come from their first gift
  if (selectPeerStarGiftCollections(global, peerId)?.length) {
    actions.loadStarGiftCollections({ peerId, tabId });
  }

  actions.showNotification({ icon: 'delete', message: { key: 'NotificationGiftDeleted' }, tabId });
});

addActionHandler('openGiftUpgradeModal', async (global, actions, payload): Promise<void> => {
  const {
    giftId, gift, peerId, tabId = getCurrentTabId(),
  } = payload;

  const preview = await callApi('fetchStarGiftUpgradePreview', {
    giftId,
  });

  if (!preview) return;

  const serverTime = getServerTime();
  const filteredPrices = preview.prices.filter((price) => price.date > serverTime);
  const filteredNextPrices = preview.nextPrices.filter((price) => price.date > serverTime);

  const passedPrices = preview.nextPrices.filter((price) => price.date <= serverTime);
  const regularGift = gift?.gift.type === 'starGift' ? gift.gift : undefined;
  const currentUpgradeStars = passedPrices.length
    ? passedPrices[passedPrices.length - 1].upgradeStars
    : regularGift?.upgradeStars;

  const maxPrice = preview.prices[0]?.upgradeStars;
  const minPrice = preview.prices.at(-1)?.upgradeStars;

  global = getGlobal();

  global = updateTabState(global, {
    giftUpgradeModal: {
      recipientId: peerId,
      gift,
      sampleAttributes: preview.sampleAttributes,
      prices: filteredPrices,
      nextPrices: filteredNextPrices,
      currentUpgradeStars,
      minPrice,
      maxPrice,
    },
  }, tabId);

  setGlobal(global);
});

addActionHandler('shiftGiftUpgradeNextPrice', async (global, _actions, payload): Promise<void> => {
  const { tabId = getCurrentTabId() } = payload || {};
  const tabState = selectTabState(global, tabId);
  const giftUpgradeModal = tabState?.giftUpgradeModal;
  if (!giftUpgradeModal?.nextPrices?.length) return;

  const currentUpgradeStars = giftUpgradeModal.nextPrices[0].upgradeStars;
  const newNextPrices = giftUpgradeModal.nextPrices.slice(1);

  if (newNextPrices.length) {
    global = updateTabState(global, {
      giftUpgradeModal: {
        ...giftUpgradeModal,
        nextPrices: newNextPrices,
        currentUpgradeStars,
      },
    }, tabId);
    setGlobal(global);

    return;
  }

  const gift = giftUpgradeModal.gift?.gift;
  const giftId = gift?.type === 'starGift' ? gift.id : undefined;
  if (!giftId) return;

  const preview = await callApi('fetchStarGiftUpgradePreview', { giftId });
  if (!preview) return;

  const serverTime = getServerTime();
  const filteredNextPrices = preview.nextPrices.filter((price) => price.date > serverTime);

  global = getGlobal();
  const currentTabState = selectTabState(global, tabId);
  const currentModal = currentTabState?.giftUpgradeModal;
  if (!currentModal) return;

  global = updateTabState(global, {
    giftUpgradeModal: {
      ...currentModal,
      nextPrices: filteredNextPrices,
      currentUpgradeStars,
    },
  }, tabId);
  setGlobal(global);
});

addActionHandler('openGiftAuctionModal', async (global, _actions, payload): Promise<void> => {
  const { gift, tabId = getCurrentTabId() } = payload;

  const [, preview] = await Promise.all([
    getPromiseActions().loadGiftAuction({ giftId: gift.id }),
    callApi('fetchStarGiftUpgradePreview', { giftId: gift.id }),
  ]);

  global = getGlobal();
  global = updateTabState(global, {
    giftAuctionModal: {
      auctionGiftId: gift.id,
      sampleAttributes: preview?.sampleAttributes,
    },
  }, tabId);
  setGlobal(global);
});

addActionHandler('loadGiftAuction', async (global, _actions, payload): Promise<void> => {
  const { giftId } = payload;

  const currentAuction = global.giftAuctionByGiftId?.[giftId];
  const currentVersion = currentAuction?.state.type === 'active' ? currentAuction.state.version : 0;

  const auctionState = await callApi('fetchStarGiftAuctionState', {
    giftId,
    version: currentVersion,
  });
  if (!auctionState) return;

  global = getGlobal();
  global = replaceGiftAuction(global, auctionState);

  setGlobal(global);
});

addActionHandler('toggleSavedGiftPinned', async (global, actions, payload): Promise<void> => {
  const { gift, peerId, tabId = getCurrentTabId() } = payload;

  const peer = selectPeer(global, peerId);
  if (!peer) return;

  const savedGifts = selectPeerSavedGifts(global, peerId, tabId);
  if (!savedGifts) return;
  const pinLimit = global.appConfig.savedGiftPinLimit;
  const currentPinnedGifts = savedGifts.gifts.filter((g) => g.isPinned);
  const newPinnedGifts = gift.isPinned
    ? currentPinnedGifts.filter((g) => (g.gift as ApiStarGiftUnique).slug !== (gift.gift as ApiStarGiftUnique).slug)
    : [...currentPinnedGifts, gift];

  const trimmedPinnedGifts = pinLimit ? newPinnedGifts.slice(-pinLimit) : newPinnedGifts;

  const inputSavedGifts = trimmedPinnedGifts.map((g) => getRequestInputSavedStarGift(global, g.inputGift!))
    .filter(Boolean);

  const result = await callApi('toggleSavedGiftPinned', {
    inputSavedGifts,
    peer,
  });

  if (!result) return;

  actions.reloadPeerSavedGifts({ peerId });
});

addActionHandler('updateStarGiftPrice', async (global, actions, payload): Promise<void> => {
  const {
    gift, price,
  } = payload;

  const requestSavedGift = getRequestInputSavedStarGift(global, gift);

  if (!requestSavedGift) {
    return;
  }

  const result = await callApi('updateStarGiftPrice', {
    inputSavedGift: requestSavedGift,
    price,
  });

  if (!result) return;

  actions.reloadPeerSavedGifts({ peerId: global.currentUserId! });
});

addActionHandler('loadStarGiftCollections', async (global, actions, payload): Promise<void> => {
  const {
    peerId,
    hash,
  } = payload;

  const peer = selectPeer(global, peerId);
  if (!peer) return;

  const result = await callApi('fetchStarGiftCollections', {
    peer,
    hash,
  });

  if (!result) return;

  global = getGlobal();

  global = updatePeerStarGiftCollections(global, peerId, result.collections);
  setGlobal(global);
});

addActionHandler('openGiftAuctionAcquiredModal', async (global, actions, payload): Promise<void> => {
  const {
    giftId, giftTitle, giftSticker, tabId = getCurrentTabId(),
  } = payload;

  const result = await callApi('fetchStarGiftAuctionAcquiredGifts', { giftId });

  if (!result) return;

  global = getGlobal();

  global = updateTabState(global, {
    giftAuctionAcquiredModal: {
      giftId,
      giftTitle,
      giftSticker,
      acquiredGifts: result.gifts,
    },
  }, tabId);

  setGlobal(global);
});

addActionHandler('acceptStarGiftOffer', async (global, actions, payload): Promise<void> => {
  const { messageId } = payload;

  const result = await callApi('resolveStarGiftOffer', {
    offerMsgId: messageId,
  });

  if (!result) {
    return;
  }

  actions.loadStarStatus();
  if (global.currentUserId) {
    actions.reloadPeerSavedGifts({ peerId: global.currentUserId });
  }
});

addActionHandler('declineStarGiftOffer', async (global, actions, payload): Promise<void> => {
  const { messageId } = payload;

  await callApi('resolveStarGiftOffer', {
    offerMsgId: messageId,
    shouldDecline: true,
  });
});

addActionHandler('declineStarGiftOnchainOffer', async (global, actions, payload): Promise<void> => {
  const { messageId, tabId = getCurrentTabId() } = payload;

  // The review of the same offer closes first, so its sale cannot be signed while the decline is on its way
  if (selectTabState(global, tabId).giftWalletOperationModal?.offerMessageId === messageId) {
    actions.closeGiftWalletOperationModal({ tabId });
  }

  // The card stays busy until the server answers, so the offer cannot be reviewed and accepted meanwhile
  markOnchainOfferBusy(messageId, tabId, 'declineOffer');

  const result = await callApi('declineStarGiftOnchainOffer', { offerMsgId: messageId });
  clearOnchainOfferBusy(messageId, tabId);
  if (!result) {
    actions.showNotification({ message: { key: 'ErrorUnexpected' }, tabId });
    return;
  }

  actions.showNotification({ message: { key: 'GiftOnchainOfferDeclined' }, tabId });
});

addActionHandler('loadActiveGiftAuctions', async (global, actions, payload): Promise<void> => {
  const result = await callApi('fetchStarGiftActiveAuctions');

  if (!result) return;

  global = getGlobal();
  result.auctions.forEach((auction) => {
    global = replaceGiftAuction(global, auction);
  });
  global = {
    ...global,
    activeGiftAuctionIds: result.auctions.map((auction) => auction.gift.id),
  };
  setGlobal(global);
});

addActionHandler('openGiftInfoModalFromMessage', async (global, actions, payload): Promise<void> => {
  const {
    chatId, messageId, tabId = getCurrentTabId(),
  } = payload;

  const chat = selectChat(global, chatId);
  if (!chat) return;

  await getPromiseActions().loadMessage({ chatId, messageId });

  global = getGlobal();
  const message = selectChatMessage(global, chatId, messageId);

  if (!message || !message.content.action) return;

  const action = message.content.action;
  if (action.type !== 'starGift' && action.type !== 'starGiftUnique') return;

  const starGift = action.type === 'starGift' ? action : undefined;
  const uniqueGift = action.type === 'starGiftUnique' ? action : undefined;
  const giftMsgId = starGift?.giftMsgId;

  const giftReceiverId = action.peerId || (message.isOutgoing ? message.chatId : global.currentUserId!);

  const inputGift: ApiInputSavedStarGift = (() => {
    if (giftMsgId) {
      return { type: 'user', messageId: giftMsgId };
    }
    if (action.savedId) {
      return { type: 'chat', chatId, savedId: action.savedId };
    }
    return { type: 'user', messageId };
  })();

  const fallbackFromId = message.isOutgoing ? global.currentUserId! : message.chatId;
  const fromId = action.fromId || (action.isNameHidden ? undefined : fallbackFromId);

  const gift: ApiSavedStarGift = {
    date: message.date,
    gift: action.gift,
    message: action.message,
    starsToConvert: starGift?.starsToConvert,
    isNameHidden: action.isNameHidden,
    isUnsaved: !action.isSaved,
    isRefunded: action.isRefunded,
    fromId,
    messageId: message.id,
    isConverted: starGift?.isConverted,
    upgradeMsgId: starGift?.upgradeMsgId,
    canUpgrade: starGift?.canUpgrade,
    alreadyPaidUpgradeStars: starGift?.alreadyPaidUpgradeStars,
    inputGift,
    canExportAt: uniqueGift?.canExportAt,
    savedId: action.savedId,
    transferStars: uniqueGift?.transferStars,
    dropOriginalDetailsStars: uniqueGift?.dropOriginalDetailsStars,
    prepaidUpgradeHash: starGift?.prepaidUpgradeHash,
    canCraftAt: uniqueGift?.canCraftAt,
  };

  actions.openGiftInfoModal({
    peerId: giftReceiverId, gift, isFromMessage: true, tabId,
  });
});

addActionHandler('openGiftInfoValueModal', async (global, actions, payload): Promise<void> => {
  const { gift, tabId = getCurrentTabId() } = payload;

  const result = await callApi('fetchUniqueStarGiftValueInfo', { slug: gift.slug });
  if (!result) return;

  global = getGlobal();
  global = updateTabState(global, {
    giftInfoValueModal: {
      valueInfo: result,
      gift,
    },
  }, tabId);
  setGlobal(global);
});

addActionHandler('openGiftCraftModal', async (global, _actions, payload): Promise<void> => {
  const { gift, tabId = getCurrentTabId() } = payload;

  const uniqueGift = gift?.gift.type === 'starGiftUnique' ? gift.gift : undefined;
  const regularGiftId = uniqueGift?.regularGiftId;

  let previewAttributes: ApiStarGiftAttribute[] | undefined;

  if (regularGiftId) {
    const result = await callApi('fetchStarGiftUpgradeAttributes', { giftId: regularGiftId });
    if (result) {
      const craftableModels = result.attributes.filter(
        (attr) => attr.type === 'model' && attr.rarity.type !== 'regular',
      );
      preloadGiftAttributeStickers(craftableModels);
      previewAttributes = craftableModels;
    }
  }

  global = getGlobal();
  global = updateTabState(global, {
    giftCraftModal: {
      regularGiftId,
      regularGiftTitle: uniqueGift?.title,
      gift1: gift,
      marketFilter: { sortType: 'byPrice' },
      marketUpdateIteration: 0,
      previewAttributes,
    },
  }, tabId);
  setGlobal(global);
});

addActionHandler('openGiftCraftSelectModal', async (global, actions, payload): Promise<void> => {
  const { slotIndex, tabId = getCurrentTabId() } = payload;

  const tabState = selectTabState(global, tabId);
  const craftModal = tabState.giftCraftModal;
  if (!craftModal?.regularGiftId) return;

  const shouldLoadMyGifts = !craftModal.myCraftableGifts || craftModal.shouldRefreshMyCraftableGifts;
  const shouldLoadMarketGifts = !craftModal.marketCraftableGifts;

  if (!shouldLoadMyGifts && !shouldLoadMarketGifts) {
    global = updateTabState(global, {
      giftCraftSelectModal: { slotIndex },
    }, tabId);
    setGlobal(global);
    return;
  }

  global = updateTabState(global, {
    giftCraftSelectModal: { slotIndex, isLoading: true },
  }, tabId);
  setGlobal(global);

  const [myGiftsResult, marketGiftsResult] = await Promise.all([
    shouldLoadMyGifts
      ? callApi('fetchCraftStarGifts', { giftId: craftModal.regularGiftId, peerId: global.currentUserId! })
      : undefined,
    shouldLoadMarketGifts
      ? callApi('fetchResaleGifts', {
        giftId: craftModal.regularGiftId,
        filter: craftModal.marketFilter,
        forCraft: true,
      })
      : undefined,
  ]);

  global = getGlobal();
  const currentCraftModal = selectTabState(global, tabId).giftCraftModal;
  const currentSelectModal = selectTabState(global, tabId).giftCraftSelectModal;
  if (!currentCraftModal || !currentSelectModal) return;

  // Filter to only unique gifts
  const savedGifts = myGiftsResult?.gifts.filter((g) => g.gift.type === 'starGiftUnique');
  const marketGifts = marketGiftsResult?.gifts.filter(
    (g): g is ApiStarGiftUnique => g.type === 'starGiftUnique',
  );

  const didLoadMyGifts = shouldLoadMyGifts && myGiftsResult;
  const didLoadMarketGifts = shouldLoadMarketGifts && marketGiftsResult;

  global = updateTabState(global, {
    giftCraftModal: {
      ...currentCraftModal,
      myCraftableGifts: didLoadMyGifts ? savedGifts : currentCraftModal.myCraftableGifts,
      myCraftableGiftsNextOffset: didLoadMyGifts
        ? myGiftsResult.nextOffset : currentCraftModal.myCraftableGiftsNextOffset,
      shouldRefreshMyCraftableGifts: shouldLoadMyGifts ? !myGiftsResult :
        currentCraftModal.shouldRefreshMyCraftableGifts,
      marketCraftableGifts: didLoadMarketGifts ? marketGifts : currentCraftModal.marketCraftableGifts,
      marketCraftableGiftsNextOffset: didLoadMarketGifts
        ? marketGiftsResult.nextOffset : currentCraftModal.marketCraftableGiftsNextOffset,
      marketCraftableGiftsCount: didLoadMarketGifts
        ? marketGiftsResult.count : currentCraftModal.marketCraftableGiftsCount,
      marketAttributes: didLoadMarketGifts ? marketGiftsResult.attributes : currentCraftModal.marketAttributes,
      marketCounters: didLoadMarketGifts ? marketGiftsResult.counters : currentCraftModal.marketCounters,
      marketAttributesHash: didLoadMarketGifts
        ? marketGiftsResult.attributesHash : currentCraftModal.marketAttributesHash,
    },
    giftCraftSelectModal: {
      ...currentSelectModal,
      isLoading: false,
    },
  }, tabId);
  setGlobal(global);
});

addActionHandler('loadMoreCraftableGifts', async (global, actions, payload): Promise<void> => {
  const { tabId = getCurrentTabId() } = payload || {};

  const tabState = selectTabState(global, tabId);
  const craftModal = tabState.giftCraftModal;
  if (!craftModal?.myCraftableGiftsNextOffset) return;

  const gift1Unique = craftModal.gift1?.gift.type === 'starGiftUnique' ? craftModal.gift1.gift : undefined;
  if (!gift1Unique?.regularGiftId) return;

  const result = await callApi('fetchCraftStarGifts', {
    giftId: gift1Unique.regularGiftId,
    peerId: global.currentUserId!,
    offset: craftModal.myCraftableGiftsNextOffset,
  });

  if (!result) return;

  global = getGlobal();
  const currentCraftModal = selectTabState(global, tabId).giftCraftModal;
  if (!currentCraftModal) return;

  // Filter to only unique gifts
  const newSavedGifts = result.gifts.filter((g) => g.gift.type === 'starGiftUnique');

  global = updateTabState(global, {
    giftCraftModal: {
      ...currentCraftModal,
      myCraftableGifts: [...(currentCraftModal.myCraftableGifts || []), ...newSavedGifts],
      myCraftableGiftsNextOffset: result.nextOffset,
    },
  }, tabId);
  setGlobal(global);
});

addActionHandler('loadMoreMarketCraftableGifts', async (global, actions, payload): Promise<void> => {
  const { tabId = getCurrentTabId() } = payload || {};

  const tabState = selectTabState(global, tabId);
  const craftModal = tabState.giftCraftModal;
  if (!craftModal?.regularGiftId) return;

  if (craftModal.isMarketLoading) return;
  if (craftModal.marketCraftableGifts && !craftModal.marketCraftableGiftsNextOffset) return;

  global = updateTabState(global, {
    giftCraftModal: {
      ...craftModal,
      isMarketLoading: true,
    },
  }, tabId);
  setGlobal(global);

  const result = await callApi('fetchResaleGifts', {
    giftId: craftModal.regularGiftId,
    offset: craftModal.marketCraftableGiftsNextOffset,
    filter: craftModal.marketFilter,
    forCraft: true,
  });

  global = getGlobal();
  const currentCraftModal = selectTabState(global, tabId).giftCraftModal;
  if (!currentCraftModal || currentCraftModal.marketFilter !== craftModal.marketFilter) return;

  if (!result) {
    global = updateTabState(global, {
      giftCraftModal: { ...currentCraftModal, isMarketLoading: false },
    }, tabId);
    setGlobal(global);
    return;
  }

  const newGifts = result.gifts.filter((g): g is ApiStarGiftUnique => g.type === 'starGiftUnique');

  global = updateTabState(global, {
    giftCraftModal: {
      ...currentCraftModal,
      marketCraftableGifts: [...(currentCraftModal.marketCraftableGifts || []), ...newGifts],
      marketCraftableGiftsNextOffset: result.nextOffset,
      isMarketLoading: false,
    },
  }, tabId);
  setGlobal(global);
});

addActionHandler('updateCraftGiftsFilter', async (global, actions, payload): Promise<void> => {
  const { filter, tabId = getCurrentTabId() } = payload;

  const tabState = selectTabState(global, tabId);
  const modal = tabState.giftCraftModal;
  if (!modal?.regularGiftId) return;

  global = updateTabState(global, {
    giftCraftModal: {
      ...modal,
      marketFilter: filter,
      isMarketLoading: true,
    },
  }, tabId);
  setGlobal(global);

  const result = await callApi('fetchResaleGifts', {
    giftId: modal.regularGiftId,
    filter,
    forCraft: true,
  });

  global = getGlobal();
  const currentModal = selectTabState(global, tabId).giftCraftModal;
  if (!currentModal || currentModal.marketFilter !== filter) return;

  if (!result) {
    global = updateTabState(global, {
      giftCraftModal: { ...currentModal, isMarketLoading: false },
    }, tabId);
    setGlobal(global);
    return;
  }

  const newGifts = result.gifts.filter((g): g is ApiStarGiftUnique => g.type === 'starGiftUnique');

  global = updateTabState(global, {
    giftCraftModal: {
      ...currentModal,
      marketCraftableGifts: newGifts,
      marketCraftableGiftsNextOffset: result.nextOffset,
      marketCraftableGiftsCount: result.count,
      marketCounters: result.counters,
      marketUpdateIteration: currentModal.marketUpdateIteration + 1,
      isMarketLoading: false,
    },
  }, tabId);
  setGlobal(global);
});

addActionHandler('craftStarGift', async (global, _actions, payload): Promise<void> => {
  const { tabId = getCurrentTabId() } = payload || {};

  const tabState = selectTabState(global, tabId);
  const modal = tabState.giftCraftModal;

  if (!modal?.regularGiftId) return;

  const savedGifts = [modal.gift1, modal.gift2, modal.gift3, modal.gift4].filter(
    (g): g is ApiSavedStarGift => Boolean(g),
  );
  if (savedGifts.length === 0) return;

  const inputSavedGifts = savedGifts
    .map((g) => g.inputGift && getRequestInputSavedStarGift(global, g.inputGift))
    .filter((g): g is ApiRequestInputSavedStarGift => Boolean(g));

  if (inputSavedGifts.length === 0) return;

  const result = await callApi('craftStarGift', { inputSavedGifts });

  if (result?.error) {
    global = getGlobal();
    const currentModal = selectTabState(global, tabId).giftCraftModal;
    if (!currentModal) return;

    global = updateTabState(global, {
      giftCraftModal: {
        ...currentModal,
        craftResult: { success: false, isError: true },
      },
    }, tabId);
    setGlobal(global);
  }
});

addActionHandler('openAboutStarGiftModal', async (global, actions, payload): Promise<void> => {
  const { tabId = getCurrentTabId() } = payload || {};

  const result = await callApi('fetchPremiumPromo');

  let videoId: string | undefined;
  let videoThumbnail;

  if (result?.promo) {
    const giftsIndex = result.promo.videoSections.indexOf('gifts');
    if (giftsIndex !== -1 && giftsIndex < result.promo.videos.length) {
      const video = result.promo.videos[giftsIndex];
      videoId = video.id;
      videoThumbnail = video.thumbnail;
    }
  }

  global = getGlobal();
  global = updateTabState(global, {
    aboutStarGiftModal: { videoId, videoThumbnail },
  }, tabId);
  setGlobal(global);
});

addActionHandler('openGiftPreviewModal', async (global, _actions, payload): Promise<void> => {
  const { originGift, shouldShowCraftableOnStart, tabId = getCurrentTabId() } = payload;

  const giftId = originGift.type === 'starGiftUnique' ? originGift.regularGiftId : originGift.id;
  const result = await callApi('fetchStarGiftUpgradeAttributes', { giftId });
  if (!result) return;

  global = getGlobal();
  global = updateTabState(global, {
    giftPreviewModal: {
      originGift,
      attributes: result.attributes,
      shouldShowCraftableOnStart,
    },
  }, tabId);
  setGlobal(global);
});
