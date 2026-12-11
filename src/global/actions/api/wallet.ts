import type {
  ApiStarGiftUnique,
  ApiWalletCollectible,
  ApiWalletGiftOfferRequest,
  ApiWalletSentTransfer,
  ApiWalletStakingInfo,
  ApiWalletTransaction,
  DecryptWalletCommentError,
  DecryptWalletCommentResult,
  ExportSecretPhraseError,
  ExportSecretPhraseResult,
  ReplaceWalletError,
  ReplaceWalletResult,
  RotateWalletKeyResult,
  SendTonTransferError,
  SendTonTransferResult,
  SendWalletStakingResult,
  SetWalletCardStickersError,
  WalletBackupError,
  WalletBackupResult,
  WalletStakingError,
} from '../../../api/types';
import type { RegularLangKey } from '../../../types/language';
import type { RegularLangFnParameters } from '../../../util/localization';
import type { RequiredGlobalActions } from '../../index';
import type { ActionReturnType, GiftWalletOperation, GlobalState, TabState } from '../../types';

import {
  DEBUG, GIFT_ONCHAIN_OFFER_DISPLAY_STEP_NANOS, NFT_TRANSFER_FORWARD_NANOS, RE_TME_LINK,
  STAKING_DEPOSIT_RESERVE_NANOS, TON_CURRENCY_CODE, WALLET_FIRST_TRANSFER_SUGGESTION,
} from '../../../config';
import { toNonBounceableAddress, toRawAddress } from '../../../lib/ton/address';
import areShallowEqual from '../../../util/areShallowEqual';
import { isUserId } from '../../../util/entities/ids';
import { getCurrentTabId } from '../../../util/establishMultitabRole';
import generateUniqueId from '../../../util/generateUniqueId';
import { buildCollectionByKey, omit, uniqueByField } from '../../../util/iteratees';
import { getTranslationFn } from '../../../util/localization';
import { formatCalendarDate, secondsToDate } from '../../../util/localization/dateFormat';
import { formatTonTextFromNanos } from '../../../util/localization/format';
import { ACCOUNT_SLOT } from '../../../util/multiaccount';
import { getBigIntAbs, roundUpBigInt } from '../../../util/numbers';
import {
  hasWalletVaultSecret,
  listWalletVaultSecrets,
  readWalletVaultSecret,
  removeWalletVaultSecret,
  writeWalletVaultSecret,
} from '../../../util/passcode';
import { pause } from '../../../util/schedulers';
import { getServerTime } from '../../../util/serverTime';
import { extractCurrentThemeParams } from '../../../util/themeStyle';
import { parseTonTransferAddress } from '../../../util/tonAddress';
import { getMessagesAmount } from '../../../util/walletTransferCost';
import { callApi } from '../../../api/gramjs';
import { getStickerFromGift } from '../../../components/common/helpers/gifts';
import { WALLET_COLLECTIBLES_LIMIT, WALLET_TRANSACTIONS_LIMIT } from '../../../limits';
import { getPeerTitle } from '../../helpers/peers';
import {
  buildWalletTransferFeeKey, getAreWalletCardLayoutsEqual, getIsGiftOfferOperation, getIsGiftSaleSettled,
  getIsOnchainGiftLot,
  getIsWalletGiftDepositConfirmed,
  getSentCollectibleAddresses, keepRecipientUser, mergeWalletLocalFields, WALLET_ERROR_LANG_KEYS,
  WALLET_PENDING_TTL_SECONDS,
  WALLET_STICKER_LIMIT_MESSAGE,
} from '../../helpers/wallet';
import {
  addActionHandler, getActions, getGlobal, getPromiseActions, setGlobal,
} from '../../index';
import { updateGiftInfo } from '../../reducers/gifts';
import { updateTabState } from '../../reducers/tabs';
import { addUsers, updateUserFullInfo } from '../../reducers/users';
import {
  addPendingWalletTransaction,
  addWalletStakingTrace,
  clearWalletRecords,
  deductWalletBalance,
  filterSavedWalletCardStickers,
  filterWalletCardStickers,
  foldWalletStakingRows,
  markWalletTransactionFailed,
  replacePendingWalletTransaction,
  returnFailedTransferAmounts,
  updateWallet,
  updateWalletAfterBackupDisable,
  updateWalletCollectibleGift,
  updateWalletServerState,
} from '../../reducers/wallet';
import { selectChat, selectChatLastMessageId } from '../../selectors/chats';
import { selectPeer } from '../../selectors/peers';
import { selectTabState } from '../../selectors/tabs';
import { selectTheme } from '../../selectors/ui';
import { selectUser, selectUserFullInfo } from '../../selectors/users';
import {
  selectCanEditOwnWalletCard, selectIsGiftOfferInactive, selectIsWalletActiveInTab, selectIsWalletStakingAvailable,
  selectWalletAddress, selectWalletCollectibleGift, selectWalletListedTransfer, selectWalletPublicKey,
  selectWalletServerBalance, selectWalletTransactions, selectWalletTransferInFlight,
} from '../../selectors/wallet';
import { fetchChatByUsername } from './chats';
import { verifyPasscodeWithLimit } from './passcode';

const NOT_FOUND_NOTIFICATION_DURATION = 6000;
// Telegram can index a gift later than the transaction. A timeout leaves an unanswered payment unknown.
const GIFT_SALE_RECHECK_DELAYS = [3000, 3000, 4000, 5000, 10000, 15000, 30000, 60000];
const GIFT_PAYMENT_RECHECK_DELAYS = [0, ...GIFT_SALE_RECHECK_DELAYS];

// As in the Android app
const ONCHAIN_OFFER_BUSY_DURATION = 30000;
const onchainOfferBusyTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
// As in the Android app. The server has no update for a staking operation and keeps a snapshot of the pool for a couple
// of minutes, so the position is asked for with growing pauses until it shows the request.
const STAKING_POLL_DELAYS = [4000, 10000, 30000, 60000, 120000];
// A smaller change of the position is the accrual of rewards, not the request
const STAKING_POLL_MIN_CHANGE_NANOS = 10_000_000n;
// The pool changed its state since the form was opened
const STAKING_POOL_STATE_ERRORS = new Set<WalletStakingError>([
  'STAKING_DEPOSITS_CLOSED', 'STAKING_POOL_HALTED', 'STAKING_NOTHING', 'STAKING_DISABLED',
]);
// The time in seconds after `validUntil`. After it, a transfer without an answer counts as not executed. The indexer
// and the clock can be behind the blockchain, the same as for a key rotation.
const UNANSWERED_TRANSFER_EXPIRY_MARGIN = 120;
const MS_IN_SECOND = 1000;
const WALLET_BACKUP_LOCK_PREFIX = 'wallet-backup:';
// The server indexes a confirmed transfer with a lag, so the lookup backs off for about a minute
const SENT_LOOKUP_ATTEMPTS = 8;
const SENT_LOOKUP_MIN_DELAY_MS = 1500;
const SENT_LOOKUP_MAX_DELAY_MS = 15000;
// As in the iOS app: the save waits for a pause in the edits, since the server allows 30 saves an hour
const CARD_SAVE_DELAY_MS = 15000;
// The limit error has a plural string of its own
const CARD_ERROR_LANG_KEYS: Record<Exclude<SetWalletCardStickersError, 'CARD_STICKER_LIMIT'>, RegularLangKey> = {
  CARD_SAVED_PROFILE: 'WalletStickerProfileError',
  CARD_BACKGROUND_NOT_ALLOWED: 'WalletStickerBackgroundError',
  CARD_STICKER_INVALID: 'WalletStickerInvalidError',
  FLOOD: 'WalletStickerSaveErrorTitle',
  CARD_SAVE_FAILED: 'WalletStickerSaveError',
};

addActionHandler('replaceWallet', async (global, actions, payload): Promise<void> => {
  const {
    fromAddress, words, savedAddress, shouldSaveCurrent, password, passcode, tabId = getCurrentTabId(),
  } = payload;

  // A saved wallet's phrase is read, and a current wallet that is not saved is dropped, only with the passcode
  const isPasscodeNeeded = Boolean(savedAddress) || (!shouldSaveCurrent && global.passcode.hasPasscode);
  const ownAddress = selectWalletAddress(global);
  if (!ownAddress || (isPasscodeNeeded && !passcode)) return;

  if (ownAddress !== fromAddress) {
    global = updateTabState(global, { walletReplace: { status: 'error', error: 'WALLET_CHANGED' } }, tabId);
    setGlobal(global);
    actions.showNotification({ message: { key: WALLET_ERROR_LANG_KEYS.WALLET_CHANGED }, tabId });
    return;
  }

  global = updateTabState(global, { walletReplace: { status: 'pending' } }, tabId);
  setGlobal(global);

  // Shares the lock with the backup flows, so a backup started in another tab waits and then sees the wallet gone
  let result: (ReplaceWalletResult & { isPhraseLost?: boolean }) | undefined;
  let isCancelled = false;

  await navigator.locks.request(`${WALLET_BACKUP_LOCK_PREFIX}${ownAddress}`, async () => {
    try {
      // Checked again under the lock: a swap in another tab may have just finished
      global = getGlobal();

      if (selectWalletAddress(global) !== ownAddress) {
        result = { error: 'WALLET_CHANGED' };
        return;
      }

      result = await replaceWalletWithSecrets({
        ownAddress, words, savedAddress, shouldSaveCurrent, password, passcode: isPasscodeNeeded ? passcode : undefined,
      });
    } catch {
      result = undefined;
    }

    global = getGlobal();
    isCancelled = selectTabState(global, tabId).walletReplace?.status !== 'pending';

    if (!result || 'error' in result) return;

    // The swap is done on the server even for a cancelled flow
    global = updateWalletServerState(global, result.state.status, result.state.state);
    global = clearWalletRecords(global);

    if (!isCancelled) {
      global = updateTabState(global, { walletReplace: { status: 'done' } }, tabId);
    }

    setGlobal(global);
  });

  if (!result || 'error' in result) {
    if (isCancelled) return;

    const error = result ? result.error : 'REPLACE_FAILED';
    global = getGlobal();
    global = updateTabState(global, { walletReplace: { status: 'error', error } }, tabId);
    setGlobal(global);

    // Without a credential screen the error has nowhere to go but a toast
    if (!words && !password && !passcode && error !== 'PASSWORD_MISSING') {
      actions.showNotification({ message: { key: WALLET_ERROR_LANG_KEYS[error] }, tabId });
    }
    return;
  }

  actions.showNotification(result.isPhraseLost
    ? { message: { key: 'WalletPhraseNotKept' }, tabId }
    : words || savedAddress
      ? { message: { key: 'WalletRestored' }, tabId }
      : { title: { key: 'WalletCreatedTitle' }, message: { key: 'WalletReplaced' }, tabId });

  actions.loadWalletState();
  actions.loadWalletTransactions({ shouldRefresh: true });
  actions.loadSavedWallets();
});

addActionHandler('keepWalletPhrase', async (global, actions, payload): Promise<void> => {
  const { words, tabId = getCurrentTabId() } = payload;

  const ownAddress = selectWalletAddress(global);
  if (!ownAddress || selectTabState(global, tabId).walletReplace?.status === 'pending') return;

  global = updateTabState(global, { walletReplace: { status: 'pending' } }, tabId);
  setGlobal(global);

  // Shares the lock with the swap and backup flows
  let error: ReplaceWalletError | undefined;

  await navigator.locks.request(`${WALLET_BACKUP_LOCK_PREFIX}${ownAddress}`, async () => {
    global = getGlobal();

    if (selectWalletAddress(global) !== ownAddress) {
      error = 'WALLET_CHANGED';
      return;
    }

    try {
      // Another tab's rotation can finish before its global state reaches this tab
      const result = await callApi('fetchWalletState');

      if (!result?.state?.publicKey) {
        error = 'KEEP_FAILED';
        return;
      }

      if (result.state.address !== ownAddress) {
        error = 'WALLET_CHANGED';
        return;
      }

      // An unfinished rotation keeps its new phrase locally while the backup still holds the old one
      const local = result.state.isBackupEnabled ? await readWalletVaultSecret(ACCOUNT_SLOT, ownAddress) : undefined;

      if (local && decodeWords(local).join(' ') !== words.join(' ')) {
        error = 'KEEP_FAILED';
        return;
      }

      const isValid = await callApi('validateWalletPhrase', {
        words, ownAddress, ownPublicKey: result.state.publicKey,
      });

      if (!isValid) {
        error = 'WRONG_PHRASE';
        return;
      }

      await encryptWordsIntoVault(words, ownAddress);
    } catch (err: unknown) {
      error = 'KEEP_FAILED';

      if (DEBUG) {
        // eslint-disable-next-line no-console
        console.error('[wallet] The phrase could not be kept', err);
      }
      return;
    }

    global = getGlobal();
    global = updateWallet(global, { hasLocalSecret: true });
    setGlobal(global);
  });

  global = getGlobal();

  if (selectTabState(global, tabId).walletReplace?.status !== 'pending') return;

  if (error) {
    global = updateTabState(global, { walletReplace: { status: 'error', error } }, tabId);
    setGlobal(global);
    return;
  }

  global = updateTabState(global, { walletReplace: { status: 'done' } }, tabId);
  setGlobal(global);
  actions.showNotification({ message: { key: 'WalletPhraseKept' }, tabId });
});

// A phrase goes stale once the key is rotated on another device; the check derives keys, so it is kept per key
const savedWalletKeyChecks = new Map<string, { publicKey: string; isValid: boolean }>();

addActionHandler('loadSavedWallets', async (global): Promise<void> => {
  // The current wallet's phrase is stored like the saved ones
  const ownAddress = selectWalletAddress(global);
  const addresses = (await listWalletVaultSecrets(ACCOUNT_SLOT)).filter((address) => (
    address !== ownAddress && savedWalletKeyChecks.get(address)?.isValid !== false
  ));

  // Overlapping loads must not blank each other's balances
  global = getGlobal();

  const known = global.wallet?.savedWallets;

  global = updateWallet(global, {
    savedWallets: addresses.map((address) => ({
      address,
      balance: known?.find((wallet) => wallet.address === address)?.balance,
    })),
  });

  setGlobal(global);

  if (!addresses.length) return;

  const [balances, staleAddresses] = await Promise.all([
    callApi('fetchWalletBalances', { addresses }),
    findStaleSavedWallets(addresses),
  ]);
  if (!balances && !staleAddresses.length) return;

  global = getGlobal();

  // A wallet removed meanwhile must not come back with its balance
  global = updateWallet(global, {
    savedWallets: global.wallet?.savedWallets
      ?.filter((wallet) => !staleAddresses.includes(wallet.address))
      .map((wallet) => ({ ...wallet, balance: balances?.[wallet.address] ?? wallet.balance })),
  });

  setGlobal(global);
});

addActionHandler('loadWalletKeyRotationPending', async (global): Promise<void> => {
  const ownAddress = selectWalletAddress(global);
  if (!ownAddress) return;

  const hasVaultSecret = await hasWalletVaultSecret(ACCOUNT_SLOT, ownAddress).catch(() => undefined);
  // The server sends no flag when the backup is off
  const isKeyRotationPending = await callApi('fetchIsWalletKeyRotationPending', {
    ownAddress, isBackupEnabled: Boolean(global.wallet!.state!.isBackupEnabled), hasVaultSecret,
  }).catch(() => undefined);

  global = getGlobal();
  if (selectWalletAddress(global) !== ownAddress) return;

  // Without an answer from the worker the rotation counts as pending: a needless warning costs less than a lost key
  global = updateWallet(global, { isKeyRotationPending: isKeyRotationPending ?? true });
  setGlobal(global);
});

async function findStaleSavedWallets(addresses: string[]) {
  const publicKeys = await callApi('fetchWalletPublicKeys', { addresses });
  if (!publicKeys) return [];

  const staleAddresses = await Promise.all(Object.entries(publicKeys).map(async ([address, publicKey]) => {
    const known = savedWalletKeyChecks.get(address);

    if (known?.publicKey === publicKey) {
      return known.isValid ? undefined : address;
    }

    const secret = await readWalletVaultSecret(ACCOUNT_SLOT, address);
    if (!secret) return undefined;

    const isValid = await callApi('validateWalletPhrase', {
      words: decodeWords(secret), ownAddress: address, ownPublicKey: publicKey,
    });
    if (isValid === undefined) return undefined;

    savedWalletKeyChecks.set(address, { publicKey, isValid });

    return isValid ? undefined : address;
  }));

  return staleAddresses.filter(Boolean);
}

