import { Api as GramJs } from '../../../lib/gramjs';
import { RPCError } from '../../../lib/gramjs/errors';
import { generateRandomBigInt } from '../../../lib/gramjs/Helpers';

import type { TonAddress } from '../../../lib/ton/address';
import type { WalletSeeds } from '../../../lib/ton/bip39';
import type { Cell } from '../../../lib/ton/cell';
import type { RegularLangFnParameters } from '../../../util/localization';
import type {
  ApiChat,
  ApiFormattedText,
  ApiMessage,
  ApiPeer,
  ApiTonConnectAsset,
  ApiTonConnectEmulatedAction,
  ApiTonConnectEmulatedActionType,
  ApiTonConnectEmulation,
  ApiTonConnectTransaction,
  ApiUser,
  ApiWalletCardSticker,
  ApiWalletGiftDeposit,
  ApiWalletGiftOfferRequest,
  ApiWalletGiftSale,
  ApiWalletPreparedMessage,
  ApiWalletStakingInfo,
  ApiWalletStakingOperation,
  ApiWalletStakingProgress,
  ApiWalletStateResult,
  ApiWalletTransferFee,
  ApiWalletTransferProgress,
  ApiWalletUserAddress,
  DecryptWalletCommentResult,
  ExportSecretPhraseError,
  ExportSecretPhraseResult,
  ReplaceWalletResult,
  RotateWalletKeyResult,
  SendTonTransferError,
  SendTonTransferResult,
  SendWalletStakingResult,
  SetWalletCardStickersError,
  SetWalletCardStickersResult,
  WalletBackupError,
  WalletBackupResult,
  WalletStakingError,
} from '../../types';
import type { ApiMessageActionGramTransfer } from '../../types/messageActions';

import {
  DEBUG, GIFT_DEPOSIT_MAX_NANOS, GRAM_TRANSFER_FEE_RESERVE, NFT_TRANSFER_ATTACHED_NANOS, NFT_TRANSFER_FORWARD_NANOS,
  STAKING_DEPOSIT_RESERVE_NANOS, STAKING_UNSTAKE_ATTACHED_MAX_NANOS,
} from '../../../config';
import { unwatchAddressActivity, watchAddressActivity } from '../../../lib/ton/activityStream';
import {
  formatAddress, parseAddress, toBounceableAddress, toNonBounceableAddress, toRawAddress,
} from '../../../lib/ton/address';
import {
  COMPOSITE_WORD_COUNT, deriveBip39MnemonicSeeds, deriveImportedWalletSeeds, deriveTonMnemonicSeeds,
  deriveWholeBip39MnemonicSeeds, isBip39Mnemonic,
} from '../../../lib/ton/bip39';
import { parseBoc } from '../../../lib/ton/boc';
import { MAX_COINS } from '../../../lib/ton/cell';
import { decryptE2eBlob, encryptE2eBlob, generateE2eSeed } from '../../../lib/ton/e2e';
import { getEd25519PublicKey } from '../../../lib/ton/ed25519';
import {
  decryptMessageComment, encryptMessageComment, getEncryptedCommentLength,
} from '../../../lib/ton/encryption';
import { signOwnershipProof } from '../../../lib/ton/proof';
import { IMPORT_PROOF_DOMAIN } from '../../../lib/ton/tonConnect';
import {
  buildNftTransferPayload,
  buildSignedBatchTransfer,
  buildSignedGaslessTransfer,
  buildSignedInternalBatchTransfer,
  buildSignedKeyRotation,
  buildSignedTransfer,
  buildStateInit,
  buildUnsignedBatchTransferBodyBoc,
  buildUnsignedKeyRotationBodyBoc,
  buildUnsignedTransferBodyBoc,
  buildWalletInitBocs,
  deriveWalletAddress,
  encryptPreviousSigningSeed,
  parseJettonBurnPayload,
  parseNftTransferPayload,
  TRANSFER_TTL_SECONDS,
} from '../../../lib/ton/wallet';
import { WALLET_IDB_STORE } from '../../../util/browser/idb';
import {
  bufferFromBase64, bufferFromHex, buffersEqual, bufferToBase64, bufferToHex,
} from '../../../util/encoding/buffer';
import { getReadableErrorKey } from '../../../util/getReadableErrorText';
import { split } from '../../../util/iteratees';
import { getBigIntMax, getBigIntMin } from '../../../util/numbers';
import { pause } from '../../../util/schedulers';
import { getServerTime } from '../../../util/serverTime';
import { getIsTransferBounceable, parseTonTransferAddress } from '../../../util/tonAddress';
import { getWalletGiftSaleCost } from '../../../util/walletTransferCost';
import { buildLocalMessage } from '../apiBuilders/messages';
import { buildApiPeerId } from '../apiBuilders/peers';
import { buildApiUser } from '../apiBuilders/users';
import {
  buildApiOnrampSession,
  buildApiWalletCard,
  buildApiWalletCollectible,
  buildApiWalletGiftOfferTx,
  buildApiWalletGiftSale,
  buildApiWalletSentTransfer,
  buildApiWalletStakingInfo,
  buildApiWalletStateResult,
  buildApiWalletTransaction,
} from '../apiBuilders/wallet';
import {
  buildInputPeer, buildInputTextWithEntities, buildInputUser, buildInputUserFromLocalDb, buildInputWalletCardSticker,
} from '../gramjsBuilders';
import { deserializeBytes, serializeBytes, wrapError } from '../helpers/misc';
import { sendApiUpdate } from '../updates/apiUpdateEmitter';
import { getClient, invokeRequest } from './client';
import { handleLocalMessageUpdate } from './messages';
import { getPassword } from './twoFaSettings';

type ToncenterError = { error?: string };
type AccountStatesResponse = ToncenterError & {
  accounts?: { address?: string; status?: string; balance?: string; code_hash?: string }[];
};
type RunGetMethodResponse = ToncenterError & {
  exit_code?: number;
  stack?: { type?: string; value?: string }[];
};
type TokenMetadata = Record<string, {
  token_info?: { name?: string; symbol?: string; extra?: { decimals?: string | number }; valid?: boolean }[];
}>;
type JettonWalletsResponse = ToncenterError & {
  jetton_wallets?: { address: string; owner: string; jetton: string }[];
  metadata?: TokenMetadata;
};
type JettonContent = { name?: string; symbol?: string; decimals?: string | number };
type JettonMastersResponse = ToncenterError & {
  jetton_masters?: { address: string; jetton_content?: JettonContent }[];
  metadata?: TokenMetadata;
};
// An item under a sale or auction contract names that contract as its owner
type NftItemsResponse = ToncenterError & {
  metadata?: TokenMetadata;
  nft_items?: {
    collection_address?: string;
    address: string;
    init?: boolean;
    owner_address?: string;
    on_sale?: boolean;
    sale_contract_address?: string;
    auction_contract_address?: string;
  }[];
};

// `encrypted_old_private_key` is absent when the rotating client did not publish the previous key
type WalletKeyChangesResponse = ToncenterError & {
  actions?: {
    details?: {
      new_public_key?: string;
      encrypted_old_private_key?: string;
    };
  }[];
};

type DnsRecordsResponse = ToncenterError & {
  records?: { domain?: string; dns_wallet?: string }[];
};

type TransactionsResponse = ToncenterError & {
  transactions?: { in_msg?: { hash?: string; message_content?: { hash?: string } } }[];
};

// `transactions_order` lists the hashes of all transactions in the trace
type TracesResponse = ToncenterError & {
  traces?: { is_incomplete?: boolean; trace_info?: { trace_state?: string }; transactions_order?: string[] }[];
};

type WalletKeys = { seed: Uint8Array; publicKey: Uint8Array };

type WalletKeyChange = {
  newPublicKey: Uint8Array;
  encryptedOldSeed?: Uint8Array;
};

type EmulateTraceResponse = ToncenterError & {
  metadata?: TokenMetadata;
  trace?: { tx_hash?: string };
  transactions?: Record<string, {
    out_msgs?: { destination?: string; value?: string }[];
    description?: {
      aborted?: boolean;
      compute_ph?: { success?: boolean; exit_code?: number };
      action?: { success?: boolean; result_code?: number; msgs_created?: number };
    };
  }>;
  actions?: { type?: string; success?: boolean; details?: Record<string, unknown> }[];
  is_incomplete?: boolean;
};

type TonApiRequestParams = {
  endpoint: string;
  query?: string;
  payload?: string;
  isPost?: boolean;
};

type EstimateFeeResponse = ToncenterError & {
  source_fees?: {
    in_fwd_fee?: number;
    storage_fee?: number;
    gas_fee?: number;
    fwd_fee?: number;
  };
};

// The server id of the @walt bot, also @wallet, which sells Grams for cash and other crypto
const ONRAMP_PROVIDER = 'wallet';
const ONRAMP_CRYPTO_CURRENCY = 'gram';
// Representation hash of the `WalletTg` trampoline code cell, as toncenter reports it
const WALLET_TG_CODE_HASH = 'kUmuUcHkaJcQzr94MCl7Fqz7rbNjqSClN4k+f/7sp2g=';
// TL constructor id of `mnemonic.decryptedKeyPart`
const DECRYPTED_KEY_PART_ID = 0x8b90dd08;
const TL_ID_LENGTH = 4;
const TL_LONG_STRING_MARKER = 0xfe;
const BACKUP_HOLDER_COUNT = 3;
const PUBLIC_KEY_LENGTH = 32;
// Nanotons: below this balance the chain bounces the rotation for the fee
const KEY_ROTATION_MIN_BALANCE = 10_000_000n;
const KEY_ROTATION_POLL_INTERVAL = 3000;
const PENDING_TRANSFER_POLL_INTERVAL = 1000;
const MAX_FAILED_PENDING_POLLS = 3;
// A transfer without an answer is searched for only while its row is in the history. This is a few minutes, so the
// latest transactions are enough.
const UNANSWERED_TRANSFER_LOOKUP_LIMIT = 20;
// A transfer waits behind the previous one no longer than a transfer of ours lives, even when a TON Connect request
// keeps its message valid for minutes: the wallet lock and the queued row should not hang that long
const MAX_PENDING_TRANSFER_WAIT = TRANSFER_TTL_SECONDS * 1000;
// Seconds past the request's expiry before it counts as never executed: the indexer and the local clock can lag
// behind the chain, as the iOS app assumes too
const KEY_ROTATION_EXPIRY_MARGIN = 120;
// As in Telegram Desktop. A request to the webfile DC can hang on a connection gone stale while the main DC answers, and
// GramJS sets no deadline of its own, so the request counts as unanswered after this long.
const TON_API_REQUEST_TIMEOUT = 30000;
const KEY_CHANGES_PAGE_SIZE = 100;
const SERVER_ERROR_CODE = 500;
const MAX_KEY_CHANGES_PAGES = 10;
// Public keys and encrypted seeds in the key change history are 32 bytes (64 hex characters). A record of any other
// length is malformed and is skipped.
const KEY_HEX_PATTERN = /^[0-9a-f]{64}$/i;
const STAKING_RPC_ERRORS: Record<string, WalletStakingError> = {
  WALLET_STAKE_AMOUNT_TOO_SMALL: 'STAKE_AMOUNT_TOO_SMALL',
  WALLET_UNSTAKE_AMOUNT_TOO_SMALL: 'UNSTAKE_AMOUNT_TOO_SMALL',
  WALLET_STAKING_DEPOSITS_CLOSED: 'STAKING_DEPOSITS_CLOSED',
  WALLET_STAKING_POOL_HALTED: 'STAKING_POOL_HALTED',
  WALLET_STAKING_POOL_UNREACHABLE: 'STAKING_POOL_UNREACHABLE',
  WALLET_STAKING_NOTHING: 'STAKING_NOTHING',
  WALLET_STAKING_DISABLED: 'STAKING_DISABLED',
  WALLET_CREATING: 'WALLET_CREATING',
  WALLET_UNAVAILABLE: 'WALLET_UNAVAILABLE',
  WALLET_INSUFFICIENT_BALANCE: 'INSUFFICIENT_FUNDS',
};
// As in the Android app
const STAKING_INFO_RESET_ERRORS = new Set(['WALLET_STAKING_DISABLED', 'WALLET_CREATING', 'WALLET_UNAVAILABLE']);
const STAKING_UNREACHABLE_RETRY_DELAY = 1500;
// Derived from the phrase and the published history, so kept only while the worker lives
const previousSigningKeysCache = new Map<string, WalletKeys[]>();
// The last transfer broadcast per wallet, until its seqno moves on or it expires. Kept on disk as well:
// a transfer sent right before a reload is not in the history yet.
type SentTransfer = {
  seqno: number;
  validUntil: number;
  isKeyRotation?: boolean;
  isAccepted?: boolean;
  // True for a transfer until the server answers. True for a key rotation when its request gets no answer. In both
  // cases the message can still reach the blockchain, see `isTransferUnanswered`.
  isUnanswered?: boolean;
  replacedRotation?: SentTransfer;
};
const sentTransfers = new Map<string, SentTransfer>();
let sentTransfersRestored: Promise<void> | undefined;
const SEND_LOCK_PREFIX = 'wallet-send:';
const SENT_TRANSFER_KEY_PREFIX = 'sent:';
// A key rotation that is sent, while the backup is still on. After the rotation reaches the blockchain, only the new
// phrase on the device can sign. The server still keeps the old phrase as the backup.
type UnfinishedKeyRotation = {
  newPublicKey: Uint8Array;
  validUntil: number;
};
const KEY_ROTATION_KEY_PREFIX = 'rotation:';
// The width the server pads the phrase (words joined by single spaces) to before splitting it
const MNEMONIC_PADDED_LENGTH = 215;
const MNEMONIC_PADDING_BYTE = 0x20;

export async function fetchWalletState(): Promise<ApiWalletStateResult | undefined> {
  try {
    const result = await invokeRequest(new GramJs.wallet.GetState(), { shouldThrow: true });

    return result && buildApiWalletStateResult(result);
  } catch (err: unknown) {
    if (err instanceof RPCError && err.errorMessage === 'WALLET_UNAVAILABLE') {
      return { status: 'unavailable' };
    }

    return undefined;
  }
}

export async function fetchWalletTransactions({
  offset = '', limit,
}: {
  offset?: string;
  limit: number;
}) {
  const result = await invokeRequest(new GramJs.wallet.GetTransactions({
    inbound: true,
    outbound: true,
    offset,
    limit,
  }));

  if (!result) {
    return undefined;
  }

  return {
    transactions: result.transactions.map(buildApiWalletTransaction),
    nextOffset: result.nextOffset,
    users: result.users.map(buildApiUser).filter(Boolean),
  };
}

export async function fetchWalletTransactionsByIds({ ids }: { ids: string[] }) {
  const result = await invokeRequest(new GramJs.wallet.GetTransactionsByIDs({ id: ids }));

  if (!result) {
    return undefined;
  }

  return buildWalletTransactionList(result);
}

