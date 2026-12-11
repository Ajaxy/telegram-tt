import type {
  ApiStarGiftUnique, ApiTonConnectError, ApiWalletCardSticker, ApiWalletCollectible, ApiWalletGaslessInfo,
  ApiWalletGiftSale, ApiWalletTransaction, ApiWalletTransactionPeer,
  DecryptWalletCommentError, ReplaceWalletError, SendTonTransferError, WalletBackupError, WalletStakingError,
} from '../../api/types';
import type { RegularLangKey } from '../../types/language';
import type { RegularLangFnParameters } from '../../util/localization';
import type { GiftWalletOperation, TabState } from '../types';

import { TON_CURRENCY_CODE } from '../../config';
import { toNonBounceableAddress } from '../../lib/ton/address';
import { WALLET_CARD_STICKERS_LIMIT } from '../../limits';

export type WalletCardLayout = {
  stickers?: ApiWalletCardSticker[];
  backgroundAddress?: string;
};

type WalletLocalFields = Pick<ApiWalletTransaction, 'localId' | 'balanceDeduction' | 'traceHashes'>;

// How long a sent transfer counts as on its way: its local row stays, and the balance it lowered stays lowered while the
// server is behind
export const WALLET_PENDING_TTL_SECONDS = 300;
// As in the iOS app, positions closer than this are the same, so an edit back to the saved card is not saved again
const CARD_LAYOUT_TOLERANCE = 1e-6;
const CARD_COORDINATE_KEYS = ['x', 'y', 'width', 'height', 'rotation', 'radius'] as const;

export const WALLET_STICKER_LIMIT_MESSAGE = {
  key: 'WalletStickerLimitError',
  variables: { count: WALLET_CARD_STICKERS_LIMIT },
  options: { pluralValue: WALLET_CARD_STICKERS_LIMIT },
} satisfies RegularLangFnParameters;

export type WalletFlowError = SendTonTransferError | WalletBackupError | DecryptWalletCommentError | ReplaceWalletError
  | ApiTonConnectError | WalletStakingError;

// The amount is left out: the fee hardly depends on it, so one estimate serves every amount, as in the mobile apps
export function buildWalletTransferFeeKey({
  toAddress, comment, shouldEncryptComment, collectibleAddress,
}: {
  toAddress: string;
  comment?: string;
  shouldEncryptComment?: boolean;
  collectibleAddress?: string;
}) {
  return [toAddress, comment ?? '', Boolean(shouldEncryptComment), collectibleAddress ?? ''].join(':');
}

export function getIsWalletTransferSubmitted(flow?: TabState['walletTransfer' | 'walletStaking']) {
  return flow?.status === 'pending' || flow?.status === 'queued';
}

export function getPendingWalletTransfer(transactions: ApiWalletTransaction[] | undefined, localMessageId: number) {
  return transactions?.find((item) => item.isPending && item.localMessageId === localMessageId);
}

// A confirmed transfer takes over the `localId` of its pending row, while a row that expires or goes with the wallet
// leaves nothing behind
export function getIsWalletTransferConfirmed(transactions: ApiWalletTransaction[] | undefined, localId: string) {
  return Boolean(transactions?.some((item) => item.localId === localId && !item.isPending && !item.isFailed));
}

// The collectibles whose transfers were pending in `previous` and are confirmed in `current`. A transfer to the own
// wallet keeps its collectible.
export function getSentCollectibleAddresses(
  previous: ApiWalletTransaction[] | undefined, current: ApiWalletTransaction[] | undefined, ownAddress: string,
) {
  const ownKey = toNonBounceableAddress(ownAddress);

  return (previous || [])
    .filter(({
      isPending, localId, collectible, peer,
    }) => (
      isPending && collectible && localId && getIsWalletTransferConfirmed(current, localId)
      && !('address' in peer && toNonBounceableAddress(peer.address) === ownKey)
    ))
    .map(({ collectible }) => collectible!.address);
}

export function getAreWalletCardLayoutsEqual(first?: WalletCardLayout, second?: WalletCardLayout) {
  if (first?.backgroundAddress !== second?.backgroundAddress) return false;

  const firstStickers = first?.stickers || [];
  const secondStickers = second?.stickers || [];
  if (firstStickers.length !== secondStickers.length) return false;

  return firstStickers.every(({ address, coordinates }, i) => {
    const other = secondStickers[i];

    return address === other.address && CARD_COORDINATE_KEYS.every((key) => (
      Math.abs((coordinates[key] ?? 0) - (other.coordinates[key] ?? 0)) < CARD_LAYOUT_TOLERANCE
    ));
  });
}