addActionHandler('removeSavedWallet', async (global, actions, payload): Promise<void> => {
  const { address, passcode, tabId = getCurrentTabId() } = payload;

  global = updateTabState(global, { walletSavedRemoval: { status: 'pending' } }, tabId);
  setGlobal(global);

  let removal: NonNullable<TabState['walletSavedRemoval']>;

  try {
    // The phrase can have no other copy, so it is deleted only with the right passcode
    const passcodeError = await verifyPasscodeWithLimit(passcode);

    global = getGlobal();
    if (selectTabState(global, tabId).walletSavedRemoval?.status !== 'pending') return;

    // A switch in another tab holds the lock of the wallet it replaces. The wallet can change during the passcode check,
    // so it is read after it.
    const ownAddress = selectWalletAddress(global);

    if (passcodeError) {
      removal = { status: 'error', error: passcodeError };
    } else {
      await navigator.locks.request(`${WALLET_BACKUP_LOCK_PREFIX}${ownAddress || address}`, async () => {
        global = getGlobal();

        if (selectWalletAddress(global) === address) return;

        await removeWalletVaultSecret(ACCOUNT_SLOT, address);
      });

      removal = { status: 'done' };
    }
  } catch {
    // The passcode screen waits while the removal is pending, so a failure it has no words for still ends the wait
    removal = { status: 'error' };
    actions.showNotification({ message: { key: 'ErrorUnexpected' }, tabId });
  }

  global = getGlobal();
  global = updateTabState(global, { walletSavedRemoval: removal }, tabId);
  setGlobal(global);

  actions.loadSavedWallets();
});

// A phrase left behind by a rotation on another device no longer signs; the check derives keys, so it is kept per key
let validLocalSecretKey: string | undefined;

async function checkLocalSecret(address: string, publicKey: string | undefined): Promise<boolean> {
  if (!await hasWalletVaultSecret(ACCOUNT_SLOT, address)) return false;

  if (!publicKey) return true;

  const cacheKey = `${address}:${publicKey}`;
  if (validLocalSecretKey === cacheKey) return true;

  const secret = await readWalletVaultSecret(ACCOUNT_SLOT, address);
  if (!secret) return false;

  const isValid = await callApi('validateWalletPhrase', {
    words: decodeWords(secret), ownAddress: address, ownPublicKey: publicKey,
  });

  // A check the worker could not run is no proof of a stale phrase, so the phrase stays counted and nothing is
  // cached: a logout would otherwise delete it without the warning
  if (isValid === undefined) return true;

  if (isValid) validLocalSecretKey = cacheKey;

  return isValid;
}

let lastWalletStateRequestId = 0;

addActionHandler('loadWalletState', async (global): Promise<void> => {
  const requestId = ++lastWalletStateRequestId;
  const result = await callApi('fetchWalletState');

  if (!result) {
    // The phrase is checked against the cached wallet, so the logout warning can count its last known balance offline
    const cachedState = global.wallet?.state;
    const hasLocalSecret = cachedState?.address
      ? await checkLocalSecret(cachedState.address, cachedState.publicKey) : undefined;
    if (requestId !== lastWalletStateRequestId) return;

    global = getGlobal();
    global = updateWallet(global, { hasStateError: true, hasLocalSecret });
    setGlobal(global);
    return;
  }

  const hasLocalSecret = result.state?.address
    ? await checkLocalSecret(result.state.address, result.state.publicKey) : false;
  if (requestId !== lastWalletStateRequestId) return;

  global = getGlobal();

  // The wallet may have been replaced on another device; its records must not pass to the new one
  const previousAddress = global.wallet?.state?.address;

  if (previousAddress && result.state?.address !== previousAddress) {
    global = clearWalletRecords(global);
  }

  // `state` is passed even when absent, so a wallet that went away does not keep its last balance
  global = updateWalletServerState(global, result.status, result.state);
  global = updateWallet(global, { hasLocalSecret, hasStateError: false });
  setGlobal(global);

  // A draft restored from the cache lost its save timer with the reload
  if (global.wallet?.cardDraft && !cardSaveTimeout && !isCardSaving) scheduleWalletCardSave();
});

addActionHandler('openWalletTransaction', async (global, actions, payload): Promise<void> => {
  const { transactionId, tabId = getCurrentTabId() } = payload;

  if (!global.appConfig.isWalletAvailable) {
    actions.showNotification({ message: { key: 'WalletUnavailable' }, tabId });
    return;
  }

  if (selectTabState(global, tabId).loadingWalletTransactionId === transactionId) return;

  // The suggestion arrives with the first transfer's service message, so an unknown one is refreshed first
  const isIntroKnown = Boolean(global.promoData?.pendingSuggestions.includes(WALLET_FIRST_TRANSFER_SUGGESTION)
    || global.promoData?.dismissedSuggestions.includes(WALLET_FIRST_TRANSFER_SUGGESTION));

  if (!isIntroKnown) {
    await getPromiseActions().loadPromoData();
    global = getGlobal();
  }

  const shouldShowIntro = global.promoData?.pendingSuggestions.includes(WALLET_FIRST_TRANSFER_SUGGESTION);
  const ownAddress = selectWalletAddress(global);

  const isKnown = Boolean(global.wallet?.loadedTransactions?.[transactionId])
    || Boolean(selectWalletTransactions(global)?.some(({ id }) => id === transactionId));

  if (isKnown) {
    // Otherwise a transaction still being fetched would open the modal again, over this one
    global = updateTabState(global, { loadingWalletTransactionId: undefined }, tabId);
    setGlobal(global);
    actions.openWalletModal({ initialTransactionId: transactionId, shouldShowIntro, tabId });
    return;
  }

  global = updateTabState(global, { loadingWalletTransactionId: transactionId }, tabId);
  setGlobal(global);

  const result = await callApi('fetchWalletTransactionsByIds', { ids: [transactionId] });
  const transaction = result?.transactions[0];

  global = getGlobal();

  if (result) global = addUsers(global, buildCollectionByKey(result.users, 'id'));

  if (selectTabState(global, tabId).loadingWalletTransactionId !== transactionId) {
    setGlobal(global);
    return;
  }

  global = updateTabState(global, { loadingWalletTransactionId: undefined }, tabId);

  if (selectWalletAddress(global) !== ownAddress) {
    setGlobal(global);
    return;
  }

  // The server knows only the current wallet's transfers
  if (!transaction) {
    setGlobal(global);

    actions.showNotification({
      message: { key: 'WalletTransactionNotFound' }, duration: NOT_FOUND_NOTIFICATION_DURATION, tabId,
    });
    return;
  }

  global = updateWallet(global, {
    loadedTransactions: { ...global.wallet?.loadedTransactions, [transactionId]: transaction },
  });

  setGlobal(global);

  actions.openWalletModal({ initialTransactionId: transactionId, shouldShowIntro, tabId });
});

addActionHandler('loadExistingWaltBalance', async (global): Promise<void> => {
  const result = await callApi('fetchExistingWaltBalance');
  if (!result) return;

  global = getGlobal();
  global = updateWallet(global, { existingWaltBalanceUrl: result.hasBalance ? result.url : undefined });
  setGlobal(global);
});

addActionHandler('watchWalletActivity', async (global): Promise<void> => {
  const address = selectWalletAddress(global);
  if (!address) return;

  await callApi('watchWalletActivity', { address });
});

addActionHandler('unwatchWalletActivity', async (global): Promise<void> => {
  // Every tab shares the one socket, so it only closes once the wallet is open in none of them
  if (Object.values(global.byTabId).some((tab) => tab.walletModal)) return;

  await callApi('unwatchWalletActivity');
});

// The answer lands as `updateWalletGaslessInfo`
addActionHandler('loadWalletGaslessInfo', async (): Promise<void> => {
  await callApi('fetchWalletGaslessInfo');
});

let lastTransactionsRefreshId = 0;

addActionHandler('loadWalletTransactions', async (global, actions, payload): Promise<void> => {
  const { shouldRefresh } = payload || {};

  const ownAddress = selectWalletAddress(global);
  const offset = shouldRefresh ? '' : global.wallet?.nextOffset;

  // No cursor means the history is fully loaded; an empty one is the stale marker from the cache
  if (!offset && !shouldRefresh) return;

  const refreshId = shouldRefresh ? ++lastTransactionsRefreshId : undefined;

  if (shouldRefresh && ownAddress) void loadWalletStakingTraces(global, ownAddress);

  const result = await callApi('fetchWalletTransactions', { offset, limit: WALLET_TRANSACTIONS_LIMIT });
  if (!result) return;

  if (refreshId !== undefined && refreshId !== lastTransactionsRefreshId) return;

  global = getGlobal();

  if (selectWalletAddress(global) !== ownAddress) return;

  global = addUsers(global, buildCollectionByKey(result.users, 'id'));

  if (!shouldRefresh && global.wallet?.nextOffset !== offset) return;

  const current = selectWalletTransactions(global) || [];
  const known = new Map(current.map((item) => [item.id, item]));
  // The server may list one transaction twice, with different fees
  const page = uniqueByField(result.transactions, 'id').map((transaction) => {
    const knownItem = known.get(transaction.id);
    if (!knownItem) return transaction;

    return {
      ...transaction,
      peer: keepRecipientUser(transaction.peer, knownItem.peer),
      ...mergeWalletLocalFields(knownItem),
    };
  });
  const pageById = new Map(page.map((item) => [item.id, item]));
  let transactions: ApiWalletTransaction[];
  let { nextOffset } = result;

  if (shouldRefresh) {
    // Loaded pages are kept while the fresh page still overlaps them, so a refresh does not reset the scroll
    const isTailKept = global.wallet?.nextOffset !== ''
      && current.some((item) => !getIsLocalTransaction(item) && pageById.has(item.id));
    const tail = isTailKept ? current.filter((item) => !getIsLocalTransaction(item) && !pageById.has(item.id)) : [];
    transactions = mergeLocalTransactions(current, page).concat(tail);

    const kept = new Set(transactions);
    current.forEach((item) => {
      if (item.bodyHashes && !kept.has(item)) deleteUnansweredCard(actions, item);
    });

    if (isTailKept) nextOffset = global.wallet!.nextOffset;
  } else {
    transactions = current.map((item) => (item.isPending ? pageById.get(item.id) ?? item : item))
      .concat(page.filter(({ id }) => !known.has(id)));
  }

  global = updateWallet(global, { transactions, nextOffset });
  global = foldWalletStakingRows(global);
  global = returnFailedTransferAmounts(global);
  global = applyWalletTransactionOutcomes(global, actions, current);
  setGlobal(global);

  if (!shouldRefresh) return;

  if (page.some((transaction) => {
    const previous = known.get(transaction.id);
    return getIsWalletGiftDepositConfirmed(transaction) && (!previous || !getIsWalletGiftDepositConfirmed(previous));
  })) {
    actions.reloadPeerSavedGifts({ peerId: global.currentUserId! });
  }

  // For a local row that the fresh page does not list, the transaction is looked up by the message hash, or by the body
  // hashes when there is no message hash. A row the server has confirmed is looked up too: the server confirms a
  // transfer under an id other than the one its history uses, and the lookup by hash gives the history's id. A staking
  // operation is the exception, see `foldWalletStakingRows`.
  const unresolved = selectWalletTransactions(global)!.filter(({ id, isPending, msgHash, bodyHashes }) => (
    (msgHash || (isPending && bodyHashes)) && !pageById.has(id)
  ));

  for (const transaction of unresolved) {
    const { id, msgHash: knownMsgHash, bodyHashes } = transaction;
    const msgHash = knownMsgHash
      ?? await callApi('fetchWalletMsgHashByBody', { ownAddress: ownAddress!, bodyHashes: bodyHashes! });
    const confirmed = msgHash && await lookupSentTransaction(msgHash);

    if (!confirmed) {
      if (bodyHashes && await checkIsUnansweredTransferExpired(ownAddress!, transaction)) {
        global = getGlobal();
        if (selectWalletAddress(global) !== ownAddress) return;

        const previous = selectWalletTransactions(global);
        if (!previous?.some((item) => item.id === id && item.isPending)) continue;

        global = markWalletTransactionFailed(global, id);
        global = applyWalletTransactionOutcomes(global, actions, previous);
        setGlobal(global);
      }

      continue;
    }

    global = getGlobal();

    if (selectWalletAddress(global) !== ownAddress) return;

    const previous = selectWalletTransactions(global);
    global = replacePendingWalletTransaction(global, id, { ...confirmed, msgHash });
    global = applyWalletTransactionOutcomes(global, actions, previous);
    setGlobal(global);

    if (getIsWalletGiftDepositConfirmed(confirmed) && !getIsWalletGiftDepositConfirmed(transaction)) {
      actions.reloadPeerSavedGifts({ peerId: global.currentUserId! });
    }

    if (bodyHashes) deleteUnansweredCard(actions, transaction);
  }
});

function buildGiftTransferNotification(
  global: GlobalState,
  key: 'GiftWalletTransferring' | 'GiftTransferSuccessMessage' | 'GiftWalletSaleFailed',
  recipientId: string,
  gift: ApiStarGiftUnique | undefined,
  tabId: number,
) {
  const lang = getTranslationFn();
  const recipient = selectPeer(global, recipientId);
  const giftTitle = gift ? lang('GiftUnique', { title: gift.title, number: gift.number }) : '';
  const message: RegularLangFnParameters = key === 'GiftWalletSaleFailed'
    ? { key, variables: { gift: giftTitle } }
    : { key, variables: { gift: giftTitle, peer: recipient ? getPeerTitle(lang, recipient) : '' } };

  return { message, customEmojiIconId: gift && getStickerFromGift(gift)?.id, tabId };
}

// Without an answer from the server, nothing replaces the chat card of the transfer, so it stays in the sending state.
// When the transfer is found or its row expires, this card is deleted. The message from the server, if there is one,
// stays as the card.
function deleteUnansweredCard(actions: RequiredGlobalActions, { localMessageId, peer }: ApiWalletTransaction) {
  if (localMessageId === undefined || peer.type !== 'user') return;

  actions.apiUpdate({ '@type': 'deleteMessages', ids: [localMessageId], chatId: peer.userId });
}

// An item already listed is updated in place; new ones keep the server's order
function mergeCollectibles(list: ApiWalletCollectible[], page: ApiWalletCollectible[]) {
  const merged = list.slice();
  const indexByAddress = new Map(merged.map(({ address }, index) => [address, index]));

  page.forEach((item) => {
    const index = indexByAddress.get(item.address);

    if (index === undefined) {
      indexByAddress.set(item.address, merged.length);
      merged.push(item);
    } else {
      merged[index] = item;
    }
  });

  return merged;
}

let lastCollectiblesRefreshId = 0;

addActionHandler('loadWalletCollectibles', async (global, actions, payload): Promise<void> => {
  const { shouldRefresh } = payload || {};

  const ownerAddress = selectWalletAddress(global);
  if (!ownerAddress) return;

  const offset = shouldRefresh ? undefined : global.wallet?.collectiblesNextOffset;
  if (!shouldRefresh && offset === undefined) return;

  const previousCollectibles = global.wallet?.collectibles;
  const refreshId = shouldRefresh ? ++lastCollectiblesRefreshId : undefined;
  // While this request is executing, another one might complete earlier; since this result
  // was generated based on the previous state of the list, data loss will occur.
  const isOutdated = (current: GlobalState) => (
    current.wallet?.collectibles !== previousCollectibles || (shouldRefresh && refreshId !== lastCollectiblesRefreshId)
  );

  const result = await callApi('fetchWalletCollectibles', { offset, limit: WALLET_COLLECTIBLES_LIMIT });
  if (!result) return;

  let collectibles = mergeCollectibles(shouldRefresh ? [] : previousCollectibles || [], result.collectibles);
  let { nextOffset } = result;

  // Every loaded page is refreshed, so ownership changes remove items without discarding the tail
  while (shouldRefresh && nextOffset !== undefined && collectibles.length < (previousCollectibles?.length || 0)) {
    global = getGlobal();

    if (selectWalletAddress(global) !== ownerAddress || isOutdated(global)) return;

    const nextPage = await callApi('fetchWalletCollectibles', { offset: nextOffset, limit: WALLET_COLLECTIBLES_LIMIT });
    if (!nextPage) return;

    collectibles = mergeCollectibles(collectibles, nextPage.collectibles);
    nextOffset = nextPage.nextOffset;
  }

  global = getGlobal();

  if (selectWalletAddress(global) !== ownerAddress || isOutdated(global)) return;

  if (!shouldRefresh && global.wallet?.collectiblesNextOffset !== offset) return;

  global = updateWallet(global, { collectibles, collectiblesNextOffset: nextOffset });

  // The server removes a gift that left the wallet from the saved card only. A cached card or draft would keep it, and
  // every save of the draft would then fail with `WALLET_STICKER_INVALID`.
  if (nextOffset === undefined) {
    const owned = new Set(collectibles.filter(({ type }) => type === 'gift').map(({ address }) => address));
    const getIsOwned = (nftAddress: string) => owned.has(nftAddress);
    global = global.wallet?.cardDraft
      ? dropCardStickers(global, getIsOwned)
      : filterSavedWalletCardStickers(global, getIsOwned);
  }

  setGlobal(global);
});

