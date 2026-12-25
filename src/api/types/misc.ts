import type { CallbackAction } from '../../global/types';
import type { IconName } from '../../types/icons';
import type { MediaEditState, VideoProcessingParams, VideoQualityLevel } from '../../types/mediaEditor';
import type { AdvancedLangFnParameters, RegularLangFnParameters } from '../../util/localization';
import type {
  ApiContact,
  ApiDocument,
  ApiFormattedText,
  ApiMessageEntity,
  ApiPhoto,
  ApiReaction,
  ApiSticker,
  ApiVideo,
} from './messages';
import type { ApiPremiumSection } from './payments';
import type { ApiBotVerification } from './peers';
import type { ApiStarsSubscriptionPricing } from './stars';
import type { ApiUser } from './users';

export interface ApiInitialArgs {
  userAgent: string;
  platform?: string;
  sessionData?: ApiSessionData;
  isTest?: boolean;
  isWebmSupported?: boolean;
  maxBufferSize?: number;
  webAuthToken?: string;
  webAuthUserId?: string;
  dcId?: number;
  shouldAllowHttpTransport?: boolean;
  shouldForceHttpTransport?: boolean;
  shouldDebugExportedSenders?: boolean;
  langCode: string;
  isTestServerRequested?: boolean;
  accountIds?: string[];
  hasPasskeySupport?: boolean;
}

export type ApiAccountConnection = Pick<ApiInitialArgs,
  'platform' | 'langCode' | 'shouldAllowHttpTransport' | 'shouldForceHttpTransport'
> & {
  sessionData: ApiSessionData;
};

export type ApiPasskeyOption = {
  publicKey: PublicKeyCredentialRequestOptionsJSON;
};

export type ApiPasskeyRegistrationOption = {
  publicKey: PublicKeyCredentialCreationOptionsJSON;
};

export interface ApiOnProgress {
  (
    progress: number, // Float between 0 and 1.
    ...args: any[]
  ): void;

  isCanceled?: boolean;
  abortController?: AbortController;
}

export interface ApiAttachment {
  blob?: Blob;
  blobUrl: string;
  compressedBlobUrl?: string;
  filename: string;
  mimeType: string;
  size: number;
  quick?: {
    width: number;
    height: number;
    duration?: number;
  };
  sourceDimensions?: {
    width: number;
    height: number;
  };
  voice?: {
    duration: number;
    waveform: number[];
  };
  audio?: {
    duration: number;
    title?: string;
    performer?: string;
  };
  previewBlobUrl?: string;

  isPreparing?: true;

  shouldSendAsFile?: true;
  shouldSendAsSpoiler?: true;

  uniqueId: string;
  ttlSeconds?: number;
  isRoundVideo?: boolean;
  shouldSendInHighQuality?: boolean;
  editState?: MediaEditState;
  videoProcessing?: VideoProcessingParams;
  videoQualityLevel?: VideoQualityLevel;
  shouldSendAsGif?: true;
  attachedStickers?: ApiSticker[];
  isFromMessageMedia?: true;
  sourceBlobUrl?: string;
  videoCover?: {
    blobUrl: string;
    width: number;
    height: number;
  };

  gif?: ApiVideo;
}

export interface ApiAvatarUpload {
  file: File;
  video?: File;
  videoStartTs?: number;
}

export interface ApiWallpaperSettings {
  backgroundColor?: number;
  secondBackgroundColor?: number;
  thirdBackgroundColor?: number;
  fourthBackgroundColor?: number;
  intensity?: number;
  rotation?: number;
  // Set on chat-theme wallpapers (links the wallpaper to its chat theme)
  emoticon?: string;
  isBlurred?: boolean;
  isMoving?: boolean;
}

export interface ApiWallpaper {
  slug: string;
  document?: ApiDocument;
  isPattern?: boolean;
  isDark?: boolean;
  isCreator?: boolean;
  isDefault?: boolean;
  settings?: ApiWallpaperSettings;
}

export type ApiBaseTheme = 'classic' | 'day' | 'night' | 'tinted';

