import type {
  ApiPeer, ApiStarGift, ApiWalletCollectible, ApiWalletTransactionPeer,
} from '../../api/types';
import type { GlobalState, TabState } from '../types';

import {
  DEFAULT_OLD_WALLET_BOT_USERNAME, DEFAULT_TON_EXPLORER_URL, SERVICE_NOTIFICATIONS_USER_ID, USD_CURRENCY_CODE,
} from '../../config';
import { toNonBounceableAddress, toRawAddress } from '../../lib/ton/address';
import memoized from '../../util/memoized';
import { getServerTime } from '../../util/serverTime';
import { getStarGiftOnchainOfferStatus } from '../../components/common/helpers/gifts';
import {
  getIsOnchainGiftLot, getWalletPeerId, isDeletedUser, isUserBot,
} from '../helpers';
import { selectChatMessage } from './messages';
import { selectPeer } from './peers';
import { selectTabState } from './tabs';
import { selectUser, selectUserFullInfo } from './users';

export function selectWalletAddress<T extends GlobalState>(global: T) {
  return global.wallet?.state?.address;
}

export function selectIsWalletActiveInTab<T extends GlobalState>(global: T, address: string, tabId: number) {
  return selectWalletAddress(global) === address && Boolean(selectTabState(global, tabId));
}

export function selectWalletPublicKey<T extends GlobalState>(global: T) {
  return global.wallet?.state?.publicKey;
}

const buildCollectibleAddresses = memoized((collectibles: ApiWalletCollectible[]) => (
  new Set(collectibles.map(({ address }) => address))
));

// The NFT of the gift is in the wallet of the user, by the rules of the Android app. The server marks the lots of the
// user and the gifts that the profile shows. Without these marks, the NFT belongs to the address of the wallet, or it
// is in the list of NFTs of the wallet. If the NFT is in an old wallet, the server refuses the operation.
export function selectIsWalletGift<T extends GlobalState>(global: T, gift?: ApiStarGift) {
  if (gift?.type !== 'starGiftUnique' || !gift.giftAddress) return false;

  if (gift.isMySale || (gift.ownerAddress && gift.hostPeerId === global.currentUserId)) return true;

  const ownAddress = selectWalletAddress(global);
  if (!ownAddress) return false;

  if (gift.ownerAddress && toRawAddress(gift.ownerAddress) === toRawAddress(ownAddress)) return true;

  const collectibles = global.wallet?.collectibles;

  return Boolean(collectibles && buildCollectibleAddresses(collectibles).has(toRawAddress(gift.giftAddress)!));
}

// As the Android app decides it, the gift is sold through the wallet when its NFT is there, or when the server sells the
// user's own gift on-chain. While the config switches on-chain sales off, only a lot already listed stays manageable.
export function selectGiftOnchainSaleStatus<T extends GlobalState>(
  global: T, gift?: ApiStarGift,
): 'available' | 'disabled' | undefined {
  if (gift?.type !== 'starGiftUnique') return undefined;

  const isOwnOnchainGift = Boolean(gift.ownerId && gift.ownerId === global.currentUserId
    && (gift.isOnchainSale || gift.isFixedSale));
  if (!isOwnOnchainGift && !selectIsWalletGift(global, gift)) return undefined;

  const { isStarGiftFixedSaleEnabled, isStarGiftFragmentResaleEnabled } = global.appConfig;

  return isStarGiftFixedSaleEnabled || isStarGiftFragmentResaleEnabled || gift.isMySale ? 'available' : 'disabled';
}

// As in the Android app, a gift takes offers when the server sets their minimum and its NFT is in a wallet
export function selectCanOfferOnchainGift<T extends GlobalState>(global: T, gift?: ApiStarGift) {
  if (global.appConfig.isStarGiftOnchainOfferEnabled === false) return false;
  if (gift?.type !== 'starGiftUnique' || !gift.giftAddress || !gift.ownerAddress || !gift.offerMinAmount
    || gift.resellPrice?.length) {
    return false;
  }
  if (!selectIsWalletAvailable(global)) return false;

  const { currentUserId } = global;
  return gift.ownerId !== currentUserId && gift.hostPeerId !== currentUserId && !selectIsWalletGift(global, gift);
}