export async function fetchWalletTransactionsByMsgHash({ msgHashes }: { msgHashes: string[] }) {
  const result = await invokeRequest(new GramJs.wallet.GetTransactionsByMsgHash({ msgHash: msgHashes }));

  if (!result) {
    return undefined;
  }

  return buildWalletTransactionList(result);
}

// Returns the hash of the message that brought one of the bodies to the wallet. The server finds the transaction by
// this hash. The transaction hash does not work: the server history sometimes lists a transfer under an id that
// toncenter does not know.
export async function fetchWalletMsgHashByBody({ ownAddress, bodyHashes }: {
  ownAddress: string;
  bodyHashes: string[];
}) {
  const result = await invokeTonApiRequest<TransactionsResponse>({
    endpoint: '/api/v3/transactions',
    query: `account=${encodeURIComponent(ownAddress)}&limit=${UNANSWERED_TRANSFER_LOOKUP_LIMIT}&sort=desc`,
  });

  return result?.transactions?.find(({ in_msg }) => (
    in_msg?.message_content?.hash && bodyHashes.includes(in_msg.message_content.hash)
  ))?.in_msg?.hash;
}

// Returns the message hash with the hashes of all transactions in its trace, see `ApiWalletTransaction.traceHashes`. A
// trace that is still running can add transactions, so it gives nothing until it is complete.
export async function fetchWalletTraceHashes({ msgHash }: { msgHash: string }) {
  const result = await invokeTonApiRequest<TracesResponse>({
    endpoint: '/api/v3/traces',
    query: `msg_hash=${encodeURIComponent(msgHash)}&include_actions=false`,
  });

  const trace = result?.traces?.[0];
  if (!trace?.transactions_order || trace.is_incomplete || trace.trace_info?.trace_state !== 'complete') {
    return undefined;
  }

  return [msgHash, ...trace.transactions_order];
}

function buildWalletTransactionList(result: GramJs.wallet.Transactions) {
  return {
    transactions: result.transactions.map(buildApiWalletTransaction),
    users: result.users.map(buildApiUser).filter(Boolean),
  };
}

export async function fetchExistingWaltBalance() {
  const result = await invokeRequest(new GramJs.wallet.GetExistingWaltBalance());

  if (!result) {
    return undefined;
  }

  return { hasBalance: Boolean(result.hasBalance), url: result.url };
}

// An empty address means the user has no wallet. With `isForced` the server creates one, or answers
// `USER_UNAVAILABLE` for a user the rollout has not reached and shows its own popup about it.
export async function fetchWalletUserAddresses({ userIds = [], addresses = [], isForced }: {
  userIds?: string[];
  addresses?: string[];
  isForced?: boolean;
}) {
  const askedIds = userIds.filter((userId) => buildInputUserFromLocalDb(userId));
  let result: GramJs.wallet.UserAddresses | undefined;

  try {
    result = await invokeRequest(new GramJs.wallet.GetUserAddresses({
      id: askedIds.map(buildInputUserFromLocalDb).filter(Boolean),
      addresses,
      force: isForced || undefined,
    }), { shouldThrow: true });
  } catch (err: unknown) {
    if (err instanceof RPCError && err.errorMessage === 'WALLET_USER_UNAVAILABLE') {
      return { error: 'USER_UNAVAILABLE' as const };
    }

    return undefined;
  }

  if (!result) {
    return undefined;
  }

  const byUserId: Record<string, string> = Object.fromEntries(askedIds.map((userId) => [userId, '']));
  const byAddress: Record<string, ApiWalletUserAddress | false> = Object.fromEntries(
    addresses.map((address) => [toNonBounceableAddress(address), false]),
  );

  result.addresses.forEach(({ userId, address, publicKey }) => {
    if (!parseTonTransferAddress(address)) return;

    const normalizedAddress = toNonBounceableAddress(address);
    const id = userId !== undefined ? buildApiPeerId(userId, 'user') : undefined;
    if (id) byUserId[id] = normalizedAddress;

    byAddress[normalizedAddress] = {
      userId: id,
      address: normalizedAddress,
      publicKey: publicKey.length === PUBLIC_KEY_LENGTH ? serializeBytes(publicKey) : undefined,
    };
  });

  return { byUserId, byAddress, users: result.users.map(buildApiUser).filter(Boolean) };
}

// The quota arrives as `updateWalletGaslessInfo`
export async function fetchWalletGaslessInfo() {
  await invokeRequest(new GramJs.wallet.GetGaslessInfo());
}

export async function fetchWalletCollectibles({ offset = '', limit }: { offset?: string; limit: number }) {
  const result = await invokeRequest(new GramJs.wallet.GetNfts({ offset, limit }));

  if (!result) {
    return undefined;
  }

  return {
    collectibles: result.items.map(buildApiWalletCollectible),
    nextOffset: result.nextOffset,
  };
}

export async function setWalletCardStickers({ stickers, backgroundAddress }: {
  stickers: ApiWalletCardSticker[];
  backgroundAddress?: string;
}): Promise<SetWalletCardStickersResult> {
  try {
    const result = await invokeRequest(new GramJs.wallet.SetCardStickers({
      stickers: stickers.map(buildInputWalletCardSticker),
      bgNftAddress: backgroundAddress && toBounceableAddress(backgroundAddress),
    }), { shouldThrow: true });

    return result ? { card: buildApiWalletCard(result) } : { error: 'CARD_SAVE_FAILED' };
  } catch (err: unknown) {
    return { error: mapCardStickersRpcError(err) };
  }
}

function mapCardStickersRpcError(err: unknown): SetWalletCardStickersError {
  if (!(err instanceof RPCError)) return 'CARD_SAVE_FAILED';

  const { errorMessage } = err;
  if (errorMessage.startsWith('FLOOD_WAIT')) return 'FLOOD';

  switch (errorMessage) {
    case 'WALLET_STICKER_LIMIT_EXCEEDED':
      return 'CARD_STICKER_LIMIT';
    case 'WALLET_STICKER_SAVED_PROFILE':
      return 'CARD_SAVED_PROFILE';
    case 'WALLET_CARD_BG_NOT_ALLOWED':
      return 'CARD_BACKGROUND_NOT_ALLOWED';
    case 'WALLET_STICKER_INVALID':
    case 'WALLET_STICKER_DUPLICATE':
    case 'WALLET_ADDRESS_INVALID':
    case 'WALLET_NFT_NOT_OWNED':
    case 'WALLET_NFT_INVALID':
      return 'CARD_STICKER_INVALID';
    default:
      return 'CARD_SAVE_FAILED';
  }
}

// `false` for a domain that points to no wallet; an answer with several records or another domain is not trusted
export async function fetchWalletDomainAddress({ domain }: { domain: string }) {
  const result = await invokeTonApiRequest<DnsRecordsResponse>({
    endpoint: '/api/v3/dns/records',
    query: `domain=${encodeURIComponent(domain)}&limit=2`,
  });

  if (!result?.records || result.error) {
    return undefined;
  }

  const record = result.records.length === 1 ? result.records[0] : undefined;
  const wallet = record?.domain === domain ? record.dns_wallet : undefined;

  return wallet && parseTonTransferAddress(wallet) ? toNonBounceableAddress(wallet) : false;
}

export async function createOnrampSession({
  ownAddress, theme,
}: {
  ownAddress: string;
  // `dark` or `light`
  theme?: string;
}) {
  const result = await invokeRequest(new GramJs.payments.CreateOnrampSession({
    provider: ONRAMP_PROVIDER,
    cryptoCurrency: ONRAMP_CRYPTO_CURRENCY,
    address: ownAddress,
    theme,
  }));

  return result && buildApiOnrampSession(result);
}

// The body is signed with zeros and `ignore_chksig` lets the node price it before the key is unlocked
export async function estimateWalletTransferFee({
  ownAddress, publicKey, toAddress, amount, comment, shouldEncryptComment, shouldSendAll, collectibleAddress,
}: {
  ownAddress: string;
  publicKey: string;
  toAddress: string;
  // Nanotons
  amount: bigint;
  comment?: string;
  shouldEncryptComment?: boolean;
  shouldSendAll?: boolean;
  collectibleAddress?: string;
}): Promise<ApiWalletTransferFee | undefined> {
  const to = parseTonTransferAddress(toAddress);
  const own = parseTonTransferAddress(ownAddress);
  const collectible = collectibleAddress ? parseTonTransferAddress(collectibleAddress) : undefined;

  if (!to || !own || (collectibleAddress && !collectible) || amount >= MAX_COINS) {
    return undefined;
  }

  const state = await fetchToncenterWalletState(ownAddress);

  if (!state?.isSupportedContract) {
    return undefined;
  }

  const shouldEncrypt = Boolean(comment && shouldEncryptComment && !collectible);
  const canEncryptComment = shouldEncrypt ? Boolean(await fetchRecipientPublicKey(toAddress)) : undefined;

  // The bounce flags are the same as in `sendTonTransfer`. There, a transfer to a Telegram user never bounces. This
  // difference does not change the fee.
  const body = await buildUnsignedTransferBodyBoc(collectible ? {
    to: { ...collectible, isBounceable: true },
    amount: NFT_TRANSFER_ATTACHED_NANOS,
    seqno: state.seqno,
    now: getServerTime(),
    payload: await buildNftTransferPayload({
      newOwner: to, responseDestination: own, forwardAmount: NFT_TRANSFER_FORWARD_NANOS, comment,
    }),
  } : {
    to,
    amount,
    seqno: state.seqno,
    now: getServerTime(),
    comment: shouldEncrypt ? undefined : comment,
    encryptedComment: shouldEncrypt
      ? new Uint8Array(getEncryptedCommentLength(new TextEncoder().encode(comment).length))
      : undefined,
    shouldSendAll,
  });

  const init = state.isDeployed ? undefined : await buildWalletInitBocs(deserializeBytes(publicKey));
  const fee = await estimateFee(ownAddress, body, init);

  return fee === undefined ? undefined : { fee, canEncryptComment, canUseRelayer: state.isDeployed };
}

// Nanotons, for a body with blank signatures
export async function estimateFee(
  ownAddress: string, body: string, init?: { code: string; data: string },
): Promise<bigint | undefined> {
  const result = await invokeTonApiRequest<EstimateFeeResponse>({
    endpoint: '/api/v3/estimateFee',
    payload: JSON.stringify({
      address: ownAddress,
      body,
      init_code: init?.code,
      init_data: init?.data,
      ignore_chksig: true,
    }),
    isPost: true,
  });

  const fees = result?.source_fees;

  if (!fees || result?.error) {
    return undefined;
  }

  return BigInt((fees.in_fwd_fee || 0) + (fees.storage_fee || 0) + (fees.gas_fee || 0) + (fees.fwd_fee || 0));
}

const EXCESS_OPCODE = 0xd53276db;
const EMULATED_TRANSFER_TYPES = new Set(['ton_transfer', 'extra_currency_transfer']);
// For an item or a token transfer, Toncenter puts the two owners in these fields
const EMULATED_ASSET_TRANSFERS = new Map<string, {
  type: ApiTonConnectEmulatedActionType; sourceField: string; destinationField?: string;
}>([
  ['nft_transfer', { type: 'nftTransfer', sourceField: 'old_owner', destinationField: 'new_owner' }],
  ['jetton_burn', { type: 'jettonBurn', sourceField: 'owner' }],
  ['jetton_transfer', { type: 'jettonTransfer', sourceField: 'sender', destinationField: 'receiver' }],
]);

// Returns what the transaction will do. Transfers of the wallet, contract calls and deployments follow the rules of
// Telegram Desktop. Item and token transfers get their own type. Everything else is an unknown action.
export async function emulateTransfer(
  ownAddress: string, boc: string,
): Promise<ApiTonConnectEmulation | undefined> {
  const result = await invokeTonApiRequest<EmulateTraceResponse>({
    endpoint: '/api/emulate/v1/emulateTrace',
    payload: JSON.stringify({
      boc,
      ignore_chksig: true,
      include_code_data: false,
      include_address_book: false,
      include_metadata: true,
      with_actions: true,
    }),
    isPost: true,
  });

  if (!result || result.error || !Array.isArray(result.actions)) return undefined;

  const own = toRawAddress(ownAddress);
  const rootHash = result.trace?.tx_hash;
  const rootTransaction = rootHash ? result.transactions?.[rootHash] : undefined;
  const root = rootTransaction?.description;
  const isRootDone = Boolean(root && !root.aborted
    && root.compute_ph?.success && (root.compute_ph.exit_code === 0 || root.compute_ph.exit_code === 1)
    && root.action?.success && root.action.result_code === 0);

  const actions: ApiTonConnectEmulatedAction[] = [];
  let hasFailedAction = false;

  for (const { type, success, details = {} } of result.actions) {
    if (type === 'unknown') continue;
    if (success === false) hasFailedAction = true;

    const assetTransfer = type ? EMULATED_ASSET_TRANSFERS.get(type) : undefined;
    const source = readEmulatedAddress(details[assetTransfer?.sourceField ?? 'source']);
    const destination = assetTransfer?.type === 'jettonBurn' ? undefined
      : readEmulatedAddress(details[assetTransfer?.destinationField ?? 'destination']);
    const amount = typeof details.value === 'string' && /^\d+$/.test(details.value) ? details.value : undefined;

    if (type === 'contract_deploy') {
      actions.push({ type: 'deployContract', address: destination && toBounceableAddress(destination) });
      continue;
    }

    const isOutgoing = Boolean(source && source === own);
    const isIncoming = !isOutgoing && Boolean(destination && destination === own);
    const direction = isOutgoing || (isIncoming ? false : undefined);
    const raw = isIncoming ? source : destination;
    const counterparty = raw && toBounceableAddress(raw);

    if (type && EMULATED_TRANSFER_TYPES.has(type)) {
      actions.push({
        type: isOutgoing ? 'withdraw' : isIncoming ? 'deposit' : 'transfer', amount, address: counterparty,
      });
    } else if (type === 'call_contract') {
      const opcode = readEmulatedOpcode(details.opcode);
      actions.push({
        type: opcode === EXCESS_OPCODE ? 'excess' : 'callContract',
        amount,
        address: counterparty,
        isOutgoing: direction,
      });
    } else if (assetTransfer) {
      const isNft = assetTransfer.type === 'nftTransfer';
      const asset = readEmulatedAddress(isNft ? details.nft_item : details.asset);
      const assetAmount = !isNft && typeof details.amount === 'string' && /^\d+$/.test(details.amount)
        ? details.amount : undefined;
      actions.push({
        type: assetTransfer.type,
        address: counterparty,
        isOutgoing: direction,
        asset: asset ? readAsset(asset, result.metadata, isNft, details.nft_collection) : undefined,
        assetAmount,
      });
    } else {
      actions.push({ type: 'unknown', address: counterparty });
    }
  }

  return {
    actions,
    messageCount: root?.action?.msgs_created,
    messages: rootTransaction?.out_msgs?.map(({ destination, value }) => ({
      address: readEmulatedAddress(destination), amount: value,
    })),
    isFailed: !isRootDone || hasFailedAction,
    isIncomplete: Boolean(result.is_incomplete),
  };
}

