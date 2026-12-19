import type { STARS_CURRENCY_CODE, TON_CURRENCY_CODE } from '../../config';
import type { ApiWebDocument } from './bots';
import type { ApiChat } from './chats';
import type { ApiFormattedText, ApiSticker, BoughtPaidMedia } from './messages';
import type { ApiUser } from './users';

export interface ApiStarGiftRegular {
  type: 'starGift';
  isLimited?: true;
  id: string;
  sticker: ApiSticker;
  stars: number;
  availabilityRemains?: number;
  availabilityTotal?: number;
  availabilityResale?: number;
  starsToConvert: number;
  isSoldOut?: true;
  firstSaleDate?: number;
  lastSaleDate?: number;
  isBirthday?: true;
  upgradeStars?: number;
  resellMinStars?: number;
  releasedByPeerId?: string;
  title?: string;
  requirePremium?: true;
  limitedPerUser?: true;
  perUserTotal?: number;
  perUserRemains?: number;
  lockedUntilDate?: number;
  isAuction?: true;
  auctionSlug?: string;
  giftsPerRound?: number;
  background?: ApiStarGiftBackground;
  isNew?: true;
}

export interface ApiStarGiftBackground {
  centerColor: string;
  edgeColor: string;
  textColor: string;
}

export interface ApiStarGiftUnique {
  type: 'starGiftUnique';
  id: string;
  regularGiftId: string;
  title: string;
  number: number;
  ownerId?: string;
  ownerName?: string;
  ownerAddress?: string;
  issuedCount: number;
  totalCount: number;
  attributes: ApiStarGiftAttribute[];
  slug: string;
  giftAddress?: string;
  resellPrice?: ApiTypeCurrencyAmount[];
  releasedByPeerId?: string;
  requirePremium?: true;
  resaleTonOnly?: true;
  // The gift is sold on-chain, so listing, repricing and unlisting go through the wallet
  isOnchainSale?: true;
  // An on-chain lot whose price changes without unlisting
  isFixedSale?: true;
  // The current user listed the gift and can reprice or unlist it
  isMySale?: true;
  valueCurrency?: string;
  valueAmount?: number;
  valueUsdAmount?: number;
  offerMinStars?: number;
  // Nanotons, the lowest on-chain offer the owner gets
  offerMinAmount?: bigint;
  // The platform fee of an on-chain offer, in basis points
  feeBps?: number;
  // The profile that shows the gift while its NFT is held in a wallet
  hostPeerId?: string;
  isBurned?: true;
  isCrafted?: true;
  craftChancePermille?: number;
}

export type ApiStarGift = ApiStarGiftRegular | ApiStarGiftUnique;

interface ApiStarGiftAttributeRarityUncommon {
  type: 'uncommon' | 'rare' | 'epic' | 'legendary';
}

interface ApiStarGiftAttributeRarityRegular {
  type: 'regular';
  rarityPercent: number;
}

export type ApiStarGiftAttributeRarity = ApiStarGiftAttributeRarityRegular | ApiStarGiftAttributeRarityUncommon;

export interface ApiStarGiftAttributeModel {
  type: 'model';
  name: string;
  sticker: ApiSticker;
  rarity: ApiStarGiftAttributeRarity;
}

export interface ApiStarGiftAttributePattern {
  type: 'pattern';
  name: string;
  sticker: ApiSticker;
  rarity: ApiStarGiftAttributeRarity;
}

export interface ApiStarGiftAttributeBackdrop {
  type: 'backdrop';
  backdropId: number;
  name: string;
  centerColor: string;
  edgeColor: string;
  patternColor: string;
  textColor: string;
  rarity: ApiStarGiftAttributeRarity;
}

export interface ApiStarGiftAttributeOriginalDetails {
  type: 'originalDetails';
  senderId?: string;
  recipientId: string;
  date: number;
  message?: ApiFormattedText;
}

export type ApiStarGiftAttribute = ApiStarGiftAttributeModel | ApiStarGiftAttributePattern
  | ApiStarGiftAttributeBackdrop | ApiStarGiftAttributeOriginalDetails;