export interface ApiThemeSettings {
  baseTheme: ApiBaseTheme;
  accentColor: string;
  outgoingColors?: string[];
  areOutgoingColorsAnimated?: boolean;
  outboxAccentColor?: string;
  wallpaper?: ApiWallpaper;
}

export interface ApiChatTheme {
  emoticon: string;
  isDefault?: boolean;
  settings: ApiThemeSettings[];
}

export type ApiPeerTheme = {
  type: 'emoticon';
  emoticon: string;
} | {
  type: 'gift';
  settings: ApiThemeSettings[];
};

export interface ApiSession {
  hash: string;
  isCurrent: boolean;
  isOfficialApp: boolean;
  isPasswordPending: boolean;
  deviceModel: string;
  platform: string;
  systemVersion: string;
  appName: string;
  appVersion: string;
  dateCreated: number;
  dateActive: number;
  ip: string;
  country: string;
  region: string;
  areCallsEnabled: boolean;
  areSecretChatsEnabled: boolean;
  isUnconfirmed?: true;
  isSimBindPrimary?: true;
}

export interface ApiWebSession {
  hash: string;
  botId: string;
  domain: string;
  browser: string;
  platform: string;
  dateCreated: number;
  dateActive: number;
  ip: string;
  region: string;
}

export interface ApiSessionData {
  mainDcId: number;
  keys: Record<number, string>;
  authKeyCreatedAt?: Record<number, number>;
  tempAuthKey?: {
    key: string;
    expiresAt: number;
  };
  isTest?: true;
}

export type ApiNotification = {
  localId: string;
  containerSelector?: string;
  type?: 'paidMessage' | undefined;
  title?: string | AdvancedLangFnParameters;
  cacheBreaker?: string;
  actionText?: string | AdvancedLangFnParameters;
  action?: CallbackAction | CallbackAction[];
  className?: string;
  duration?: number;
  disableClickDismiss?: boolean;
  shouldShowTimer?: boolean;
  icon?: IconName;
  customEmojiIconId?: string;
  shouldUseCustomIcon?: boolean;
  avatarPeerId?: string;
  dismissAction?: CallbackAction;
} & ({
  message: string;
  messageEntities?: ApiMessageEntity[];
} | {
  message: AdvancedLangFnParameters;
  messageEntities?: undefined;
});

export type ApiDialogError = {
  type: 'error';
} & ApiError;

export type ApiDialogMessage = {
  type: 'message';
  title?: string;
  text: ApiFormattedText;
};

export type ApiDialogContact = {
  type: 'contact';
  contact: ApiContact;
};

export type ApiDialogLocalizedMessage = {
  type: 'localized';
  title?: RegularLangFnParameters;
  text: AdvancedLangFnParameters;
};

export type ApiDialog = ApiDialogError | ApiDialogMessage | ApiDialogContact | ApiDialogLocalizedMessage;

export type ApiError = {
  message: string;
  code?: number;
  entities?: ApiMessageEntity[];
  hasErrorKey?: boolean;
  isSlowMode?: boolean;
  textParams?: Record<string, string>;
};

export type ApiFieldError = {
  field: string;
  messageKey: RegularLangFnParameters;
};

export type ApiExportedInvite = {
  isRevoked?: boolean;
  isPermanent?: boolean;
  link: string;
  date: number;
  startDate?: number;
  expireDate?: number;
  usageLimit?: number;
  usage?: number;
  isRequestNeeded?: boolean;
  requested?: number;
  title?: string;
  adminId: string;
};

export type ApiChatInviteInfo = {
  title: string;
  about?: string;
  photo?: ApiPhoto;
  isScam?: boolean;
  isFake?: boolean;
  isChannel?: boolean;
  isVerified?: boolean;
  isSuperGroup?: boolean;
  isPublic?: boolean;
  participantsCount?: number;
  participantIds?: string[];
  color: number;
  isBroadcast?: boolean;
  isRequestNeeded?: boolean;
  subscriptionFormId?: string;
  canRefulfillSubscription?: boolean;
  subscriptionPricing?: ApiStarsSubscriptionPricing;
  botVerification?: ApiBotVerification;
};