const MAX_TOKEN_DECIMALS = 255;
const MAX_ASSET_NAME_LENGTH = 64;
const ASSET_QUERY_BATCH_SIZE = 30;

function readAsset(
  address: string, metadata: TokenMetadata | undefined, isNft: boolean, collection?: unknown, content?: JettonContent,
): ApiTonConnectAsset {
  const entry = metadata?.[address] ?? metadata?.[address.toUpperCase()];
  const info = Array.isArray(entry?.token_info) ? entry.token_info.find((item) => item?.valid !== false) : undefined;
  const name = isNft ? info?.name : info?.symbol || content?.symbol || info?.name || content?.name;
  const displayName = typeof name === 'string' ? name.trim() : undefined;
  const decimals = info?.extra?.decimals ?? content?.decimals;
  const collectionAddress = readEmulatedAddress(collection);

  return {
    address: toBounceableAddress(address),
    collection: collectionAddress && toBounceableAddress(collectionAddress),
    name: displayName && displayName.length <= MAX_ASSET_NAME_LENGTH ? displayName : undefined,
    decimals: !isNft && (typeof decimals === 'string' || typeof decimals === 'number')
      && /^\d{1,3}$/.test(String(decimals)) && Number(decimals) <= MAX_TOKEN_DECIMALS ? Number(decimals) : undefined,
  };
}

export async function fetchTonConnectAssets(transaction: ApiTonConnectTransaction, shouldLoadMetadata: boolean) {
  const jettons = new Set<string>();
  const nfts = new Set<string>();

  for (const { address, asset } of transaction.messages) {
    if (!asset) continue;
    const addresses = asset.type === 'nftTransfer' ? nfts : jettons;
    addresses.add(toRawAddress(address)!);
  }

  const wallets = new Map<string, { owner: string; asset: ApiTonConnectAsset }>();
  const masters = new Map<string, ApiTonConnectAsset>();
  const items = new Map<string, { owner: string; asset: ApiTonConnectAsset }>();
  let isFailed = false;

  await Promise.all([
    ...split([...jettons], ASSET_QUERY_BATCH_SIZE).map(async (addresses) => {
      const result = await invokeTonApiRequest<JettonWalletsResponse>({
        endpoint: '/api/v3/jetton/wallets', query: buildAssetQuery(addresses),
      });
      if (result?.error || !Array.isArray(result?.jetton_wallets)) {
        isFailed = true;
        return;
      }

      for (const wallet of result.jetton_wallets) {
        const address = readEmulatedAddress(wallet.address);
        const owner = readEmulatedAddress(wallet.owner);
        const master = readEmulatedAddress(wallet.jetton);
        if (!address || !owner || !master) continue;

        const asset = masters.get(master) ?? readAsset(master, result.metadata, false);
        masters.set(master, asset);
        wallets.set(address, { owner, asset });
      }
    }),
    ...split([...nfts], ASSET_QUERY_BATCH_SIZE).map(async (addresses) => {
      const result = await invokeTonApiRequest<NftItemsResponse>({
        endpoint: '/api/v3/nft/items', query: buildAssetQuery(addresses),
      });
      if (result?.error || !Array.isArray(result?.nft_items)) {
        isFailed = true;
        return;
      }

      for (const item of result.nft_items) {
        const address = readEmulatedAddress(item.address);
        const owner = readEmulatedAddress(item.owner_address);
        if (!address || !owner || item.init === false) continue;

        items.set(address, { owner, asset: readAsset(address, result.metadata, true, item.collection_address) });
      }
    }),
  ]);

  if (shouldLoadMetadata) await fillMissingJettonMetadata(masters);

  return { wallets, items, isFailed };
}

async function fillMissingJettonMetadata(masters: Map<string, ApiTonConnectAsset>) {
  const missing: string[] = [];
  for (const [address, asset] of masters) {
    if (!asset.name || asset.decimals === undefined) missing.push(address);
  }

  await Promise.all(split(missing, ASSET_QUERY_BATCH_SIZE).map(async (addresses) => {
    const result = await invokeTonApiRequest<JettonMastersResponse>({
      endpoint: '/api/v3/jetton/masters', query: buildAssetQuery(addresses),
    });
    if (result?.error || !Array.isArray(result?.jetton_masters)) return;

    for (const master of result.jetton_masters) {
      const address = readEmulatedAddress(master.address);
      if (!address || !addresses.includes(address)) continue;

      const asset = masters.get(address)!;
      const details = readAsset(address, result.metadata, false, undefined, master.jetton_content);
      asset.name ||= details.name;
      asset.decimals ??= details.decimals;
    }
  }));
}

function buildAssetQuery(addresses: string[]) {
  const query = new URLSearchParams();
  for (const address of addresses) query.append('address', address);
  query.set('limit', String(addresses.length));

  return query.toString();
}

function readEmulatedAddress(value: unknown) {
  return typeof value === 'string' ? toRawAddress(value) : undefined;
}

function readEmulatedOpcode(value: unknown) {
  if (typeof value === 'number') return value >>> 0;
  if (typeof value !== 'string' || !/^0x[\da-f]{1,8}$/i.test(value)) return undefined;

  return Number.parseInt(value.slice(2), 16);
}

// Each holder DC keeps one XOR share and re-encrypts it to a key that lives only for this call
export async function exportWalletSecretPhrase({
  ownAddress, ownPublicKey, words, password,
}: {
  ownAddress: string;
  // Absent for a wallet only kept on this device
  ownPublicKey?: string;
  words?: string[];
  password?: string;
}): Promise<ExportSecretPhraseResult> {
  if (words) {
    return (await deriveKeysForWallet(words, ownAddress, ownPublicKey)) ? { words } : { error: 'NO_LOCAL_SECRET' };
  }

  try {
    const parts = await invokeWithPassword(password, (srp) => new GramJs.wallet.ExportSecretPhrase({ password: srp }));

    if (!parts?.dcs.length) {
      return { error: 'EXPORT_FAILED' };
    }

    const ephemeralSeed = generateE2eSeed();
    const publicKey = await getEd25519PublicKey(ephemeralSeed);

    const shares = await Promise.all(parts.dcs.map(async (dcId) => {
      const part = await invokeRequest(
        new GramJs.wallet.FetchEncryptedSecretPhrasePart({ token: parts.token, publicKey }),
        { dcId, shouldThrow: true },
      );
      const payload = await decryptE2eBlob(part!.data, ephemeralSeed);

      return parseDecryptedKeyPart(payload);
    }));

    const combined = xorBytes(shares);

    // Padded with blanks to a fixed width, which hides the word count from the share sizes
    const recombinedWords = new TextDecoder().decode(combined).trim().split(/\s+/);

    if (!(await deriveKeysForWallet(recombinedWords, ownAddress, ownPublicKey))) {
      return { error: 'EXPORT_FAILED' };
    }

    return { words: recombinedWords };
  } catch (err: unknown) {
    if (err instanceof RPCError && err.errorMessage === 'WALLET_BACKUP_DISABLED') {
      return { error: 'BACKUP_DISABLED' };
    }

    // A wallet from before the split-parts scheme: the server has no shares to serve, and no retry can help
    if (err instanceof RPCError && err.errorMessage === 'WALLET_BACKUP_PARTS_MISSING') {
      return { error: 'BACKUP_PARTS_MISSING' };
    }

    return { error: mapWalletRpcError(err, 'EXPORT_FAILED') };
  }
}

// The reverse of the export: the words are split into XOR shares, each encrypted to a holder DC's key.
// The server also records the key of a rotation it has not seen yet, since it checks the chain.
export async function enableWalletBackup({
  words, ownAddress,
}: {
  words: string[];
  ownAddress: string;
}): Promise<WalletBackupResult> {
  const seeds = await deriveWalletSeeds(words, ownAddress);

  if (!seeds) {
    return { error: 'WRONG_PHRASE' };
  }

  try {
    const holders = await invokeRequest(new GramJs.wallet.GetBackupHolderDcs(), { shouldThrow: true });

    // Always three shares, as the server splits them. A key of the wrong size would encrypt a share no one can open.
    if (!holders || holders.length !== BACKUP_HOLDER_COUNT
      || holders.some((holder) => holder.publicKey.length !== PUBLIC_KEY_LENGTH)) {
      return { error: 'BACKUP_FAILED' };
    }

    const phraseBytes = padMnemonicBytes(new TextEncoder().encode(words.join(' ')));

    if (!phraseBytes) {
      return { error: 'BACKUP_FAILED' };
    }

    const ephemeralSeed = generateE2eSeed();
    const shares = splitIntoShares(phraseBytes, holders.length);
    const plainParts = shares.map(buildDecryptedKeyPart);
    const parts = await Promise.all(holders.map((holder, index) => (
      encryptE2eBlob(plainParts[index], holder.publicKey, ephemeralSeed)
    )));

    // The challenge is short-lived, so a proof that expired on its way earns one fresh challenge
    const result = await invokeEnableBackup(parts, ownAddress, seeds.signing).catch((err: unknown) => {
      if (err instanceof RPCError && err.errorMessage === 'WALLET_PROOF_EXPIRED') {
        return invokeEnableBackup(parts, ownAddress, seeds.signing);
      }
      throw err;
    });

    if (!result) {
      return { error: 'BACKUP_FAILED' };
    }

    // Now the backup holds the phrase that the blockchain accepts, so no key rotation is unfinished
    await forgetUnfinishedKeyRotation(ownAddress);

    return { state: buildApiWalletStateResult(result) };
  } catch (err: unknown) {
    if (err instanceof RPCError) {
      // The chain holds another key: the phrase is from before a rotation
      if (err.errorMessage === 'WALLET_PROOF_INVALID') return { error: 'PHRASE_OUTDATED' };

      // The chain does not hold this key yet, or the wallet is not deployed
      if (err.errorMessage === 'WALLET_ROTATION_NOT_FOUND') return { error: 'ROTATION_PENDING' };
    }

    return { error: mapWalletRpcError(err, 'BACKUP_FAILED') };
  }
}

async function invokeEnableBackup(parts: Uint8Array<ArrayBuffer>[], ownAddress: string, seed: Uint8Array) {
  return invokeRequest(new GramJs.wallet.EnableBackup({
    parts,
    newPublicKey: await getEd25519PublicKey(seed),
    proof: await buildOwnershipProof(ownAddress, seed),
  }), { shouldThrow: true });
}

// Signs a challenge in the TonConnect `ton-proof` format. A challenge works one time: the server refuses a repeated
// proof with `WALLET_PROOF_EXPIRED`. A proof for another domain can log the wallet in to that site. So the code signs
// only for the domain of Telegram, as the iOS app does.
async function buildOwnershipProof(address: string, seed: Uint8Array) {
  const challenge = (await invokeRequest(new GramJs.wallet.GetProofChallenge(), { shouldThrow: true }))!;

  if (challenge.domain !== IMPORT_PROOF_DOMAIN) {
    throw new Error('Unexpected proof domain');
  }

  const timestamp = getServerTime();
  const signature = await signOwnershipProof({
    address: parseAddress(address)!,
    domain: challenge.domain,
    payload: challenge.payload,
    timestamp,
    seed,
  });

  return new GramJs.WalletOwnershipProof({ timestamp, signature });
}

// The caller keeps the phrase on the device first, or the wallet degrades to watch-only
export async function disableWalletBackup({
  ownAddress, ownPublicKey, words, password,
}: {
  ownAddress: string;
  ownPublicKey: string;
  words: string[];
  password?: string;
}): Promise<WalletBackupResult> {
  const keys = await deriveKeysForWallet(words, ownAddress, ownPublicKey);

  if (!keys) {
    return { error: 'WRONG_PHRASE' };
  }

  try {
    const result = await invokeDisableBackup(ownAddress, keys.seed, password);

    if (!result) {
      return { error: 'BACKUP_FAILED' };
    }

    return { state: buildApiWalletStateResult(result) };
  } catch (err: unknown) {
    return { error: mapWalletRpcError(err, 'BACKUP_FAILED') };
  }
}

// `isSent` tells a failure after the rotation went out from one before it. A rotation that landed earlier
// leaves only the backup to turn off, for which `words` are not needed.
export async function rotateWalletKey({
  ownAddress, words, newWords, pendingSeqno, pendingValidUntil,
}: {
  ownAddress: string;
  words: string[];
  newWords: string[];
  // See `ApiWalletSentTransfer`
  pendingSeqno?: number;
  pendingValidUntil?: number;
}): Promise<RotateWalletKeyResult> {
  // A rotation keeps the anchor key, which only the two-part BIP-39 phrase expresses
  const newSeeds = await deriveWalletSeeds(newWords, ownAddress);

  if (!newSeeds) {
    return { error: 'UNSUPPORTED_WALLET' };
  }

  const newPublicKey = await getEd25519PublicKey(newSeeds.signing);

  const currentPublicKey = await fetchWalletPublicKey(ownAddress);

  if (!currentPublicKey) {
    return { error: 'BACKUP_FAILED' };
  }

  if (!buffersEqual(currentPublicKey, newPublicKey)) {
    // The phrase has to be the one the contract takes now, whatever key the server reports meanwhile
    const keys = await deriveKeysForWallet(words, ownAddress);

    if (!keys || !buffersEqual(keys.publicKey, currentPublicKey)) {
      return { error: 'WRONG_PHRASE' };
    }

    const sent = await sendKeyRotation({
      ownAddress, secretSeed: keys.seed, newSecretSeed: newSeeds.signing, newPublicKey, pendingSeqno, pendingValidUntil,
    });

    if ('error' in sent) {
      return sent;
    }

    // From here on the new key may be the only one the contract accepts
    const isRotated = await waitForWalletPublicKey(ownAddress, newPublicKey, sent.now + TRANSFER_TTL_SECONDS);

    if (!isRotated) {
      return { error: 'BACKUP_FAILED', isSent: true };
    }
  }

  try {
    const result = await invokeDisableBackup(ownAddress, newSeeds.signing);
    if (!result) return { error: 'BACKUP_FAILED', isSent: true };

    await forgetUnfinishedKeyRotation(ownAddress);

    return { state: buildApiWalletStateResult(result) };
  } catch (err: unknown) {
    return { error: mapWalletRpcError(err, 'BACKUP_FAILED'), isSent: true };
  }
}

