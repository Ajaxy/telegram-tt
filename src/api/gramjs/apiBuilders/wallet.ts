import { Api as GramJs } from '../../../lib/gramjs';

import type {
  ApiMediaAreaCoordinates,
  ApiOnrampSession,
  ApiTonConnectRequest,
  ApiTonConnectSession,
  ApiWalletCard,
  ApiWalletCardSticker,
  ApiWalletCollectible,
  ApiWalletGaslessInfo,
  ApiWalletGiftSale,
  ApiWalletOnchainGiftAction,
  ApiWalletPreparedMessage,
  ApiWalletSentTransfer,
  ApiWalletStakingAction,
  ApiWalletStakingInfo,
  ApiWalletStateResult,
  ApiWalletTransaction,
  ApiWalletTransactionPeer,
} from '../../types';

import { toNonBounceableAddress, toRawAddress } from '../../../lib/ton/address';
import { SEND_MODE_CARRY_ALL_BALANCE, WALLET_MAX_BATCH_MESSAGES } from '../../../lib/ton/wallet';
import { bufferToBase64 } from '../../../util/encoding/buffer';
import { getBigIntAbs } from '../../../util/numbers';
import { addWebDocumentToLocalDb } from '../helpers/localDb';
import { serializeBytes } from '../helpers/misc';
import { buildApiStarGift } from './gifts';
import { buildApiWebDocument } from './messageContent';
import { buildApiPeerId } from './peers';
import { buildApiMediaAreaCoordinates } from './stories';

const FRAGMENT_NFT_HOST = 'nft.fragment.com';
const MAX_PERCENT = 100;
const MAX_SEND_MODE = 255;
const FRAGMENT_URL = 'https://fragment.com';
const FRAGMENT_METADATA_EXTENSION = '.json';
// Usernames and numbers come only from these Telegram collections: anyone can point an item's metadata at Fragment
const FRAGMENT_COLLECTION_TYPES: Record<string, 'username' | 'number'> = {
  '0:80d78a35f955a14b679faa887ff4cd5bfc0f43b4a4eea2a7e6927f3701b273c2': 'username',
  '0:0e41dc1dc3c9067ed24248580e12b3359818d83dee0304fabcf80845eafafdb2': 'number',
};
const FRAGMENT_GIFT_URL = `https://${FRAGMENT_NFT_HOST}/gift/`;

export function buildApiTonConnectSession(session: GramJs.TonConnectSession): ApiTonConnectSession {
  // A document without the proxy would be downloaded straight from the dApp's host, which then sees the user's IP
  const icon = session.manifest?.icon instanceof GramJs.WebDocument ? session.manifest.icon : undefined;

  if (icon) {
    addWebDocumentToLocalDb(icon);
  }

  return {
    id: session.id.toString(),
    dappClientId: session.dappClientId,
    clientId: session.clientId,
    nonce: serializeBytes(session.nonce),
    manifest: session.manifest && {
      url: session.manifest.url,
      name: session.manifest.name,
      icon: buildApiWebDocument(icon),
    },
    manifestError: session.manifestError,
    isPending: session.pending,
    isClosing: session.closing,
    isClosed: session.closed,
    date: session.date,
  };
}

export function buildApiTonConnectRequest(request: GramJs.TonConnectRequest): ApiTonConnectRequest {
  return {
    sessionId: request.sessionId.toString(),
    msgId: request.msgId,
    body: serializeBytes(request.body),
    expires: request.expires,
    topic: request.topic,
    traceId: request.traceId,
  };
}

// An empty state without the `creating` flag is treated the same: the wallet is on its way either way
export function buildApiWalletStateResult(state: GramJs.TypeWalletState): ApiWalletStateResult {
  if (!(state instanceof GramJs.WalletState)) {
    return { status: 'provisioning' };
  }

  return {
    status: 'ready',
    state: {
      address: toNonBounceableAddress(state.address),
      publicKey: serializeBytes(state.publicKey),
      balance: state.balance,
      isBackupEnabled: state.backupEnabled,
      canExportPhrase: state.canExportPhrase,
      canEnableBackup: state.canEnableBackup,
    },
  };
}