export type ApiChatInviteImporter = {
  userId: string;
  date: number;
  isRequested?: boolean;
  about?: string;
  isFromChatList?: boolean;
};

export interface ApiCountry {
  isHidden?: boolean;
  iso2: string;
  defaultName: string;
  name?: string;
}

export interface ApiCountryCode extends ApiCountry {
  countryCode: string;
  prefixes?: string[];
  patterns?: string[];
}

export type ApiStoryFeatureAvailability = 'enabled' | 'premium' | 'disabled';
export type ApiStarGiftResaleAvailability = 'default' | 'visible' | 'hidden';

export interface ApiAppConfig {
  hash: number;
  emojiSounds: Record<string, string>;
  seenByMaxChatMembers: number;
  seenByExpiresAt: number;
  readDateExpiresAt: number;
  autologinDomains: string[];
  urlAuthDomains: string[];
  whitelistedDomains: string[];
  webAppAllowedProtocols: string[];
  areWidgetsDisabled?: boolean;
  premiumInvoiceSlug?: string;
  premiumBotUsername: string;
  isPremiumPurchaseBlocked: boolean;
  isGiveawayGiftsPurchaseAvailable: boolean;
  giveawayAddPeersMax: number;
  giveawayBoostsPerPremium: number;
  giveawayCountriesMax: number;
  boostsPerSentGift: number;
  premiumPromoOrder: ApiPremiumSection[];
  defaultEmojiStatusesStickerSetId: string;
  maxUniqueReactions: number;
  topicsPinnedLimit: number;
  hiddenMembersMinCount: number;
  limits: Record<ApiLimitType, readonly [number, number]>;
  richMessageLengthLimit: number;
  richMessageMaxBlocks: number;
  richMessageMaxDepth: number;
  richMessageMaxMedia: number;
  richMessageMaxTableColumns: number;
  canDisplayAutoarchiveSetting?: boolean;
  storyViewersExpirePeriod: number;
  storyChangelogUserId: string;
  storiesPosting: ApiStoryFeatureAvailability;
  storiesEntities: ApiStoryFeatureAvailability;
  storyLinksLimit: number;
  weatherSearchUsername: string;
  maxPinnedStoriesCount: number;
  groupTranscribeLevelMin: number;
  channelLinkIconLevelMin: number;
  channelProfileIconLevelMin: number;
  channelEmojiStatusLevelMin: number;
  channelWallpaperLevelMin: number;
  channelCustomWallpaperLevelMin: number;
  groupProfileIconLevelMin: number;
  groupEmojiStatusLevelMin: number;
  groupWallpaperLevelMin: number;
  groupCustomWallpaperLevelMin: number;
  groupEmojiStickersLevelMin: number;
  speechToText: 'enabled' | 'premium' | 'disabled';
  canLimitNewMessagesWithoutPremium: boolean;
  starsPaidMessagesAvailable?: boolean;
  starsPaidMessageCommissionPermille?: number;
  starsPaidMessageAmountMax?: number;
  starsUsdWithdrawRateX1000: number;
  starsUsdSellRateX1000?: number;
  bandwidthPremiumNotifyPeriod?: number;
  bandwidthPremiumUploadSpeedup?: number;
  bandwidthPremiumDownloadSpeedup?: number;
  channelRestrictAdsLevelMin: number;
  channelAutoTranslationLevelMin: number;
  channelLevelMax: number;
  paidReactionMaxAmount?: number;
  isChannelRevenueWithdrawalEnabled?: boolean;
  isStarsGiftEnabled?: boolean;
  starGiftMaxMessageLength?: number;
  starGiftMaxConvertPeriod?: number;
  starRefStartPrefixes?: string[];
  tonExplorerUrl?: string;
  savedGiftPinLimit?: number;
  freezeSinceDate?: number;
  freezeUntilDate?: number;
  freezeAppealUrl?: string;
  starsStargiftResaleAmountMin?: number;
  starsStargiftResaleAmountMax?: number;
  starsStargiftResaleCommissionPermille?: number;
  stargiftsCraftAttributePermilles?: number[];
  starsSuggestedPostAmountMax: number;
  starsSuggestedPostAmountMin: number;
  starsSuggestedPostCommissionPermille: number;
  starsSuggestedPostAgeMin: number;
  starsSuggestedPostFutureMax: number;
  starsSuggestedPostFutureMin: number;
  noForwardsRequestExpirePeriod: number;
  tonSuggestedPostCommissionPermille: number;
  tonSuggestedPostAmountMax: bigint;
  tonSuggestedPostAmountMin: bigint;
  tonStargiftResaleAmountMax?: bigint;
  tonStargiftResaleAmountMin?: bigint;
  tonStargiftResaleCommissionPermille?: number;
  isStarGiftFixedSaleEnabled?: boolean;
  isStarGiftFragmentResaleEnabled?: boolean;
  isStarGiftOnchainOfferEnabled?: boolean;
  starGiftTonResale?: ApiStarGiftResaleAvailability;
  starGiftStarsResale?: ApiStarGiftResaleAvailability;
  starGiftsMergedResaleCollectionsLimit?: number;
  tonUsdRate?: number;
  tonTopupUrl: string;
  isWalletAvailable?: boolean;
  // Comes only with a ready wallet
  isWalletStakingAvailable?: boolean;
  // `enabled`, `premium` for Premium users only, or `disabled`
  newsFeed?: string;
  // Transfers below this are hidden from the wallet history
  walletTransferMinNanos?: bigint;
  walletGaslessDailyTransfers?: number;
  // Collection slugs, such as `PlushPepe`, whose gifts can color the wallet card
  walletCardBackgroundCollections?: string[];
  oldWalletBotUsername?: string;
  pollMaxAnswers: number;
  pollClosePeriodMax: number;
  pollCountriesMax: number;
  phoneCountryIso2?: string;
  todoItemsMax: number;
  todoTitleLengthMax: number;
  todoItemLengthMax: number;
  quoteLengthMax: number;
  ignoreRestrictionReasons?: string[];
  needAgeVideoVerification?: boolean;
  verifyAgeBotUsername?: string;
  musicSearchUsername?: string;
  verifyAgeCountry?: string;
  verifyAgeMin?: number;
  typingDraftTtl: number;
  isMessagePrimaryEditedDateEnabled: boolean;
  contactNoteLimit?: number;
  whitelistedBotIds?: string[];
  arePasskeysAvailable: boolean;
  passkeysMaxCount: number;
  diceEmojies: string[];
  diceEmojiesSuccess: Record<string, {
    value: number;
    frameStart: number;
  }>;
  aiComposeToneExamplesNum?: number;
  aiComposeToneTitleLengthMax?: number;
  aiComposeTonePromptLengthMax?: number;
  botAllowedSuffixes?: string[];
}