// The request takes the wallet's seqno like a transfer does, so it goes out under the same lock
async function sendKeyRotation({
  ownAddress, secretSeed, newSecretSeed, newPublicKey, pendingSeqno, pendingValidUntil,
}: {
  ownAddress: string;
  secretSeed: Uint8Array;
  newSecretSeed: Uint8Array;
  newPublicKey: Uint8Array;
  pendingSeqno?: number;
  pendingValidUntil?: number;
}): Promise<{ now: number } | { error: WalletBackupError }> {
  return runWalletSend(ownAddress, async () => {
    const state = await fetchToncenterWalletState(ownAddress);

    if (!state?.isDeployed || !state.isSupportedContract || state.balance < KEY_ROTATION_MIN_BALANCE) {
      return { error: 'BACKUP_FAILED' };
    }

    if (isTransferPending(ownAddress, state.seqno, pendingSeqno, pendingValidUntil)) {
      return { error: 'BACKUP_FAILED' };
    }

    const now = getServerTime();
    const dataNormal = await buildSignedKeyRotation({
      ownAddress: parseAddress(ownAddress)!,
      seqno: state.seqno,
      now,
      newPublicKey,
      secretSeed,
      newSecretSeed,
    });

    const validUntil = now + TRANSFER_TTL_SECONDS;

    // Without the marker, a sign-out gives no warning that the new phrase is the only copy of the key
    try {
      await rememberUnfinishedKeyRotation(ownAddress, newPublicKey, validUntil);
    } catch {
      return { error: 'BACKUP_FAILED' };
    }

    await rememberSentTransfer(ownAddress, state.seqno, validUntil, true);

    try {
      await invokeRequest(new GramJs.wallet.SendTransfer({
        dataNormal, userId: new GramJs.InputUserEmpty(), randomId: generateRandomBigInt(),
      }), {
        shouldThrow: true,
      });
    } catch (err: unknown) {
      // A lost connection leaves the outcome unknown, so the new phrase must stay on the device
      forgetRefusedTransfer(ownAddress, state.seqno, err);

      const isRefused = getIsServerRefusal(err);
      if (isRefused) await forgetUnfinishedKeyRotation(ownAddress);

      return { error: mapWalletRpcError(err, 'BACKUP_FAILED'), isSent: isRefused ? undefined : true };
    }

    return { now };
  });
}

// A rotation sent right before a reload may still execute, and until then the chain shows the old key. Read now,
// that key would make the new phrase on the device look stale, so it is read once the rotation has executed or
// expired.
export async function fetchWalletChainPublicKey({ ownAddress }: { ownAddress: string }): Promise<string | undefined> {
  await waitForKeyRotation(ownAddress);

  const publicKey = await fetchWalletPublicKey(ownAddress);

  return publicKey && serializeBytes(publicKey);
}

// A key rotation sent from this device can still reach the blockchain until it expires. During this time its new phrase
// is the only copy of the new key. After the rotation is executed, the phrase stays the only copy until the backup is
// turned off.
export async function fetchIsWalletKeyRotationPending({
  ownAddress, isBackupEnabled, hasVaultSecret,
}: {
  ownAddress: string;
  // The last value from the server, or `undefined` when it is not known. When the backup is off, no key rotation is
  // unfinished.
  isBackupEnabled?: boolean;
  // True when the device keeps a phrase for this wallet, or `undefined` when it is not known. Without a phrase on the
  // device, the warning has nothing to protect.
  hasVaultSecret?: boolean;
}) {
  if (isBackupEnabled === false || hasVaultSecret === false) {
    await forgetUnfinishedKeyRotation(ownAddress);
  } else if (await checkIsKeyRotationUnfinished(ownAddress)) {
    return true;
  }

  const rotation = await getSentKeyRotation(ownAddress);
  if (!rotation) return false;

  const state = await fetchToncenterWalletState(ownAddress);

  // Without an answer the rotation counts as pending: a needless warning costs less than a lost key
  return !state || state.seqno <= rotation.seqno;
}

async function waitForKeyRotation(ownAddress: string) {
  const rotation = await getSentKeyRotation(ownAddress);
  if (!rotation) return;

  while (getServerTime() < getSentTransferExpiry(rotation)) {
    const state = await fetchToncenterWalletState(ownAddress);
    if (state && state.seqno > rotation.seqno) return;

    await pause(KEY_ROTATION_POLL_INTERVAL);
  }
}

// Only a rotation changes the key, so a regular transfer in flight is not waited for
async function getSentKeyRotation(ownAddress: string) {
  await loadSentTransfer(ownAddress);

  const sent = sentTransfers.get(toRawAddress(ownAddress)!);

  return sent?.isKeyRotation ? sent : undefined;
}

// After the expiry time and the margin, the record is removed if the blockchain did not accept the key rotation. When
// the blockchain gives no answer, the rotation can be accepted, so the record stays.
async function checkIsKeyRotationUnfinished(ownAddress: string) {
  const rotation = await WALLET_IDB_STORE.get<UnfinishedKeyRotation>(buildKeyRotationStoreKey(ownAddress));
  if (!rotation) return false;

  if (getServerTime() < rotation.validUntil + KEY_ROTATION_EXPIRY_MARGIN) return true;

  const publicKey = await fetchWalletPublicKey(ownAddress);
  if (!publicKey || buffersEqual(publicKey, rotation.newPublicKey)) return true;

  await forgetUnfinishedKeyRotation(ownAddress);

  return false;
}

function rememberUnfinishedKeyRotation(ownAddress: string, newPublicKey: Uint8Array, validUntil: number) {
  const rotation: UnfinishedKeyRotation = { newPublicKey, validUntil };

  return WALLET_IDB_STORE.set(buildKeyRotationStoreKey(ownAddress), rotation);
}

function forgetUnfinishedKeyRotation(ownAddress: string) {
  return WALLET_IDB_STORE.del(buildKeyRotationStoreKey(ownAddress)).catch(() => undefined);
}

function buildKeyRotationStoreKey(ownAddress: string) {
  return `${KEY_ROTATION_KEY_PREFIX}${toRawAddress(ownAddress)!}`;
}

// Nanotons
export async function estimateWalletKeyRotationFee({
  ownAddress,
}: { ownAddress: string }): Promise<bigint | undefined> {
  const state = await fetchToncenterWalletState(ownAddress);

  if (!state?.isDeployed || !state.isSupportedContract) {
    return undefined;
  }

  const body = await buildUnsignedKeyRotationBodyBoc({
    ownAddress: parseAddress(ownAddress)!,
    seqno: state.seqno,
    now: getServerTime(),
    newPublicKey: new Uint8Array(PUBLIC_KEY_LENGTH),
  });

  return estimateFee(ownAddress, body);
}

async function invokeDisableBackup(ownAddress: string, seed: Uint8Array, password?: string) {
  const newPublicKey = await getEd25519PublicKey(seed);

  return invokeWithPassword(password, async (srp) => new GramJs.wallet.DisableBackup({
    password: srp,
    newPublicKey,
    proof: await buildOwnershipProof(ownAddress, seed),
  }));
}

async function waitForWalletPublicKey(address: string, publicKey: Uint8Array, until: number): Promise<boolean> {
  while (getServerTime() < until + KEY_ROTATION_EXPIRY_MARGIN) {
    await pause(KEY_ROTATION_POLL_INTERVAL);

    const current = await fetchWalletPublicKey(address);

    if (current && buffersEqual(current, publicKey)) {
      return true;
    }
  }

  return false;
}

export async function replaceWallet({
  words, password,
}: {
  words?: string[];
  password?: string;
}): Promise<ReplaceWalletResult> {
  try {
    const seeds = words ? await resolveImportedWalletSeeds(words) : undefined;

    if (words && !seeds) {
      return { error: 'PROOF_INVALID' };
    }

    // The challenge is short-lived, so a proof that expired on its way earns one fresh challenge
    const result = await invokeReplaceWallet(seeds, password).catch((err: unknown) => {
      if (err instanceof RPCError && err.errorMessage === 'WALLET_PROOF_EXPIRED') {
        return invokeReplaceWallet(seeds, password);
      }
      throw err;
    });

    if (!result) {
      return { error: 'REPLACE_FAILED' };
    }

    return { state: buildApiWalletStateResult(result) };
  } catch (err: unknown) {
    return { error: mapWalletRpcError(err, 'REPLACE_FAILED') };
  }
}

// Without `seeds` the server generates a new wallet in place of the current one
function invokeReplaceWallet(seeds: WalletSeeds | undefined, password: string | undefined) {
  return invokeWithPassword(password, async (srp) => new GramJs.wallet.ReplaceWallet({
    wallet: seeds ? await buildInputWalletImported(seeds) : new GramJs.InputWalletNew(),
    password: srp,
  }));
}

async function buildInputWalletImported(seeds: WalletSeeds): Promise<GramJs.InputWalletImported> {
  const publicKey = await getEd25519PublicKey(seeds.signing);
  const anchorPublicKey = await getEd25519PublicKey(seeds.anchor);

  // After a rotation the address still comes from the anchor key, so the server needs both to check the proof
  const isRotated = !buffersEqual(anchorPublicKey, publicKey);

  return new GramJs.InputWalletImported({
    publicKey,
    anchorPublicKey: isRotated ? anchorPublicKey : undefined,
    proof: await buildOwnershipProof(await deriveWalletAddress(anchorPublicKey), seeds.signing),
  });
}

// About one 24-word phrase in 256 reads both as one BIP-39 mnemonic and as the two 12-word halves of a key
// rotation. The chain tells which wallet the phrase was used with; when it cannot, Telegram's format wins.
async function resolveImportedWalletSeeds(words: string[]): Promise<WalletSeeds | undefined> {
  const seeds = await deriveImportedWalletSeeds(words);

  if (!seeds || words.length !== COMPOSITE_WORD_COUNT || !(await isBip39Mnemonic(words))) {
    return seeds;
  }

  const wholeSeeds = await deriveWholeBip39MnemonicSeeds(words);

  if (buffersEqual(wholeSeeds.anchor, seeds.anchor)) {
    return seeds;
  }

  const [compositeState, wholeState] = await Promise.all([seeds, wholeSeeds].map(async (candidate) => (
    fetchToncenterWalletState(await deriveWalletAddress(await getEd25519PublicKey(candidate.anchor)))
  )));

  const [isCompositeUsed, isWholeUsed] = [compositeState, wholeState].map((state) => (
    Boolean(state && (state.isDeployed || state.balance > 0n))
  ));

  return isWholeUsed && !isCompositeUsed ? wholeSeeds : seeds;
}

// The server asks for the password with `PASSWORD_MISSING`, and the first check after that comes back
// `SRP_ID_INVALID` even with the right password, so a fresh id earns one more try, as in TDLib. The request
// is built anew for the retry, so a single-use ownership proof inside it is fresh as well.
async function invokeWithPassword<R extends GramJs.AnyRequest>(
  password: string | undefined,
  buildRequest: (srp?: GramJs.TypeInputCheckPasswordSRP) => R | Promise<R>,
): Promise<R['__response'] | undefined> {
  try {
    return await invokeRequest(await buildRequest(await buildCheckedSrp(password)), { shouldThrow: true });
  } catch (err: unknown) {
    if (!password || !(err instanceof RPCError && err.errorMessage === 'SRP_ID_INVALID')) {
      throw err;
    }
  }

  return invokeRequest(await buildRequest(await buildCheckedSrp(password)), { shouldThrow: true });
}

async function buildCheckedSrp(password: string | undefined) {
  if (!password) {
    return undefined;
  }

  const srp = await getPassword(password);

  if (!srp || 'error' in srp) {
    throw new Error('Password check unavailable');
  }

  return srp;
}

// Without 2FA the destructive wallet methods demand a day-old session, which `SESSION_TOO_FRESH_N` reports
function mapWalletRpcError<T extends string>(
  err: unknown, fallback: T,
): 'PASSWORD_INVALID' | 'PASSWORD_MISSING' | 'SESSION_TOO_FRESH' | T {
  if (err instanceof RPCError) {
    if (err.errorMessage === 'PASSWORD_HASH_INVALID') return 'PASSWORD_INVALID';

    if (err.errorMessage === 'PASSWORD_MISSING') return 'PASSWORD_MISSING';

    if (err.errorMessage.startsWith('SESSION_TOO_FRESH')) return 'SESSION_TOO_FRESH';
  }

  return fallback;
}

export async function decryptWalletComment({
  encryptedComment, saltAddress, ownAddress, ownPublicKey, words, password,
}: {
  // Base64
  encryptedComment: string;
  saltAddress: string;
  ownAddress: string;
  ownPublicKey: string;
  words?: string[];
  password?: string;
}): Promise<DecryptWalletCommentResult> {
  const sender = parseAddress(saltAddress);

  if (!sender) {
    return { error: 'DECRYPT_FAILED' };
  }

  const exported = await exportWalletSecretPhrase({
    ownAddress, ownPublicKey, words, password,
  });

  if ('error' in exported) {
    return exported;
  }

  const keys = await deriveKeysForWallet(exported.words, ownAddress, ownPublicKey);

  if (!keys) {
    return { error: 'UNSUPPORTED_WALLET' };
  }

  // Salted with the sender's bounceable address
  const salt = new TextEncoder().encode(formatAddress(sender.workchain, sender.hash, true));
  const payload = bufferFromBase64(encryptedComment);

  const comment = await tryDecryptComment(payload, keys, salt);

  if (comment !== undefined) {
    return { comment };
  }

  // The comment may be sealed to a key this wallet has rotated away from since
  for (const previousKeys of await loadPreviousSigningKeys(ownAddress, keys)) {
    const previousComment = await tryDecryptComment(payload, previousKeys, salt);

    if (previousComment !== undefined) {
      return { comment: previousComment };
    }
  }

  return { error: 'DECRYPT_FAILED' };
}

async function tryDecryptComment(payload: Uint8Array, keys: WalletKeys, salt: Uint8Array<ArrayBuffer>) {
  try {
    return await decryptMessageComment(payload, keys.publicKey, keys.seed, salt);
  } catch {
    return undefined;
  }
}

export function clearPreviousSigningKeys() {
  previousSigningKeysCache.clear();
}

async function loadPreviousSigningKeys(ownAddress: string, currentKeys: WalletKeys): Promise<WalletKeys[]> {
  const cacheKey = `${toRawAddress(ownAddress)!}:${bufferToHex(currentKeys.publicKey)}`;
  const cached = previousSigningKeysCache.get(cacheKey);

  if (cached) {
    return cached;
  }

  const changes = await fetchWalletKeyChanges(ownAddress);
  const keys = changes ? await recoverPreviousSigningKeys(currentKeys, changes) : [];

  // A failed or not yet indexed history is tried again on the next comment, so nothing stale is cached
  if (keys.length) {
    previousSigningKeysCache.set(cacheKey, keys);
  }

  return keys;
}