// The other side may withdraw, decline or settle the offer while it is reviewed, and its terms must not be signed then
export function selectIsGiftOfferInactive<T extends GlobalState>(
  global: T, modal: TabState['giftWalletOperationModal'],
) {
  const action = modal?.offerChatId && modal.offerMessageId
    ? selectChatMessage(global, modal.offerChatId, modal.offerMessageId)?.content.action : undefined;
  if (action?.type !== 'starGiftOnchainOffer') return false;

  const status = getStarGiftOnchainOfferStatus(action, getServerTime());
  // An expired offer can still be withdrawn until its refund arrives
  return status !== 'active' && !(modal!.operation === 'cancelOffer' && status === 'awaitingRefund');
}

// As in the Android app, a lot on Fragment is not shown while the config turns Fragment sales off
export function selectIsGiftLotHidden<T extends GlobalState>(global: T, gift?: ApiStarGift) {
  return gift?.type === 'starGiftUnique' && getIsOnchainGiftLot(gift) && !gift.isFixedSale
    && !global.appConfig.isStarGiftFragmentResaleEnabled;
}

export function selectWalletCollectibleGift<T extends GlobalState>(global: T, collectibleAddress: string) {
  const collectible = global.wallet?.collectibles?.find(({ address }) => address === collectibleAddress);

  return collectible?.type === 'gift' ? collectible.gift : undefined;
}

export function selectWalletTonConnectSessions<T extends GlobalState>(global: T) {
  return global.wallet?.tonConnectSessions;
}

export function selectWalletTransactions<T extends GlobalState>(global: T) {
  return global.wallet?.transactions;
}

// The draft shows instead of the card from the profile until the server takes it
export function selectOwnWalletCardDecoration<T extends GlobalState>(global: T) {
  const draft = global.wallet?.cardDraft;
  if (draft && draft.address === selectWalletAddress(global)) return draft;

  return selectUserFullInfo(global, global.currentUserId!)?.walletCard;
}

// As in the desktop app, the card can be edited only once the card of the current wallet is loaded. Otherwise an edit
// starts from an empty card, and its save deletes the stickers saved on the server.
export function selectCanEditOwnWalletCard<T extends GlobalState>(global: T) {
  const card = selectUserFullInfo(global, global.currentUserId!)?.walletCard;

  return Boolean(global.wallet?.cardDraft || (card && card.address === selectWalletAddress(global)));
}

// The last balance from the server, which a local deduction keeps in `staleBalance`
export function selectWalletServerBalance<T extends GlobalState>(global: T) {
  const { state, staleBalance } = global.wallet || {};

  return staleBalance?.amount ?? state?.balance;
}

// The history row that took the place of the local row of a transfer sent from this device
export function selectWalletListedTransfer<T extends GlobalState>(global: T, localId: string) {
  return selectWalletTransactions(global)?.find((item) => item.localId === localId && item.id !== localId);
}

// Its seqno keeps a second transfer from going out on the same one
export function selectWalletTransferInFlight<T extends GlobalState>(global: T) {
  return selectWalletTransactions(global)?.find(({ isPending, seqno }) => isPending && seqno !== undefined);
}

// The address is looked up once the item is picked: the server may create the wallet for the user then
export function selectCanSendMoneyToUser<T extends GlobalState>(global: T, userId: string) {
  const user = selectUser(global, userId);

  return Boolean(global.appConfig.isWalletAvailable && user && !user.isSelf && !user.isSupport
    && !isUserBot(user) && !isDeletedUser(user) && userId !== SERVICE_NOTIFICATIONS_USER_ID);
}

export function selectWalletResolvedUser<T extends GlobalState>(global: T, address: string) {
  return selectWalletAddressOwner(global, toNonBounceableAddress(address)) || undefined;
}

// A gift moved between the wallet and the user's profile shows the current user, as the iOS app does
export function selectWalletCounterparty<T extends GlobalState>(
  global: T, peer: ApiWalletTransactionPeer,
): ApiPeer | undefined {
  const peerId = getWalletPeerId(peer);
  if (peerId) return selectPeer(global, peerId);

  if (peer.type === 'address') return selectWalletResolvedUser(global, peer.address);

  return peer.type === 'telegramGift' && peer.isOwnProfile ? selectUser(global, global.currentUserId!) : undefined;
}