export function buildApiWalletTransaction(transaction: GramJs.WalletTransaction): ApiWalletTransaction {
  // With the flag set, `comment` holds the base64 payload
  const isCommentEncrypted = transaction.commentEncrypted;
  const peer = buildApiWalletTransactionPeer(transaction.peer);
  // Telegram writes a service reference such as `Ref#qpK1nO11N` into the comment of a gift it moves. The native apps
  // do not show it.
  const comment = peer.type === 'telegramGift' ? undefined : transaction.comment;

  return {
    id: transaction.id,
    isIncoming: Boolean(transaction.incoming),
    isFailed: transaction.failed,
    isGasless: transaction.gasless,
    isKeyChange: transaction.keyChange,
    peer,
    // The server signs the amount by direction, but `ApiWalletTransaction` keeps it positive
    amount: getBigIntAbs(transaction.amount),
    fee: transaction.fee,
    comment: isCommentEncrypted ? undefined : comment,
    encryptedComment: isCommentEncrypted ? comment : undefined,
    txHash: transaction.txHash,
    timestamp: transaction.date,
    collectible: transaction.nft && buildApiWalletCollectible(transaction.nft),
  };
}

function buildApiWalletTransactionPeer(peer: GramJs.TypeWalletTransactionPeer): ApiWalletTransactionPeer {
  if (peer instanceof GramJs.WalletTransactionPeerUser) {
    return {
      type: 'user',
      userId: buildApiPeerId(peer.userId, 'user'),
      address: toNonBounceableAddress(peer.address),
      domain: peer.domain,
    };
  }

  if (peer instanceof GramJs.WalletTransactionPeerAddress) {
    return { type: 'address', address: toNonBounceableAddress(peer.address), domain: peer.domain };
  }

  if (peer instanceof GramJs.WalletTransactionPeerOnramp) {
    return {
      type: 'onramp',
      address: toNonBounceableAddress(peer.address),
      domain: peer.domain,
      providerName: peer.providerName,
    };
  }

  if (peer instanceof GramJs.WalletTransactionPeerChannel) {
    return {
      type: 'channel',
      channelId: buildApiPeerId(peer.channelId, 'channel'),
      address: toNonBounceableAddress(peer.address),
      domain: peer.domain,
    };
  }

  if (peer instanceof GramJs.WalletTransactionPeerTelegramGift) {
    return { type: 'telegramGift', isOwnProfile: peer.ownProfile };
  }

  if (peer instanceof GramJs.WalletTransactionPeerOnchainGift) {
    const action = buildApiWalletOnchainGiftAction(peer.action);

    return action ? { type: 'onchainGift', action } : { type: 'unsupported' };
  }

  if (peer instanceof GramJs.WalletTransactionPeerStaking) {
    const action = buildApiWalletStakingAction(peer.action);

    return action ? { type: 'staking', action } : { type: 'unsupported' };
  }

  return { type: 'unsupported' };
}

function buildApiWalletStakingAction(action: GramJs.TypeWalletStakingAction): ApiWalletStakingAction | undefined {
  if (action instanceof GramJs.WalletStakingActionDeposit) return 'deposit';

  if (action instanceof GramJs.WalletStakingActionWithdraw) return 'withdraw';

  if (action instanceof GramJs.WalletStakingActionWithdrawPending) return 'withdrawPending';

  return undefined;
}

export function buildApiWalletStakingInfo(info: GramJs.WalletStakingInfo): ApiWalletStakingInfo {
  return {
    isHalted: info.halted,
    areDepositsClosed: info.depositsClosed,
    apr: info.apr,
    staked: info.staked,
    available: info.available,
    pending: info.pendingTon,
    roundClosesAt: info.roundClosesAt,
  };
}

function buildApiWalletOnchainGiftAction(
  action: GramJs.TypeWalletOnchainGiftAction,
): ApiWalletOnchainGiftAction | undefined {
  if (action instanceof GramJs.WalletOnchainGiftActionBuy) return { type: 'buy' };

  if (action instanceof GramJs.WalletOnchainGiftActionChangePrice) {
    return { type: 'changePrice', oldPrice: action.oldPrice, newPrice: action.newPrice };
  }

  if (action instanceof GramJs.WalletOnchainGiftActionDelist) return { type: 'delist' };

  if (action instanceof GramJs.WalletOnchainGiftActionOfferCreate) return { type: 'offerCreate', price: action.price };

  if (action instanceof GramJs.WalletOnchainGiftActionOfferAccept) {
    return { type: 'offerAccept', isBuyer: action.buyer, price: action.price };
  }

  if (action instanceof GramJs.WalletOnchainGiftActionOfferCancel) return { type: 'offerCancel', price: action.price };

  if (action instanceof GramJs.WalletOnchainGiftActionOfferDecline) {
    return { type: 'offerDecline', price: action.price };
  }

  if (action instanceof GramJs.WalletOnchainGiftActionOfferExpire) return { type: 'offerExpire', price: action.price };

  return undefined;
}