// Hides items whose transfer is still pending, so the user cannot send them again. The toncenter list of owners is
// updated with a delay, so a second transfer would pass the ownership check and lose its fees. When the transfer fails
// or its row expires, the item shows again.
export function filterUnsentCollectibles(
  collectibles: ApiWalletCollectible[] | undefined, transactions: ApiWalletTransaction[] | undefined,
) {
  const sendingAddresses = new Set(transactions?.filter(({ isPending }) => isPending)
    .map(({ collectible }) => collectible?.address));

  return collectibles?.filter(({ address }) => !sendingAddresses.has(address));
}

// The server lists a transfer to a user under the user's address, so the user it was sent to is kept, as the Android
// app does
export function keepRecipientUser(
  peer: ApiWalletTransactionPeer, knownPeer?: ApiWalletTransactionPeer,
): ApiWalletTransactionPeer {
  if (knownPeer?.type !== 'user' || peer.type !== 'address') return peer;
  if (toNonBounceableAddress(knownPeer.address) !== toNonBounceableAddress(peer.address)) return peer;

  return { ...knownPeer, domain: peer.domain ?? knownPeer.domain };
}

// What this device knows about a transfer it sent, which the server does not list. A row that takes the place of
// another keeps it, the value from `preferred` first.
export function mergeWalletLocalFields(
  preferred?: WalletLocalFields, fallback?: WalletLocalFields,
): WalletLocalFields {
  return {
    localId: preferred?.localId ?? fallback?.localId,
    balanceDeduction: preferred?.balanceDeduction ?? fallback?.balanceDeduction,
    traceHashes: preferred?.traceHashes ?? fallback?.traceHashes,
  };
}

export function getWalletPeerId(peer: ApiWalletTransactionPeer) {
  if (peer.type === 'user') return peer.userId;
  if (peer.type === 'channel') return peer.channelId;

  return undefined;
}

// The provider arrives in lower case
export function formatWalletProviderName(providerName: string) {
  return providerName.charAt(0).toUpperCase() + providerName.slice(1);
}

export function getWalletGiftMoveKey({ peer, isIncoming }: ApiWalletTransaction): RegularLangKey | undefined {
  if (peer.type !== 'telegramGift' || !peer.isOwnProfile) return undefined;

  return isIncoming ? 'WalletTransactionMovedFromProfile' : 'WalletTransactionMovedToProfile';
}

export function getIsWalletGiftDepositConfirmed({ peer, isIncoming, isPending, isFailed }: ApiWalletTransaction) {
  return !isIncoming && !isPending && !isFailed && peer.type === 'telegramGift' && Boolean(peer.isOwnProfile);
}

// A lot of the on-chain market, as the Android app tells it apart from a sale inside Telegram
export function getIsGiftOfferOperation(operation?: GiftWalletOperation) {
  return operation === 'offer' || operation === 'acceptOffer' || operation === 'cancelOffer';
}

export function getIsOnchainGiftLot(gift: ApiStarGiftUnique) {
  return Boolean(gift.resellPrice?.length && (gift.isOnchainSale || gift.isFixedSale));
}

// The server already shows the gift on sale at the new price, or not on sale when `price` is not set
export function getIsGiftSaleSettled(gift: ApiStarGiftUnique, price?: bigint) {
  if (!getIsOnchainGiftLot(gift)) return price === undefined;

  return gift.resellPrice!.some((item) => item.currency === TON_CURRENCY_CODE && item.amount === price);
}

// As in the Android app, the relayer pays for a sale while the free daily limit lasts, if it did not refuse this sale
// before
export function getIsWalletGiftSaleGasless(
  gaslessInfo: ApiWalletGaslessInfo | undefined, sale: ApiWalletGiftSale, isRefused?: boolean,
) {
  return Boolean(!isRefused && gaslessInfo?.isAvailable && gaslessInfo.left > 0
    && gaslessInfo.relayerAddress && (sale.gaslessMessages || sale.isGaslessAvailable));
}