export interface ApiConfig {
  expiresAt: number;
  defaultReaction?: ApiReaction;
  gifSearchUsername?: string;
  maxGroupSize: number;
  autologinToken?: string;
  isTestServer?: boolean;
  maxMessageLength: number;
  editTimeLimit: number;
  maxForwardedCount: number;
  ratingEDecay: number;
  callReceiveTimeoutMs?: number;
  callRingTimeoutMs?: number;
}

export type ApiTopPeerCategory = 'correspondents' | 'botsInline' | 'botsApp' | 'botsGuestChat';

export type ApiTopPeer = {
  peerId: string;
  rating: number;
};

export type ApiTopPeersResult = {
  type: 'topPeers';
  category: ApiTopPeerCategory;
  topPeers: ApiTopPeer[];
} | {
  type: 'unchanged';
} | {
  type: 'disabled';
};

export interface ApiPromoData {
  expires: number;
  pendingSuggestions: string[];
  dismissedSuggestions: string[];
  customPendingSuggestion?: ApiPendingSuggestion;
}

export interface ApiPendingSuggestion {
  suggestion: string;
  title: ApiFormattedText;
  description: ApiFormattedText;
  url: string;
}

export interface ApiTimezone {
  id: string;
  name: string;
  utcOffset: number;
}