let cardSaveTimeout: number | undefined;
let isCardSaving = false;
let shouldSaveCardAgain = false;

function scheduleWalletCardSave() {
  clearTimeout(cardSaveTimeout);
  cardSaveTimeout = window.setTimeout(() => {
    cardSaveTimeout = undefined;
    getActions().saveWalletCardDraft();
  }, CARD_SAVE_DELAY_MS);
}

export function applyWalletTransactionOutcomes<T extends GlobalState>(
  global: T, actions: RequiredGlobalActions, previous: ApiWalletTransaction[] | undefined, tabId = getCurrentTabId(),
): T {
  const ownAddress = selectWalletAddress(global);
  if (!ownAddress) return global;

  const current = selectWalletTransactions(global);
  const sent = getSentCollectibleAddresses(previous, current, ownAddress);
  if (sent.length) {
    const getIsKept = (address: string) => !sent.includes(address);
    // The pending row stops hiding the NFT on confirmation, even if the server still lists it
    const collectibles = global.wallet?.collectibles;
    if (collectibles) {
      global = updateWallet(global, { collectibles: collectibles.filter(({ address }) => getIsKept(address)) });
    }
    global = dropCardStickers(global, getIsKept);
  }

  // Only the pending row knows the Telegram recipient, and only the first result replaces that row
  previous?.forEach(({
    id, localId, isPending, peer, collectible,
  }) => {
    if (!isPending || peer.type !== 'telegramGift' || !peer.recipientId) return;

    const { recipientId } = peer;
    const outcome = current?.find((item) => (localId ? item.localId === localId : item.id === id));
    if (!outcome || outcome.isPending) return;

    const gift = collectible?.type === 'gift' ? collectible.gift : undefined;
    if (outcome.isFailed) {
      actions.showNotification(buildGiftTransferNotification(global, 'GiftWalletSaleFailed', recipientId, gift, tabId));
      actions.loadWalletCollectibles({ shouldRefresh: true });
      return;
    }

    actions.showNotification(buildGiftTransferNotification(
      global, 'GiftTransferSuccessMessage', recipientId, gift, tabId,
    ));
    actions.reloadPeerSavedGifts({ peerId: global.currentUserId! });
    actions.reloadPeerSavedGifts({ peerId: recipientId });
  });

  return global;
}

function dropCardStickers<T extends GlobalState>(global: T, getIsKept: (nftAddress: string) => boolean): T {
  const draft = global.wallet?.cardDraft;
  global = filterWalletCardStickers(global, getIsKept);
  if (global.wallet?.cardDraft !== draft) scheduleWalletCardSave();

  return global;
}

addActionHandler('updateWalletCardDraft', (global, actions, payload): ActionReturnType => {
  const { stickers, backgroundAddress } = payload;

  const address = selectWalletAddress(global);
  if (!address || !selectCanEditOwnWalletCard(global)) return undefined;

  const layout = { stickers, backgroundAddress };
  const card = selectUserFullInfo(global, global.currentUserId!)?.walletCard;
  const draft = global.wallet?.cardDraft;
  if (getAreWalletCardLayoutsEqual(draft ?? card, layout)) return undefined;

  // An edit back to the saved card needs no save, unless a save under way may still change that card
  if (!isCardSaving && card?.address === address && getAreWalletCardLayoutsEqual(card, layout)) {
    clearTimeout(cardSaveTimeout);
    return updateWallet(global, { cardDraft: undefined });
  }

  scheduleWalletCardSave();

  return updateWallet(global, { cardDraft: { address, ...layout } });
});

// The draft stays after an error, as in the iOS app: the next edit or closing the wallet tries again. The error shows
// only while the wallet is open.
addActionHandler('saveWalletCardDraft', async (global, actions): Promise<void> => {
  clearTimeout(cardSaveTimeout);
  cardSaveTimeout = undefined;

  const draft = global.wallet?.cardDraft;
  if (!draft) return;

  if (isCardSaving) {
    shouldSaveCardAgain = true;
    return;
  }

  isCardSaving = true;
  // A transport error rejects the call, and it counts as a failed save
  const result = await callApi('setWalletCardStickers', {
    stickers: draft.stickers,
    backgroundAddress: draft.backgroundAddress,
  }).catch(() => undefined);
  isCardSaving = false;

  global = getGlobal();
  const isDraftChanged = !getAreWalletCardLayoutsEqual(global.wallet?.cardDraft, draft);

  if (shouldSaveCardAgain) {
    shouldSaveCardAgain = false;
    if (isDraftChanged) actions.saveWalletCardDraft();
  }

  if (!result || 'error' in result) {
    const error = result?.error ?? 'CARD_SAVE_FAILED';
    const tabId = getCurrentTabId();
    if (!selectTabState(global, tabId).walletModal) return;

    if (error === 'CARD_STICKER_LIMIT') {
      actions.showNotification({
        title: { key: 'WalletStickerSaveErrorTitle' },
        message: WALLET_STICKER_LIMIT_MESSAGE,
        tabId,
      });
    } else {
      actions.showNotification({
        title: error === 'FLOOD' ? undefined : { key: 'WalletStickerSaveErrorTitle' },
        message: { key: CARD_ERROR_LANG_KEYS[error] },
        tabId,
      });
    }

    return;
  }

  const { card } = result;
  if (card.address !== draft.address || selectWalletAddress(global) !== draft.address) return;

  // A profile can only be stored whole, so without one the saved card comes with the profile
  const userId = global.currentUserId!;
  if (global.users.fullInfoById[userId]) {
    const { state } = global.wallet || {};
    global = updateUserFullInfo(global, userId, {
      walletCard: { ...card, balance: state?.address === card.address ? state.balance : card.balance },
    });
  } else {
    actions.loadFullUser({ userId });
  }

  if (!isDraftChanged) global = updateWallet(global, { cardDraft: undefined });

  setGlobal(global);
});

let lastUserLookupId = 0;
const latestUserLookupIds = new Map<string, number>();

addActionHandler('loadWalletUserAddresses', async (global, actions, payload): Promise<void> => {
  const { userIds, addresses, isForced } = payload;
  const unknownAddresses = addresses?.map(toNonBounceableAddress)
    .filter((address) => global.wallet?.resolvedAddresses?.[address] === undefined);
  if (!userIds?.length && !unknownAddresses?.length) return;

  const lookupId = ++lastUserLookupId;
  userIds?.forEach((userId) => latestUserLookupIds.set(userId, lookupId));

  // A forced lookup starts from nothing: an answer that never comes must not leave the address of a wallet the user
  // may have replaced
  if (isForced && userIds?.length) {
    global = updateWallet(global, { userAddresses: omit(global.wallet?.userAddresses || {}, userIds) });
    setGlobal(global);
  }

  const result = await callApi('fetchWalletUserAddresses', { userIds, addresses: unknownAddresses, isForced });
  if (!result || 'error' in result) return;

  // An older answer landing after a newer one would bring a replaced wallet back, so the newest lookup of a user
  // stays on record
  const byUserId = Object.fromEntries(Object.entries(result.byUserId)
    .filter(([userId]) => (latestUserLookupIds.get(userId) ?? 0) <= lookupId));

  global = getGlobal();
  global = addUsers(global, buildCollectionByKey(result.users, 'id'));

  global = updateWallet(global, {
    userAddresses: { ...global.wallet?.userAddresses, ...byUserId },
    resolvedAddresses: { ...global.wallet?.resolvedAddresses, ...result.byAddress },
  });

  setGlobal(global);
});

const lastRecipientSearchIdByTab: Record<number, number> = {};

// The chat search also finds users by username outside the contacts and the chat list
addActionHandler('searchWalletRecipients', async (global, actions, payload): Promise<void> => {
  const { query, tabId = getCurrentTabId() } = payload;
  const searchId = (lastRecipientSearchIdByTab[tabId] || 0) + 1;
  lastRecipientSearchIdByTab[tabId] = searchId;

  const result = await callApi('searchChats', { query });
  if (!result || searchId !== lastRecipientSearchIdByTab[tabId]) return;

  global = getGlobal();
  global = updateTabState(global, {
    walletRecipientSearch: {
      query,
      localUserIds: result.accountResultIds.filter(isUserId),
      globalUserIds: result.globalResultIds.filter(isUserId),
    },
  }, tabId);
  setGlobal(global);
});

const lastDomainLookupIdByTab: Record<number, number> = {};

// The record can change hands, so every lookup asks the server. The stored answer is dropped meanwhile: shown
// during the wait, it could be picked and sent to before the fresh one corrects it.
addActionHandler('loadWalletDomainAddress', async (global, actions, payload): Promise<void> => {
  const { domain, tabId = getCurrentTabId() } = payload;
  const lookupId = (lastDomainLookupIdByTab[tabId] || 0) + 1;
  lastDomainLookupIdByTab[tabId] = lookupId;

  global = updateTabState(global, { walletDomainLookup: { domain } }, tabId);
  setGlobal(global);

  const address = await callApi('fetchWalletDomainAddress', { domain });

  // An older answer landing after a newer one would bring the former owner back
  if (lookupId !== lastDomainLookupIdByTab[tabId]) return;

  global = getGlobal();
  global = updateTabState(global, {
    walletDomainLookup: { domain, address, isFailed: address === undefined ? true : undefined },
  }, tabId);
  setGlobal(global);
});

addActionHandler('openWalletTransferLink', async (global, actions, payload): Promise<void> => {
  const {
    to, userId: linkUserId, amount, comment, isCommentEncrypted, shouldCloseAfterSend, shouldCloseOnBack,
    tabId = getCurrentTabId(),
  } = payload;

  if (selectTabState(global, tabId).walletModal) return;

  if (!to && !linkUserId) {
    actions.openWalletModal({ tabId });
    return;
  }

  let recipient = to || '';

  if (linkUserId || to!.startsWith('@')) {
    const chat = linkUserId ? undefined : await fetchChatByUsername(global, to!.slice(1));
    const userId = linkUserId || (chat && isUserId(chat.id) ? chat.id : undefined);
    const result = userId
      ? await callApi('fetchWalletUserAddresses', { userIds: [userId], isForced: true })
      : undefined;

    // The server shows its own popup about a user without access to the wallet
    if (result && 'error' in result) return;

    recipient = result?.byUserId[userId!] || '';

    if (!recipient) {
      actions.showNotification({ message: { key: 'WalletLinkNoWallet' }, tabId });
      return;
    }
  } else if (!parseTonTransferAddress(to!)) {
    actions.showNotification({ message: { key: 'WalletSendInvalidAddress' }, tabId });
    return;
  }

  global = getGlobal();
  if (selectTabState(global, tabId).walletModal) return;

  actions.openWalletModal({
    initialRecipient: recipient,
    initialAmount: amount,
    initialComment: comment,
    isInitialCommentEncrypted: isCommentEncrypted,
    shouldCloseAfterSend,
    shouldCloseOnBack,
    tabId,
  });
});

// The amount and the payment method are chosen in the @walt mini app
addActionHandler('openOnrampSession', async (global, actions, payload): Promise<void> => {
  const { tabId = getCurrentTabId() } = payload || {};

  const ownAddress = selectWalletAddress(global);
  const modal = selectTabState(global, tabId).walletModal;
  if (!ownAddress || !modal || modal.isBuyPending) return;

  global = updateTabState(global, { walletModal: { ...modal, isBuyPending: true } }, tabId);
  setGlobal(global);

  // A method that throws or a malformed link must not leave the button spinning
  const webApp = await fetchOnrampWebApp(global, ownAddress).catch(() => undefined);

  global = getGlobal();

  // The flag goes with the dialog, so a dialog closed while waiting, even if opened again, ignores the answer
  const currentModal = selectTabState(global, tabId).walletModal;
  if (!currentModal?.isBuyPending) return;

  global = updateTabState(global, { walletModal: { ...currentModal, isBuyPending: undefined } }, tabId);
  setGlobal(global);

  if (selectWalletAddress(global) !== ownAddress) return;

  if (!webApp) {
    actions.showNotification({ message: { key: 'WalletBuyError' }, tabId });
    return;
  }

  // The wallet dialog would cover the mini app
  actions.closeWalletModal({ tabId });
  actions.requestAppWebView({ ...webApp, theme: extractCurrentThemeParams(), tabId });
});

// The session link is `t.me/<bot>/<app>`. Without the bot, `openUrl` would open the link in a browser tab.
async function fetchOnrampWebApp<T extends GlobalState>(global: T, ownAddress: string) {
  const session = await callApi('createOnrampSession', { ownAddress, theme: selectTheme(global) });
  if (!session) return undefined;

  const url = new URL(session.url);
  // `<bot>.t.me/<app>` names the bot in the subdomain
  const subdomain = url.hostname.split('.').slice(0, -2);
  const [username, appName] = [...subdomain, ...url.pathname.split('/').filter(Boolean)];
  if (!appName || !RE_TME_LINK.test(url.href)) return undefined;

  global = getGlobal();
  const bot = await fetchChatByUsername(global, username);

  return bot && {
    botId: bot.id,
    appName,
    startApp: url.searchParams.get('startapp') || undefined,
    mode: url.searchParams.get('mode') || undefined,
  };
}

const lastFeeRequestIdByTab: Record<number, number> = {};

addActionHandler('loadWalletTransferFee', async (global, actions, payload): Promise<void> => {
  const {
    toAddress, comment, shouldEncryptComment, collectibleAddress, tabId = getCurrentTabId(),
  } = payload;

  const state = global.wallet?.state;
  if (!state) return;

  const requestId = (lastFeeRequestIdByTab[tabId] || 0) + 1;
  lastFeeRequestIdByTab[tabId] = requestId;

  global = updateTabState(global, { walletTransferFee: { isLoading: true } }, tabId);
  setGlobal(global);

  const estimate = await callApi('estimateWalletTransferFee', {
    ownAddress: state.address,
    publicKey: state.publicKey,
    toAddress,
    amount: 0n,
    comment,
    shouldEncryptComment,
    collectibleAddress,
  });

  global = getGlobal();

  if (requestId !== lastFeeRequestIdByTab[tabId] || !selectTabState(global, tabId).walletTransferFee?.isLoading) return;

  global = updateTabState(global, {
    walletTransferFee: {
      key: buildWalletTransferFeeKey(payload),
      fee: estimate?.fee,
      canEncryptComment: estimate?.canEncryptComment,
      canUseRelayer: estimate?.canUseRelayer,
      isFailed: estimate ? undefined : true,
    },
  }, tabId);

  setGlobal(global);
});

const lastMnemonicRequestIdByTab: Record<number, number> = {};