export interface ApiStarGiftUpgradePrice {
  date: number;
  upgradeStars: number;
}

export interface ApiStarGiftUpgradePreview {
  sampleAttributes: ApiStarGiftAttribute[];
  prices: ApiStarGiftUpgradePrice[];
  nextPrices: ApiStarGiftUpgradePrice[];
}

export interface ApiSavedStarGift {
  isNameHidden?: boolean;
  isUnsaved?: boolean;
  isRefunded?: boolean;
  fromId?: string;
  date: number;
  gift: ApiStarGift;
  inputGift?: ApiInputSavedStarGift;
  savedId?: string;
  message?: ApiFormattedText;
  messageId?: number;
  starsToConvert?: number;
  canUpgrade?: true;
  alreadyPaidUpgradeStars?: number;
  transferStars?: number;
  canExportAt?: number;
  canTransferAt?: number;
  canResellAt?: number;
  isPinned?: boolean;
  prepaidUpgradeHash?: string;
  isConverted?: boolean; // Local field, used for Action Message
  upgradeMsgId?: number; // Local field, used for Action Message
  localTag?: number; // Local field, used for key in list
  dropOriginalDetailsStars?: number;
  canCraftAt?: number;
}

export type StarGiftAttributeIdModel = {
  type: 'model';
  documentId: string;
};
export type ApiStarGiftAttributeIdPattern = {
  type: 'pattern';
  documentId: string;
};
export type ApiStarGiftAttributeIdBackdrop = {
  type: 'backdrop';
  backdropId: number;
};
export type ApiStarGiftAttributeId = StarGiftAttributeIdModel |
  ApiStarGiftAttributeIdPattern | ApiStarGiftAttributeIdBackdrop;

export interface ApiStarGiftAttributeCounter<T extends ApiStarGiftAttributeId = ApiStarGiftAttributeId> {
  attribute: T;
  count: number;
}

export interface ApiTypeResaleStarGifts {
  count: number;
  gifts: ApiStarGift[];
  nextOffset?: string;
  attributes?: ApiStarGiftAttribute[];
  attributesHash?: string;
  chats: ApiChat[];
  counters?: ApiStarGiftAttributeCounter[];
  users: ApiUser[];
}

export interface ApiInputSavedStarGiftUser {
  type: 'user';
  messageId: number;
}

export interface ApiInputSavedStarGiftChat {
  type: 'chat';
  chatId: string;
  savedId: string;
}

export type ApiInputSavedStarGift = ApiInputSavedStarGiftUser | ApiInputSavedStarGiftChat;

export type ApiRequestInputSavedStarGiftUser = ApiInputSavedStarGiftUser;
export type ApiRequestInputSavedStarGiftChat = {
  type: 'chat';
  chat: ApiChat;
  savedId: string;
};
export type ApiRequestInputSavedStarGift = ApiRequestInputSavedStarGiftUser | ApiRequestInputSavedStarGiftChat;

export type ApiTypeCurrencyAmount = ApiStarsAmount | ApiTonAmount;

export interface ApiStarsAmount {
  currency: typeof STARS_CURRENCY_CODE;
  amount: number;
  nanos: number;
}

export interface ApiTonAmount {
  currency: typeof TON_CURRENCY_CODE;
  // Nanotons
  amount: bigint;
}

export interface ApiStarsTransactionPeerUnsupported {
  type: 'unsupported';
}

export interface ApiStarsTransactionPeerAppStore {
  type: 'appStore';
}

export interface ApiStarsTransactionPeerPlayMarket {
  type: 'playMarket';
}

export interface ApiStarsTransactionPeerPremiumBot {
  type: 'premiumBot';
}

export interface ApiStarsTransactionPeerFragment {
  type: 'fragment';
}

export interface ApiStarsTransactionPeerAds {
  type: 'ads';
}

export interface ApiStarsTransactionApi {
  type: 'api';
}

export interface ApiStarsTransactionPeerPeer {
  type: 'peer';
  id: string;
}