// `false` means the server names no owner; `undefined` means no answer yet or the owner is not loaded
export function selectWalletAddressOwner<T extends GlobalState>(global: T, nonBounceableAddress: string) {
  const resolved = global.wallet?.resolvedAddresses?.[nonBounceableAddress];
  if (resolved === undefined) return undefined;

  return resolved && resolved.userId ? selectUser(global, resolved.userId) : false;
}

export function selectHasLocalOnlyWalletPhrase<T extends GlobalState>(global: T) {
  return Boolean(global.wallet?.hasLocalSecret && !global.wallet.state?.isBackupEnabled);
}

// A wallet without a working phrase on the device counts as zero. The pool pays out the staked Grams to the wallet,
// so they count too.
export function selectWalletLocalOnlyNanos<T extends GlobalState>(global: T) {
  if (!selectHasLocalOnlyWalletPhrase(global)) return 0n;

  const { state, staking } = global.wallet!;

  return (state?.balance ?? 0n) + (staking ? staking.staked + staking.pending : 0n);
}

export function selectWalletSavedWallets<T extends GlobalState>(global: T) {
  return global.wallet?.savedWallets;
}

export function selectIsWalletKeyRotationPending<T extends GlobalState>(global: T) {
  return Boolean(global.wallet?.isKeyRotationPending);
}

// False until both the wallet state and the device storage have answered
export function selectIsWalletKeyMissing<T extends GlobalState>(global: T) {
  const state = global.wallet?.state;

  return Boolean(state?.address) && !state?.isBackupEnabled && global.wallet?.hasLocalSecret === false;
}

export function selectCanExportWalletPhrase<T extends GlobalState>(global: T) {
  return Boolean(global.wallet?.state?.canExportPhrase) || selectHasLocalOnlyWalletPhrase(global);
}

export function selectIsWalletAvailable<T extends GlobalState>(global: T) {
  return Boolean(global.appConfig.isWalletAvailable);
}

export function selectIsWalletStakingAvailable<T extends GlobalState>(global: T) {
  return Boolean(global.appConfig.isWalletAvailable && global.appConfig.isWalletStakingAvailable);
}

// Absent while staking is off for the user
export function selectWalletStaking<T extends GlobalState>(global: T) {
  return selectIsWalletStakingAvailable(global) ? global.wallet?.staking : undefined;
}

export function selectTonExplorerUrl<T extends GlobalState>(global: T) {
  return global.appConfig.tonExplorerUrl || DEFAULT_TON_EXPLORER_URL;
}

// Memoized on the bot list and the users, so the menu render does not walk them every time
const findAttachBotId = memoized((
  bots: GlobalState['attachMenu']['bots'], users: GlobalState['users']['byId'], username: string,
) => Object.keys(bots).find((id) => (
  users[id]?.usernames?.some((item) => item.isActive && item.username.toLowerCase() === username)
)));

// The built-in wallet replaces this bot in the menus; an empty name in the config keeps it
export function selectOldWalletBotId<T extends GlobalState>(global: T) {
  const { isWalletAvailable, oldWalletBotUsername = DEFAULT_OLD_WALLET_BOT_USERNAME } = global.appConfig;
  if (!isWalletAvailable || !oldWalletBotUsername) return undefined;

  return findAttachBotId(global.attachMenu.bots, global.users.byId, oldWalletBotUsername.toLowerCase());
}

export function selectWalletCurrency<T extends GlobalState>(global: T) {
  return global.walletCurrency || USD_CURRENCY_CODE;
}

export function selectWalletCurrencyRate<T extends GlobalState>(global: T) {
  const currency = selectWalletCurrency(global);
  if (currency === USD_CURRENCY_CODE) return 1;

  return global.currencyRates?.[currency];
}

const sortCurrencies = memoized((rates: Record<string, number>) => Object.keys(rates).sort());

export function selectAvailableCurrencies<T extends GlobalState>(global: T) {
  const rates = global.currencyRates;

  return rates && sortCurrencies(rates);
}
