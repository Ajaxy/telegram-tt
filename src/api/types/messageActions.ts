import type { ApiGroupCall, ApiPhoneCallDiscardReason } from './calls';
import type { ApiBotApp, ApiFormattedText, ApiPhoto, ApiPollAnswer, ApiTodoItem } from './messages';
import type { ApiWallpaper } from './misc';
import type { ApiStarGiftRegular, ApiStarGiftUnique, ApiTypeCurrencyAmount } from './stars';
import type { ApiBirthday } from './users';

interface ActionMediaType {
  mediaType: 'action';
}

export interface ApiMessageActionChatCreate extends ActionMediaType {
  type: 'chatCreate';
  title: string;
  userIds: string[];
}

export interface ApiMessageActionChatEditTitle extends ActionMediaType {
  type: 'chatEditTitle';
  title: string;
}

export interface ApiMessageActionChatEditPhoto extends ActionMediaType {
  type: 'chatEditPhoto';
  photo?: ApiPhoto;
}

export interface ApiMessageActionChatDeletePhoto extends ActionMediaType {
  type: 'chatDeletePhoto';
}

export interface ApiMessageActionChatAddUser extends ActionMediaType {
  type: 'chatAddUser';
  userIds: string[];
}

export interface ApiMessageActionChatDeleteUser extends ActionMediaType {
  type: 'chatDeleteUser';
  userId: string;
}

export interface ApiMessageActionChatJoinedByLink extends ActionMediaType {
  type: 'chatJoinedByLink';
  inviterId: string;
}

export interface ApiMessageActionChatJoinedViaCommunity extends ActionMediaType {
  type: 'chatJoinedViaCommunity';
  communityId: string;
}

export interface ApiMessageActionChannelCreate extends ActionMediaType {
  type: 'channelCreate';
  title: string;
}

export interface ApiMessageActionChatMigrateTo extends ActionMediaType {
  type: 'chatMigrateTo';
  channelId: string;
}

export interface ApiMessageActionChannelMigrateFrom extends ActionMediaType {
  type: 'channelMigrateFrom';
  title: string;
  chatId: string;
}

export interface ApiMessageActionChangeCommunity extends ActionMediaType {
  type: 'changeCommunity';
  communityId?: string;
}

export interface ApiMessageActionPinMessage extends ActionMediaType {
  type: 'pinMessage';
}

export interface ApiMessageActionHistoryClear extends ActionMediaType {
  type: 'historyClear';
}

export interface ApiMessageActionSetMessagesTtl extends ActionMediaType {
  type: 'setMessagesTtl';
  period: number;
  autoSettingFromId?: string;
}

export interface ApiMessageActionSetChatTheme extends ActionMediaType {
  type: 'setChatTheme';
  emoticon?: string;
  gift?: Pick<ApiStarGiftUnique, 'title' | 'number'>;
}

export interface ApiMessageActionSetChatWallpaper extends ActionMediaType {
  type: 'setChatWallpaper';
  isSame?: true;
  isForBoth?: true;
  wallpaper?: ApiWallpaper;
}

export interface ApiMessageActionGameScore extends ActionMediaType {
  type: 'gameScore';
  gameId: string;
  score: number;
}

export interface ApiMessageActionPaymentSent extends ActionMediaType {
  type: 'paymentSent';
  isRecurringInit?: true;
  isRecurringUsed?: true;
  currency: string;
  totalAmount: number;
  invoiceSlug?: string;
  subscriptionUntilDate?: number;
}

export interface ApiMessageActionPhoneCall extends ActionMediaType {
  type: 'phoneCall';
  isVideo?: true;
  callId: string;
  reason?: ApiPhoneCallDiscardReason;
  duration?: number;
}

export interface ApiMessageActionScreenshotTaken extends ActionMediaType {
  type: 'screenshotTaken';
}

export interface ApiMessageActionCustomAction extends ActionMediaType {
  type: 'customAction';
  message: string;
}

export interface ApiMessageActionBotAllowed extends ActionMediaType {
  type: 'botAllowed';
  isAttachMenu?: true;
  isFromRequest?: true;
  domain?: string;
  app?: ApiBotApp;
}

export interface ApiMessageActionRequestedPeer extends ActionMediaType {
  type: 'requestedPeer';
  peerIds: string[];
}

export interface ApiMessageActionManagedBotCreated extends ActionMediaType {
  type: 'managedBotCreated';
  botId: string;
}