addActionHandler('loadWalletMnemonic', async (global, actions, payload): Promise<void> => {
  const {
    password, passcode, savedAddress, tabId = getCurrentTabId(),
  } = payload || {};

  const ownAddress = savedAddress || selectWalletAddress(global);

  // A saved wallet has no server key to check the phrase against
  const ownPublicKey = savedAddress ? undefined : selectWalletPublicKey(global);
  if (!ownAddress || (savedAddress && !passcode)) return;

  const requestId = (lastMnemonicRequestIdByTab[tabId] || 0) + 1;
  lastMnemonicRequestIdByTab[tabId] = requestId;
  global = updateTabState(global, { walletMnemonic: { status: 'pending' } }, tabId);
  setGlobal(global);

  let result: ExportSecretPhraseResult | undefined;

  try {
    const secret: LocalSecret = passcode ? await readLocalSecret(passcode, ownAddress) : {};

    result = 'error' in secret
      ? secret
      : await callApi('exportWalletSecretPhrase', {
        ownAddress, ownPublicKey, words: secret.words, password,
      });
  } catch {
    result = undefined;
  }

  global = getGlobal();

  if (requestId !== lastMnemonicRequestIdByTab[tabId]
    || selectTabState(global, tabId).walletMnemonic?.status !== 'pending') return;

  const isSameWallet = savedAddress
    || (selectWalletAddress(global) === ownAddress && selectWalletPublicKey(global) === ownPublicKey);

  if (!isSameWallet) {
    result = { error: 'EXPORT_FAILED' };
  }

  if (!result || 'error' in result) {
    const error = result ? result.error : 'EXPORT_FAILED';
    global = updateTabState(global, { walletMnemonic: { status: 'error', error } }, tabId);
    setGlobal(global);

    // Without a credential screen the error has nowhere to go but a toast
    if (!passcode && !password && error !== 'PASSWORD_MISSING') {
      actions.showNotification({ message: { key: WALLET_ERROR_LANG_KEYS[error] }, tabId });
    }
    return;
  }

  global = updateTabState(global, { walletMnemonic: { status: 'ready', words: result.words } }, tabId);
  setGlobal(global);
});

addActionHandler('enableWalletBackup', async (global, actions, payload): Promise<void> => {
  const { words, passcode, tabId = getCurrentTabId() } = payload;

  const ownAddress = selectWalletAddress(global);
  if (!ownAddress) return;

  global = updateTabState(global, { walletBackup: { status: 'pending' } }, tabId);
  setGlobal(global);

  // `EnableBackup` backs up whichever wallet is current, so the lock keeps a swap out of the flow
  let result: WalletBackupResult | undefined;

  await navigator.locks.request(`${WALLET_BACKUP_LOCK_PREFIX}${ownAddress}`, async () => {
    try {
      global = getGlobal();

      const currentPublicKey = selectWalletPublicKey(global);

      if (selectWalletAddress(global) !== ownAddress || !currentPublicKey) {
        result = { error: 'BACKUP_FAILED' };
        return;
      }

      const secret = words
        ? { words }
        : passcode ? await readLocalSecret(passcode, ownAddress) : { error: 'NO_LOCAL_SECRET' as const };

      result = 'error' in secret
        ? secret
        : await callApi('enableWalletBackup', { words: secret.words, ownAddress });
    } catch {
      result = undefined;
    }
  });

  global = getGlobal();

  // The server has flipped the backup even for a cancelled flow
  if (result && !('error' in result) && selectWalletAddress(global) === ownAddress) {
    global = updateWalletServerState(global, result.state.status, result.state.state);
  }

  if (selectTabState(global, tabId).walletBackup?.status !== 'pending') {
    setGlobal(global);
    return;
  }

  if (!result || 'error' in result) {
    const error = result ? result.error : 'BACKUP_FAILED';
    global = updateTabState(global, { walletBackup: { status: 'error', error } }, tabId);
    setGlobal(global);
    return;
  }

  global = updateTabState(global, { walletBackup: { status: 'done' } }, tabId);
  setGlobal(global);

  actions.showNotification({
    title: { key: 'WalletBackupEnabledTitle' },
    message: { key: 'WalletBackupEnabledText' },
    tabId,
  });
});

addActionHandler('disableWalletBackup', async (global, actions, payload): Promise<void> => {
  const {
    fromAddress, shouldRotateKey, password, tabId = getCurrentTabId(),
  } = payload;

  const ownAddress = selectWalletAddress(global);
  const ownPublicKey = selectWalletPublicKey(global);

  // Without the phrase under the passcode the wallet would be left keyless
  if (!ownAddress || !ownPublicKey || !global.passcode.hasPasscode) return;

  if (ownAddress !== fromAddress) {
    global = updateTabState(global, { walletBackup: { status: 'error', error: 'WALLET_CHANGED' } }, tabId);
    setGlobal(global);
    actions.showNotification({ message: { key: WALLET_ERROR_LANG_KEYS.WALLET_CHANGED }, tabId });
    return;
  }

  global = updateTabState(global, { walletBackup: { status: 'pending' } }, tabId);
  setGlobal(global);

  // Serialized across tabs: a rotation in another tab would roll back this tab's phrase on its own failure
  let result: RotateWalletKeyResult | undefined;
  let words: string[] | undefined;
  let preparedWords: string[] | undefined;

  await navigator.locks.request(`${WALLET_BACKUP_LOCK_PREFIX}${ownAddress}`, async () => {
    try {
      // Read under the lock: another tab may have rotated the key meanwhile
      global = getGlobal();

      const currentPublicKey = selectWalletPublicKey(global);
      if (selectWalletAddress(global) !== ownAddress || !currentPublicKey) return;

      const local = await readWalletVaultSecret(ACCOUNT_SLOT, ownAddress);
      const exported = await callApi('exportWalletSecretPhrase', {
        ownAddress, ownPublicKey: currentPublicKey, password,
      });

      if (!exported || 'error' in exported) {
        result = exported;
        return;
      }

      const unfinished = await findUnfinishedKeyRotation(ownAddress, exported.words, local);

      if (unfinished && 'error' in unfinished) {
        result = unfinished;
        return;
      }

      // A key rotation is sent only after the user sees its phrase and confirms it, as in the native apps. An
      // unfinished key rotation is finished with its own phrase, never with a new one.
      if (unfinished) {
        preparedWords = unfinished.words;
      } else if (shouldRotateKey) {
        const { generateBip39Mnemonic, PHRASE_WORD_COUNT } = await import('../../../lib/ton/bip39');
        const newWords = [...exported.words.slice(0, PHRASE_WORD_COUNT), ...(await generateBip39Mnemonic())];

        // A TON-native wallet has no anchor half, so a new phrase would give another address
        if (await callApi('validateWalletPhrase', { words: newWords, ownAddress })) {
          preparedWords = newWords;
        } else {
          result = { error: 'UNSUPPORTED_WALLET' };
        }
      } else {
        words = exported.words;
        await encryptWordsIntoVault(words, ownAddress);

        result = await callApi('disableWalletBackup', {
          ownAddress, ownPublicKey: currentPublicKey, words, password,
        });
      }
    } catch {
      result = undefined;
    }
  });

  global = getGlobal();

  if (preparedWords) {
    if (selectTabState(global, tabId).walletBackup?.status !== 'pending') return;

    global = updateTabState(global, {
      walletBackup: { status: 'done' },
      walletKeyRotation: { fromAddress: ownAddress, words: preparedWords },
    }, tabId);
    setGlobal(global);
    return;
  }

  global = updateWalletAfterBackupDisable(global, ownAddress, result);

  if (selectTabState(global, tabId).walletBackup?.status !== 'pending') {
    setGlobal(global);
    return;
  }

  if (!result || 'error' in result) {
    showBackupDisableError(global, actions, tabId, result);
    return;
  }

  global = updateTabState(global, {
    walletBackup: { status: 'done' },
    walletMnemonic: { status: 'ready', words: words! },
  }, tabId);

  setGlobal(global);
});

addActionHandler('confirmWalletKeyRotation', async (global, actions, payload): Promise<void> => {
  const { password, tabId = getCurrentTabId() } = payload;

  const prepared = selectTabState(global, tabId).walletKeyRotation;
  const ownAddress = selectWalletAddress(global);
  if (!prepared || !ownAddress || selectTabState(global, tabId).walletBackup?.status === 'pending') return;

  if (ownAddress !== prepared.fromAddress) {
    global = updateTabState(global, { walletBackup: { status: 'error', error: 'WALLET_CHANGED' } }, tabId);
    setGlobal(global);
    actions.showNotification({ message: { key: WALLET_ERROR_LANG_KEYS.WALLET_CHANGED }, tabId });
    return;
  }

  global = updateTabState(global, { walletBackup: { status: 'pending' } }, tabId);
  setGlobal(global);

  const { words } = prepared;
  let result: RotateWalletKeyResult | undefined;

  await navigator.locks.request(`${WALLET_BACKUP_LOCK_PREFIX}${ownAddress}`, async () => {
    try {
      global = getGlobal();

      const currentPublicKey = selectWalletPublicKey(global);
      if (selectWalletAddress(global) !== ownAddress || !currentPublicKey) return;

      const local = await readWalletVaultSecret(ACCOUNT_SLOT, ownAddress);
      const exported = await callApi('exportWalletSecretPhrase', {
        ownAddress, ownPublicKey: currentPublicKey, password,
      });

      if (!exported || 'error' in exported) {
        result = exported;
        return;
      }

      // The key can change in another tab or on another device after the phrase is shown. So the checks from the
      // preparation run again. Only the words that the user saw are sent. When the state is different now, nothing is
      // sent.
      const unfinished = await findUnfinishedKeyRotation(ownAddress, exported.words, local);

      if (unfinished && 'error' in unfinished) {
        result = unfinished;
        return;
      }

      const { PHRASE_WORD_COUNT } = await import('../../../lib/ton/bip39');
      const isPreparedState = unfinished
        ? unfinished.words.join(' ') === words.join(' ')
        : exported.words.slice(0, PHRASE_WORD_COUNT).join(' ') === words.slice(0, PHRASE_WORD_COUNT).join(' ');

      if (!isPreparedState) {
        result = { error: 'BACKUP_FAILED' };
        return;
      }

      if (unfinished) {
        const inFlight = selectWalletTransferInFlight(global);

        result = await callApi('rotateWalletKey', {
          ownAddress,
          words: exported.words,
          newWords: words,
          pendingSeqno: inFlight?.seqno,
          pendingValidUntil: inFlight?.validUntil,
        });
      } else {
        result = await rotateWalletKey(ownAddress, exported.words, words, Boolean(local));
      }
    } catch {
      result = undefined;
    }
  });

  global = getGlobal();
  global = updateWalletAfterBackupDisable(global, ownAddress, result);

  if (selectTabState(global, tabId).walletBackup?.status !== 'pending') {
    setGlobal(global);
    return;
  }

  // The prepared phrase stays for the next try. That try finishes the key rotation if it was already sent.
  if (!result || 'error' in result) {
    showBackupDisableError(global, actions, tabId, result);
    return;
  }

  global = updateTabState(global, { walletBackup: { status: 'done' }, walletKeyRotation: undefined }, tabId);
  setGlobal(global);

  // The rotating device still has the fresh phrase, so it can close sessions without keeping their keys
  if (result.state.state) {
    await callApi('finishTonConnectKeyRotation', {
      ownAddress, ownPublicKey: result.state.state.publicKey, words,
    });
  }
});

// When the phrase on the device differs from the phrase in the backup, a key rotation did not finish. The blockchain is
// read after a key rotation from this device is executed or expires. If the blockchain does not accept the phrase on
// the device then, this phrase is an old copy: another device made a key rotation. Without an answer from the
// blockchain, the old copy and the current copy look the same, so the flow stops before it changes the vault.
async function findUnfinishedKeyRotation(
  ownAddress: string, exportedWords: string[], local: ArrayBuffer | undefined,
): Promise<{ words: string[] } | { error: 'BACKUP_FAILED' } | undefined> {
  const localWords = local ? decodeWords(local) : undefined;
  const candidateWords = localWords?.join(' ') !== exportedWords.join(' ') ? localWords : undefined;
  if (!candidateWords) return undefined;

  const chainPublicKey = await callApi('fetchWalletChainPublicKey', { ownAddress });
  const isCandidateCurrent = chainPublicKey ? await callApi('validateWalletPhrase', {
    words: candidateWords, ownAddress, ownPublicKey: chainPublicKey,
  }) : undefined;

  if (isCandidateCurrent === undefined) return { error: 'BACKUP_FAILED' };

  return isCandidateCurrent ? { words: candidateWords } : undefined;
}

function showBackupDisableError<T extends GlobalState>(
  global: T, actions: RequiredGlobalActions, tabId: number, result: { error: WalletBackupError } | undefined,
) {
  const error = result ? result.error : 'BACKUP_FAILED';
  global = updateTabState(global, { walletBackup: { status: 'error', error } }, tabId);
  setGlobal(global);

  // Only password errors are shown on their own screen
  if (error !== 'PASSWORD_MISSING' && error !== 'PASSWORD_INVALID') {
    actions.showNotification({ message: { key: WALLET_ERROR_LANG_KEYS[error] }, tabId });
  }
}

addActionHandler('loadWalletKeyRotationFee', async (global): Promise<void> => {
  const ownAddress = selectWalletAddress(global);
  if (!ownAddress) return;

  const keyRotationFee = await callApi('estimateWalletKeyRotationFee', { ownAddress });
  if (keyRotationFee === undefined) return;

  global = getGlobal();

  if (selectWalletAddress(global) !== ownAddress) return;

  global = updateWallet(global, { keyRotationFee });
  setGlobal(global);
});