// Walks the history back from the current key; returns nothing when the history does not list it yet
async function recoverPreviousSigningKeys(
  currentKeys: WalletKeys, changes: WalletKeyChange[],
): Promise<WalletKeys[]> {
  if (!changes.length || !buffersEqual(changes[0].newPublicKey, currentKeys.publicKey)) {
    return [];
  }

  const keys: WalletKeys[] = [];
  let seed = currentKeys.seed;
  let change: WalletKeyChange | undefined = changes[0];

  // The history's length bounds the walk even when two records name the same key
  for (let step = 0; step < changes.length && change?.encryptedOldSeed; step++) {
    seed = await encryptPreviousSigningSeed(change.encryptedOldSeed, seed);

    const publicKey = await getEd25519PublicKey(seed);
    keys.push({ seed, publicKey });
    change = changes.find((item) => buffersEqual(item.newPublicKey, publicKey));
  }

  return keys;
}

// `undefined` when a page fails to load, since a partial history would cut the chain short
async function fetchWalletKeyChanges(ownAddress: string): Promise<WalletKeyChange[] | undefined> {
  const changes: WalletKeyChange[] = [];

  for (let page = 0; page < MAX_KEY_CHANGES_PAGES; page++) {
    const result = await invokeTonApiRequest<WalletKeyChangesResponse>({
      endpoint: '/api/v3/actions',
      query: `account=${encodeURIComponent(ownAddress)}&action_type=change_wallet_key`
        + `&limit=${KEY_CHANGES_PAGE_SIZE}&offset=${page * KEY_CHANGES_PAGE_SIZE}`,
    });

    if (!result || result.error) {
      return undefined;
    }

    const actions = result.actions;

    if (!actions?.length) {
      break;
    }

    for (const { details } of actions) {
      if (!details?.new_public_key || !KEY_HEX_PATTERN.test(details.new_public_key)) continue;

      const encryptedOldSeed = details.encrypted_old_private_key;

      changes.push({
        newPublicKey: bufferFromHex(details.new_public_key),
        encryptedOldSeed: encryptedOldSeed && KEY_HEX_PATTERN.test(encryptedOldSeed)
          ? bufferFromHex(encryptedOldSeed)
          : undefined,
      });
    }

    if (actions.length < KEY_CHANGES_PAGE_SIZE) {
      break;
    }
  }

  return changes;
}

export async function sendTonTransfer({
  toAddress, toUser, chat, lastMessageId, amount, comment, shouldEncryptComment, shouldSendAll, collectibleAddress,
  collectiblePayload, isGasless, ownAddress, ownPublicKey, pendingSeqno, pendingValidUntil, words, password,
  hasPassword,
}: {
  toAddress: string;
  // Once the chain shows the transfer reached them, the server names each side to the other
  toUser?: ApiUser;
  chat?: ApiChat;
  lastMessageId?: number;
  // Nanotons; ignored for a collectible without `collectiblePayload`, which carries `NFT_TRANSFER_ATTACHED_NANOS`
  amount: bigint;
  comment?: string;
  shouldEncryptComment?: boolean;
  shouldSendAll?: boolean;
  // A collectible's comment cannot be encrypted and goes as plain text
  collectibleAddress?: string;
  // Base64 BOC of a transfer body the server built for the collectible, see `fetchWalletGiftDeposit`
  collectiblePayload?: string;
  // A transfer the relayer turns down is not sent at the user's expense instead
  isGasless?: boolean;
  ownAddress: string;
  ownPublicKey: string;
  // See `ApiWalletSentTransfer`
  pendingSeqno?: number;
  pendingValidUntil?: number;
  words?: string[];
  password?: string;
  // As last loaded, so it may be out of date
  hasPassword?: boolean;
}, onProgress?: (progress: ApiWalletTransferProgress) => void): Promise<SendTonTransferResult | undefined> {
  const collectible = collectibleAddress ? parseTonTransferAddress(collectibleAddress) : undefined;

  if (collectible && !collectiblePayload) {
    amount = NFT_TRANSFER_ATTACHED_NANOS;
  }

  if (amount <= 0n || amount >= MAX_COINS) {
    return { error: 'SEND_FAILED' };
  }

  const own = parseTonTransferAddress(ownAddress);
  const to = parseTonTransferAddress(toAddress);

  if (!own || !to || (collectibleAddress && !collectible)) {
    return { error: 'INVALID_ADDRESS' };
  }

  const collectibleBody = collectiblePayload ? await parseBoc(collectiblePayload).catch(() => undefined) : undefined;

  // The history records `toAddress`, so it must name the new owner from the body. The wallet trusts the server with
  // the escrow address itself.
  if (collectiblePayload && (!collectible || !collectibleBody
    || parseGiftDepositBody(collectibleBody, amount, ownAddress)?.newOwner !== toRawAddress(toAddress))) {
    return { error: 'NFT_UNAVAILABLE' };
  }

  // The server asks for the 2FA password only on the export, and only an answer to the form opens the password screen.
  // So with 2FA, or when it is unknown, the export goes before the transfer is queued.
  const exportedFirst = !words && (Boolean(password) || hasPassword !== false) ? await exportWalletSecretPhrase({
    ownAddress, ownPublicKey, password,
  }) : undefined;

  if (exportedFirst && 'error' in exportedFirst) {
    return exportedFirst;
  }

  const isCommentEncrypted = Boolean(comment && shouldEncryptComment && !collectible);
  const randomId = generateRandomBigInt();

  // An encrypted comment joins the message once it is encrypted
  const transferAction: ApiMessageActionGramTransfer = {
    mediaType: 'action',
    type: 'gramTransfer',
    amount,
    peerAddress: toAddress,
    transactionId: '',
    comment: isCommentEncrypted ? undefined : comment,
  };
  let localMessage = chat && buildLocalMessage({
    chat, lastMessageId, action: transferAction, isPending: true,
  }).message;

  if (localMessage) {
    sendApiUpdate({
      '@type': 'newMessage', id: localMessage.id, chatId: localMessage.chatId, message: localMessage,
    });
  }

  // As in the iOS app, the transfer is queued before the keys and the comment are prepared, so the form closes at once
  onProgress?.({ localMessageId: localMessage?.id });

  // The wait is counted from the moment the transfer is queued. Otherwise a transfer that waits for the lock could wait
  // longer than its pending row stays in the history.
  const waitUntil = Date.now() + MAX_PENDING_TRANSFER_WAIT;
  const sending = runWalletSend<SendTonTransferResult | undefined>(ownAddress, async () => {
    if (Date.now() >= waitUntil) {
      return { error: 'TRANSFER_PENDING' };
    }

    const exported = exportedFirst ?? await exportWalletSecretPhrase({ ownAddress, ownPublicKey, words });

    if ('error' in exported) {
      return exported;
    }

    const seeds = await deriveWalletSeeds(exported.words, ownAddress, ownPublicKey);

    if (!seeds) {
      return { error: 'UNSUPPORTED_WALLET' };
    }

    const keys = { seed: seeds.signing, publicKey: await getEd25519PublicKey(seeds.signing) };

    // The address, and so the state init of a wallet not deployed yet, comes from the anchor key
    const anchorPublicKey = await getEd25519PublicKey(seeds.anchor);

    let encryptedComment: Uint8Array<ArrayBuffer> | undefined;

    if (isCommentEncrypted) {
      const theirPublicKey = await fetchRecipientPublicKey(toAddress);

      if (!theirPublicKey) {
        return { error: 'COMMENT_ENCRYPTION_UNAVAILABLE' };
      }

      // The receiver checks the salt as the bounceable address, see `decryptWalletComment`
      const salt = new TextEncoder().encode(formatAddress(own.workchain, own.hash, true));
      encryptedComment = await encryptMessageComment(comment!, keys.publicKey, keys.seed, theirPublicKey, salt);
    }

    const encryptedCommentBase64 = encryptedComment && bufferToBase64(encryptedComment);

    if (localMessage && encryptedCommentBase64) {
      const action = { ...transferAction, encryptedComment: encryptedCommentBase64 };
      const content = { ...localMessage.content, action };
      localMessage = { ...localMessage, content };

      sendApiUpdate({
        '@type': 'updateMessage', chatId: localMessage.chatId, id: localMessage.id, message: { content },
      });
    }

    let state = await fetchToncenterWalletState(ownAddress);
    let failedPolls = 0;

    // The previous transfer holds the seqno until the chain takes it or it expires, as in the iOS app
    while (!state || isTransferPending(ownAddress, state.seqno, pendingSeqno, pendingValidUntil)) {
      if (Date.now() >= waitUntil || (state && isTransferUnanswered(ownAddress, state.seqno))) {
        return { error: 'TRANSFER_PENDING' };
      }

      failedPolls = state ? 0 : failedPolls + 1;
      if (failedPolls > MAX_FAILED_PENDING_POLLS) {
        return undefined;
      }

      await pause(PENDING_TRANSFER_POLL_INTERVAL);
      state = await fetchToncenterWalletState(ownAddress);
    }

    if (isTransferUnanswered(ownAddress, state.seqno)) {
      return { error: 'TRANSFER_PENDING' };
    }

    // The user may have replaced the wallet while this transfer waited for the lock or for the previous transfer. The
    // key of the old wallet must not send it.
    const current = await fetchWalletState();

    if (!current) {
      return undefined;
    }

    if (current.state?.address !== ownAddress) {
      return { error: 'WALLET_CHANGED' };
    }

    if (!state.isSupportedContract) {
      return { error: 'UNSUPPORTED_WALLET' };
    }

    // Checked under the lock: another tab may have handed the item over meanwhile
    if (collectibleAddress) {
      const itemError = await checkCollectibleTransferable(collectibleAddress, ownAddress);

      if (itemError) {
        return { error: itemError };
      }
    }

    // Sending everything takes the fees out of the value, so no reserve is needed. It only applies to the
    // balance the user confirmed: a balance grown since sends exactly the shown amount the ordinary way.
    const isSendingAll = Boolean(shouldSendAll) && !collectible && state.balance === amount;

    // The relayer cannot carry the state init, so a wallet not deployed yet pays for its own deployment
    if (isGasless && !state.isDeployed) {
      return { error: 'GASLESS_UNAVAILABLE' };
    }

    // A bounceable message to an account without code comes back at once, and the fees are lost, so the address tells if
    // a plain transfer can bounce, see `getIsTransferBounceable`. The item contract must return the value when it
    // refuses the call.
    const transfer = collectible ? {
      to: { ...collectible, isBounceable: true },
      amount,
      seqno: state.seqno,
      now: getServerTime(),
      secretSeed: keys.seed,
      payload: collectibleBody ?? await buildNftTransferPayload({
        newOwner: to, responseDestination: own, forwardAmount: NFT_TRANSFER_FORWARD_NANOS, comment,
      }),
    } : {
      to: { ...to, isBounceable: getIsTransferBounceable(to, toUser) },
      amount,
      seqno: state.seqno,
      now: getServerTime(),
      secretSeed: keys.seed,
      comment: encryptedComment ? undefined : comment,
      encryptedComment,
      shouldSendAll: isSendingAll,
    };

    // A comment or a collectible payload can cost more than the fixed reserve, which stays as the floor
    const fee = isSendingAll ? undefined : await estimateFee(
      ownAddress,
      await buildUnsignedTransferBodyBoc(transfer),
      state.isDeployed ? undefined : await buildWalletInitBocs(anchorPublicKey),
    );
    const reserve = getBigIntMax(fee ?? 0n, GRAM_TRANSFER_FEE_RESERVE);

    if (state.balance < (isSendingAll ? amount : amount + reserve)) {
      return { error: 'INSUFFICIENT_FUNDS' };
    }

    const dataNormal = await buildSignedTransfer({
      ...transfer, ownAddress: own, publicKey: anchorPublicKey, shouldDeploy: !state.isDeployed,
    });

    // The server broadcasts whichever of the two it chooses, and the shared seqno lets only one execute.
    // The relayer takes no state init, collectible transfers or transfers to the wallet itself.
    const isSelfTransfer = toRawAddress(toAddress) === toRawAddress(ownAddress);
    const dataGasless = state.isDeployed && !collectible && !isSelfTransfer
      ? await buildSignedGaslessTransfer({ ...transfer, ownAddress: own })
      : undefined;
    const bodyHashes = (dataGasless ? [dataNormal, dataGasless] : [dataNormal])
      .map(({ bodyHash }) => bufferToBase64(bodyHash));

    const validUntil = transfer.now + TRANSFER_TTL_SECONDS;
    await rememberSentTransfer(ownAddress, transfer.seqno, validUntil);
    onProgress?.({ broadcast: { bodyHashes, seqno: transfer.seqno, validUntil } });

    try {
      const result = await sendTransferData(dataNormal.boc, dataGasless?.boc, randomId, toUser, localMessage);
      const sent = buildApiWalletSentTransfer(result, { seqno: transfer.seqno, validUntil });
      if (!sent) {
        return { error: 'SEND_FAILED', isSent: true, bodyHashes };
      }

      await markSentTransferAccepted(ownAddress, transfer.seqno);

      return { ...sent, encryptedComment: encryptedCommentBase64 };
    } catch (err: unknown) {
      if (DEBUG) {
        // eslint-disable-next-line no-console
        console.error(`[wallet] The transfer was refused: ${err instanceof RPCError ? err.errorMessage : String(err)}`);
      }

      forgetRefusedTransfer(ownAddress, transfer.seqno, err);

      if (isGasless && isRelayerRefusal(err, dataGasless?.boc)) {
        return { error: 'GASLESS_UNAVAILABLE' };
      }

      // The wallet key was changed outside this app, so the phrase no longer signs for it
      if (err instanceof RPCError && err.errorMessage === 'WALLET_KEY_MISMATCH') {
        return { error: 'KEY_MISMATCH' };
      }

      return getIsServerRefusal(err) ? { error: 'SEND_FAILED' } : { error: 'SEND_FAILED', isSent: true, bodyHashes };
    }
  });

  let outcome: SendTonTransferResult | undefined;

  try {
    outcome = await sending;
  } finally {
    // A transfer that may still execute keeps its message pending, as in the iOS app
    if (localMessage && (!outcome || ('error' in outcome && !outcome.isSent))) {
      sendApiUpdate({
        '@type': 'updateMessageSendFailed',
        chatId: localMessage.chatId,
        localId: localMessage.id,
        error: outcome?.error ?? 'SEND_FAILED',
      });
    }
  }

  return outcome;
}