export interface ApiMessageActionBotInvite extends ActionMediaType {
  type: 'botInvite';
  inviterId: string;
}

export interface ApiMessageActionContactSignUp extends ActionMediaType {
  type: 'contactSignUp';
}

export interface ApiMessageActionGroupCall extends ActionMediaType {
  type: 'groupCall';
  call: Pick<ApiGroupCall, 'id' | 'accessHash'>;
  duration?: number;
}

export interface ApiMessageActionInviteToGroupCall extends ActionMediaType {
  type: 'inviteToGroupCall';
  call: Pick<ApiGroupCall, 'id' | 'accessHash'>;
  userIds: string[];
}

export interface ApiMessageActionGroupCallScheduled extends ActionMediaType {
  type: 'groupCallScheduled';
  call: Pick<ApiGroupCall, 'id' | 'accessHash'>;
  scheduleDate: number;
}

export interface ApiMessageActionChatJoinedByRequest extends ActionMediaType {
  type: 'chatJoinedByRequest';
}

export interface ApiMessageActionWebViewDataSent extends ActionMediaType {
  type: 'webViewDataSent';
  text: string;
}

export interface ApiMessageActionGiftPremium extends ActionMediaType {
  type: 'giftPremium';
  currency: string;
  amount: number;
  days: number;
  cryptoCurrency?: string;
  cryptoAmount?: bigint;
  message?: ApiFormattedText;
}

export interface ApiMessageActionTopicCreate extends ActionMediaType {
  type: 'topicCreate';
  title: string;
  iconColor: number;
  iconEmojiId?: string;
}

export interface ApiMessageActionTopicEdit extends ActionMediaType {
  type: 'topicEdit';
  title?: string;
  iconEmojiId?: string;
  isClosed?: boolean;
  isHidden?: boolean;
}

export interface ApiMessageActionSuggestProfilePhoto extends ActionMediaType {
  type: 'suggestProfilePhoto';
  photo: ApiPhoto;
}

export interface ApiMessageActionSuggestBirthday extends ActionMediaType {
  type: 'suggestBirthday';
  birthday: ApiBirthday;
}

export interface ApiMessageActionGiftCode extends ActionMediaType {
  type: 'giftCode';
  isViaGiveaway?: true;
  isUnclaimed?: true;
  boostPeerId?: string;
  days: number;
  slug: string;
  currency?: string;
  amount?: number;
  cryptoCurrency?: string;
  cryptoAmount?: bigint;
  message?: ApiFormattedText;
}

export interface ApiMessageActionGiveawayLaunch extends ActionMediaType {
  type: 'giveawayLaunch';
  stars?: number;
}

export interface ApiMessageActionGiveawayResults extends ActionMediaType {
  type: 'giveawayResults';
  isStars?: true;
  winnersCount: number;
  unclaimedCount: number;
}

export interface ApiMessageActionBoostApply extends ActionMediaType {
  type: 'boostApply';
  boosts: number;
}

export interface ApiMessageActionPaymentRefunded extends ActionMediaType {
  type: 'paymentRefunded';
  peerId: string;
  currency: string;
  totalAmount: number;
}

export interface ApiMessageActionGiftStars extends ActionMediaType {
  type: 'giftStars';
  currency: string;
  amount: number;
  stars: number;
  cryptoCurrency?: string;
  cryptoAmount?: bigint;
  transactionId?: string;
}

export interface ApiMessageActionGiftTon extends ActionMediaType {
  type: 'giftTon';
  currency: string;
  amount: number;
  cryptoCurrency: string;
  cryptoAmount: bigint;
  transactionId?: string;
}

export interface ApiMessageActionWalletTonConnectRequest extends ActionMediaType {
  type: 'walletTonConnectRequest';
  sessionId: string;
  expires: number;
  topic?: string;
  traceId?: string;
  dappName?: string;
  isAccepted?: boolean;
  isDeclined?: boolean;
}

// The service account reports transfers from senders the server cannot name, e.g. outside wallets
export interface ApiMessageActionGramTransfer extends ActionMediaType {
  type: 'gramTransfer';
  // Nanotons, always positive
  amount: bigint;
  peerAddress: string;
  transactionId: string;
  onrampProviderName?: string;
  comment?: string;
  // Base64, decrypted on the client
  encryptedComment?: string;
}

export interface ApiMessageActionPrizeStars extends ActionMediaType {
  type: 'prizeStars';
  isUnclaimed?: true;
  stars: number;
  transactionId: string;
  boostPeerId: string;
  giveawayMsgId: number;
}