addActionHandler('sendWalletTransfer', async (global, actions, payload): Promise<void> => {
  const {
    fromAddress, toAddress, toUserId, amount, comment, shouldEncryptComment, shouldSendAll, collectibleAddress,
    giftDeposit, giftRecipientId, isGasless, isAnimated, password, passcode, tabId = getCurrentTabId(),
  } = payload;

  const ownAddress = selectWalletAddress(global);
  if (!ownAddress) return;

  if (selectTabState(global, tabId).walletTransfer?.status === 'pending') return;

  const giftDepositState = selectTabState(global, tabId).walletGiftDeposit;
  // The operation window closes once the transfer is queued, before the notification names the gift
  const transferredGift = giftRecipientId ? selectTabState(global, tabId).giftWalletOperationModal?.gift : undefined;
  const isGiftTransferToUser = Boolean(giftDeposit && giftRecipientId);

  if (ownAddress !== fromAddress) {
    global = updateTabState(global, { walletTransfer: { status: 'error', error: 'WALLET_CHANGED' } }, tabId);
    setGlobal(global);
    actions.showNotification({ message: { key: WALLET_ERROR_LANG_KEYS.WALLET_CHANGED }, tabId });
    return;
  }

  const inFlight = selectWalletTransferInFlight(global);
  const serverBalanceBefore = selectWalletServerBalance(global);

  // The Android app adds no pending message for a collectible or for a transfer to the current user
  const chat = toUserId && toUserId !== global.currentUserId && !collectibleAddress
    ? selectChat(global, toUserId)
    : undefined;

  // The answer belongs to this request only while the form still waits for it
  const pending: NonNullable<TabState['walletTransfer']> = { status: 'pending' };
  global = updateTabState(global, { walletTransfer: pending }, tabId);
  setGlobal(global);

  const localId = `local-${generateUniqueId()}`;
  const ownedCollectible = collectibleAddress
    ? global.wallet?.collectibles?.find(({ address }) => address === collectibleAddress)
    : undefined;
  let queuedRecord: ApiWalletTransaction = {
    id: localId,
    localId,
    isIncoming: false,
    isPending: true,
    peer: giftDeposit ? { type: 'telegramGift', isOwnProfile: !giftRecipientId, recipientId: giftRecipientId }
      : toUserId ? { type: 'user', userId: toUserId, address: toAddress } : { type: 'address', address: toAddress },
    // The server lists a collectible transfer with a zero amount as well
    amount: collectibleAddress ? 0n : amount,
    comment: shouldEncryptComment && !collectibleAddress ? undefined : comment,
    timestamp: getServerTime(),
    collectible: transferredGift && collectibleAddress ? {
      ...ownedCollectible,
      address: collectibleAddress,
      type: 'gift',
      gift: transferredGift,
      fragmentUrl: ownedCollectible?.fragmentUrl ?? 'https://fragment.com',
    } : ownedCollectible,
  };
  let isQueued = false;
  let broadcast: WalletBroadcast | undefined;

  let result: SendTonTransferResult | undefined;

  try {
    const secret: LocalSecret = passcode ? await readSigningSecret(global, passcode, ownAddress) : {};

    result = 'error' in secret
      ? secret
      : await callApi('sendTonTransfer', {
        toAddress,
        toUser: toUserId ? selectUser(global, toUserId) : undefined,
        chat,
        lastMessageId: chat && selectChatLastMessageId(global, chat.id),
        amount,
        comment,
        shouldEncryptComment,
        shouldSendAll,
        collectibleAddress,
        collectiblePayload: giftDeposit?.payload,
        isGasless,
        ownAddress,
        ownPublicKey: selectWalletPublicKey(global)!,
        pendingSeqno: inFlight?.seqno,
        pendingValidUntil: inFlight?.validUntil,
        words: secret.words,
        password,
        hasPassword: global.settings.byKey.hasPassword,
      }, (progress) => {
        // From this point the transfer can be sent without an answer. Its row keeps the data to find it on the
        // blockchain. The cache keeps the row after a reload.
        if ('broadcast' in progress) {
          broadcast = progress.broadcast;

          global = getGlobal();
          if (selectWalletAddress(global) !== ownAddress) return;

          global = replacePendingWalletTransaction(global, localId, { ...queuedRecord, ...broadcast });
          setGlobal(global);
          return;
        }

        isQueued = true;
        queuedRecord = { ...queuedRecord, localMessageId: progress.localMessageId };

        // The transfer waits for its turn in the history, and the form is done with it
        global = getGlobal();
        if (selectWalletAddress(global) === ownAddress) {
          global = addPendingWalletTransaction(global, queuedRecord);
        }

        if (selectTabState(global, tabId).walletTransfer === pending) {
          global = updateTabState(global, { walletTransfer: { status: 'queued' } }, tabId);
        }

        setGlobal(global);
      });
  } catch (err: unknown) {
    if (DEBUG) {
      // eslint-disable-next-line no-console
      console.error('[wallet] The transfer could not be sent', err);
    }

    result = undefined;
  }

  global = getGlobal();

  // A wallet swapped meanwhile has a balance and history of its own
  const isSameWallet = selectWalletAddress(global) === ownAddress;

  // A history lookup can finish the transfer while the send request still waits for its answer
  if (isGiftTransferToUser && isSameWallet
    && selectWalletTransactions(global)?.some((item) => item.localId === localId && !item.isPending)) {
    if (selectTabState(global, tabId).walletGiftDeposit === giftDepositState) {
      global = updateTabState(global, { walletGiftDeposit: undefined }, tabId);
      setGlobal(global);
    }
    actions.loadWalletState();
    return;
  }

  if (!result || 'error' in result) {
    const error: SendTonTransferError = result ? result.error : 'SEND_FAILED';

    if (result?.isSent || (!result && broadcast)) {
      keepUnansweredWalletTransfer(global, actions, {
        localId,
        record: isSameWallet ? queuedRecord : undefined,
        bodyHashes: result?.bodyHashes ?? broadcast?.bodyHashes,
        broadcast,
        tabId,
      });
      return;
    }

    if (isQueued) {
      const isPasswordMissing = error === 'PASSWORD_MISSING';

      showQueuedWalletTransferFailure(global, actions, {
        localId,
        record: broadcast && isSameWallet ? queuedRecord : undefined,
        titleKey: 'WalletSendFailedTitle',
        textKey: isPasswordMissing ? 'WalletSendPasswordRequired' : WALLET_ERROR_LANG_KEYS[error],
        tabId,
      });

      // The 2FA state was stale, and the export it asked for went after the form had closed. The fresh state sends
      // the next try through the password screen.
      if (isPasswordMissing) actions.loadPasswordInfo();
    } else {
      if (selectTabState(global, tabId).walletTransfer !== pending) return;

      global = updateTabState(global, { walletTransfer: { status: 'error', error } }, tabId);
      setGlobal(global);

      if (error !== 'PASSWORD_INVALID' && error !== 'PASSWORD_MISSING' && error !== 'PASSCODE_INVALID') {
        actions.showNotification({ message: { key: WALLET_ERROR_LANG_KEYS[error] }, tabId });
      }
    }

    // The key was rotated on another device; the fresh state re-checks the stored phrase
    if (error === 'KEY_MISMATCH') {
      actions.loadWalletState();
    }
    return;
  }

  // The server learns about the transfer with a delay, so the amount is deducted now; `staleBalance` marks its view.
  // The item contract returns most of what a collectible transfer attaches, so only the forwarded part is deducted.
  // A self-transfer only costs the fees, so its balance is left for the server to update. So is the balance when the
  // server can already show the transfer: the history lists it, or the server reported a new balance meanwhile.
  const spentAmount = collectibleAddress ? (giftDeposit?.forwardAmount ?? NFT_TRANSFER_FORWARD_NANOS) : amount;
  const isSelfTransfer = toNonBounceableAddress(toAddress) === toNonBounceableAddress(ownAddress);
  const isListed = Boolean(selectWalletListedTransfer(global, localId));
  const walletState = isSameWallet && !isSelfTransfer && !isListed
    && selectWalletServerBalance(global) === serverBalanceBefore ? global.wallet?.state : undefined;

  // The server lists the item until it indexes the transfer
  if (collectibleAddress && isSameWallet && !isSelfTransfer && global.wallet?.collectibles
    && !(isGiftTransferToUser && result.transaction?.isFailed)) {
    global = updateWallet(global, {
      collectibles: global.wallet.collectibles.filter(({ address }) => address !== collectibleAddress),
    });
  }

  if (walletState) global = deductWalletBalance(global, spentAmount);

  if (isSameWallet) {
    // An immediate confirmation can arrive before the queued row is visible
    if (isGiftTransferToUser && result.transaction && !isQueued) {
      global = addPendingWalletTransaction(global, queuedRecord);
    }
    const previous = selectWalletTransactions(global);
    // The record knows what was taken off for it, so only that comes back if the transfer fails
    const balanceDeduction = walletState ? spentAmount : undefined;
    // As in the Android app, an answer does not turn a row that the history lists back into a pending one
    if (result.transaction) {
      global = replacePendingWalletTransaction(global, localId, {
        ...result.transaction,
        peer: keepRecipientUser(result.transaction.peer, queuedRecord.peer),
        msgHash: result.msgHash,
        balanceDeduction,
      });
    } else if (!isListed) {
      global = replacePendingWalletTransaction(global, localId, {
        ...buildSentWalletRecord(queuedRecord, result, balanceDeduction),
        // The cache keeps pending records, so a private comment is held only encrypted, as the server lists it
        comment: result.encryptedComment ? undefined : comment,
        encryptedComment: result.encryptedComment,
      });
    }
    global = applyWalletTransactionOutcomes(global, actions, previous, tabId);
  }

  if (giftDeposit && selectTabState(global, tabId).walletGiftDeposit === giftDepositState) {
    global = updateTabState(global, { walletGiftDeposit: undefined }, tabId);
  }

  setGlobal(global);

  // The gift arrives as a service message once the blockchain confirms the transfer. Until then, a toast says that the
  // transfer is in progress. The server can also return a transaction that already confirmed or failed.
  if (giftDeposit && giftRecipientId) {
    if (isSameWallet && !result.transaction) {
      actions.showNotification(buildGiftTransferNotification(
        global, 'GiftWalletTransferring', giftRecipientId, transferredGift, tabId,
      ));
    }
  } else if (giftDeposit) {
    const { collectible } = queuedRecord;
    const giftSticker = collectible?.type === 'gift' && collectible.gift
      ? getStickerFromGift(collectible.gift)
      : undefined;

    actions.showNotification({
      message: { key: 'WalletMoveToGiftsDone' },
      customEmojiIconId: giftSticker?.id,
      icon: giftSticker ? undefined : 'gift',
      actionText: { key: 'ViewAction' },
      action: [{
        action: 'closeWalletModal',
        payload: undefined,
      }, {
        action: 'openChatWithInfo',
        payload: {
          id: global.currentUserId!, isOwnProfile: true, profileTab: 'gifts', forceScrollProfileTab: true,
        },
      }],
      tabId,
    });
  } else if (!isAnimated || !selectTabState(global, tabId).walletModal) {
    actions.showNotification({
      message: {
        key: collectibleAddress ? 'WalletSendCollectibleSuccess'
          : result.isGasless ? 'WalletSendSuccessGasless' : 'WalletSendSuccess',
      },
      tabId,
    });
  }

  actions.loadWalletState();

  // The hash stays on the record, so a refresh keeps it on top until the server lists it
  const confirmed = result.transaction ?? await fetchSentTransaction(result.msgHash);
  if (!confirmed) return;

  if (!isGiftTransferToUser) {
    // The NFT left the list when the transfer was queued. After a failed transfer the NFT stays in the wallet, so the
    // list loads again.
    if (collectibleAddress && confirmed.isFailed) {
      actions.loadWalletCollectibles({ shouldRefresh: true });
    }

    // As in the Android app, the gift list reloads once the chain takes the deposit, as a loaded list is not fetched
    // again
    if (giftDeposit && !confirmed.isFailed) {
      actions.reloadPeerSavedGifts({ peerId: global.currentUserId! });
    }
  }

  if (result.transaction) return;

  global = getGlobal();

  if (selectWalletAddress(global) !== ownAddress) return;

  const previous = selectWalletTransactions(global);
  global = replacePendingWalletTransaction(global, result.msgHash, { ...confirmed, msgHash: result.msgHash });
  global = applyWalletTransactionOutcomes(global, actions, previous, tabId);
  setGlobal(global);
});

let lastStakingRequestId = 0;

addActionHandler('loadWalletStaking', async (global): Promise<void> => {
  const ownAddress = selectWalletAddress(global);
  if (!ownAddress || !selectIsWalletStakingAvailable(global)) return;

  // As in the Android app, the poll ends on time even while the position cannot be loaded
  if (global.wallet?.stakingPoll && getServerTime() >= global.wallet.stakingPoll.expiresAt) {
    global = updateWallet(global, { stakingPoll: undefined });
    setGlobal(global);
  }

  const requestId = ++lastStakingRequestId;
  const result = await callApi('fetchWalletStakingInfo');
  if (!result || requestId !== lastStakingRequestId) return;

  global = getGlobal();
  if (selectWalletAddress(global) !== ownAddress) return;

  const staking = 'error' in result ? undefined : result;
  const { staking: current, stakingPoll } = global.wallet || {};
  const isUpdated = staking !== current && !(staking && current && areShallowEqual(staking, current));
  const isPollDone = stakingPoll !== undefined
    && (getServerTime() >= stakingPoll.expiresAt || getIsStakingPositionChanged(stakingPoll.base, staking));
  if (!isUpdated && !isPollDone) return;

  global = updateWallet(global, {
    staking,
    stakingPoll: isPollDone ? undefined : stakingPoll,
  });
  setGlobal(global);
});

addActionHandler('sendWalletStaking', async (global, actions, payload): Promise<void> => {
  const {
    operation, fromAddress, amount, isAll, isPayoutDelayed, isAnimated, password, passcode, tabId = getCurrentTabId(),
  } = payload;

  const ownAddress = selectWalletAddress(global);
  if (!ownAddress) return;

  if (selectTabState(global, tabId).walletStaking?.status === 'pending') return;

  // A refusal before the pool took the request stays in the flow: the form shows it, or a notification once the user
  // has left the form, see `useWalletStakingFlow`
  if (ownAddress !== fromAddress) {
    global = updateTabState(global, { walletStaking: { status: 'error', error: 'WALLET_CHANGED', amount } }, tabId);
    setGlobal(global);
    return;
  }

  const isStake = operation === 'stake';
  const inFlight = selectWalletTransferInFlight(global);
  const stakingBefore = global.wallet?.staking;
  const serverBalanceBefore = selectWalletServerBalance(global);

  // The answer belongs to this request only while the form still waits for it
  const pending: NonNullable<TabState['walletStaking']> = { status: 'pending' };
  global = updateTabState(global, { walletStaking: pending }, tabId);
  setGlobal(global);

  const localId = `local-${generateUniqueId()}`;
  let queuedRecord: ApiWalletTransaction | undefined;
  let broadcast: WalletBroadcast | undefined;

  let result: SendWalletStakingResult | undefined;

  try {
    const secret: LocalSecret = passcode ? await readSigningSecret(global, passcode, ownAddress) : {};

    result = 'error' in secret
      ? secret
      : await callApi('sendWalletStaking', {
        operation,
        // The pool keeps the reserve for gas and stakes the rest of what the wallet attaches
        amount: isStake ? amount + STAKING_DEPOSIT_RESERVE_NANOS : amount,
        isAll,
        ownAddress,
        ownPublicKey: selectWalletPublicKey(global)!,
        pendingSeqno: inFlight?.seqno,
        pendingValidUntil: inFlight?.validUntil,
        words: secret.words,
        password,
      }, (progress) => {
        global = getGlobal();
        const isOwnWallet = selectWalletAddress(global) === ownAddress;

        // From this point the transfer can be sent without an answer. Its row keeps the data to find it on the
        // blockchain. The cache keeps the row after a reload.
        if ('broadcast' in progress) {
          broadcast = progress.broadcast;
          if (!isOwnWallet) return;

          global = replacePendingWalletTransaction(global, localId, { ...queuedRecord!, ...broadcast });
          setGlobal(global);
          return;
        }

        // The pool took the request. Its row waits for its turn in the history, and the form is done with it.
        queuedRecord = {
          id: localId,
          localId,
          isIncoming: !isStake,
          isPending: true,
          peer: { type: 'staking', action: isStake ? 'deposit' : isPayoutDelayed ? 'withdrawPending' : 'withdraw' },
          // Staking everything attaches what the server counted from the balance. As in the Android app, a request paid
          // out after the round, in whole or in part, has no amount: its payouts come as records of their own.
          amount: isStake ? progress.attachedAmount - STAKING_DEPOSIT_RESERVE_NANOS : isPayoutDelayed ? 0n : amount,
          timestamp: getServerTime(),
        };

        if (isOwnWallet) {
          global = addPendingWalletTransaction(global, queuedRecord);
        }

        if (selectTabState(global, tabId).walletStaking === pending) {
          global = updateTabState(global, { walletStaking: { status: 'queued' } }, tabId);
        }

        setGlobal(global);
      });
  } catch (err: unknown) {
    if (DEBUG) {
      // eslint-disable-next-line no-console
      console.error('[wallet] The staking request could not be sent', err);
    }

    result = undefined;
  }

  global = getGlobal();

  // A wallet swapped meanwhile has a balance and history of its own
  const isSameWallet = selectWalletAddress(global) === ownAddress;

  if (!result || 'error' in result) {
    const error: WalletStakingError = result ? result.error : 'SEND_FAILED';

    if (result?.isSent || (!result && broadcast)) {
      keepUnansweredWalletTransfer(global, actions, {
        localId,
        record: isSameWallet ? queuedRecord : undefined,
        bodyHashes: result?.bodyHashes ?? broadcast?.bodyHashes,
        broadcast,
        tabId,
      });
      // As in the Android app, a request sent without an answer is followed too
      if (isSameWallet) void pollWalletStaking(actions, stakingBefore);
      return;
    }

    if (queuedRecord) {
      showQueuedWalletTransferFailure(global, actions, {
        localId,
        record: broadcast && isSameWallet ? queuedRecord : undefined,
        titleKey: isStake ? 'WalletStakeFailedTitle' : 'WalletUnstakeFailedTitle',
        textKey: WALLET_ERROR_LANG_KEYS[error],
        tabId,
      });
    } else {
      if (selectTabState(global, tabId).walletStaking !== pending) return;

      global = updateTabState(global, { walletStaking: { status: 'error', error, amount } }, tabId);
      setGlobal(global);
    }

    // The key was rotated on another device, or the chain holds less than the stored balance
    if (error === 'KEY_MISMATCH' || error === 'INSUFFICIENT_FUNDS') {
      actions.loadWalletState();
    }

    if (STAKING_POOL_STATE_ERRORS.has(error)) {
      actions.loadWalletStaking();
    }
    return;
  }

  // Only the staked amount is deducted. The pool returns what is left of the gas reserve, and a request to unstake
  // attaches only the cost of the burn, which mostly comes back too, so the server reports those. When the server can
  // already show the stake, see `sendWalletTransfer`, the balance stays as the server reported it.
  const isListed = Boolean(selectWalletListedTransfer(global, localId));
  const isDeducted = isSameWallet && isStake && !isListed && Boolean(global.wallet?.state)
    && selectWalletServerBalance(global) === serverBalanceBefore;
  const deduction = queuedRecord!.amount;

  if (isDeducted) global = deductWalletBalance(global, deduction);

  if (isSameWallet && (result.transaction || !isListed)) {
    // The record knows what was taken off for it, so only that comes back if the transfer fails
    const balanceDeduction = isDeducted ? deduction : undefined;
    global = replacePendingWalletTransaction(global, localId, result.transaction ? {
      ...result.transaction,
      msgHash: result.msgHash,
      balanceDeduction,
    } : buildSentWalletRecord(queuedRecord!, result, balanceDeduction));
  }

  setGlobal(global);

  // The pool refunds a failed operation by itself, and the user learns of the failure once, from the answer or from
  // the lookup below
  const showFailure = () => actions.showDialog({
    data: {
      type: 'localized',
      title: { key: isStake ? 'WalletStakeFailedTitle' : 'WalletUnstakeFailedTitle' },
      text: { key: 'WalletStakingFailedText' },
    },
    tabId,
  });

  if (result.transaction?.isFailed) {
    showFailure();
  } else if (!isAnimated || !selectTabState(global, tabId).walletModal) {
    actions.showNotification({ message: getStakingSentMessage(isStake, amount, isAll), tabId });
  }

  actions.loadWalletState();
  if (isSameWallet && !result.transaction?.isFailed) void pollWalletStaking(actions, stakingBefore);

  // The hash stays on the record, so a refresh keeps it on top until the server lists it
  const confirmed = result.transaction ?? await fetchSentTransaction(result.msgHash);
  if (!confirmed) return;

  actions.loadWalletState();
  actions.loadWalletStaking();

  if (result.transaction) return;

  if (confirmed.isFailed) showFailure();

  global = getGlobal();

  if (selectWalletAddress(global) !== ownAddress) return;

  // The history can have folded the row into the one it lists, see `foldWalletStakingRows`, and the confirmation
  // would come back as a row of its own
  const { msgHash } = result;
  if (selectWalletTransactions(global)?.some((item) => item.id === msgHash || item.msgHash === msgHash)) {
    global = replacePendingWalletTransaction(global, msgHash, { ...confirmed, msgHash });
  }

  // As in the Android app, a failed request leaves nothing to wait for. The server shows a carried out one in the
  // position up to the age of its snapshot later, so the poll starts over.
  if (confirmed.isFailed) global = updateWallet(global, { stakingPoll: undefined });
  setGlobal(global);

  if (!confirmed.isFailed) void pollWalletStaking(actions, stakingBefore);
});