export const WALLET_ERROR_LANG_KEYS: Record<WalletFlowError, RegularLangKey> = {
  PASSWORD_INVALID: 'ErrorIncorrectPassword',
  PASSCODE_INVALID: 'WalletPasscodeInvalid',
  PASSCODE_LOCKED: 'PasscodeTooManyAttempts',
  PASSWORD_MISSING: 'ErrorPasswordMissing',
  SESSION_TOO_FRESH: 'WalletSessionTooFreshError',
  BACKUP_DISABLED: 'WalletBackupDisabledError',
  BACKUP_PARTS_MISSING: 'WalletBackupPartsMissingError',
  WRONG_PHRASE: 'WalletWrongPhraseError',
  BACKUP_FAILED: 'WalletBackupFailedError',
  PHRASE_OUTDATED: 'WalletPhraseOutdatedError',
  ROTATION_PENDING: 'WalletRotationPendingError',
  EXPORT_FAILED: 'WalletExportError',
  NO_LOCAL_SECRET: 'WalletNoLocalSecretError',
  INVALID_ADDRESS: 'WalletSendInvalidAddress',
  INACTIVE_ADDRESS: 'WalletSendInactiveAddress',
  INSUFFICIENT_FUNDS: 'WalletSendInsufficientFunds',
  UNSUPPORTED_WALLET: 'WalletUnsupportedWallet',
  SEND_FAILED: 'WalletSendError',
  GIFT_PRICE_CHANGED: 'GiftOnchainErrorPriceChanged',
  SEND_UNCERTAIN: 'WalletSendPending',
  WALLET_CHANGED: 'WalletSendWalletChanged',
  NFT_NOT_OWNED: 'WalletCollectibleNotOwned',
  NFT_ON_SALE: 'WalletCollectibleOnSale',
  NFT_NOT_INITIALIZED: 'WalletCollectibleNotReady',
  NFT_UNAVAILABLE: 'WalletCollectibleUnavailable',
  KEY_MISMATCH: 'WalletKeyMismatchError',
  TRANSFER_PENDING: 'WalletSendPendingError',
  GASLESS_UNAVAILABLE: 'WalletSendGaslessUnavailable',
  COMMENT_ENCRYPTION_UNAVAILABLE: 'WalletCommentEncryptionUnavailable',
  DECRYPT_FAILED: 'WalletDecryptError',
  PROOF_INVALID: 'WalletProofInvalidError',
  REPLACE_FAILED: 'WalletReplaceError',
  KEEP_FAILED: 'WalletPhraseKeepError',
  TONCONNECT_FAILED: 'WalletConnectError',
  TONCONNECT_BUSY: 'WalletConnectBusyError',
  DAPP_CLIENT_ID_INVALID: 'WalletConnectInvalid',
  MANIFEST_URL_INVALID: 'WalletConnectManifestInvalid',
  MANIFEST_TIMEOUT: 'WalletConnectManifestError',
  SESSION_NOT_FOUND: 'WalletConnectSessionClosed',
  SESSION_CLOSED: 'WalletConnectSessionClosed',
  SESSION_CHANGED: 'WalletConnectSessionChanged',
  SESSION_NOT_ACTIVE: 'WalletConnectSessionClosed',
  REQUEST_NOT_FOUND: 'WalletConnectRequestMissing',
  REQUEST_EXPIRED: 'WalletConnectExpired',
  REQUEST_ALREADY_CLAIMED: 'WalletConnectHandled',
  BAD_REQUEST_ID: 'WalletConnectStale',
  LOOKUP_INVALID: 'WalletConnectInvalid',
  TONCONNECT_CLIENT_ID_INVALID: 'WalletConnectInvalid',
  TONCONNECT_CLIENT_ID_OCCUPIED: 'WalletConnectInvalid',
  CHALLENGE_INVALID: 'WalletConnectInvalid',
  BODY_INVALID: 'WalletConnectInvalid',
  WALLET_UNAVAILABLE: 'WalletConnectUnavailable',
  INVALID_REQUEST: 'WalletConnectInvalid',
  WALLET_CREATING: 'ErrorWalletCreating',
  STAKE_AMOUNT_TOO_SMALL: 'WalletStakeAmountTooSmall',
  UNSTAKE_AMOUNT_TOO_SMALL: 'WalletUnstakeAmountTooSmall',
  STAKING_DEPOSITS_CLOSED: 'WalletStakingDepositsClosed',
  STAKING_POOL_HALTED: 'WalletStakingHalted',
  STAKING_POOL_UNREACHABLE: 'WalletStakingUnreachable',
  STAKING_NOTHING: 'WalletStakingNothing',
  STAKING_DISABLED: 'WalletStakingDisabled',
};