export interface GramJsEmojiInteraction {
  v: number;
  a: {
    i: number;
    t: number;
  }[];
}

export interface ApiEmojiInteraction {
  timestamps: number[];
}

export type ApiUrlAuthResultRequest = {
  type: 'request';
  bot: ApiUser;
  domain: string;
  isApp?: boolean;
  shouldRequestWriteAccess?: boolean;
  shouldRequestPhoneNumber?: boolean;
  browser?: string;
  platform?: string;
  ip?: string;
  region?: string;
  matchCodes?: string[];
  matchCodesFirst?: boolean;
  userIdHint?: string;
  verifiedAppName?: string;
  walletRequest?: ApiUrlAuthWalletRequest;
};

export type ApiUrlAuthWalletRequest = {
  sessionId: string;
  // The dApp key the connection event is encrypted to
  clientId: string;
};

type ApiUrlAuthResultAccepted = {
  type: 'accepted';
  url?: string;
};

type ApiUrlAuthResultExpired = {
  type: 'expired';
};

type ApiUrlAuthResultDefault = {
  type: 'default';
};

export type ApiUrlAuthResult =
  ApiUrlAuthResultRequest
  | ApiUrlAuthResultAccepted
  | ApiUrlAuthResultExpired
  | ApiUrlAuthResultDefault;

export interface ApiCollectibleInfo {
  amount: number;
  currency: string;
  cryptoAmount: bigint;
  cryptoCurrency: string;
  purchaseDate: number;
  url: string;
}

export type ApiLimitType =
  | 'uploadMaxFileparts'
  | 'stickersFaved'
  | 'savedGifs'
  | 'dialogFiltersChats'
  | 'dialogFilters'
  | 'dialogFolderPinned'
  | 'messageLength'
  | 'captionLength'
  | 'channels'
  | 'channelsPublic'
  | 'aboutLength'
  | 'chatlistInvites'
  | 'chatlistJoined'
  | 'recommendedChannels'
  | 'savedDialogsPinned'
  | 'maxReactions'
  | 'moreAccounts'
  | 'aiComposeToneSaved'
  | 'botsCreate'
  | 'storyCaptionLength'
  | 'storiesExpiring'
  | 'storiesWeekly'
  | 'storiesMonthly'
  | 'storySuggestedReactions';

export type ApiLimitTypeWithModal = Exclude<ApiLimitType, (
  'messageLength' | 'captionLength' | 'aboutLength' | 'stickersFaved' | 'savedGifs' | 'recommendedChannels'
  | 'moreAccounts'
  | 'maxReactions' | 'aiComposeToneSaved' | 'botsCreate' | 'storyCaptionLength' | 'storySuggestedReactions'
)>;

export type ApiLimitTypeForPromo = Exclude<ApiLimitType,
  'uploadMaxFileparts' | 'messageLength' | 'chatlistInvites' | 'chatlistJoined' | 'savedDialogsPinned'
  | 'maxReactions' | 'aiComposeToneSaved' | 'botsCreate' | 'storyCaptionLength' | 'storiesExpiring' | 'storiesWeekly'
  | 'storiesMonthly' | 'storySuggestedReactions'
>;

export type ApiPeerNotifySettings = {
  mutedUntil?: number;
  hasSound?: boolean;
  isSilentPosting?: boolean;
  shouldShowPreviews?: boolean;
};

export type ApiNotifyPeerType = 'users' | 'groups' | 'channels';

export interface ApiRestrictionReason {
  reason: string;
  text: string;
  platform: string;
}

export interface ApiPasskey {
  id: string;
  name: string;
  date: number;
  softwareEmojiId?: string;
  lastUsageDate?: number;
}

export type ApiEmojiGroup = {
  title: string;
  iconEmojiId: string;
  emoticons: string[];
};