function getStakingSentMessage(isStake: boolean, amount: bigint, isAll?: boolean): RegularLangFnParameters {
  if (!isStake && isAll) return { key: 'WalletUnstakeAllSent' };

  return {
    key: isStake ? 'WalletStakeSent' : 'WalletUnstakeSent',
    variables: { amount: formatTonTextFromNanos(getTranslationFn(), amount) },
  };
}

// Asks for the position until it differs from `base`, see `STAKING_POLL_DELAYS`. Meanwhile the wallet takes no new
// requests to stake or unstake. The poll lives in the shared state, so any tab that loads the position can end it, also
// once it expires, as the tab that polls can close first. A newer poll takes over.
async function pollWalletStaking(actions: RequiredGlobalActions, base?: ApiWalletStakingInfo) {
  // Without the position before the request, no change can be told
  if (!base) return;

  const duration = STAKING_POLL_DELAYS.reduce((sum, delay) => sum + delay, 0) / MS_IN_SECOND;
  const id = generateUniqueId();

  let global = getGlobal();
  global = updateWallet(global, { stakingPoll: { id, base, expiresAt: getServerTime() + duration } });
  setGlobal(global);

  for (const delay of STAKING_POLL_DELAYS) {
    await pause(delay);

    global = getGlobal();
    // The position has changed, the request failed, the wallet was replaced, or a newer poll took over
    if (global.wallet?.stakingPoll?.id !== id) return;

    actions.loadWalletStaking();
    actions.loadWalletState();
  }

  global = getGlobal();
  global = updateWallet(global, { stakingPoll: undefined });
  setGlobal(global);
}

// As in the Android app, a change of the pending amount, or of the staked or available one beyond the accrual of rewards
function getIsStakingPositionChanged(base: ApiWalletStakingInfo, staking?: ApiWalletStakingInfo) {
  if (!staking) return true;

  return base.pending !== staking.pending
    || getBigIntAbs(base.staked - staking.staked) >= STAKING_POLL_MIN_CHANGE_NANOS
    || getBigIntAbs(base.available - staking.available) >= STAKING_POLL_MIN_CHANGE_NANOS;
}

addActionHandler('loadGiftWalletOperation', async (global, actions, payload): Promise<void> => {
  const { shouldRefresh, tabId = getCurrentTabId() } = payload || {};

  const modal = selectTabState(global, tabId).giftWalletOperationModal;
  const ownAddress = selectWalletAddress(global);
  const ownPublicKey = selectWalletPublicKey(global);
  if (!modal || (modal.walletAddress && !shouldRefresh) || !ownAddress || !ownPublicKey) return;

  const {
    gift, operation, recipientId, price, message, shouldShowName, offerDuration, offerRandomId, offerChatId,
    offerMessageId,
  } = modal;
  const recipient = recipientId ? selectPeer(global, recipientId) : undefined;
  if ((operation === 'transfer' || (operation === 'buy' && recipientId)) && !recipient) return;
  if (operation === 'buy' && (!getIsOnchainGiftLot(gift) || (recipientId && !gift.isFixedSale))) return;

  if ((operation === 'list' || operation === 'changePrice' || operation === 'buy' || operation === 'offer')
    && price === undefined) return;

  const offerRequest = getGiftOfferRequest(modal);
  if (getIsGiftOfferOperation(operation) && !offerRequest) return;

  // The answer belongs to this request only while the window still shows it
  const request: NonNullable<TabState['giftWalletOperationModal']> = {
    gift,
    operation,
    recipientId,
    price,
    message,
    shouldShowName,
    offerDuration,
    offerRandomId,
    offerChatId,
    offerMessageId,
    walletAddress: ownAddress,
    preparationBalance: global.wallet?.state?.balance,
    isLoading: true,
  };
  global = updateTabState(global, { giftWalletOperationModal: request }, tabId);
  setGlobal(global);

  // The stored balance may miss a top-up or a spend made elsewhere. A prepared operation is compared with the reloaded
  // balance, and one the wallet was short for is prepared again once the balance changes.
  actions.loadWalletState();

  // As in the Android app, a purchase or an offer the wallet cannot pay even the price of is not prepared: the server
  // would only refuse it
  const balance = request.preparationBalance;
  if ((operation === 'buy' || operation === 'offer') && balance !== undefined && balance < price!) {
    finishGiftWalletOperationLoad(request, tabId, { error: 'INSUFFICIENT_FUNDS' });
    return;
  }

  actions.loadWalletGaslessInfo();

  // A refusal for lack of Gram may come before a top-up reaches the stored balance, so the balance is reloaded again
  function finishWithError(result: Parameters<typeof buildGiftWalletOperationError>[0]) {
    const update = buildGiftWalletOperationError(result);
    finishGiftWalletOperationLoad(request, tabId, update);
    if ('error' in update && update.error === 'INSUFFICIENT_FUNDS') actions.loadWalletState();
  }

  if (operation === 'buy') {
    const result = await callApi('prepareWalletGiftPurchase', {
      slug: gift.slug, expectedAmount: price!, peer: recipient, message, shouldShowName, ownAddress, ownPublicKey,
    });
    if (result && 'error' in result && result.error === 'GIFT_PRICE_CHANGED') {
      const freshGift = await callApi('fetchUniqueStarGift', { slug: gift.slug });
      const updatedGift = freshGift && !('error' in freshGift) ? freshGift : undefined;
      const newPrice = updatedGift?.resellPrice?.find(({ currency }) => currency === TON_CURRENCY_CODE)?.amount;
      finishGiftWalletOperationLoad(request, tabId, {
        gift: updatedGift ?? gift,
        price: newPrice !== undefined ? BigInt(newPrice) : price,
        error: 'GIFT_PRICE_CHANGED',
      });

      // The market orders lots by price and may no longer list this one, so it reloads instead of changing the lot
      global = getGlobal();
      const { resaleGifts } = selectTabState(global, tabId);
      if (resaleGifts.giftId && resaleGifts.gifts.some(({ id }) => id === gift.id)) {
        actions.loadResaleGifts({ giftId: resaleGifts.giftId, shouldRefresh: true, tabId });
      }
      return;
    }
    if (!result || 'error' in result || 'errorKey' in result) {
      finishWithError(result);
      return;
    }
    finishGiftWalletOperationLoad(request, tabId, { sale: result });
    return;
  }

  if (offerRequest) {
    const result = await callApi('prepareWalletGiftOffer', { request: offerRequest, ownAddress, ownPublicKey });
    if (!result || 'error' in result || 'errorKey' in result) {
      finishWithError(result);
      return;
    }
    finishGiftWalletOperationLoad(request, tabId, { sale: result });
    return;
  }

  if (operation === 'transfer') {
    const result = await callApi('fetchWalletGiftDeposit', {
      slug: gift.slug, collectibleAddress: gift.giftAddress!, ownAddress, ownPublicKey, recipient,
    });

    if (!result || 'error' in result || 'errorKey' in result) {
      finishWithError(result);
      return;
    }

    finishGiftWalletOperationLoad(request, tabId, { deposit: result });
    return;
  }

  const result = await callApi('prepareWalletGiftSale', {
    slug: gift.slug,
    collectibleAddress: gift.giftAddress!,
    price: operation === 'unlist' ? undefined : price,
    ownAddress,
    ownPublicKey,
  });

  if (!result || 'error' in result || 'errorKey' in result) {
    finishWithError(result);
    return;
  }

  finishGiftWalletOperationLoad(request, tabId, { sale: result });
});

addActionHandler('sendGiftWalletOperation', async (global, actions, payload): Promise<void> => {
  const {
    password, passcode, isGasless, tabId = getCurrentTabId(),
  } = payload;

  const modal = selectTabState(global, tabId).giftWalletOperationModal;
  if (!modal?.walletAddress) return;

  const {
    gift, operation, recipientId, price, deposit, sale, walletAddress: ownAddress,
  } = modal;

  // The prepared messages belong to this wallet. A replacement wallet must not sign them.
  if (selectWalletAddress(global) !== ownAddress) {
    const walletChanged = { status: 'error', error: 'WALLET_CHANGED' } as const;
    global = operation === 'transfer'
      ? updateTabState(global, { walletTransfer: walletChanged }, tabId)
      : updateGiftWalletSaleTransfer(global, tabId, walletChanged);
    setGlobal(global);
    actions.showNotification({ message: { key: WALLET_ERROR_LANG_KEYS.WALLET_CHANGED }, tabId });
    return;
  }

  if (operation === 'transfer') {
    if (!deposit) return;

    // `sendWalletTransfer` stops by itself if the wallet changes before signing. The wallet stores its NFTs by the raw
    // address, so pass the raw address. With it, the wallet finds the NFT for the pending row.
    actions.sendWalletTransfer({
      fromAddress: ownAddress,
      toAddress: deposit.escrowAddress,
      amount: deposit.amount,
      collectibleAddress: toRawAddress(gift.giftAddress!) ?? gift.giftAddress,
      giftDeposit: deposit,
      giftRecipientId: recipientId,
      password,
      passcode,
      tabId,
    });
    return;
  }

  if (!sale || modal.saleTransfer?.status === 'pending') return;

  const inFlight = selectWalletTransferInFlight(global);

  // The answer belongs to this request only while the window still waits for it
  const pending: GiftWalletSaleTransfer = { status: 'pending' };
  global = updateGiftWalletSaleTransfer(global, tabId, pending);
  setGlobal(global);

  let result: SendTonTransferResult | undefined;
  let isOfferInactive = false;

  try {
    const secret: LocalSecret = passcode ? await readSigningSecret(global, passcode, ownAddress) : {};

    // The card could change while the wallet was unlocked, and the window no longer closes during the send
    global = getGlobal();
    isOfferInactive = selectIsGiftOfferInactive(global, selectTabState(global, tabId).giftWalletOperationModal);

    if ('error' in secret) {
      result = secret;
    } else if (!isOfferInactive) {
      result = await callApi('sendWalletGiftSale', {
        sale,
        isGasless,
        ownAddress,
        ownPublicKey: selectWalletPublicKey(global)!,
        pendingSeqno: inFlight?.seqno,
        pendingValidUntil: inFlight?.validUntil,
        words: secret.words,
        password,
      });
    }
  } catch (err: unknown) {
    if (DEBUG) {
      // eslint-disable-next-line no-console
      console.error('[wallet] The gift sale could not be sent', err);
    }

    result = undefined;
  }

  global = getGlobal();
  if (selectTabState(global, tabId)?.giftWalletOperationModal?.saleTransfer !== pending) return;
  if (selectWalletAddress(global) !== ownAddress) {
    actions.closeGiftWalletOperationModal({ tabId });
    return;
  }

  if (isOfferInactive) {
    actions.closeGiftWalletOperationModal({ tabId });
    actions.showNotification({ message: { key: 'GiftOnchainOfferErrorInactive' }, tabId });
    return;
  }

  const lang = getTranslationFn();
  const giftTitle = lang('GiftUnique', { title: gift.title, number: gift.number });
  const customEmojiIconId = getStickerFromGift(gift)?.id;
  const newPrice = operation === 'unlist' ? undefined : price;
  const doneMessage: RegularLangFnParameters = operation === 'buy'
    ? { key: 'GiftOnchainBought', variables: { gift: giftTitle } }
    : operation === 'unlist'
      ? { key: 'NotificationGiftIsUnlist', variables: { gift: giftTitle } }
      : { key: 'GiftWalletSaleDone', variables: { gift: giftTitle, amount: formatTonTextFromNanos(lang, newPrice!) } };
  const doneNotification = { message: doneMessage, customEmojiIconId, tabId };

  if (!result || ('error' in result && !result.isSent)) {
    const error: SendTonTransferError = result ? result.error : 'SEND_FAILED';
    const isGaslessRefusal = error === 'GASLESS_UNAVAILABLE';

    // If the relayer refused, the next try pays the network fee. The window shows this fee, and the user confirms
    // again.
    global = updateGiftWalletSaleTransfer(global, tabId, { status: 'error', error }, isGaslessRefusal);
    setGlobal(global);

    if (isGaslessRefusal) {
      actions.loadWalletGaslessInfo();
    }

    if (error !== 'PASSWORD_INVALID' && error !== 'PASSWORD_MISSING' && error !== 'PASSCODE_INVALID') {
      actions.showNotification({ message: { key: WALLET_ERROR_LANG_KEYS[error] }, tabId });
    }

    // The key was rotated on another device, or the chain holds less than the stored balance. The fresh state
    // re-checks the stored phrase, and the window then offers Gram Earnings or a top-up.
    if (error === 'KEY_MISMATCH' || error === 'INSUFFICIENT_FUNDS') {
      actions.loadWalletState();
    }
    return;
  }

  global = updateGiftWalletSaleTransfer(global, tabId, { status: 'queued' });
  setGlobal(global);

  const failedNotification = {
    message: { key: 'GiftWalletSaleFailed', variables: { gift: giftTitle } }, customEmojiIconId, tabId,
  } as const;

  actions.loadWalletState();

  // The offer cards from the service chat show the outcome; only a failed transaction is reported here
  if (getIsGiftOfferOperation(operation)) {
    const { offerMessageId } = modal;
    const failedOfferNotification = {
      message: { key: getGiftOfferFailedLangKey(operation), variables: { gift: giftTitle } },
      customEmojiIconId,
      tabId,
    } as const;

    if (!('error' in result) && result.transaction?.isFailed) {
      actions.showNotification(failedOfferNotification);
      return;
    }

    if (offerMessageId && operation !== 'offer') {
      markOnchainOfferBusy(offerMessageId, tabId, operation, ONCHAIN_OFFER_BUSY_DURATION);
    }

    if ('error' in result) {
      actions.showDialog({ data: { type: 'localized', text: { key: 'WalletSendPending' } }, tabId });
    } else {
      actions.showNotification(operation === 'offer' ? {
        title: { key: 'GiftOnchainOfferSentTitle' },
        message: {
          key: 'GiftOnchainOfferSentText',
          variables: {
            // The escrow holds what the wallet sends, with its rent and execution on top of the price
            amount: formatTonTextFromNanos(
              lang, roundUpBigInt(getMessagesAmount(sale.messages), GIFT_ONCHAIN_OFFER_DISPLAY_STEP_NANOS),
            ),
            date: formatCalendarDate(
              lang, secondsToDate(sale.offerExpiresAt!), { variant: 'absolute', withTime: true },
            ),
          },
        },
        customEmojiIconId,
        tabId,
      } : {
        message: operation === 'acceptOffer'
          ? { key: 'GiftOnchainOfferAccepting', variables: { gift: giftTitle } }
          : { key: 'GiftOnchainOfferWithdrawing' },
        customEmojiIconId,
        tabId,
      });
    }

    // A send without an answer is found by its message bodies, and its outcome is handled as an answered one's
    const confirmed = 'error' in result
      ? await fetchUnansweredTransaction(result.bodyHashes, ownAddress, tabId)
      : result.transaction ?? await fetchSentTransaction(result.msgHash);
    if (confirmed) actions.loadWalletTransactions({ shouldRefresh: true });

    if (confirmed?.isFailed) {
      // The card keeps its state after a failed transaction, so the operation can be retried at once
      if (offerMessageId) clearOnchainOfferBusy(offerMessageId, tabId);
      actions.showNotification(failedOfferNotification);
      return;
    }

    // The confirmed acceptance has sent the NFT to the offer contract, so the gift leaves the seller's profile
    if (confirmed && operation === 'acceptOffer') {
      global = getGlobal();
      actions.reloadPeerSavedGifts({ peerId: global.currentUserId! });
    }
    return;
  }

  if (operation === 'buy') {
    if ('error' in result || !result.transaction?.isFailed) {
      actions.showNotification({
        message: getGiftSaleProgressMessage(operation, giftTitle, gift.isFixedSale), customEmojiIconId, tabId,
      });
    }

    const confirmed = await fetchGiftPurchaseTransaction(result, ownAddress, tabId);
    global = getGlobal();
    if (!selectIsWalletActiveInTab(global, ownAddress, tabId)) return;

    if (!confirmed) {
      actions.showDialog({ data: { type: 'localized', text: { key: 'WalletSendPending' } }, tabId });
      return;
    }

    actions.loadWalletState();
    actions.loadWalletTransactions({ shouldRefresh: true });
    actions.showNotification(confirmed.isFailed ? failedNotification : doneNotification);
    if (!confirmed.isFailed) {
      await refreshGiftAfterPurchase(actions, gift, recipientId, ownAddress, tabId);
    }
    return;
  }

  if ('error' in result) {
    actions.showDialog({ data: { type: 'localized', text: { key: 'WalletSendPending' } }, tabId });
    if (await refreshGiftAfterSale(actions, gift, newPrice)) actions.showNotification(doneNotification);
    return;
  }

  if (!result.transaction?.isFailed) {
    actions.showNotification({
      message: getGiftSaleProgressMessage(operation, giftTitle, sale.isFixedSale),
      customEmojiIconId,
      tabId,
    });
  }

  const confirmed = result.transaction ?? await fetchSentTransaction(result.msgHash);

  // A sale has no pending row in the history, so the history loads again to show it
  if (confirmed) {
    actions.loadWalletTransactions({ shouldRefresh: true });
  }

  if (confirmed?.isFailed) {
    actions.showNotification(failedNotification);
    return;
  }

  if (await refreshGiftAfterSale(actions, gift, newPrice)) {
    actions.showNotification(doneNotification);
  }
});