export interface ApiMessageActionStarGift extends ActionMediaType {
  type: 'starGift';
  isNameHidden?: true;
  isSaved?: true;
  isConverted?: true;
  isUpgraded?: true;
  isRefunded?: true;
  canUpgrade?: true;
  isPrepaidUpgrade?: true;
  isAuctionAcquired?: true;
  gift: ApiStarGiftRegular;
  message?: ApiFormattedText;
  starsToConvert?: number;
  upgradeMsgId?: number;
  giftMsgId?: number;
  alreadyPaidUpgradeStars?: number;
  fromId?: string;
  peerId?: string;
  savedId?: string;
  prepaidUpgradeHash?: string;
  toId?: string;
  giftNumber?: number;
}

export interface ApiMessageActionStarGiftUnique extends ActionMediaType {
  type: 'starGiftUnique';
  isNameHidden?: true;
  message?: ApiFormattedText;
  isUpgrade?: true;
  isTransferred?: true;
  isSaved?: true;
  isRefunded?: true;
  isPrepaidUpgrade?: true;
  isFromOffer?: true;
  isAssigned?: true;
  gift: ApiStarGiftUnique;
  canExportAt?: number;
  transferStars?: number;
  fromId?: string;
  peerId?: string;
  savedId?: string;
  resaleAmount?: ApiTypeCurrencyAmount;
  dropOriginalDetailsStars?: number;
  canCraftAt?: number;
}

export interface ApiMessageActionChannelJoined extends ActionMediaType {
  type: 'channelJoined';
  isViaRequest?: true;
  inviterId?: string;
}

export interface ApiMessageActionExpiredContent extends ActionMediaType {
  type: 'expired';
  isVoice?: true;
  isRoundVideo?: true;
}

export interface ApiMessageActionPaidMessagesRefunded extends ActionMediaType {
  type: 'paidMessagesRefunded';
  count: number;
  stars: number;
}

export interface ApiMessageActionNoPaidMessagesTokenUsed extends ActionMediaType {
  type: 'noPaidMessagesTokenUsed';
}

export interface ApiMessageActionPaidMessagesPrice extends ActionMediaType {
  type: 'paidMessagesPrice';
  stars: number;
  isAllowedInChannel?: boolean;
}

export interface ApiMessageActionSuggestedPostApproval extends ActionMediaType {
  type: 'suggestedPostApproval';
  isRejected?: boolean;
  isBalanceTooLow?: boolean;
  rejectComment?: string;
  scheduleDate?: number;
  amount?: ApiTypeCurrencyAmount;
}

export interface ApiMessageActionSuggestedPostSuccess extends ActionMediaType {
  type: 'suggestedPostSuccess';
  amount?: ApiTypeCurrencyAmount;
}

export interface ApiMessageActionSuggestedPostRefund extends ActionMediaType {
  type: 'suggestedPostRefund';
  payerInitiated: boolean;
}

export interface ApiMessageActionTodoCompletions extends ActionMediaType {
  type: 'todoCompletions';
  completedIds: number[];
  incompletedIds: number[];
}

export interface ApiMessageActionTodoAppendTasks extends ActionMediaType {
  type: 'todoAppendTasks';
  items: ApiTodoItem[];
}

export interface ApiMessageActionPollAppendAnswer extends ActionMediaType {
  type: 'pollAppendAnswer';
  answer: ApiPollAnswer;
}

export interface ApiMessageActionPollDeleteAnswer extends ActionMediaType {
  type: 'pollDeleteAnswer';
  answer: ApiPollAnswer;
}

export interface ApiMessageActionStarGiftPurchaseOffer extends ActionMediaType {
  type: 'starGiftPurchaseOffer';
  isAccepted?: true;
  isDeclined?: true;
  gift: ApiStarGiftUnique;
  price: ApiTypeCurrencyAmount;
  expiresAt: number;
}

export interface ApiMessageActionStarGiftPurchaseOfferDeclined extends ActionMediaType {
  type: 'starGiftPurchaseOfferDeclined';
  isExpired?: true;
  gift: ApiStarGiftUnique;
  price: ApiTypeCurrencyAmount;
}