// The server prepares the transfer of the item to its escrow, and the gift then lands on the account
export async function fetchWalletGiftDeposit({
  slug, collectibleAddress, ownAddress, ownPublicKey, recipient,
}: {
  slug: string;
  collectibleAddress: string;
  ownAddress: string;
  ownPublicKey: string;
  // The gift goes to the current user's profile without it
  recipient?: ApiPeer;
}): Promise<ApiWalletGiftDeposit | { error: SendTonTransferError } | { errorKey: RegularLangFnParameters }> {
  const collectible = parseTonTransferAddress(collectibleAddress);

  if (!collectible || !parseTonTransferAddress(ownAddress)) {
    return { error: 'INVALID_ADDRESS' };
  }

  try {
    const answer = await invokeRequest(new GramJs.payments.DepositStarGift({
      peer: recipient ? buildInputPeer(recipient.id, recipient.accessHash) : new GramJs.InputPeerSelf(),
      slug,
    }), { shouldThrow: true });

    if (!answer || toRawAddress(answer.nftAddress) !== toRawAddress(collectibleAddress)) {
      return { error: 'NFT_UNAVAILABLE' };
    }

    const payload = bufferToBase64(answer.payload);
    const body = await parseBoc(payload);
    const transfer = parseGiftDepositBody(body, answer.amount, ownAddress);

    if (!transfer) {
      return { error: 'NFT_UNAVAILABLE' };
    }

    const state = await fetchToncenterWalletState(ownAddress);
    const fee = state?.isSupportedContract ? await estimateFee(
      ownAddress,
      await buildUnsignedTransferBodyBoc({
        to: { ...collectible, isBounceable: true },
        amount: answer.amount,
        seqno: state.seqno,
        now: getServerTime(),
        payload: body,
      }),
      state.isDeployed ? undefined : await buildWalletInitBocs(deserializeBytes(ownPublicKey)),
    ) : undefined;

    return {
      escrowAddress: toNonBounceableAddress(transfer.newOwner),
      payload,
      amount: answer.amount,
      forwardAmount: transfer.forwardAmount,
      fee,
    };
  } catch (err: unknown) {
    // A server refusal with wording of its own, such as a flood wait, is shown as the native apps show it
    const messageKey = err instanceof RPCError ? wrapError(err).messageKey : undefined;

    return messageKey && messageKey.key !== 'ErrorUnexpectedMessage'
      ? { errorKey: messageKey }
      : { error: 'NFT_UNAVAILABLE' };
  }
}

// The server builds the body the wallet signs. It must be an NFT transfer that returns the excess to the wallet, and
// the attached value must stay small. The item pays `forward_amount` out of the attached value, so when the value
// does not exceed it, the item fails the transfer and the gift stays in the wallet. The rest of the body,
// `custom_payload` and `forward_payload`, is signed as the server sent it, like the native apps do.
export function parseGiftDepositBody(body: Cell, amount: bigint, ownAddress: string) {
  const transfer = parseNftTransferPayload(body);
  if (!transfer || transfer.responseDestination !== toRawAddress(ownAddress)) return undefined;

  return transfer.forwardAmount < amount && amount <= GIFT_DEPOSIT_MAX_NANOS ? transfer : undefined;
}

// Lists or reprices the gift with `price`, or unlists it without one. Nothing changes until the wallet sends the
// messages of the answer.
export async function prepareWalletGiftSale({
  slug, collectibleAddress, price, ownAddress, ownPublicKey,
}: {
  slug: string;
  // The address of the gift's NFT
  collectibleAddress: string;
  // Nanotons
  price?: bigint;
  ownAddress: string;
  ownPublicKey: string;
}): Promise<ApiWalletGiftSale | { error: SendTonTransferError } | { errorKey: RegularLangFnParameters }> {
  try {
    const request = price !== undefined
      ? new GramJs.payments.UpdateStarGiftOnchainPrice({ slug, amount: price })
      : new GramJs.payments.CancelStarGiftOnchainSale({ slug });
    const answer = await invokeRequest(request, { shouldThrow: true });
    const sale = answer && buildApiWalletGiftSale(answer);

    if (!sale) return { error: 'SEND_FAILED' };

    // To list on Fragment, the wallet sends the NFT itself. Check that the server asks to send the NFT of this gift.
    // To unlist, the message goes to the sale contract, which holds the NFT.
    const isFragmentListing = price !== undefined && !sale.isFixedSale;
    if (isFragmentListing && toRawAddress(sale.messages[0].address) !== toRawAddress(collectibleAddress)) {
      return { error: 'SEND_FAILED' };
    }

    return await prepareWalletGiftMessages(sale, ownAddress, ownPublicKey);
  } catch (err: unknown) {
    return buildGiftWalletPreparationError(err);
  }
}

export async function prepareWalletGiftPurchase({
  slug, expectedAmount, peer, message, shouldShowName, ownAddress, ownPublicKey,
}: {
  slug: string;
  expectedAmount: bigint;
  peer?: ApiPeer;
  message?: ApiFormattedText;
  shouldShowName?: boolean;
  ownAddress: string;
  ownPublicKey: string;
}): Promise<ApiWalletGiftSale | { error: SendTonTransferError } | { errorKey: RegularLangFnParameters } | undefined> {
  try {
    const answer = await invokeRequest(new GramJs.payments.BuyStarGiftOnchain({
      slug,
      expectedAmount,
      peer: peer && buildInputPeer(peer.id, peer.accessHash),
      message: message && buildInputTextWithEntities(message),
      showName: shouldShowName || undefined,
    }), { shouldThrow: true });
    if (!answer) return undefined;

    const sale = buildApiWalletGiftSale(answer);
    if (!sale) return { error: 'SEND_FAILED' };

    return await prepareWalletGiftMessages(sale, ownAddress, ownPublicKey);
  } catch (err: unknown) {
    if (err instanceof RPCError && err.errorMessage === 'STARGIFT_ONCHAIN_PRICE_CHANGED') {
      return { error: 'GIFT_PRICE_CHANGED' };
    }
    return buildGiftWalletPreparationError(err);
  }
}

export async function prepareWalletGiftOffer({ request, ownAddress, ownPublicKey }: {
  request: ApiWalletGiftOfferRequest;
  ownAddress: string;
  ownPublicKey: string;
}): Promise<ApiWalletGiftSale | { error: SendTonTransferError } | { errorKey: RegularLangFnParameters } | undefined> {
  try {
    const answer = await invokeRequest(buildGiftOfferRequest(request), { shouldThrow: true });
    if (!answer) return undefined;

    const sale = buildApiWalletGiftOfferTx(answer);
    if (!sale) return { error: 'SEND_FAILED' };

    return await prepareWalletGiftMessages(sale, ownAddress, ownPublicKey);
  } catch (err: unknown) {
    const offerErrorKey = err instanceof RPCError ? getGiftOfferErrorKey(err.errorMessage, request.type) : undefined;
    if (offerErrorKey) return { errorKey: { key: offerErrorKey } };

    return buildGiftWalletPreparationError(err);
  }
}

function getGiftOfferErrorKey(errorMessage: string, type: ApiWalletGiftOfferRequest['type']) {
  switch (errorMessage) {
    case 'STARGIFT_ONCHAIN_OFFER_ALREADY_ACTIVE':
      return 'GiftOnchainOfferErrorActive';
    case 'STARGIFT_ONCHAIN_OFFER_INTENT_CONFLICT':
      return 'GiftOnchainOfferErrorIntent';
    case 'STARGIFT_ONCHAIN_OFFER_NOT_ACTIVE':
      return 'GiftOnchainOfferErrorInactive';
    case 'STARGIFT_ONCHAIN_SALE_ACTIVE':
      return type === 'accept' ? 'GiftOnchainOfferErrorOnSale' : undefined;
    default:
      return undefined;
  }
}

function buildGiftOfferRequest(request: ApiWalletGiftOfferRequest) {
  switch (request.type) {
    case 'create':
      return new GramJs.payments.SendStarGiftOnchainOffer({
        slug: request.slug, amount: request.amount, duration: request.duration, randomId: request.randomId,
      });
    case 'accept':
      return new GramJs.payments.AcceptStarGiftOnchainOffer({ offerMsgId: request.messageId });
    default:
      return new GramJs.payments.CancelStarGiftOnchainOffer({ offerMsgId: request.messageId });
  }
}

function buildGiftWalletPreparationError(
  err: unknown,
): { error: SendTonTransferError } | { errorKey: RegularLangFnParameters } {
  if (!(err instanceof RPCError)) return { errorKey: { key: 'ErrorTransactionCreation' } };
  // The server prepares an operation only for a wallet that can pay for it
  if (err.errorMessage === 'WALLET_INSUFFICIENT_BALANCE') return { error: 'INSUFFICIENT_FUNDS' };

  const key = getReadableErrorKey(err.errorMessage);
  if (key) return { errorKey: { key } };

  // An unknown server error code means nothing to the user, so the window does not show it
  const { messageKey } = wrapError(err);
  return { errorKey: messageKey.key === 'ErrorUnexpectedMessage' ? { key: 'ErrorTransactionCreation' } : messageKey };
}

async function prepareWalletGiftMessages(sale: ApiWalletGiftSale, ownAddress: string, ownPublicKey: string) {
  const state = await fetchToncenterWalletState(ownAddress);
  if (state && !state.isDeployed) {
    sale.gaslessMessages = undefined;
    sale.isGaslessAvailable = undefined;
  }
  const fee = state?.isSupportedContract ? await estimateFee(
    ownAddress,
    await buildUnsignedBatchTransferBodyBoc({
      messages: await parsePreparedMessages(sale.messages),
      seqno: state.seqno,
      now: getServerTime(),
    }),
    state.isDeployed ? undefined : await buildWalletInitBocs(deserializeBytes(ownPublicKey)),
  ) : undefined;

  return { ...sale, fee };
}

export async function sendWalletGiftSale({
  sale, isGasless, ownAddress, ownPublicKey, pendingSeqno, pendingValidUntil, words, password,
}: {
  sale: ApiWalletGiftSale;
  // Uses the gasless payload the user confirmed
  isGasless?: boolean;
  ownAddress: string;
  ownPublicKey: string;
  // See `ApiWalletSentTransfer`
  pendingSeqno?: number;
  pendingValidUntil?: number;
  words?: string[];
  password?: string;
}): Promise<SendTonTransferResult | undefined> {
  const own = parseTonTransferAddress(ownAddress);

  if (!own) {
    return { error: 'INVALID_ADDRESS' };
  }

  if (isGasless && !sale.gaslessMessages && !sale.isGaslessAvailable) {
    return { error: 'GASLESS_UNAVAILABLE' };
  }

  const seeds = await exportWalletSeeds({
    ownAddress, ownPublicKey, words, password,
  });

  if ('error' in seeds) {
    return seeds;
  }

  return sendPreparedMessages({
    messages: sale.messages,
    gaslessMessages: isGasless ? sale.gaslessMessages ?? sale.messages : undefined,
    own,
    ownAddress,
    seeds,
    pendingSeqno,
    pendingValidUntil,
    getCost: (fee) => getWalletGiftSaleCost(sale, fee, isGasless),
  });
}

// An error tells that there is no position: the server turned staking off for the user, which the app config reports
// with a delay, or the user has no ready wallet
export async function fetchWalletStakingInfo(): Promise<
  ApiWalletStakingInfo | { error: WalletStakingError } | undefined
> {
  try {
    const result = await invokeRequest(new GramJs.wallet.GetStakingInfo(), { shouldThrow: true });

    return result && buildApiWalletStakingInfo(result);
  } catch (err: unknown) {
    if (err instanceof RPCError && STAKING_INFO_RESET_ERRORS.has(err.errorMessage)) {
      return { error: STAKING_RPC_ERRORS[err.errorMessage] };
    }

    return undefined;
  }
}

// The server builds the message for the pool, and the wallet signs and sends it like any other transfer
export async function sendWalletStaking({
  operation, amount, isAll, ownAddress, ownPublicKey, pendingSeqno, pendingValidUntil, words, password,
}: {
  operation: ApiWalletStakingOperation;
  // Nanotons. To stake: what the wallet attaches, of which the pool keeps `STAKING_DEPOSIT_RESERVE_NANOS` for gas.
  // To unstake: what the pool pays out.
  amount: bigint;
  // The whole balance or the whole position: the server counts the amount itself and ignores `amount`
  isAll?: boolean;
  ownAddress: string;
  ownPublicKey: string;
  // See `ApiWalletSentTransfer`
  pendingSeqno?: number;
  pendingValidUntil?: number;
  words?: string[];
  password?: string;
}, onProgress?: (progress: ApiWalletStakingProgress) => void): Promise<SendWalletStakingResult | undefined> {
  const own = parseTonTransferAddress(ownAddress);

  if (!own) {
    return { error: 'INVALID_ADDRESS' };
  }

  // The keys come first, so a request for the 2FA password stops the operation before the pool prepares it
  const seeds = await exportWalletSeeds({
    ownAddress, ownPublicKey, words, password,
  });

  if ('error' in seeds) {
    return seeds;
  }

  const message = await prepareWalletStaking(operation, amount, ownAddress, isAll);

  if ('error' in message) {
    return message;
  }

  // A balance short of the request goes back to the form before the request takes a row in the history. The send
  // checks the balance again under the lock.
  if (!await getCanPayForStaking(message, ownAddress, seeds)) {
    return { error: 'INSUFFICIENT_FUNDS' };
  }

  // The request has a pending row from now on, so it gives up waiting for the lock before the row can expire
  const waitUntil = Date.now() + MAX_PENDING_TRANSFER_WAIT;
  onProgress?.({ attachedAmount: message.amount });

  return sendPreparedMessages({
    messages: [message],
    own,
    ownAddress,
    seeds,
    pendingSeqno,
    pendingValidUntil,
    waitUntil,
    getCost: (fee) => getStakingCost(message, fee),
    onBroadcast: (broadcast) => onProgress?.({ broadcast }),
  });
}

async function getCanPayForStaking(message: ApiWalletPreparedMessage, ownAddress: string, seeds: WalletSeeds) {
  const state = await fetchToncenterWalletState(ownAddress);

  // Without the state of the wallet, the send under the lock tells
  if (!state?.isSupportedContract) return true;

  // The address, and so the state init of a wallet not deployed yet, comes from the anchor key
  const fee = await estimateFee(
    ownAddress,
    await buildUnsignedBatchTransferBodyBoc({
      messages: await parsePreparedMessages([message]),
      seqno: state.seqno,
      now: getServerTime(),
    }),
    state.isDeployed ? undefined : await buildWalletInitBocs(await getEd25519PublicKey(seeds.anchor)),
  );

  return state.balance >= getStakingCost(message, fee);
}

// Nanotons a staking request takes from the wallet: the value the server set and the fee. Unlike
// `getBatchTransferCost`, the fee has no floor of `GRAM_TRANSFER_FEE_RESERVE`: the server sizes what staking everything
// leaves so that unstaking everything fits, and the floor would block that cycle. The reserve only stands in for a
// missing estimate.
function getStakingCost(message: ApiWalletPreparedMessage, fee?: bigint) {
  return message.amount + (fee ?? GRAM_TRANSFER_FEE_RESERVE);
}