function getGiftOfferFailedLangKey(operation: GiftWalletOperation) {
  switch (operation) {
    case 'acceptOffer':
      return 'GiftOnchainOfferSellFailed';
    case 'cancelOffer':
      return 'GiftOnchainOfferWithdrawFailed';
    default:
      return 'GiftOnchainOfferFailed';
  }
}

export function markOnchainOfferBusy(
  messageId: number, tabId: number, operation: 'acceptOffer' | 'cancelOffer' | 'declineOffer', duration?: number,
) {
  let global = getGlobal();
  const busyMessages = selectTabState(global, tabId).busyOnchainOfferMessages;
  global = updateTabState(global, { busyOnchainOfferMessages: { ...busyMessages, [messageId]: operation } }, tabId);
  setGlobal(global);

  // A retry restarts the period, so the timer of an earlier attempt must not end it
  const key = `${tabId}:${messageId}`;
  clearTimeout(onchainOfferBusyTimeouts.get(key));
  onchainOfferBusyTimeouts.delete(key);
  if (duration) {
    onchainOfferBusyTimeouts.set(key, setTimeout(() => clearOnchainOfferBusy(messageId, tabId), duration));
  }
}

export function clearOnchainOfferBusy(messageId: number, tabId: number) {
  const key = `${tabId}:${messageId}`;
  clearTimeout(onchainOfferBusyTimeouts.get(key));
  onchainOfferBusyTimeouts.delete(key);

  let global = getGlobal();
  const busyMessages = selectTabState(global, tabId)?.busyOnchainOfferMessages;
  if (!busyMessages?.[messageId]) return;

  global = updateTabState(global, { busyOnchainOfferMessages: omit(busyMessages, [messageId]) }, tabId);
  setGlobal(global);
}

function getGiftSaleProgressMessage(
  operation: GiftWalletOperation, gift: string, isFixedSale?: boolean,
): RegularLangFnParameters {
  switch (operation) {
    case 'buy':
      return { key: 'GiftOnchainBuySent', variables: { gift } };
    case 'unlist':
      return { key: 'GiftWalletUnlisting', variables: { gift } };
    case 'changePrice':
      return { key: 'GiftWalletRepricing', variables: { gift } };
    default:
      return { key: isFixedSale ? 'GiftWalletListing' : 'GiftWalletListingFragment', variables: { gift } };
  }
}

async function fetchUnansweredTransaction(bodyHashes: string[] | undefined, ownAddress: string, tabId: number) {
  if (!bodyHashes?.length) return undefined;

  // The indexer can see the message later than the wallet sent it
  for (const delay of GIFT_PAYMENT_RECHECK_DELAYS) {
    if (delay) await pause(delay);
    const global = getGlobal();
    if (!selectIsWalletActiveInTab(global, ownAddress, tabId)) return undefined;

    const msgHash = await callApi('fetchWalletMsgHashByBody', { ownAddress, bodyHashes });
    if (msgHash) return fetchSentTransaction(msgHash);
  }

  return undefined;
}

async function fetchGiftPurchaseTransaction(sent: SendTonTransferResult, ownAddress: string, tabId: number) {
  let msgHash = 'error' in sent ? undefined : sent.msgHash;
  let transaction = 'error' in sent ? undefined : sent.transaction;

  for (const delay of GIFT_PAYMENT_RECHECK_DELAYS) {
    if (delay) await pause(delay);
    let global = getGlobal();
    if (!selectIsWalletActiveInTab(global, ownAddress, tabId)) return undefined;

    if (!msgHash && 'error' in sent && sent.bodyHashes?.length) {
      msgHash = await callApi('fetchWalletMsgHashByBody', { ownAddress, bodyHashes: sent.bodyHashes });
      global = getGlobal();
      if (!selectIsWalletActiveInTab(global, ownAddress, tabId)) return undefined;
    }

    if (msgHash && (!transaction || transaction.isPending)) {
      transaction = await lookupSentTransaction(msgHash) ?? transaction;
    }

    if (transaction && !transaction.isPending && (transaction.isFailed
      || (!transaction.isIncoming && transaction.peer.type === 'onchainGift'
        && transaction.peer.action.type === 'buy'))) return transaction;
    transaction = undefined;
  }

  return undefined;
}

async function refreshGiftAfterPurchase(
  actions: RequiredGlobalActions, gift: ApiStarGiftUnique, recipientId: string | undefined,
  ownAddress: string, tabId: number,
) {
  let global = getGlobal();
  const targetId = recipientId ?? global.currentUserId!;
  for (const delay of GIFT_SALE_RECHECK_DELAYS) {
    await pause(delay);
    global = getGlobal();
    if (!selectIsWalletActiveInTab(global, ownAddress, tabId)) return;

    const result = await callApi('fetchUniqueStarGift', { slug: gift.slug });
    global = getGlobal();
    if (!selectIsWalletActiveInTab(global, ownAddress, tabId)) return;
    if (!result || 'error' in result) continue;

    // A gift bought for another peer comes back with only the address of its new wallet, so the purchase is settled
    // once the lot leaves the market
    if (getIsOnchainGiftLot(result)) continue;

    actions.reloadPeerSavedGifts({ peerId: targetId });
    if (isUserId(targetId)) {
      actions.loadFullUser({ userId: targetId });
    } else {
      actions.loadFullChat({ chatId: targetId });
    }
    if (targetId === global.currentUserId) actions.loadWalletCollectibles({ shouldRefresh: true });
    const marketGiftId = selectTabState(global, tabId).resaleGifts.giftId;
    if (marketGiftId) actions.loadResaleGifts({ giftId: marketGiftId, shouldRefresh: true, tabId });
    return;
  }
}

// Ask the server for the gift until it shows the change. Then put the new gift into the wallet. Loaded gift lists do
// not update by themselves, so reload the gifts of the profile. The result tells if the gift shows the change.
async function refreshGiftAfterSale(actions: RequiredGlobalActions, gift: ApiStarGiftUnique, price?: bigint) {
  const collectibleAddress = toRawAddress(gift.giftAddress!) ?? gift.giftAddress!;
  let freshGift: ApiStarGiftUnique | undefined;

  for (const delay of GIFT_SALE_RECHECK_DELAYS) {
    await pause(delay);

    const result = await callApi('fetchUniqueStarGift', { slug: gift.slug });
    if (result && !('error' in result)) freshGift = result;
    if (freshGift && getIsGiftSaleSettled(freshGift, price)) break;
  }

  let global = getGlobal();
  const currentGift = selectWalletCollectibleGift(global, collectibleAddress);

  if (freshGift && currentGift) {
    // The user may have shown or hidden the gift on the profile during the checks. That choice is newer.
    const isHostChanged = currentGift.hostPeerId !== gift.hostPeerId;

    global = updateWalletCollectibleGift(global, collectibleAddress, {
      ...freshGift,
      hostPeerId: isHostChanged ? currentGift.hostPeerId : freshGift.hostPeerId,
    });
    setGlobal(global);
  }

  actions.reloadPeerSavedGifts({ peerId: global.currentUserId! });

  return Boolean(freshGift && getIsGiftSaleSettled(freshGift, price));
}

function updateGiftWalletSaleTransfer<T extends GlobalState>(
  global: T, tabId: number, saleTransfer: GiftWalletSaleTransfer, isGaslessRefused?: boolean,
) {
  const modal = selectTabState(global, tabId).giftWalletOperationModal;
  if (!modal) return global;

  return updateTabState(global, {
    giftWalletOperationModal: { ...modal, saleTransfer, isGaslessRefused: modal.isGaslessRefused || isGaslessRefused },
  }, tabId);
}

function getGiftOfferRequest({
  gift, operation, price, offerDuration, offerRandomId, offerMessageId,
}: NonNullable<TabState['giftWalletOperationModal']>): ApiWalletGiftOfferRequest | undefined {
  switch (operation) {
    case 'offer':
      if (price === undefined || !offerDuration || offerRandomId === undefined) return undefined;
      return {
        type: 'create', slug: gift.slug, amount: price, duration: offerDuration, randomId: offerRandomId,
      };
    case 'acceptOffer':
    case 'cancelOffer':
      if (!offerMessageId) return undefined;
      return { type: operation === 'acceptOffer' ? 'accept' : 'cancel', messageId: offerMessageId };
    default:
      return undefined;
  }
}

function finishGiftWalletOperationLoad(
  request: NonNullable<TabState['giftWalletOperationModal']>,
  tabId: number,
  update: Partial<Pick<NonNullable<TabState['giftWalletOperationModal']>,
  'deposit' | 'sale' | 'error' | 'errorKey' | 'gift' | 'price'>>,
) {
  let global = getGlobal();
  if (selectTabState(global, tabId)?.giftWalletOperationModal !== request) return;

  if (update.gift) global = updateGiftInfo(global, update.gift, tabId);

  global = updateTabState(global, {
    giftWalletOperationModal: { ...request, isLoading: undefined, ...update },
  }, tabId);
  setGlobal(global);
}

function buildGiftWalletOperationError(
  result: { error: SendTonTransferError } | { errorKey: RegularLangFnParameters } | undefined,
) {
  return result && 'errorKey' in result ? { errorKey: result.errorKey } : { error: result?.error ?? 'SEND_FAILED' };
}

const lastGiftDepositRequestIdByTab: Record<number, number> = {};

addActionHandler('loadWalletGiftDeposit', async (global, actions, payload): Promise<void> => {
  const { collectibleAddress, tabId = getCurrentTabId() } = payload;

  const state = global.wallet?.state;
  const gift = selectWalletCollectibleGift(global, collectibleAddress);
  if (!state || !gift) return;

  global = updateTabState(global, { walletGiftDeposit: { collectibleAddress, isLoading: true } }, tabId);
  setGlobal(global);

  const requestId = (lastGiftDepositRequestIdByTab[tabId] || 0) + 1;
  lastGiftDepositRequestIdByTab[tabId] = requestId;

  const result = await callApi('fetchWalletGiftDeposit', {
    slug: gift.slug,
    collectibleAddress,
    ownAddress: state.address,
    ownPublicKey: state.publicKey,
  });

  global = getGlobal();

  // The dialog was opened again, the send screen was left or another item was picked meanwhile, or another wallet was
  // swapped in
  const current = selectTabState(global, tabId).walletGiftDeposit;
  if (requestId !== lastGiftDepositRequestIdByTab[tabId] || current?.collectibleAddress !== collectibleAddress
    || selectWalletAddress(global) !== state.address) return;

  if (result && 'errorKey' in result) {
    global = updateTabState(global, { walletGiftDeposit: { collectibleAddress, errorKey: result.errorKey } }, tabId);
    setGlobal(global);
    return;
  }

  const isFailed = !result || 'error' in result;

  global = updateTabState(global, {
    walletGiftDeposit: {
      collectibleAddress,
      deposit: isFailed ? undefined : result,
      error: isFailed ? result?.error ?? 'NFT_UNAVAILABLE' : undefined,
    },
  }, tabId);
  setGlobal(global);
});

addActionHandler('displayWalletGift', async (global, actions, payload): Promise<void> => {
  const { collectibleAddress, shouldDisplay, tabId = getCurrentTabId() } = payload;

  const gift = selectWalletCollectibleGift(global, collectibleAddress);
  if (!gift) return;

  const result = await callApi('displayStarGift', { slug: gift.slug, shouldDisplay });

  // The API layer reports an error answer itself, but not a `false` one
  if (result === false) {
    actions.showNotification({ message: { key: 'ErrorUnexpected' }, tabId });
  }

  if (!result) return;

  global = getGlobal();

  // The gift may have been refreshed during the request, so only its host changes
  const currentGift = selectWalletCollectibleGift(global, collectibleAddress);
  if (!currentGift) return;

  global = updateWalletCollectibleGift(global, collectibleAddress, {
    ...currentGift,
    hostPeerId: shouldDisplay ? global.currentUserId : undefined,
  });
  setGlobal(global);

  // Loaded gift lists are complete and not fetched again, so the profiles that gain or lose the gift reload theirs
  actions.reloadPeerSavedGifts({ peerId: global.currentUserId! });

  if (currentGift.hostPeerId && currentGift.hostPeerId !== global.currentUserId) {
    actions.reloadPeerSavedGifts({ peerId: currentGift.hostPeerId });
  }
});

// The NFT item carries a copy of the gift, while the gift itself has the current rarity, value and host
addActionHandler('loadWalletCollectibleGift', async (global, actions, payload): Promise<void> => {
  const { collectibleAddress } = payload;

  const gift = selectWalletCollectibleGift(global, collectibleAddress);
  if (!gift) return;

  const result = await callApi('fetchUniqueStarGift', { slug: gift.slug });
  if (!result || 'error' in result) return;

  global = getGlobal();

  const currentGift = selectWalletCollectibleGift(global, collectibleAddress);
  if (!currentGift) return;

  // The server may have answered before taking a display change made meanwhile, and the user's choice is newer
  const isHostChanged = currentGift.hostPeerId !== gift.hostPeerId;

  global = updateWalletCollectibleGift(global, collectibleAddress, {
    ...result,
    hostPeerId: isHostChanged ? currentGift.hostPeerId : result.hostPeerId,
  });
  setGlobal(global);
});