// The buyer and the owner each get their own card. A message that replies to the card reports the final status.
export interface ApiMessageActionStarGiftOnchainOffer extends ActionMediaType {
  type: 'starGiftOnchainOffer';
  offerId: string;
  gift: ApiStarGiftUnique;
  // Nanotons, the gross price of the buyer
  amount: bigint;
  feeBps: number;
  expiresAt: number;
  offerAddress: string;
  // The card of the buyer, not a sign of a completed purchase
  isBuyer?: true;
  // The NFT reached the buyer
  isAccepted?: true;
  // The contract executed the acceptance; the NFT transfer may still be in progress
  isSettled?: true;
  isDeclined?: true;
  isCancelled?: true;
  isExpired?: true;
  isCancelling?: true;
  // Nanotons, the executed amounts
  buyerRefund?: bigint;
  fine?: bigint;
}

export interface ApiMessageActionNewCreatorPending extends ActionMediaType {
  type: 'newCreatorPending';
  newCreatorId: string;
}

export interface ApiMessageActionChangeCreator extends ActionMediaType {
  type: 'changeCreator';
  newCreatorId: string;
}

export interface ApiMessageActionNoForwardsToggle extends ActionMediaType {
  type: 'noForwardsToggle';
  prevValue: boolean;
  newValue: boolean;
}

export interface ApiMessageActionNoForwardsRequest extends ActionMediaType {
  type: 'noForwardsRequest';
  isExpired?: boolean;
  prevValue: boolean;
  newValue: boolean;
}

export interface ApiMessageActionUnsupported extends ActionMediaType {
  type: 'unsupported';
}

export type ApiMessageAction = ApiMessageActionUnsupported | ApiMessageActionChatCreate | ApiMessageActionChatEditTitle
  | ApiMessageActionChatEditPhoto | ApiMessageActionChatDeletePhoto | ApiMessageActionChatAddUser
  | ApiMessageActionChatDeleteUser | ApiMessageActionChatJoinedByLink | ApiMessageActionChannelCreate
  | ApiMessageActionChatMigrateTo | ApiMessageActionChannelMigrateFrom | ApiMessageActionPinMessage
  | ApiMessageActionHistoryClear | ApiMessageActionSetMessagesTtl
  | ApiMessageActionSetChatTheme | ApiMessageActionSetChatWallpaper
  | ApiMessageActionGameScore | ApiMessageActionPaymentSent | ApiMessageActionPhoneCall
  | ApiMessageActionScreenshotTaken | ApiMessageActionCustomAction | ApiMessageActionBotAllowed
  | ApiMessageActionBoostApply | ApiMessageActionContactSignUp | ApiMessageActionExpiredContent
  | ApiMessageActionRequestedPeer | ApiMessageActionManagedBotCreated | ApiMessageActionBotInvite
  | ApiMessageActionGroupCall | ApiMessageActionInviteToGroupCall | ApiMessageActionGroupCallScheduled
  | ApiMessageActionChatJoinedByRequest | ApiMessageActionChatJoinedViaCommunity
  | ApiMessageActionWebViewDataSent | ApiMessageActionGiftPremium
  | ApiMessageActionTopicCreate | ApiMessageActionTopicEdit | ApiMessageActionSuggestProfilePhoto
  | ApiMessageActionSuggestBirthday
  | ApiMessageActionChannelJoined | ApiMessageActionGiftCode | ApiMessageActionGiveawayLaunch
  | ApiMessageActionGiveawayResults | ApiMessageActionPaymentRefunded | ApiMessageActionGiftStars
  | ApiMessageActionGiftTon | ApiMessageActionPrizeStars | ApiMessageActionStarGift | ApiMessageActionStarGiftUnique
  | ApiMessageActionPaidMessagesRefunded | ApiMessageActionNoPaidMessagesTokenUsed | ApiMessageActionPaidMessagesPrice
  | ApiMessageActionSuggestedPostApproval
  | ApiMessageActionSuggestedPostSuccess | ApiMessageActionSuggestedPostRefund | ApiMessageActionTodoCompletions
  | ApiMessageActionTodoAppendTasks | ApiMessageActionPollAppendAnswer | ApiMessageActionPollDeleteAnswer
  | ApiMessageActionStarGiftPurchaseOffer
  | ApiMessageActionStarGiftPurchaseOfferDeclined | ApiMessageActionStarGiftOnchainOffer
  | ApiMessageActionNewCreatorPending
  | ApiMessageActionChangeCreator | ApiMessageActionNoForwardsToggle | ApiMessageActionNoForwardsRequest
  | ApiMessageActionChangeCommunity | ApiMessageActionGramTransfer | ApiMessageActionWalletTonConnectRequest;