// `requestedAmount` is the `amount` of the request: what a stake attaches, the reserve included, or what a request to
// unstake asks the pool to pay out. As in the Android app, a pool out of reach gets one more try after a pause.
async function prepareWalletStaking(
  operation: ApiWalletStakingOperation, requestedAmount: bigint, ownAddress: string, isAll?: boolean, isRetry?: boolean,
): Promise<ApiWalletPreparedMessage | { error: WalletStakingError }> {
  let prepared: GramJs.WalletStakingPrepared | undefined;

  try {
    prepared = await invokeRequest(operation === 'stake'
      ? new GramJs.wallet.Stake({ amount: requestedAmount, stakeAll: isAll || undefined })
      : new GramJs.wallet.Unstake({ amount: requestedAmount, withdrawAll: isAll || undefined }), { shouldThrow: true });
  } catch (err: unknown) {
    const error = (err instanceof RPCError && STAKING_RPC_ERRORS[err.errorMessage]) || 'SEND_FAILED';
    if (error !== 'STAKING_POOL_UNREACHABLE' || isRetry) return { error };

    await pause(STAKING_UNREACHABLE_RETRY_DELAY);

    return prepareWalletStaking(operation, requestedAmount, ownAddress, isAll, true);
  }

  if (!prepared || !parseTonTransferAddress(prepared.destination)) {
    return { error: 'SEND_FAILED' };
  }

  const { destination, body } = prepared;

  // The server sets the value to send, and the wallet sends it only within what the user confirmed. A stake attaches
  // the requested amount. Staking everything attaches what the server counts from the balance, but no more than the
  // requested amount, as the balance can grow after the user confirmed it. Either way the pool keeps the reserve out of
  // the stake, so a value within the reserve stakes nothing. A request to unstake attaches the cost of the burn,
  // whatever the amount to pay out.
  const value = operation === 'stake' && isAll ? getBigIntMin(prepared.value, requestedAmount) : prepared.value;
  const isValueExpected = operation === 'stake'
    ? value > STAKING_DEPOSIT_RESERVE_NANOS && (isAll || value === requestedAmount)
    : value <= STAKING_UNSTAKE_ATTACHED_MAX_NANOS;
  const payload = bufferToBase64(body);
  const bodyCell = await parseBoc(payload).catch(() => undefined);

  if (value <= 0n || value >= MAX_COINS || !isValueExpected || !bodyCell) {
    return { error: 'SEND_FAILED' };
  }

  // The wallet knows neither the address of the pool nor the opcode of a deposit, so a stake is signed as the server
  // sent it
  if (operation === 'unstake' && !checkUnstakeBody(bodyCell, ownAddress, payload)) {
    return { error: 'SEND_FAILED' };
  }

  return {
    // The pool and the jetton wallet are contracts, so a call that they refuse must come back with its value
    address: toBounceableAddress(destination),
    amount: value,
    payload,
  };
}

// A request to unstake is a TEP-74 `burn` that the jetton wallet of the user carries out. It must burn something, and
// its `response_destination` must be this wallet or `addr_none`: any other address would take the excess that should
// come back to the user. The rest of the body is signed as the server sent it.
function checkUnstakeBody(body: Cell, ownAddress: string, payload: string) {
  const burn = parseJettonBurnPayload(body);
  const refusal = !burn ? 'not a jetton burn'
    : burn.amount <= 0n ? 'the burned amount is zero'
      : burn.responseDestination && burn.responseDestination !== toRawAddress(ownAddress)
        ? 'the excess goes to another address' : undefined;

  if (refusal && DEBUG) {
    // eslint-disable-next-line no-console
    console.warn(`[wallet] The request to unstake was refused: ${refusal}`, { ...burn, payload });
  }

  return !refusal;
}

// The keys that sign for the wallet, from the phrase on this device or from the backup
async function exportWalletSeeds({
  ownAddress, ownPublicKey, words, password,
}: {
  ownAddress: string;
  ownPublicKey: string;
  words?: string[];
  password?: string;
}): Promise<WalletSeeds | { error: ExportSecretPhraseError | 'UNSUPPORTED_WALLET' }> {
  const exported = await exportWalletSecretPhrase({
    ownAddress, ownPublicKey, words, password,
  });

  if ('error' in exported) {
    return exported;
  }

  return await deriveWalletSeeds(exported.words, ownAddress, ownPublicKey) ?? { error: 'UNSUPPORTED_WALLET' };
}

// Signs the messages that the server prepared and gives them to the server to broadcast. With `gaslessMessages`, the
// server broadcasts either them through the relayer or `messages`, and the shared seqno lets only one execute.
function sendPreparedMessages({
  messages, gaslessMessages, own, ownAddress, seeds, pendingSeqno, pendingValidUntil, waitUntil, getCost, onBroadcast,
}: {
  messages: ApiWalletPreparedMessage[];
  gaslessMessages?: ApiWalletPreparedMessage[];
  own: TonAddress;
  ownAddress: string;
  seeds: WalletSeeds;
  // See `ApiWalletSentTransfer`
  pendingSeqno?: number;
  pendingValidUntil?: number;
  // The `Date.now()` past which the send gives up waiting for the lock, as `sendTonTransfer` does
  waitUntil?: number;
  // Nanotons the wallet needs, by the fee estimate of `messages`
  getCost: (fee?: bigint) => bigint;
  // From this point the transfer can be sent without an answer
  onBroadcast?: (broadcast: { bodyHashes: string[]; seqno: number; validUntil: number }) => void;
}): Promise<SendTonTransferResult | undefined> {
  const randomId = generateRandomBigInt();

  return runWalletSend(ownAddress, async () => {
    if (waitUntil !== undefined && Date.now() >= waitUntil) {
      return { error: 'TRANSFER_PENDING' };
    }

    const state = await fetchToncenterWalletState(ownAddress);

    if (!state) {
      return undefined;
    }

    if (isTransferPending(ownAddress, state.seqno, pendingSeqno, pendingValidUntil)
      || isTransferUnanswered(ownAddress, state.seqno)) {
      return { error: 'TRANSFER_PENDING' };
    }

    // The user may have replaced the wallet while this transfer waited for the lock. The key of the old wallet must
    // not send it.
    const current = await fetchWalletState();

    if (!current) {
      return undefined;
    }

    if (current.state?.address !== ownAddress) {
      return { error: 'WALLET_CHANGED' };
    }

    if (!state.isSupportedContract) {
      return { error: 'UNSUPPORTED_WALLET' };
    }

    // The relayer cannot deploy the wallet. A wallet that is not deployed yet pays the network fee itself.
    if (gaslessMessages && !state.isDeployed) {
      return { error: 'GASLESS_UNAVAILABLE' };
    }

    // The address, and so the state init of a wallet not deployed yet, comes from the anchor key
    const anchorPublicKey = await getEd25519PublicKey(seeds.anchor);
    const now = getServerTime();
    const params = {
      ownAddress: own,
      anchorPublicKey,
      shouldDeploy: !state.isDeployed,
      seqno: state.seqno,
      now,
      validUntil: now + TRANSFER_TTL_SECONDS,
    };
    const parsedMessages = await parsePreparedMessages(messages);
    const fee = await estimateFee(
      ownAddress,
      await buildUnsignedBatchTransferBodyBoc({ ...params, messages: parsedMessages }),
      state.isDeployed ? undefined : await buildWalletInitBocs(anchorPublicKey),
    );
    if (state.balance < getCost(fee)) {
      return { error: 'INSUFFICIENT_FUNDS' };
    }

    // The server broadcasts whichever of the two it chooses, and the shared seqno lets only one execute
    const dataNormal = await buildSignedBatchTransfer({
      ...params, messages: parsedMessages, secretSeed: seeds.signing,
    });
    const dataGasless = gaslessMessages ? await buildSignedInternalBatchTransfer({
      ...params,
      messages: await parsePreparedMessages(gaslessMessages),
      secretSeed: seeds.signing,
    }) : undefined;
    const bodyHashes = (dataGasless ? [dataNormal, dataGasless] : [dataNormal])
      .map(({ bodyHash }) => bufferToBase64(bodyHash));

    await rememberSentTransfer(ownAddress, params.seqno, params.validUntil);
    onBroadcast?.({ bodyHashes, seqno: params.seqno, validUntil: params.validUntil });

    try {
      const result = await sendTransferData(dataNormal.boc, dataGasless?.boc, randomId);
      const sent = buildApiWalletSentTransfer(result, { seqno: params.seqno, validUntil: params.validUntil });

      if (!sent) {
        await updateSentTransfer(ownAddress, params.seqno, { isUnanswered: true });
        return { error: 'SEND_FAILED', isSent: true, bodyHashes };
      }

      await markSentTransferAccepted(ownAddress, params.seqno);

      return sent;
    } catch (err: unknown) {
      forgetRefusedTransfer(ownAddress, params.seqno, err);

      if (isRelayerRefusal(err, dataGasless?.boc)) {
        return { error: 'GASLESS_UNAVAILABLE' };
      }

      if (err instanceof RPCError && err.errorMessage === 'WALLET_KEY_MISMATCH') {
        return { error: 'KEY_MISMATCH' };
      }

      return getIsServerRefusal(err) ? { error: 'SEND_FAILED' } : { error: 'SEND_FAILED', isSent: true, bodyHashes };
    }
  });
}

function parsePreparedMessages(messages: ApiWalletPreparedMessage[]) {
  return Promise.all(messages.map(async ({
    address, amount, mode, payload, stateInit,
  }) => {
    const to = parseAddress(address);
    if (!to) throw new Error('Invalid address');

    return {
      to,
      amount,
      mode,
      payload: payload ? await parseBoc(payload) : undefined,
      stateInit: stateInit
        ? await buildStateInit(await parseBoc(stateInit.code), await parseBoc(stateInit.data))
        : undefined,
    };
  }));
}

async function checkCollectibleTransferable(
  collectibleAddress: string, ownAddress: string,
): Promise<SendTonTransferError | undefined> {
  const result = await invokeTonApiRequest<NftItemsResponse>({
    endpoint: '/api/v3/nft/items',
    query: `address=${encodeURIComponent(collectibleAddress)}&limit=1`,
  });
  const item = result?.nft_items?.[0];

  if (!item || result?.error || toRawAddress(item.address) !== toRawAddress(collectibleAddress)) {
    return 'NFT_UNAVAILABLE';
  }

  if (item.init === false) {
    return 'NFT_NOT_INITIALIZED';
  }

  if (item.on_sale || item.sale_contract_address || item.auction_contract_address) {
    return 'NFT_ON_SALE';
  }

  if (!item.owner_address || toRawAddress(item.owner_address) !== toRawAddress(ownAddress)) {
    return 'NFT_NOT_OWNED';
  }

  return undefined;
}

// Two transfers prepared side by side would both pass the seqno check and go out on the same seqno, of
// which the contract executes only one. The lock is shared by the workers of every tab.
export async function runWalletSend<T>(ownAddress: string, send: () => Promise<T>): Promise<T> {
  const rawAddress = toRawAddress(ownAddress)!;
  await restoreSentTransfers();

  return navigator.locks.request(`${SEND_LOCK_PREFIX}${rawAddress}`, async () => {
    await syncSentTransfer(rawAddress);

    return send();
  });
}

// A worker started by another tab taking over has no records in memory yet
export async function loadSentTransfer(ownAddress: string) {
  await restoreSentTransfers();
  await syncSentTransfer(toRawAddress(ownAddress)!);
}

// Each tab's worker keeps its own copy; only IndexedDB is shared, so it is read once the lock is held
async function syncSentTransfer(rawAddress: string) {
  try {
    const sent = await WALLET_IDB_STORE.get<SentTransfer>(`${SENT_TRANSFER_KEY_PREFIX}${rawAddress}`);

    if (sent && getSentTransferExpiry(sent) > getServerTime()) {
      sentTransfers.set(rawAddress, sent);
    } else {
      sentTransfers.delete(rawAddress);
    }
  } catch {
    // The copy on hand is the best there is
  }
}

function restoreSentTransfers(): Promise<void> {
  sentTransfersRestored ||= (async () => {
    const now = getServerTime();
    const entries = await WALLET_IDB_STORE.entries().catch(() => []) as [string, SentTransfer][];

    for (const [key, sent] of entries) {
      if (!key.startsWith(SENT_TRANSFER_KEY_PREFIX)) continue;

      if (getSentTransferExpiry(sent) > now) {
        sentTransfers.set(key.slice(SENT_TRANSFER_KEY_PREFIX.length), sent);
      } else {
        void WALLET_IDB_STORE.del(key).catch(() => undefined);
      }
    }
  })();

  return sentTransfersRestored;
}

// A rotation is kept for the margin past its expiry, until which the chain may still turn out to have taken it
function getSentTransferExpiry({ validUntil, isKeyRotation }: SentTransfer) {
  return isKeyRotation ? validUntil + KEY_ROTATION_EXPIRY_MARGIN : validUntil;
}

// The record is written before the request is sent. A request can reach the server even when its answer is lost or the
// worker stops before the answer. A key rotation and a message that is only signed for a dApp never get the mark of an
// answer. So these two block the next transfers only while the seqno is the same.
export async function rememberSentTransfer(
  ownAddress: string, seqno: number, validUntil: number, isKeyRotation?: boolean, isSignedOnly?: boolean,
) {
  const rawAddress = toRawAddress(ownAddress)!;
  const previous = sentTransfers.get(rawAddress);
  // A rotation past its expiry may still land within the margin, and a message on the same seqno only executes
  // if it does not. So the record keeps counting as a rotation, or a key read would stop waiting for it.
  const replacedRotation = previous?.isKeyRotation && previous.seqno === seqno
    ? { seqno, validUntil: previous.validUntil, isKeyRotation: true }
    : undefined;
  const sent: SentTransfer = {
    seqno,
    validUntil,
    isKeyRotation: isKeyRotation || Boolean(replacedRotation),
    isUnanswered: !isKeyRotation && !isSignedOnly,
    replacedRotation,
  };
  sentTransfers.set(rawAddress, sent);
  await WALLET_IDB_STORE.set(`${SENT_TRANSFER_KEY_PREFIX}${rawAddress}`, sent).catch(() => undefined);
}

export function markSentTransferAccepted(ownAddress: string, seqno: number) {
  return updateSentTransfer(ownAddress, seqno, { isAccepted: true, isUnanswered: false });
}

async function updateSentTransfer(ownAddress: string, seqno: number, update: Partial<SentTransfer>) {
  const rawAddress = toRawAddress(ownAddress)!;
  const sent = sentTransfers.get(rawAddress);
  if (sent?.seqno !== seqno) return;

  const updated = { ...sent, ...update };
  sentTransfers.set(rawAddress, updated);
  await WALLET_IDB_STORE.set(`${SENT_TRANSFER_KEY_PREFIX}${rawAddress}`, updated).catch(() => undefined);
}

// Removes the record only when the server refused the transfer: then the message was never sent. After a timeout or a
// lost connection nobody knows if it was sent, so the record stays until it expires and blocks the next transfers. A
// refusal says nothing about the key rotation that this message replaced, so the rotation record is restored.
export function forgetRefusedTransfer(ownAddress: string, seqno: number, err: unknown) {
  if (!getIsServerRefusal(err)) {
    void updateSentTransfer(ownAddress, seqno, { isUnanswered: true });
    return;
  }

  const rawAddress = toRawAddress(ownAddress)!;
  const sent = sentTransfers.get(rawAddress);
  if (sent?.seqno !== seqno) return;

  const key = `${SENT_TRANSFER_KEY_PREFIX}${rawAddress}`;

  if (sent.replacedRotation) {
    sentTransfers.set(rawAddress, sent.replacedRotation);
    void WALLET_IDB_STORE.set(key, sent.replacedRotation).catch(() => undefined);
    return;
  }

  sentTransfers.delete(rawAddress);
  void WALLET_IDB_STORE.del(key).catch(() => undefined);
}