addActionHandler('decryptWalletComment', async (global, actions, payload): Promise<void> => {
  const {
    transactionId, password, passcode, tabId = getCurrentTabId(),
  } = payload;

  const ownAddress = selectWalletAddress(global);
  const transaction = selectWalletTransactions(global)?.find(({ id }) => id === transactionId)
    || Object.values(global.wallet?.loadedTransactions || {}).find(({ id }) => id === transactionId);
  if (!ownAddress || !transaction?.encryptedComment || !('address' in transaction.peer)) return;

  // The comment is salted with the sender's address, which is ours for an outgoing transfer
  const saltAddress = transaction.isIncoming ? transaction.peer.address : ownAddress;

  global = updateTabState(global, { walletCommentDecryption: { transactionId, status: 'pending' } }, tabId);
  setGlobal(global);

  let result: DecryptWalletCommentResult | undefined;

  try {
    const secret: LocalSecret = passcode ? await readLocalSecret(passcode, ownAddress) : {};

    result = 'error' in secret
      ? secret
      : await callApi('decryptWalletComment', {
        encryptedComment: transaction.encryptedComment,
        saltAddress,
        ownAddress,
        ownPublicKey: selectWalletPublicKey(global)!,
        words: secret.words,
        password,
      });
  } catch {
    result = undefined;
  }

  global = getGlobal();

  const decryption = selectTabState(global, tabId).walletCommentDecryption;
  const isCancelled = decryption?.transactionId !== transactionId || decryption.status !== 'pending';

  if (!result || 'error' in result) {
    if (isCancelled) return;

    const error: DecryptWalletCommentError = result ? result.error : 'DECRYPT_FAILED';
    global = updateTabState(global, { walletCommentDecryption: { transactionId, status: 'error', error } }, tabId);
    setGlobal(global);

    if (error !== 'PASSWORD_INVALID' && error !== 'PASSWORD_MISSING' && error !== 'PASSCODE_INVALID') {
      actions.showNotification({ message: { key: WALLET_ERROR_LANG_KEYS[error] }, tabId });
    }
    return;
  }

  // The decrypted text is kept even for a cancelled flow: it belongs to the transaction, not the screen
  global = updateWallet(global, {
    decryptedComments: { ...global.wallet?.decryptedComments, [transactionId]: result.comment },
  });

  if (!isCancelled) {
    global = updateTabState(global, { walletCommentDecryption: undefined }, tabId);
  }

  setGlobal(global);
});

addActionHandler('dropWalletVaultSecrets', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  // Dropped in the same locked step as the passcode
  actions.closeWalletModal({ tabId });
  actions.clearPasscode({ shouldDropWalletKeys: true });
});

// The history may list a staking operation under a transaction of its trace that the local row does not know, see
// `foldWalletStakingRows`. The trace loads along with the history page, so the page usually comes folded.
async function loadWalletStakingTraces(global: GlobalState, ownAddress: string) {
  const msgHashes = selectWalletTransactions(global)?.flatMap(({ msgHash, peer, traceHashes }) => (
    msgHash && peer.type === 'staking' && !traceHashes ? [msgHash] : []
  ));
  if (!msgHashes?.length) return;

  await Promise.all(msgHashes.map(async (msgHash) => {
    const traceHashes = await callApi('fetchWalletTraceHashes', { msgHash });
    if (!traceHashes) return;

    global = getGlobal();
    if (selectWalletAddress(global) !== ownAddress) return;

    global = addWalletStakingTrace(global, msgHash, traceHashes);
    setGlobal(global);
  }));
}

// Local records stay on top until the server lists them or they expire
function mergeLocalTransactions(
  current: ApiWalletTransaction[] | undefined, confirmed: ApiWalletTransaction[],
): ApiWalletTransaction[] {
  const now = getServerTime();
  const confirmedIds = new Set(confirmed.map(({ id }) => id));

  // A queued transfer expires as well, as its answer is lost if the tab running the worker closes. An answer that
  // comes later brings the row back.
  const stillLocal = (current || []).filter((item) => (
    getIsLocalTransaction(item) && !confirmedIds.has(item.id)
    && getLocalTransactionTime(item) > now - WALLET_PENDING_TTL_SECONDS
  ));

  return stillLocal.concat(confirmed);
}

// A transfer without an answer can still be executed. This is also true when the worker stops after it gives the
// transfer to the server. The row stays pending, and a dialog warns the user not to send the transfer again, as in the
// iOS app.
function keepUnansweredWalletTransfer<T extends GlobalState>(global: T, actions: RequiredGlobalActions, {
  localId, record, bodyHashes, broadcast, tabId,
}: {
  localId: string;
  // The queued row, unless the wallet was swapped meanwhile
  record?: ApiWalletTransaction;
  bodyHashes?: string[];
  broadcast?: WalletBroadcast;
  tabId: number;
}) {
  // As in the Android app, a transfer that the history lists meanwhile has nothing left to wait for
  if (selectWalletListedTransfer(global, localId)) return;

  if (record) {
    global = replacePendingWalletTransaction(global, localId, {
      ...record,
      bodyHashes,
      seqno: broadcast?.seqno,
      validUntil: broadcast?.validUntil,
    });
    setGlobal(global);
  }

  actions.showDialog({ data: { type: 'localized', text: { key: 'WalletSendPending' } }, tabId });

  // Nothing else checks the blockchain for a transfer that was never sent. So the history checks it when it expires.
  if (broadcast?.validUntil !== undefined) {
    const delay = (getUnansweredTransferExpiry(broadcast.validUntil) - getServerTime() + 1) * MS_IN_SECOND;
    window.setTimeout(() => actions.loadWalletTransactions({ shouldRefresh: true }), delay);
  }
}

// A queued transfer is no longer in the form. So its row and a dialog that waits for the user show the failure, as in
// the iOS app.
function showQueuedWalletTransferFailure<T extends GlobalState>(global: T, actions: RequiredGlobalActions, {
  localId, record, titleKey, textKey, tabId,
}: {
  localId: string;
  // A refused transfer was never sent, so its row takes back the queued record, without the data used to find it on
  // the blockchain
  record?: ApiWalletTransaction;
  titleKey: RegularLangKey;
  textKey: RegularLangKey;
  tabId: number;
}) {
  if (record) global = replacePendingWalletTransaction(global, localId, record);
  global = markWalletTransactionFailed(global, localId);
  setGlobal(global);

  actions.showDialog({ data: { type: 'localized', title: { key: titleKey }, text: { key: textKey } }, tabId });
}

// The server took the transfer, which is found by its message hash until the history lists it
function buildSentWalletRecord(
  record: ApiWalletTransaction, { msgHash, seqno, validUntil }: ApiWalletSentTransfer, balanceDeduction?: bigint,
): ApiWalletTransaction {
  return {
    ...record,
    id: msgHash,
    msgHash,
    seqno,
    validUntil,
    timestamp: getServerTime(),
    balanceDeduction,
  };
}

// For a transfer without an answer, the time starts when the app can tell if the transfer was sent. So the row is not
// removed before it is shown as failed.
function getLocalTransactionTime({ timestamp, bodyHashes, validUntil }: ApiWalletTransaction) {
  return bodyHashes && validUntil !== undefined ? getUnansweredTransferExpiry(validUntil) : timestamp;
}

// After this time, a transfer without an answer cannot be executed if its seqno is still the same
function getUnansweredTransferExpiry(validUntil: number) {
  return validUntil + UNANSWERED_TRANSFER_EXPIRY_MARGIN;
}

// The same rule as in the iOS app: when the seqno is higher, this transfer or another one used it
async function checkIsUnansweredTransferExpired(ownAddress: string, { seqno, validUntil }: ApiWalletTransaction) {
  if (seqno === undefined || validUntil === undefined || getServerTime() <= getUnansweredTransferExpiry(validUntil)) {
    return false;
  }

  const state = await callApi('fetchToncenterWalletState', ownAddress);

  return Boolean(state && state.seqno <= seqno);
}

// A queued transfer has only its local id, and one the server took has its message hash
function getIsLocalTransaction({ id, msgHash, localId }: ApiWalletTransaction) {
  return Boolean(msgHash) || id === localId;
}

async function fetchSentTransaction(msgHash: string): Promise<ApiWalletTransaction | undefined> {
  for (let attempt = 0; attempt < SENT_LOOKUP_ATTEMPTS; attempt++) {
    const transaction = await lookupSentTransaction(msgHash);

    if (transaction) {
      return transaction;
    }

    await pause(Math.min(SENT_LOOKUP_MIN_DELAY_MS * 2 ** attempt, SENT_LOOKUP_MAX_DELAY_MS));
  }

  return undefined;
}

async function lookupSentTransaction(msgHash: string): Promise<ApiWalletTransaction | undefined> {
  const result = await callApi('fetchWalletTransactionsByMsgHash', { msgHashes: [msgHash] });
  if (!result) return undefined;

  let global = getGlobal();
  global = addUsers(global, buildCollectionByKey(result.users, 'id'));
  setGlobal(global);

  return result.transactions[0];
}

type GiftWalletSaleTransfer = NonNullable<NonNullable<TabState['giftWalletOperationModal']>['saleTransfer']>;

type LocalSecret = { words?: string[] } | { error: ExportSecretPhraseError };

// From this point a transfer can be sent without an answer
type WalletBroadcast = Pick<ApiWalletTransaction, 'bodyHashes' | 'seqno' | 'validUntil'>;

// The passcode confirms every signature, but the phrase on the device signs only when its check accepted it. A copy
// left by a rotation on another device, or by one that never landed, would be refused, so the backup signs then.
export async function readSigningSecret(
  global: GlobalState, passcode: string, ownAddress: string,
): Promise<LocalSecret> {
  if (global.wallet?.hasLocalSecret !== true) {
    const passcodeError = await verifyPasscodeWithLimit(passcode);

    return passcodeError ? { error: passcodeError } : {};
  }

  const secret = await readLocalSecret(passcode, ownAddress);

  // The phrase can be gone from the device since its check, and the phrase from the backup signs then
  return 'error' in secret && secret.error === 'NO_LOCAL_SECRET' ? {} : secret;
}

// Decrypted here, where the passcode key lives, and handed to the worker for one operation
async function readLocalSecret(
  passcode: string, address: string,
): Promise<{ words: string[] } | { error: ExportSecretPhraseError }> {
  const passcodeError = await verifyPasscodeWithLimit(passcode);

  if (passcodeError) {
    return { error: passcodeError };
  }

  const secret = await readWalletVaultSecret(ACCOUNT_SLOT, address);

  return secret ? { words: decodeWords(secret) } : { error: 'NO_LOCAL_SECRET' };
}

async function replaceWalletWithSecrets({
  ownAddress, words, savedAddress, shouldSaveCurrent, password, passcode,
}: {
  ownAddress: string;
  words?: string[];
  savedAddress?: string;
  shouldSaveCurrent?: boolean;
  password?: string;
  passcode?: string;
}): Promise<ReplaceWalletResult & { isPhraseLost?: boolean }> {
  // Checked before anything else changes
  if (passcode !== undefined) {
    const passcodeError = await verifyPasscodeWithLimit(passcode);

    if (passcodeError) {
      return { error: passcodeError };
    }
  }

  let importedWords = words;

  if (savedAddress) {
    const secret = await readWalletVaultSecret(ACCOUNT_SLOT, savedAddress);

    if (!secret) {
      return { error: 'NO_LOCAL_SECRET' };
    }

    importedWords = decodeWords(secret);
  }

  if (shouldSaveCurrent) {
    const error = await saveCurrentWallet(ownAddress, password);

    if (error) {
      return { error };
    }
  }

  // Closing the sessions needs the old wallet's phrase, which the server no longer holds after the swap,
  // so a list that could not be read stops the swap
  const sessionsToClose = await fetchTonConnectSessionsToClose();
  if (!sessionsToClose) return { error: 'REPLACE_FAILED' };

  const oldWallet = sessionsToClose.length ? await readCurrentWalletCredentials(ownAddress, password) : undefined;

  let global = getGlobal();
  global = updateWallet(global, { isReplacing: true });
  setGlobal(global);

  let result: ReplaceWalletResult | undefined;

  try {
    result = await callApi('replaceWallet', { words: importedWords, password });
  } finally {
    global = getGlobal();
    global = updateWallet(global, { isReplacing: undefined });
    setGlobal(global);
  }

  if (!result || 'error' in result) {
    return result || { error: 'REPLACE_FAILED' };
  }

  if (oldWallet) {
    for (const session of sessionsToClose) {
      await callApi('disconnectTonConnectSession', { session, ...oldWallet });
    }
  }

  // The swap is done on the server; the housekeeping below must not turn it into a failure
  const newAddress = result.state.state?.address;
  let isPhraseLost = false;

  try {
    if (words && newAddress) {
      await encryptWordsIntoVault(words, newAddress);
    }
  } catch (err: unknown) {
    isPhraseLost = true;

    if (DEBUG) {
      // eslint-disable-next-line no-console
      console.error('[wallet] The new phrase could not be kept', err);
    }
  }

  try {
    if (!shouldSaveCurrent && newAddress !== ownAddress) {
      await removeWalletVaultSecret(ACCOUNT_SLOT, ownAddress);
    }
  } catch (err: unknown) {
    if (DEBUG) {
      // eslint-disable-next-line no-console
      console.error('[wallet] The old phrase could not be cleared', err);
    }
  }

  return { ...result, isPhraseLost };
}

// The session keys derive from the old phrase; a phrase kept only on the device stays connected
async function fetchTonConnectSessionsToClose() {
  const global = getGlobal();
  const result = await callApi('fetchTonConnectSessions', { currentUserId: global.currentUserId! });
  if (!result || 'error' in result) return undefined;

  return result.sessions.filter((session) => !session.isClosed && !session.isPending);
}

async function readCurrentWalletCredentials(ownAddress: string, password: string | undefined) {
  const global = getGlobal();
  const ownPublicKey = selectWalletPublicKey(global);
  if (!ownPublicKey) return undefined;

  const secret = await checkLocalSecret(ownAddress, ownPublicKey)
    ? await readWalletVaultSecret(ACCOUNT_SLOT, ownAddress) : undefined;
  const exported = secret
    ? { words: decodeWords(secret) }
    : await callApi('exportWalletSecretPhrase', { ownAddress, ownPublicKey, password });
  if (!exported || 'error' in exported) return undefined;

  return {
    ownAddress, ownPublicKey, words: exported.words, password,
  };
}

// A stored phrase that no longer signs would leave the saved wallet unopenable, so the exported one replaces it
async function saveCurrentWallet(
  ownAddress: string, password: string | undefined,
): Promise<ReplaceWalletError | undefined> {
  const global = getGlobal();
  const ownPublicKey = selectWalletPublicKey(global);

  if (await checkLocalSecret(ownAddress, ownPublicKey)) {
    return undefined;
  }

  const exported = await callApi('exportWalletSecretPhrase', { ownAddress, ownPublicKey, password });

  if (!exported || 'error' in exported) {
    return exported ? exported.error : 'EXPORT_FAILED';
  }

  await encryptWordsIntoVault(exported.words, ownAddress);

  return undefined;
}

// The new phrase is stored before the request goes out: once it lands, nothing else signs
async function rotateWalletKey(
  ownAddress: string, words: string[], newWords: string[], hadLocalSecret: boolean,
): Promise<RotateWalletKeyResult | undefined> {
  // A TON-native wallet has no anchor half, so a new phrase would land on another address
  if (!await callApi('validateWalletPhrase', { words: newWords, ownAddress })) {
    return { error: 'UNSUPPORTED_WALLET' };
  }

  await encryptWordsIntoVault(newWords, ownAddress);

  const global = getGlobal();
  const inFlight = selectWalletTransferInFlight(global);
  const result = await callApi('rotateWalletKey', {
    ownAddress, words, newWords, pendingSeqno: inFlight?.seqno, pendingValidUntil: inFlight?.validUntil,
  });

  // The old phrase is restored only when the server clearly refused the rotation. `undefined` means there was no
  // answer (for example, the API restarted after a lock or a reconnect), and the rotation may still go through. If the
  // new phrase were deleted then, nothing could sign for the wallet anymore.
  if (result && 'error' in result && !result.isSent) {
    if (hadLocalSecret) {
      await encryptWordsIntoVault(words, ownAddress);
    } else {
      await removeWalletVaultSecret(ACCOUNT_SLOT, ownAddress);
    }
  }

  return result;
}

function encryptWordsIntoVault(words: string[], address: string) {
  savedWalletKeyChecks.delete(address);

  return writeWalletVaultSecret(ACCOUNT_SLOT, new TextEncoder().encode(words.join(' ')).buffer, address);
}

function decodeWords(secret: ArrayBuffer) {
  return new TextDecoder().decode(secret).split(' ');
}