// The wallet preserves the server's message order, values and send modes
export function buildApiWalletGiftSale(
  sale: GramJs.payments.TypeStarGiftOnchainSalePayload,
): ApiWalletGiftSale | undefined {
  if (sale instanceof GramJs.payments.StarGiftOnchainSalePayload) {
    return {
      messages: [{ address: sale.nftAddress, amount: sale.amount, payload: bufferToBase64(sale.payload) }],
      isGaslessAvailable: sale.gaslessAvailable,
    };
  }

  const messages = buildApiWalletPreparedMessages(sale.messages);
  if (!messages?.length) return undefined;

  const gaslessMessages = sale.gaslessMessages && buildApiWalletPreparedMessages(sale.gaslessMessages);

  return { messages, gaslessMessages: gaslessMessages?.length ? gaslessMessages : undefined, isFixedSale: true };
}

export function buildApiWalletGiftOfferTx(tx: GramJs.payments.StarGiftOnchainOfferTx): ApiWalletGiftSale | undefined {
  const messages = buildApiWalletPreparedMessages([tx.message]);
  if (!messages) return undefined;

  const gaslessMessages = tx.gaslessMessage && buildApiWalletPreparedMessages([tx.gaslessMessage]);

  return {
    messages,
    gaslessMessages,
    offerExpiresAt: tx.expiresAt,
    offerFine: tx.fine,
  };
}

function buildApiWalletPreparedMessages(
  messages: GramJs.payments.TypeStarGiftOnchainOfferTxMessage[],
): ApiWalletPreparedMessage[] | undefined {
  // A gift quote cannot bound a carry-all transfer, which ignores the server's `value`
  if (messages.length > WALLET_MAX_BATCH_MESSAGES
    || messages.some(({ mode, value }) => !Number.isInteger(mode) || mode < 0 || mode > MAX_SEND_MODE
      || (mode & SEND_MODE_CARRY_ALL_BALANCE) !== 0 || value < 0n)) {
    return undefined;
  }

  return messages.map(({
    destination, value, mode, body, initState,
  }) => ({
    address: destination,
    amount: value,
    mode,
    payload: bufferToBase64(body),
    stateInit: initState && { code: bufferToBase64(initState.code), data: bufferToBase64(initState.data) },
  }));
}

// The outcome travels inside the `Updates` answer; the other updates in it are dispatched as usual
export function buildApiWalletSentTransfer(
  updates: GramJs.TypeUpdates, { seqno, validUntil }: { seqno: number; validUntil: number },
): ApiWalletSentTransfer | undefined {
  const sent = 'updates' in updates
    ? updates.updates.find((update) => update instanceof GramJs.UpdateSentWalletTransaction)
    : 'update' in updates && updates.update instanceof GramJs.UpdateSentWalletTransaction
      ? updates.update
      : undefined;

  if (!sent) {
    return undefined;
  }

  return {
    msgHash: sent.msgHash,
    seqno,
    validUntil,
    isGasless: sent.gasless,
    transaction: sent.transaction && buildApiWalletTransaction(sent.transaction),
  };
}

export function buildApiWalletGaslessInfo(info: GramJs.UpdateWalletGaslessInfo): ApiWalletGaslessInfo {
  return {
    isAvailable: info.available,
    left: info.left,
    resetAt: info.resetAt,
    minAmount: info.minAmount,
    relayerAddress: info.relayerAddress,
  };
}

export function buildApiWalletCollectible(item: GramJs.wallet.NftItem): ApiWalletCollectible {
  const {
    address, name, description, attributes, contentUrl,
  } = item;

  // Only a proxied document is shown, so the client never reaches the NFT host itself
  const image = item.image instanceof GramJs.WebDocument ? item.image : undefined;
  const imageSmall = item.imageSmall instanceof GramJs.WebDocument ? item.imageSmall : undefined;
  if (image) addWebDocumentToLocalDb(image);

  if (imageSmall) addWebDocumentToLocalDb(imageSmall);

  const base = {
    address: buildNftAddressKey(address),
    name,
    description,
    attributes: attributes?.map(({ traitType, value }) => ({ traitType, value })),
    image: buildApiWebDocument(image),
    imageSmall: buildApiWebDocument(imageSmall),
    // An item without a page of its own is sold from the Fragment home page
    fragmentUrl: buildFragmentUrl(contentUrl?.url) || FRAGMENT_URL,
  };
  const gift = buildUniqueGiftFromNft(item);
  const type = gift ? 'gift' : getCollectibleType(item);

  return type === 'gift' ? { ...base, type, gift } : { ...base, type };
}