export type ApiStarsTransactionPeer =
  | ApiStarsTransactionPeerUnsupported
  | ApiStarsTransactionPeerAppStore
  | ApiStarsTransactionPeerPlayMarket
  | ApiStarsTransactionPeerPremiumBot
  | ApiStarsTransactionPeerFragment
  | ApiStarsTransactionPeerAds
  | ApiStarsTransactionApi
  | ApiStarsTransactionPeerPeer;

export interface ApiStarsTransaction {
  id?: string;
  peer: ApiStarsTransactionPeer;
  messageId?: number;
  amount: ApiTypeCurrencyAmount;
  isRefund?: true;
  isGift?: true;
  starGift?: ApiStarGift;
  giveawayPostId?: number;
  isMyGift?: true; // Used only for outgoing star gift messages
  isReaction?: true;
  hasFailed?: true;
  isPending?: true;
  date: number;
  title?: string;
  description?: string;
  photo?: ApiWebDocument;
  extendedMedia?: BoughtPaidMedia[];
  subscriptionPeriod?: number;
  starRefCommision?: number;
  isGiftUpgrade?: true;
  isGiftResale?: true;
  paidMessages?: number;
  isPostsSearch?: true;
  isDropOriginalDetails?: true;
  isPrepaidUpgrade?: true;
  isStarGiftAuctionBid?: true;
}

export interface ApiStarsSubscription {
  id: string;
  peerId: string;
  until: number;
  pricing: ApiStarsSubscriptionPricing;
  isCancelled?: true;
  canRefulfill?: true;
  hasMissingBalance?: true;
  chatInviteHash?: string;
  hasBotCancelled?: true;
  title?: string;
  photo?: ApiWebDocument;
  invoiceSlug?: string;
}

export type ApiStarsSubscriptionPricing = {
  period: number;
  amount: number;
};

export interface ApiStarTopupOption {
  isExtended?: true;
  stars: number;
  currency: string;
  amount: number;
}

export interface ApiStarsGiveawayWinnerOption {
  isDefault?: true;
  users: number;
  perUserStars: number;
}

export interface ApiDisallowedGiftsSettings {
  shouldDisallowUnlimitedStarGifts?: true;
  shouldDisallowLimitedStarGifts?: true;
  shouldDisallowUniqueStarGifts?: true;
  shouldDisallowPremiumGifts?: true;
}

export interface ApiStarGiftCollection {
  collectionId: number;
  title: string;
  icon?: ApiSticker;
  giftsCount: number;
  hash: string;
}

export interface ApiStarsRating {
  level: number;
  currentLevelStars: number;
  stars: number;
  nextLevelStars?: number;
}

export interface ApiAuctionBidLevel {
  pos: number;
  amount: number;
  date: number;
}

export interface ApiStarGiftAuctionStateActive {
  type: 'active';
  version: number;
  startDate: number;
  endDate: number;
  minBidAmount: number;
  bidLevels: ApiAuctionBidLevel[];
  topBidders: string[];
  nextRoundAt: number;
  lastGiftNum: number;
  giftsLeft: number;
  currentRound: number;
  totalRounds: number;
}

export interface ApiStarGiftAuctionStateFinished {
  type: 'finished';
  startDate: number;
  endDate: number;
  averagePrice: number;
  listedCount?: number;
  fragmentListedCount?: number;
  fragmentListedUrl?: string;
}

export interface ApiStarGiftAuctionUserState {
  isReturned?: true;
  bidAmount?: number;
  bidDate?: number;
  minBidAmount?: number;
  bidPeerId?: string;
  acquiredCount: number;
}

export type ApiTypeStarGiftAuctionState = ApiStarGiftAuctionStateActive | ApiStarGiftAuctionStateFinished;

export interface ApiStarGiftAuctionState {
  gift: ApiStarGiftRegular;
  state: ApiTypeStarGiftAuctionState;
  userState: ApiStarGiftAuctionUserState;
  timeout?: number;
}

export interface ApiStarGiftAuctionAcquiredGift {
  peerId: string;
  date: number;
  bidAmount: number;
  round: number;
  position: number;
  message?: ApiFormattedText;
  giftNumber?: number;
  isNameHidden?: true;
}