// A second message now would go out on the next seqno and spend twice once the first executes
export function isTransferPending(
  ownAddress: string, seqno: number, pendingSeqno?: number, pendingValidUntil?: number,
) {
  const now = getServerTime();
  const sent = sentTransfers.get(toRawAddress(ownAddress)!);

  return (seqno === pendingSeqno && pendingValidUntil !== undefined && now < pendingValidUntil)
    || (seqno === sent?.seqno && now < sent.validUntil);
}

// A transfer without an answer from the server may still go through. If the user repeats a payment that looked lost,
// the new transfer would pay a second time. So such a transfer blocks the next ones until it expires, even after the
// seqno moves on: the chain may have already taken it.
export function isTransferUnanswered(ownAddress: string, seqno: number) {
  const sent = sentTransfers.get(toRawAddress(ownAddress)!);
  if (!sent || getServerTime() >= sent.validUntil) return false;

  return sent.isUnanswered || (seqno === sent.seqno && !sent.isAccepted);
}

// Tells whether the server surely did not send the transfer, so it is safe to try again. An error code below 500
// means the server rejected the request. Code 500 (internal error) and a timeout (negative code) can come after the
// server has already sent the transfer, so the result is unknown and a second try could pay twice.
export function getIsServerRefusal(err: unknown) {
  return err instanceof RPCError && err.code > 0 && err.code < SERVER_ERROR_CODE;
}

// The server broadcasts whichever message of the pair it chooses
export async function sendTransferData(
  dataNormal: Uint8Array<ArrayBuffer>, dataGasless: Uint8Array<ArrayBuffer> | undefined, randomId: bigint,
  toUser?: ApiUser, localMessage?: ApiMessage,
): Promise<GramJs.TypeUpdates> {
  const result = await invokeRequest(new GramJs.wallet.SendTransfer({
    dataNormal,
    dataGasless,
    userId: toUser ? buildInputUser(toUser.id, toUser.accessHash) : new GramJs.InputUserEmpty(),
    randomId,
  }), {
    shouldThrow: true,
    // The answer carries the server's copy of the local message, so the chat would show the transfer twice
    // if it were applied before the local message takes the server's id
    shouldIgnoreUpdates: Boolean(localMessage),
  });

  if (!result) {
    throw new Error('SEND_FAILED');
  }

  if (localMessage) {
    const hasMessageId = 'updates' in result
      && result.updates.some((update) => update instanceof GramJs.UpdateMessageID);

    // Without `UpdateMessageID` nothing replaces the local message, and it would stay in the sending state
    if (!hasMessageId) {
      sendApiUpdate({ '@type': 'deleteMessages', ids: [localMessage.id], chatId: localMessage.chatId });
    }

    handleLocalMessageUpdate(localMessage, result);
  }

  return result;
}

function isRelayerRefusal(err: unknown, dataGasless: Uint8Array | undefined) {
  return Boolean(dataGasless) && err instanceof RPCError && err.errorMessage === 'WALLET_TRANSFER_SEND_FAILED';
}

// The phrase must derive to the account's `WalletTg` address and, when the server's key is known, sign
// with it: a phrase left behind by a rotation on another device lands on the address but cannot sign
async function deriveKeysForWallet(
  words: string[], ownAddress: string, ownPublicKey?: string,
): Promise<WalletKeys | undefined> {
  const seeds = await deriveWalletSeeds(words, ownAddress, ownPublicKey);

  return seeds && { seed: seeds.signing, publicKey: await getEd25519PublicKey(seeds.signing) };
}

export async function validateWalletPhrase({ words, ownAddress, ownPublicKey }: {
  words: string[];
  ownAddress?: string;
  ownPublicKey?: string;
}): Promise<boolean> {
  return Boolean(ownAddress
    ? await deriveWalletSeeds(words, ownAddress, ownPublicKey)
    : await deriveImportedWalletSeeds(words));
}

export async function derivePhraseWalletAddress({ words }: { words: string[] }): Promise<string | undefined> {
  const seeds = await deriveImportedWalletSeeds(words);

  return seeds && deriveWalletAddress(await getEd25519PublicKey(seeds.anchor));
}

export async function deriveWalletSeeds(
  words: string[], ownAddress: string, ownPublicKey?: string,
): Promise<WalletSeeds | undefined> {
  const own = parseAddress(ownAddress);

  if (!own) {
    return undefined;
  }

  // A wallet brought from outside has either a BIP-39 or a tonlib phrase; the address check picks the scheme
  const schemes = [deriveBip39MnemonicSeeds, deriveTonMnemonicSeeds];
  if (words.length === COMPOSITE_WORD_COUNT) schemes.push(deriveWholeBip39MnemonicSeeds);

  for (const deriveSeeds of schemes) {
    const seeds = await deriveSeeds(words);
    const derived = parseAddress(await deriveWalletAddress(await getEd25519PublicKey(seeds.anchor)));

    if (!derived || derived.workchain !== own.workchain || !buffersEqual(derived.hash, own.hash)) {
      continue;
    }

    const publicKey = await getEd25519PublicKey(seeds.signing);

    if (ownPublicKey && !buffersEqual(publicKey, deserializeBytes(ownPublicKey))) {
      if (DEBUG) {
        // eslint-disable-next-line no-console
        console.warn('[wallet] The phrase lands on the address, but its signing key is not the one the server reports');
      }

      return undefined;
    }

    return seeds;
  }

  if (DEBUG) {
    // eslint-disable-next-line no-console
    console.warn(
      `[wallet] The exported phrase (${words.length} words) derives to a different address than the server reports`,
    );
  }

  return undefined;
}

// GramJS reads TL strings as UTF-8 text, which mangles random bytes, so the share is read by hand
function parseDecryptedKeyPart(payload: Uint8Array): Uint8Array {
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);

  if (payload.length <= TL_ID_LENGTH || view.getUint32(0, true) !== DECRYPTED_KEY_PART_ID) {
    throw new Error('Unexpected secret phrase part payload');
  }

  let offset = TL_ID_LENGTH;
  let length = payload[offset];
  offset += 1;

  if (length === TL_LONG_STRING_MARKER) {
    if (payload.length < offset + 3) {
      throw new Error('Unexpected secret phrase part payload');
    }

    length = payload[offset] + (payload[offset + 1] << 8) + (payload[offset + 2] << 16);
    offset += 3;
  }

  if (offset + length > payload.length) {
    throw new Error('Unexpected secret phrase part payload');
  }

  return payload.slice(offset, offset + length);
}

// A phrase longer than the server's fixed width cannot be the server's, so there is nothing to back up
function padMnemonicBytes(phraseBytes: Uint8Array): Uint8Array<ArrayBuffer> | undefined {
  if (phraseBytes.length > MNEMONIC_PADDED_LENGTH) {
    return undefined;
  }

  const padded = new Uint8Array(MNEMONIC_PADDED_LENGTH).fill(MNEMONIC_PADDING_BYTE);
  padded.set(phraseBytes);

  return padded;
}

// Any subset short of the full set reveals nothing
function splitIntoShares(secret: Uint8Array, count: number): Uint8Array[] {
  const shares = Array.from({ length: count - 1 }, () => crypto.getRandomValues(new Uint8Array(secret.length)));
  const last = secret.map((byte, index) => shares.reduce((sum, share) => sum ^ share[index], byte));

  return [...shares, last];
}

function buildDecryptedKeyPart(share: Uint8Array): Uint8Array<ArrayBuffer> {
  const isLong = share.length >= TL_LONG_STRING_MARKER;
  const headerLength = TL_ID_LENGTH + (isLong ? 4 : 1);
  const result = new Uint8Array(Math.ceil((headerLength + share.length) / 4) * 4);
  new DataView(result.buffer).setUint32(0, DECRYPTED_KEY_PART_ID, true);

  if (isLong) {
    result[TL_ID_LENGTH] = TL_LONG_STRING_MARKER;
    result[TL_ID_LENGTH + 1] = share.length & 0xff;
    result[TL_ID_LENGTH + 2] = (share.length >> 8) & 0xff;
    result[TL_ID_LENGTH + 3] = (share.length >> 16) & 0xff;
  } else {
    result[TL_ID_LENGTH] = share.length;
  }

  result.set(share, headerLength);

  return result;
}

function xorBytes(parts: Uint8Array[]): Uint8Array {
  const [first, ...rest] = parts;

  if (rest.some((part) => part.length !== first.length)) {
    throw new Error('Mismatched secret phrase parts');
  }

  return first.map((byte, index) => rest.reduce((sum, part) => sum ^ part[index], byte));
}

// Nanotons by raw address; toncenter leaves out the addresses the chain has never seen
export async function fetchWalletBalances({ addresses }: { addresses: string[] }) {
  const result = await invokeTonApiRequest<AccountStatesResponse>({
    endpoint: '/api/v3/accountStates',
    query: addresses.map((address) => `address=${encodeURIComponent(address)}`).join('&'),
  });

  if (!result || result.error) {
    return undefined;
  }

  const balancesByRaw = Object.fromEntries((result.accounts || []).map((account) => (
    [account.address?.toLowerCase(), BigInt(account.balance || 0)]
  )));

  return Object.fromEntries(addresses.map((address) => [address, balancesByRaw[toRawAddress(address)!] ?? 0n]));
}

// A wallet that is not deployed has no getter to ask and is left out
export async function fetchWalletPublicKeys({ addresses }: { addresses: string[] }) {
  const keys = await Promise.all(addresses.map(fetchWalletPublicKey));

  return Object.fromEntries(addresses.flatMap((address, index) => (
    keys[index] ? [[address, serializeBytes(keys[index])]] : []
  )));
}

// Toncenter does not recognize `WalletTg` as a wallet, so the state comes from the raw account and
// the seqno from the contract's getter
export async function fetchToncenterWalletState(address: string) {
  const result = await invokeTonApiRequest<AccountStatesResponse>({
    endpoint: '/api/v3/accountStates',
    query: `address=${encodeURIComponent(address)}`,
  });

  if (!result || result.error) {
    return undefined;
  }

  const account = result.accounts?.[0];

  // Toncenter omits accounts the chain has never seen: a fresh wallet
  if (!account) {
    return {
      isDeployed: false, seqno: 0, balance: 0n, isSupportedContract: true,
    };
  }

  const isDeployed = account.status === 'active';
  const isSupportedContract = !isDeployed || account.code_hash === WALLET_TG_CODE_HASH;

  // A foreign contract has no `seqno` getter
  const seqno = isDeployed && isSupportedContract ? await fetchWalletSeqno(address) : 0;

  if (seqno === undefined) {
    return undefined;
  }

  // `number` would round a balance past `Number.MAX_SAFE_INTEGER` nanotons
  return {
    isDeployed,
    seqno,
    balance: BigInt(account.balance || 0),
    isSupportedContract,
  };
}

async function fetchWalletSeqno(address: string): Promise<number | undefined> {
  const value = await runWalletGetter(address, 'seqno');

  return value === undefined ? undefined : Number(value);
}

// The server also knows the key of a wallet not deployed yet
async function fetchRecipientPublicKey(address: string): Promise<Uint8Array<ArrayBuffer> | undefined> {
  const result = await fetchWalletUserAddresses({ addresses: [address] });
  const recipient = result && !('error' in result) ? result.byAddress[toNonBounceableAddress(address)] : undefined;

  if (recipient && recipient.publicKey) {
    return deserializeBytes(recipient.publicKey);
  }

  return fetchWalletPublicKey(address);
}

async function fetchWalletPublicKey(address: string): Promise<Uint8Array<ArrayBuffer> | undefined> {
  const value = await runWalletGetter(address, 'get_public_key');

  if (value === undefined) {
    return undefined;
  }

  return bufferFromHex(BigInt(value).toString(16).padStart(PUBLIC_KEY_LENGTH * 2, '0'));
}

async function runWalletGetter(address: string, method: string): Promise<string | undefined> {
  const result = await invokeTonApiRequest<RunGetMethodResponse>({
    endpoint: '/api/v3/runGetMethod',
    payload: JSON.stringify({ address, method, stack: [] }),
    isPost: true,
  });

  const value = result?.stack?.[0]?.value;

  return result?.error || result?.exit_code !== 0 ? undefined : value;
}

// Toncenter answers with no row at all for an address never used; `undefined` means it could not be asked
export async function checkIsAddressActive(address: string): Promise<boolean | undefined> {
  const result = await invokeTonApiRequest<AccountStatesResponse>({
    endpoint: '/api/v3/accountStates',
    query: `address=${encodeURIComponent(address)}`,
  });

  if (!result || result.error) {
    return undefined;
  }

  return result.accounts?.[0]?.status === 'active';
}

// `endpoint` is a full path from https://toncenter.com/api/v3/index.html, e.g. `/api/v3/masterchainInfo`;
// a bare name is rejected with `ENDPOINT_INVALID`
async function invokeTonApiRequest<T = AnyLiteral>(params: TonApiRequestParams): Promise<T | undefined> {
  let timeout: number | undefined;

  try {
    return await Promise.race([
      requestTonApi<T>(params),
      new Promise<undefined>((resolve) => {
        timeout = self.setTimeout(resolve, TON_API_REQUEST_TIMEOUT);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

async function requestTonApi<T>({
  endpoint, query, payload, isPost,
}: TonApiRequestParams): Promise<T | undefined> {
  const dcId = await getClient().getWebfileDcId();

  const result = await invokeRequest(new GramJs.toncenter.PerformApiRequest({
    post: isPost || undefined,
    endpoint,
    query,
    payload,
  }), { dcId });

  if (!result) {
    return undefined;
  }

  // A proxy error can return HTML instead of JSON
  try {
    return JSON.parse(result.response.data) as T;
  } catch {
    return undefined;
  }
}

export function watchWalletActivity({ address }: { address: string }) {
  watchAddressActivity({
    address,
    fetchUrl: fetchStreamingUrl,
    onActivity: () => sendApiUpdate({ '@type': 'updateWalletActivity' }),
  });
}

export function unwatchWalletActivity() {
  unwatchAddressActivity();
}

async function fetchStreamingUrl() {
  // A failure is retried by the stream, so it must not reach the user as an error dialog
  const streaming = await invokeRequest(new GramJs.toncenter.GetStreamingUrl(), { shouldIgnoreErrors: true });

  // The URL carries a secret that stops working at `expires`
  return streaming && { url: streaming.url, lifetimeMs: (streaming.expires - getServerTime()) * 1000 };
}