// As in the iOS app, a malformed card is cleaned up: a repeated NFT keeps only its last sticker, and the background must
// be one of the stickers
export function buildApiWalletCard(card: GramJs.wallet.Card): ApiWalletCard {
  const {
    address, balance, stickers, bgNftItem,
  } = card;

  const builtStickers = stickers?.map(buildApiWalletCardSticker).filter(Boolean);
  const uniqueStickers = builtStickers?.filter((sticker, i) => (
    !builtStickers.slice(i + 1).some(({ address: nftAddress }) => nftAddress === sticker.address)
  ));
  const backgroundAddress = bgNftItem && buildNftAddressKey(bgNftItem.address);

  return {
    address: toNonBounceableAddress(address),
    balance,
    stickers: uniqueStickers,
    backgroundAddress: uniqueStickers?.some(({ address: nftAddress }) => nftAddress === backgroundAddress)
      ? backgroundAddress
      : undefined,
  };
}

// A sticker shows the model of a collectible gift, so an NFT of another kind has nothing to draw
function buildApiWalletCardSticker({ coordinates, nft }: GramJs.wallet.CardSticker): ApiWalletCardSticker | undefined {
  const gift = buildUniqueGiftFromNft(nft);
  const area = buildApiMediaAreaCoordinates(coordinates);
  if (!gift || !getIsValidStickerArea(area)) return undefined;

  return {
    address: buildNftAddressKey(nft.address),
    coordinates: area,
    gift,
  };
}

function getIsValidStickerArea({
  x, y, width, height, rotation, radius,
}: ApiMediaAreaCoordinates) {
  return [x, y, width, height, rotation].every(Number.isFinite)
    && x >= 0 && x <= MAX_PERCENT && y >= 0 && y <= MAX_PERCENT
    && width > 0 && width <= MAX_PERCENT && height > 0 && height <= MAX_PERCENT
    && (radius === undefined || (Number.isFinite(radius) && radius >= 0));
}

// One NFT comes in different address forms from different lists, so every list keeps the raw form, as in the iOS app
function buildNftAddressKey(address: string) {
  return toRawAddress(address) ?? address;
}

function buildUniqueGiftFromNft(nft: GramJs.wallet.NftItem) {
  const gift = nft.gift && buildApiStarGift(nft.gift);

  return gift?.type === 'starGiftUnique' ? gift : undefined;
}

function getCollectibleType(item: GramJs.wallet.NftItem): ApiWalletCollectible['type'] {
  const collectionAddress = item.collectionAddress && toRawAddress(item.collectionAddress);
  const collectionType = collectionAddress && FRAGMENT_COLLECTION_TYPES[collectionAddress];
  if (collectionType) return collectionType;

  return [item.contentUrl?.url, item.image?.url].some((url) => url?.startsWith(FRAGMENT_GIFT_URL)) ? 'gift' : 'other';
}

// The item's page is at the metadata path (`nft.fragment.com/<path>.json`) on `fragment.com`
function buildFragmentUrl(metadataUrl?: string): string | undefined {
  if (!metadataUrl) return undefined;

  try {
    const { protocol, hostname, pathname } = new URL(metadataUrl);

    if ((protocol !== 'https:' && protocol !== 'http:') || hostname !== FRAGMENT_NFT_HOST
      || !pathname.endsWith(FRAGMENT_METADATA_EXTENSION)) {
      return undefined;
    }

    return `${FRAGMENT_URL}${pathname.slice(0, -FRAGMENT_METADATA_EXTENSION.length)}`;
  } catch {
    return undefined;
  }
}

export function buildApiOnrampSession(session: GramJs.OnrampSession): ApiOnrampSession {
  return {
    provider: session.provider,
    sessionId: session.sessionId,
    url: session.url,
    expiresDate: session.expiresDate,
  };
}
