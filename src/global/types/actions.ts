import type {
  ApiAiComposeStyle,
  ApiAiComposeTone,
  ApiAttachBot,
  ApiAttachment,
  ApiAudio,
  ApiAvatarUpload,
  ApiBirthday,
  ApiChat,
  ApiChatAdminRights,
  ApiChatBannedRights,
  ApiChatFolder,
  ApiChatlistInvite,
  ApiChatReactions,
  ApiChatType,
  ApiDisallowedGiftsSettings,
  ApiDraft,
  ApiEmojiStatusCollectible,
  ApiEmojiStatusType,
  ApiExportedInvite,
  ApiFeedPosition,
  ApiFeedSourcesSettings,
  ApiFormattedText,
  ApiGeoPoint,
  ApiGlobalMessageSearchType,
  ApiInputAiComposeTone,
  ApiInputDraftReplyInfo,
  ApiInputEphemeralReplyInfo,
  ApiInputInvoice,
  ApiInputInvoiceStarGift,
  ApiInputMessageReplyInfo,
  ApiInputRichMessage,
  ApiInputSavedStarGift,
  ApiInputStoryReplyInfo,
  ApiInputSuggestedPostInfo,
  ApiKeyboardButton,
  ApiLanguage,
  ApiLimitTypeWithModal,
  ApiMessage,
  ApiMessageEntity,
  ApiMessageReadMetric,
  ApiMessageSearchContext,
  ApiNewMediaTodo,
  ApiNotification,
  ApiNotifyPeerType,
  ApiPageListItem,
  ApiPageListOrderedItem,
  ApiPaymentStatus,
  ApiPeer,
  ApiPhoneCallDiscardReason,
  ApiPhoto,
  ApiPremiumGiftCodeOption,
  ApiPremiumSection,
  ApiPreparedInlineMessage,
  ApiPrivacyKey,
  ApiPrivacySettings,
  ApiProfileTab,
  ApiReaction,
  ApiReactionWithPaid,
  ApiReportReason,
  ApiRequestPeerType,
  ApiRichText,
  ApiSavedStarGift,
  ApiSendMessageAction,
  ApiSessionData,
  ApiShareThemeEmojiBackdrop,
  ApiShareThemeGift,
  ApiStarGift,
  ApiStarGiftAttributeOriginalDetails,
  ApiStarGiftRegular,
  ApiStarGiftUnique,
  ApiStarGiftUpgradePrice,
  ApiStarsSubscription,
  ApiStarsTransaction,
  ApiSticker,
  ApiStickerSet,
  ApiStickerSetInfo,
  ApiThemeParameters,
  ApiTodoItem,
  ApiTonAmount,
  ApiTonConnectConnectRequest,
  ApiTopPeerCategory,
  ApiTypeCurrencyAmount,
  ApiTypePrepaidGiveaway,
  ApiUpdate,
  ApiUser,
  ApiVideo,
  ApiWalletCardSticker,
  ApiWalletGiftDeposit,
  ApiWalletStakingOperation,
  ApiWidgetWalletCall,
  BotsPrivacyType,
  KeyboardButtonSuggestedMessage,
  LinkContext,
  PrivacyVisibility,
} from '../../api/types';
import type { ParsedCheckList } from '../../components/middle/composer/helpers/parseCheckList';
import type { ApiCredentials } from '../../components/payment/PaymentModal';
import type { FoldersActions } from '../../hooks/reducers/useFoldersReducer';
import type { ReducerAction } from '../../hooks/useReducer';
import type { P2pMessage } from '../../lib/calls/p2p/messages';
import type {
  AccountSettings,
  AttachmentCompression,
  CallSound,
  ChatListType,
  ConfettiParams,
  EditingDraft,
  ForwardTarget,
  GiftProfileFilterOptions,
  GlobalSearchContent,
  IAnchorPosition,
  IThemeSettings,
  LeftColumnContent,
  LoadMoreDirection,
  ManagementScreens,
  MediaViewerMedia,
  MediaViewerOrigin,
  MediaViewerPageMedia,
  MessageList,
  MessageListType,
  MiddleSearchParams,
  NewChatMembersProgress,
  OrderMode,
  PaymentStep,
  PerformanceType,
  PlaybackItemRef,
  PlaybackSource,
  Point,
  ProfileTabType,
  RepeatMode,
  ResaleGiftsFilterOptions,
  ResaleGiftsRecentSearch,
  RoundVideoMode,
  ScrollTargetPosition,
  SendMessageParams,
  SettingsConfirmation,
  SettingsHighlight,
  SettingsScreens,
  SharedMediaType,
  Size,
  StarGiftInfo,
  StarsTransactionType,
  StoryPublisherDraft,
  StoryPublisherEdit,
  StoryPublisherRepost,
  StoryPublisherSource,
  StoryPublisherStep,
  StoryPublishSettings,
  StoryViewerOrigin,
  ThemeKey,
  ThreadId,
  TranslationTone,
  WebPageMediaSize,
} from '../../types';
import type { BrowserModalStateType, BrowserTab } from '../../types/browser';
import type { MediaEditorSettings, MediaEditorStoryResult, StoryWidget } from '../../types/mediaEditor';
import type { ClipboardTextFormat, MessageCopyRequest } from '../../types/messageCopy';
import type { WebApp, WebAppMediaKind, WebAppOutboundEvent } from '../../types/webapp';
import type { KeyboardShortcutId } from '../../util/keyboardShortcuts/registry';
import type { SearchResultKey } from '../../util/keys/searchResultKey';
import type { RegularLangFnParameters } from '../../util/localization';
import type { DownloadableMedia } from '../helpers';
import type { SharedState } from './sharedState';
import type {
  AiEditorContent,
  GiftWalletOperation,
  NewsFeedAdAnchor,
  NewsFeedDismissalReason,
  NewsFeedPageType,
  NewsFeedQuickPreviewPost,
  NewsFeedSettingsScreen,
  ReactionDeletionContext,
  TabState,
} from './tabState';

export type WithTabId = { tabId?: number };

export interface ActionPayloads {
  // system
  init: ({
    isMasterTab?: boolean;
  } & WithTabId) | undefined;
  reset: undefined;
  disconnect: undefined;
  initApi: undefined;
  initMain: undefined;
  sync: undefined;
  syncChat: {
    chatId: string;
  };
  saveSession: {
    sessionData?: ApiSessionData;
  };

  // auth
  setAuthPhoneNumber: { phoneNumber: string };
  setAuthCode: { code: string };
  setAuthPassword: { password: string };
  signUp: {
    firstName: string;
    lastName: string;
  };
  importAuthSessionString: { sessionString: string };
  returnToAuthPhoneNumber: undefined;
  setAuthRememberMe: { value: boolean };
  clearAuthErrorKey: undefined;
  uploadProfilePhoto: {
    photo: ApiAvatarUpload;
    isFallback?: boolean;
    bot?: ApiUser;
  } & WithTabId;
  goToAuthQrCode: undefined;
  loginWithPasskey: undefined;

  // stickers & GIFs
  saveGif: {
    gif: ApiVideo;
    shouldUnsave?: boolean;
  } & WithTabId;
  faveSticker: { sticker: ApiSticker } & WithTabId;
  unfaveSticker: { sticker: ApiSticker };
  toggleStickerSet: { stickerSetId: string };
  loadEmojiKeywords: { language: string };
  loadEmojiSearchGroups: undefined;
  loadEmojiStickerGroups: undefined;

  // groups
  togglePreHistoryHidden: {
    chatId: string;
    isEnabled: boolean;
  } & WithTabId;
  updateChatDefaultBannedRights: {
    chatId: string;
    bannedRights: ApiChatBannedRights;
  };
  updateChatMemberBannedRights: {
    chatId: string;
    peerId: string;
    bannedRights: ApiChatBannedRights;
  } & WithTabId;
  updateChatAdmin: {
    chatId: string;
    userId: string;
    adminRights: ApiChatAdminRights;
    rank?: string;
    processJoinRequests?: boolean;
  } & WithTabId;
  editChatParticipantRank: {
    chatId: string;
    userId: string;
    rank: string;
  };

  checkChatInvite: {
    hash: string;
  } & WithTabId;
  acceptChatInvite: { hash: string; isRequestNeeded?: boolean; isBroadcast?: boolean } & WithTabId;
  closeChatInviteModal: WithTabId | undefined;

  // settings
  setSettingOption: Partial<AccountSettings> | undefined;
  setSharedSettingOption: Partial<SharedState['settings']> | undefined;
  setKeyboardShortcut: {
    id: KeyboardShortcutId;
    combo: string | false;
  };
  resetKeyboardShortcuts: {
    id: KeyboardShortcutId;
  } | undefined;
  updatePerformanceSettings: Partial<PerformanceType>;
  loadPasswordInfo: undefined;
  clearTwoFaError: undefined;
  openMonetizationVerificationModal: {
    chatId: string;
  } & WithTabId;
  clearMonetizationVerificationError: WithTabId | undefined;
  closeMonetizationVerificationModal: WithTabId | undefined;
  updatePassword: {
    currentPassword: string;
    password: string;
    hint?: string;
    email?: string;
    onSuccess: VoidFunction;
  };
  updateRecoveryEmail: {
    currentPassword: string;
    email: string;
    onSuccess: VoidFunction;
  } & WithTabId;
  clearPassword: {
    currentPassword: string;
    onSuccess: VoidFunction;
  };
  provideTwoFaEmailCode: {
    code: string;
  };
  checkPassword: {
    currentPassword: string;
    onSuccess: VoidFunction;
  };
  loadBlockedUsers: {
    isOnlyStories?: boolean;
  } | undefined;
  blockUser: {
    userId: string;
    isOnlyStories?: boolean;
  };
  unblockUser: {
    userId: string;
    isOnlyStories?: boolean;
  };

  loadNotificationSettings: undefined;
  updateContactSignUpNotification: {
    isSilent: boolean;
  };
  updateNotificationSettings: {
    peerType: ApiNotifyPeerType;
    isMuted?: boolean;
    shouldShowPreviews?: boolean;
  };

  updateWebNotificationSettings: {
    shouldShowPushPreviewsWhenLocked?: boolean;
    hasWebNotifications?: boolean;
    hasPushNotifications?: boolean;
    notificationSoundVolume?: number;
  };
  loadLanguages: undefined;
  openLanguageModal: { langCode: string } & WithTabId;
  closeLanguageModal: WithTabId | undefined;
  applyLanguage: { language: ApiLanguage } & WithTabId;
  removeCustomLanguage: { langCode: string };

  loadPasskeys: undefined;
  startPasskeyRegistration: WithTabId | undefined;
  deletePasskey: {
    id: string;
  };
  openPasskeyModal: WithTabId | undefined;
  closePasskeyModal: WithTabId | undefined;
  openSettingsConfirmation: {
    confirmation: SettingsConfirmation;
  } & WithTabId;
  closeSettingsConfirmation: WithTabId | undefined;

  loadPrivacySettings: {
    skipIfCached?: boolean;
  };
  setPrivacyVisibility: {
    privacyKey: ApiPrivacyKey;
    visibility: PrivacyVisibility;
    onSuccess?: VoidFunction;
  };

  setPrivacySettings: {
    privacyKey: ApiPrivacyKey;
    isAllowList: boolean;
    updatedIds: string[];
    isPremiumAllowed?: true;
    botsPrivacy: BotsPrivacyType;
  };
  loadNotificationExceptions: undefined;
  setThemeSettings: { theme: ThemeKey } & Partial<IThemeSettings>;
  syncGlobalWallpaperCache: { background: string };
  animateMessageSending: { chatId: string; threadId: ThreadId; tabId: number };
  updateIsOnline: { isOnline: boolean };

  loadContentSettings: undefined;
  updateContentSettings: { isSensitiveEnabled: boolean };

  loadCountryList: {
    langCode?: string;
  };
  ensureTimeFormat: undefined;

  // misc
  loadWebPagePreview: {
    chatId: string;
    threadId: ThreadId;
    text: ApiFormattedText;
  };
  loadWebPage: {
    url: string;
    hash?: number;
  };
  clearWebPagePreview: {
    chatId: string;
    threadId: ThreadId;
  };
  loadWallpapers: undefined;
  uploadWallpaper: File;
  loadChatThemes: undefined;
  applyChatTheme: { emoticon?: string } & WithTabId;
  createServiceNotification: {
    message: ApiMessage;
  };
  saveCloseFriends: {
    userIds: string[];
    onSuccess?: NoneToVoidFunction;
    onError?: NoneToVoidFunction;
  };
  markBotVerificationInfoShown: {
    peerId: string;
  };
  toggleNoForwards: {
    userId: string;
    isEnabled: boolean;
    requestMsgId?: number;
  };

  // Message search
  openMiddleSearch: {
    fromPeerId?: string;
  } & WithTabId | undefined;
  closeMiddleSearch: WithTabId | undefined;
  updateMiddleSearch: {
    chatId: string;
    threadId?: ThreadId;
    update: Partial<Omit<MiddleSearchParams, 'results'>>;
  } & WithTabId;
  resetMiddleSearch: WithTabId | undefined;
  performMiddleSearch: {
    chatId: string;
    threadId?: ThreadId;
    query?: string;
  } & WithTabId;
  searchHashtag: {
    hashtag: string;
  } & WithTabId;
  setSharedMediaSearchType: {
    mediaType?: SharedMediaType;
  } & WithTabId;
  searchSharedMediaMessages: WithTabId | undefined;
  searchChatMediaMessages: {
    currentMediaMessageId: number;
    direction?: LoadMoreDirection;
    chatId?: string;
    threadId?: ThreadId;
    mediaType?: SharedMediaType;
    limit?: number;
  } & WithTabId;
  searchMessagesByDate: {
    timestamp: number;
  } & WithTabId;

  closeBotProfileWidget: WithTabId | undefined;
  toggleChatInfo: ({ force?: boolean } & WithTabId) | undefined;
  setIsUiReady: {
    uiReadyState: 0 | 1 | 2;
  } & WithTabId;
  toggleLeftColumn: ({ force?: boolean } & WithTabId) | undefined;

  addChatMembers: {
    chatId: string;
    memberIds: string[];
  } & WithTabId;
  deleteChatMember: {
    chatId: string;
    peerId: string;
  } & WithTabId;
  openPreviousChat: WithTabId | undefined;
  editChatFolders: {
    chatId: string;
    idsToRemove: number[];
    idsToAdd: number[];
  } & WithTabId;
  toggleIsProtected: {
    chatId: string;
    isProtected: boolean;
  };
  setChatHistoryTtl: {
    chatId: string;
    period: number;
  };
  preloadTopChatMessages: undefined;
  loadAllChats: {
    listType: ChatListType;
    shouldReload?: boolean;
    shouldKeepList?: boolean;
    whenFirstBatchDone?: () => Promise<void>;
  };
  loadPinnedDialogs: {
    listType: ChatListType;
  };
  openChatWithInfo: ActionPayloads['openChat'] & {
    profileTab?: ProfileTabType;
    forceScrollProfileTab?: boolean;
    isOwnProfile?: boolean;
  } & WithTabId;
  openThreadWithInfo: ActionPayloads['openThread'] & {
    profileTab?: ProfileTabType;
    forceScrollProfileTab?: boolean;
    isOwnProfile?: boolean;
  } & WithTabId;
  openLinkedChat: { id: string } & WithTabId;
  loadMoreMembers: {
    chatId: string;
  };
  setActiveChatFolder: {
    activeChatFolder: number;
  } & WithTabId;
  toggleChatFolderUnreadOnly: {
    folderId: number;
  } & WithTabId;
  openNextChat: {
    orderedIds: string[];
    targetIndexDelta: number;
  } & WithTabId;
  joinChannel: {
    chatId: string;
    isForNews?: boolean;
  } & WithTabId;
  leaveChannel: {
    chatId: string;
    shouldSkipOwnershipCheck?: boolean;
    isFromNews?: boolean;
  } & WithTabId;
  leaveBasicGroup: {
    chatId: string;
    shouldSkipOwnershipCheck?: boolean;
  } & WithTabId;
  deleteChannel: { chatId: string } & WithTabId;
  toggleChatPinned: {
    id: string;
    folderId: number;
  } & WithTabId;
  toggleChatArchived: {
    id: string;
  };
  markChatUnread: { id: string };
  markChatRead: { id: string };
  markChatMessagesRead: { id: string };
  loadChatFolders: undefined;
  loadRecommendedChatFolders: undefined;
  editChatFolder: {
    id: number;
    folderUpdate: Omit<ApiChatFolder, 'id' | 'description' | 'emoticon'>;
  };
  addChatFolder: {
    folder: ApiChatFolder;
  } & WithTabId;
  deleteChatFolder: {
    id: number;
  };
  toggleDialogFilterTags: {
    isEnabled: boolean;
  };
  openSupportChat: WithTabId | undefined;
  openChatByPhoneNumber: {
    phoneNumber: string;
    startAttach?: string | boolean;
    attach?: string;
    text?: string;
    noPaidMessagesToken?: string;
  } & WithTabId;
  openChatByContactToken: {
    token: string;
    noPaidMessagesToken?: string;
  } & WithTabId;
  toggleSavedDialogPinned: {
    id: string;
  } & WithTabId;

  // news feed
  loadNewsFeed: {
    page: NewsFeedPageType;
    isRefresh?: boolean;
    emptyBatchCount?: number;
  } & WithTabId;
  refreshNewsFeed: {
    page: NewsFeedPageType;
    isReload?: boolean;
  } & WithTabId;
  loadNewsFeedAds: {
    page: 'forYou' | 'added';
  } & WithTabId;
  markNewsFeedAdSeen: {
    page: 'forYou' | 'added';
    randomId: string;
    anchor: NewsFeedAdAnchor;
  } & WithTabId;
  setNewsFeedSearchQuery: {
    query: string;
  } & WithTabId;
  loadNewsInterestCategories: undefined;
  saveNewsInterests: {
    categoryIds: number[];
  } & WithTabId;
  markNewsFeedRead: {
    position: ApiFeedPosition;
  } & WithTabId;
  markNewsFeedSeen: {
    keys: SearchResultKey[];
  };
  setNewsFeedForYouShown: {
    isShown: boolean;
  } & WithTabId;
  markNewsFeedAllRead: WithTabId | undefined;
  openNewsFeed: WithTabId | undefined;
  closeNewsFeed: WithTabId | undefined;
  openNewsFeedSettings: ({ screen?: NewsFeedSettingsScreen } & WithTabId) | undefined;
  resetNewsFeedSettingsScreen: WithTabId | undefined;
  setNewsFeedTranslationOffer: { languages?: string[] } & WithTabId;
  setNewsFeedChatPending: {
    isPending: boolean;
  } & WithTabId;
  finishNewsFeedChatAppearance: WithTabId | undefined;
  openNewsFeedPost: {
    page: NewsFeedPageType;
    chatId: string;
    messageId: number;
    groupMessageIds?: number[];
  } & WithTabId;
  reportNewsFeedEvent: {
    page: NewsFeedPageType;
    chatId: string;
    messageId: number;
    action: 'open_post' | 'forward' | 'hide_channel';
    // The server tracks forwards to chats itself
    kind?: 'copy_link';
  } & WithTabId;
  markNewsFeedPostClick: {
    page: NewsFeedPageType;
    chatId: string;
    messageId: number;
    messageIds: number[];
  };
  reportFeedMessageEvent: {
    chatId: string;
    threadId?: ThreadId;
    messageId: number;
    action: 'open_link' | 'open_media' | 'open_iv' | 'open_channel';
    kind?: string;
    isPlayback?: boolean;
  } & WithTabId;
  reportFeedChannelRecommendationOpen: {
    chatId: string;
  };
  reportFeedListView: {
    chatId: string;
    messageId: number;
    durationMs: number;
    eventTime: number;
  };
  rateNewsFeedPost: {
    chatId: string;
    messageId: number;
    isLike: boolean;
    // A dislike hides the post with its album from every page
    groupMessageIds?: number[];
  } & WithTabId;
  toggleChannelNews: {
    chatId: string;
    isInNews: boolean;
  } & WithTabId;
  invalidateNewsFeedAdded: undefined;
  loadNewsFeedSettings: {
    shouldApplyView?: boolean;
  } | undefined;
  setNewsFeedSelectedTab: {
    isAdded: boolean;
  };
  setNewsFeedExpanded: {
    isExpanded: boolean;
  };
  saveNewsFeedSettings: {
    interestIds?: number[];
    forYou?: {
      translateToLang?: string;
      doNotTranslateLangs?: string[];
    };
    sources?: ApiFeedSourcesSettings;
  } & WithTabId;
  loadNewsHiddenChannels: {
    isRefresh?: boolean;
  } & WithTabId;
  toggleNewsChannelHidden: {
    chatId: string;
    isHidden: boolean;
  } & WithTabId;
  dismissNewsFeedPost: {
    chatId: string;
    messageId: number;
    groupMessageIds?: number[];
  } & WithTabId;
  saveNewsFeedTranslation: {
    translateToLang?: string;
    doNotTranslateLangs?: string[];
    isAnswer?: boolean;
  } & WithTabId;
  undoNewsFeedDismissal: {
    key: SearchResultKey;
  } & WithTabId;
  chooseNewsFeedDismissalReason: {
    key: SearchResultKey;
    reason: NewsFeedDismissalReason;
  } & WithTabId;
  finishNewsFeedDismissals: {
    keys?: SearchResultKey[];
  } & WithTabId;
  translateNewsFeedPosts: {
    posts: { chatId: string; messageId: number }[];
    toLanguageCode: string;
  };

  // global search
  setGlobalSearchQuery: {
    query?: string;
  } & WithTabId;
  searchMessagesGlobal: {
    type: ApiGlobalMessageSearchType;
    context?: ApiMessageSearchContext;
    shouldResetResultsByType?: boolean;
    shouldCheckFetchingMessagesStatus?: boolean;
  } & WithTabId;
  searchPopularBotApps: WithTabId | undefined;
  checkSearchPostsFlood: {
    query?: string;
  } & WithTabId;
  addRecentlyFoundChatId: {
    id: string;
  };
  clearRecentlyFoundChats: undefined;
  setGlobalSearchContent: {
    content?: GlobalSearchContent;
  } & WithTabId;
  setGlobalSearchChatId: {
    id?: string;
  } & WithTabId;
  setGlobalSearchDate: {
    date?: number;
  } & WithTabId;

  // scheduled messages
  loadScheduledHistory: {
    chatId: string;
  };
  sendScheduledMessages: {
    chatId: string;
    id: number;
  };
  rescheduleMessage: {
    chatId: string;
    messageId: number;
    scheduledAt: number;
    scheduleRepeatPeriod?: number;
  };
  deleteScheduledMessages: { messageIds: number[] } & WithTabId;
  // Message
  loadViewportMessages: {
    direction?: LoadMoreDirection;
    isBudgetPreload?: boolean;
    chatId?: string;
    threadId?: ThreadId;
    shouldForceRender?: boolean;
    forceLastSlice?: boolean;
    onLoaded?: NoneToVoidFunction;
    onError?: NoneToVoidFunction;
  } & WithTabId;
  cleanupExpiredTtlMessages: {
    chatId?: string;
    messageIds?: number[];
  } | undefined;
  sendMessage: Partial<SendMessageParams> & {
    confirmedStars?: number;
    storyReplyInfo?: ApiInputStoryReplyInfo;
    shouldSendForwards?: true;
    noCurrentStoryReply?: true;
  } & WithTabId;
  sendMessages: {
    sendParams: SendMessageParams[];
  };
  sendDiceInCurrentChat: {
    emoji: string;
  } & WithTabId;
  sendInviteMessages: {
    chatId: string;
    userIds: string[];
  } & WithTabId;
  cancelUploadMedia: {
    chatId: string;
    messageId: number;
  };
  pinMessage: {
    chatId: string;
    messageId: number;
    isUnpin: boolean;
    isOneSide?: boolean;
    isSilent?: boolean;
  };
  deleteMessages: {
    messageIds: number[];
    shouldDeleteForAll?: boolean;
    messageList?: MessageList;
  } & WithTabId;
  deleteEphemeralMessage: {
    chatId: string;
    messageId: number;
  };
  setMessageWidgetStorage: {
    accountId: string;
    chatId: string;
    messageId: number;
    area: 'local' | 'session';
    values: Record<string, string>;
  };
  clearMessageWidgetStorage: undefined;
  markMessageWidgetSeen: {
    accountId: string;
    chatId: string;
    messageId: number;
  };
  setMessageWidgetHeight: {
    accountId: string;
    chatId: string;
    messageId: number;
    height: number;
    resizeAnchor: 'top' | 'bottom';
  };
  setMessagesWidgetPublicData: {
    messages: { chatId: string; messageId: number }[];
    publicData: string;
    publicDataHash: string;
  };
  resetLocalPaidMessages: WithTabId | undefined;
  deleteParticipantHistory: {
    peerId: string;
    chatId: string;
  } & WithTabId;
  markMessageListRead: {
    maxId: number;
  } & WithTabId;
  markMessagesRead: {
    chatId: string;
    messageIds: number[];
  };
  loadMessage: {
    chatId: string;
    messageId: number;
    replyOriginForId?: number;
  };
  loadMessageAlbum: {
    chatId: string;
    messageId: number;
  };
  loadRichMessage: {
    chatId: string;
    messageId: number;
    isScheduled?: boolean;
  };
  startEditingMessage: {
    messageId: number;
  } & WithTabId;
  loadMessagesById: {
    chatId: string;
    messageIds: number[];
  };
  editMessage: {
    messageList?: MessageList;
    text: string;
    attachments?: ApiAttachment[];
    entities?: ApiMessageEntity[];
    richMessage?: ApiInputRichMessage;
  } & WithTabId;
  editTodo: {
    chatId: string;
    todo: ApiNewMediaTodo;
    messageId: number;
  } & WithTabId;
  deleteHistory: {
    chatId: string;
    shouldDeleteForAll?: boolean;
  } & WithTabId;
  deleteSavedHistory: {
    chatId: string;
  } & WithTabId;
  loadSponsoredMessages: {
    peerId: string;
  };
  viewSponsored: {
    randomId: string;
  };
  clickSponsored: {
    randomId: string;
    isMedia?: boolean;
    isFullscreen?: boolean;
  };
  reportSponsored: {
    peerId?: string;
    randomId: string;
    option?: string;
  } & WithTabId;
  openAboutAdsModal: {
    randomId: string;
    isNews?: boolean;
    canReport?: boolean;
    sponsorInfo?: string;
    additionalInfo?: string;
  } & WithTabId;
  closeAboutAdsModal: WithTabId | undefined;
  openPreparedInlineMessageModal: {
    botId: string;
    messageId: string;
    webAppKey: string;
  } & WithTabId;
  closePreparedInlineMessageModal: WithTabId | undefined;
  openSharePreparedMessageModal: {
    webAppKey: string;
    message: ApiPreparedInlineMessage;
  } & WithTabId;
  closeSharePreparedMessageModal: WithTabId | undefined;
  updateSharePreparedMessageModalSendArgs: {
    args?: {
      peerId: string;
      threadId?: ThreadId;
    };
  } & WithTabId;
  openPreviousReportAdModal: WithTabId | undefined;
  openPreviousReportModal: WithTabId | undefined;
  closeReportAdModal: WithTabId | undefined;
  closeReportModal: WithTabId | undefined;
  hideSponsored: WithTabId | undefined;
  loadSendAs: {
    chatId: string;
  };
  loadSendPaidReactionsAs: {
    chatId: string;
  };
  saveDefaultSendAs: {
    chatId: string;
    sendAsId: string;
  };
  stopActiveEmojiInteraction: {
    id: number;
  } & WithTabId;
  interactWithAnimatedEmoji: {
    emoji: string;
    x: number;
    y: number;
    startSize: number;
    isReversed?: boolean;
  } & WithTabId;
  loadReactors: {
    chatId: string;
    messageId: number;
    reaction?: ApiReaction;
  };
  sendEmojiInteraction: {
    messageId: number;
    chatId: string;
    emoji: string;
    interactions: number[];
  };
  sendWatchingEmojiInteraction: {
    chatId: string;
    id: number;
    emoticon: string;
    x: number;
    y: number;
    startSize: number;
    isReversed?: boolean;
  } & WithTabId;
  reportMessages: {
    chatId: string;
    messageIds: number[];
    description?: string;
    option?: string;
  } & WithTabId;
  approveSuggestedPost: {
    chatId: string;
    messageId: number;
    scheduleDate?: number;
  } & WithTabId;

  confirmApproveSuggestedPost: {
    chatId: string;
    messageId: number;
  } & WithTabId;
  rejectSuggestedPost: {
    chatId: string;
    messageId: number;
    rejectComment?: string;
  } & WithTabId;
  sendMessageAction: {
    action: ApiSendMessageAction;
    chatId: string;
    threadId: ThreadId;
  };
  stopTypingDraft: {
    chatId: string;
    threadId: ThreadId;
    randomId: string;
  } & WithTabId;
  reportChannelSpam: {
    chatId: string;
    participantId: string;
    messageIds: number[];
  };
  loadSeenBy: {
    chatId: string;
    messageId: number;
  };
  openTelegramLink: {
    url: string;
    shouldIgnoreCache?: boolean;
    linkContext?: LinkContext;
  } & WithTabId;
  resolveBusinessChatLink: {
    slug: string;
  } & WithTabId;
  openChatByUsername: {
    username: string;
    threadId?: ThreadId;
    messageId?: number;
    commentId?: number;
    startParam?: string;
    // Sends the start parameter at once; only for links the client itself opens
    shouldStartBot?: boolean;
    startGroup?: string;
    ref?: string;
    startAttach?: string;
    attach?: string;
    startApp?: string;
    shouldStartMainApp?: boolean;
    mode?: string;
    choose?: ApiChatType[];
    text?: string;
    originalParts?: (string | undefined)[];
    timestamp?: number;
    onChatChanged?: CallbackAction;
    linkContext?: LinkContext;
    isDirect?: boolean;
    noPaidMessagesToken?: string;
  } & WithTabId;
  processBoostParameters: {
    usernameOrId: string;
    isPrivate?: boolean;
  } & WithTabId;
  setScrollOffset: {
    chatId: string;
    threadId: ThreadId;
    scrollOffset: number;
  } & WithTabId;
  trimViewportToLatest: {
    chatId: string;
    threadId: ThreadId;
  } & WithTabId;
  setHiddenBotKeyboardId: {
    chatId: string;
    threadId: ThreadId;
    messageId?: number;
  } & WithTabId;
  unpinAllMessages: {
    chatId: string;
    threadId: ThreadId;
  };
  setEditingId: {
    messageId?: number;
  } & WithTabId;
  markTypingDraftDone: {
    chatId: string;
    messageId: number;
  };
  editLastMessage: WithTabId | undefined;
  saveDraft: {
    chatId: string;
    threadId: ThreadId;
    text: ApiDraft['text'];
    richMessage?: ApiDraft['richMessage'];
  };
  clearDraft: {
    chatId: string;
    threadId?: ThreadId;
    isLocalOnly?: boolean;
    shouldKeepText?: boolean;
    shouldKeepReply?: boolean;
    shouldKeepSuggestedPost?: boolean;
  };
  loadPinnedMessages: {
    chatId: string;
    threadId: ThreadId;
  };
  toggleMessageWebPage: {
    chatId: string;
    threadId: ThreadId;
    noWebPage?: boolean;
  };
  replyToNextMessage: {
    targetIndexDelta: number;
  } & WithTabId;
  deleteChatUser: {
    chatId: string;
    userId: string;
    shouldRevokeHistory?: boolean;
  } & WithTabId;
  deleteChat: { chatId: string } & WithTabId;

  // chat creation
  createChannel: {
    title: string;
    about?: string;
    photo?: ApiAvatarUpload;
    memberIds?: string[];
    discussionChannelId?: string;
  } & (
    { isChannel: true } | { isSuperGroup: true }
  ) & WithTabId;
  createGroupChat: {
    title: string;
    memberIds: string[];
    photo?: ApiAvatarUpload;
  } & WithTabId;
  resetChatCreation: WithTabId | undefined;

  // payment
  closePaymentModal: WithTabId | undefined;
  closeStarsPaymentModal: WithTabId | undefined;
  addPaymentError: {
    error: TabState['payment']['error'];
  } & WithTabId;
  validateRequestedInfo: {
    requestInfo: any;
    saveInfo?: boolean;
  } & WithTabId;
  setPaymentStep: {
    step?: PaymentStep;
  } & WithTabId;
  sendPaymentForm: {
    shippingOptionId?: string;
    saveCredentials?: any;
    savedCredentialId?: string;
    tipAmount?: number;
    formId: string;
  } & WithTabId;
  sendStarPaymentForm: {
    directInfo?: {
      formId: string;
      inputInvoice: ApiInputInvoice;
    };
    formId?: string;
  } & WithTabId;
  getReceipt: {
    chatId: string;
    messageId: number;
  } & WithTabId;
  openStarsTransactionModal: {
    transaction: ApiStarsTransaction;
  } & WithTabId;
  openStarsTransactionFromGift: {
    chatId: string;
    messageId: number;
  } & WithTabId;
  closeStarsTransactionModal: WithTabId | undefined;
  openStarsSubscriptionModal: {
    subscription: ApiStarsSubscription;
  } & WithTabId;
  closeStarsSubscriptionModal: WithTabId | undefined;
  openPrizeStarsTransactionFromGiveaway: {
    chatId: string;
    messageId: number;
  } & WithTabId;
  closePrizeStarsTransactionFromGiveaway: WithTabId | undefined;
  sendCredentialsInfo: {
    credentials: ApiCredentials;
  } & WithTabId;
  setPaymentWebFormCredentials: {
    credentials: AnyLiteral;
  } & WithTabId;
  clearPaymentError: WithTabId | undefined;
  clearReceipt: WithTabId | undefined;

  // stats
  toggleStatistics: WithTabId | undefined;
  toggleMessageStatistics: ({
    messageId?: number;
  } & WithTabId) | undefined;
  toggleStoryStatistics: ({
    storyId?: number;
  } & WithTabId) | undefined;
  loadStatistics: {
    chatId: string;
    isGroup: boolean;
  } & WithTabId;
  loadMessageStatistics: {
    chatId: string;
    messageId: number;
  } & WithTabId;
  loadMessagePublicForwards: {
    chatId: string;
    messageId: number;
  } & WithTabId;
  loadStoryStatistics: {
    chatId: string;
    storyId: number;
  } & WithTabId;
  loadStoryPublicForwards: {
    chatId: string;
    storyId: number;
  } & WithTabId;
  loadStatisticsAsyncGraph: {
    chatId: string;
    token: string;
    name: string;
    isPercentage?: boolean;
  } & WithTabId;
  loadChannelMonetizationStatistics: {
    peerId: string;
  } & WithTabId;

  processMonetizationRevenueWithdrawalUrl: {
    peerId: string;
    currentPassword: string;
  } & WithTabId;

  // ui
  dismissDialog: WithTabId | undefined;
  setNewChatMembersDialogState: {
    newChatMembersProgress?: NewChatMembersProgress;
  } & WithTabId;
  disableHistoryAnimations: WithTabId | undefined;
  setLeftColumnWidth: {
    leftColumnWidth: number;
  };
  resetLeftColumnWidth: undefined;

  copySelectedMessages: ({ shouldNotify?: boolean } & WithTabId) | undefined;
  copyMessagesByIds: {
    request: MessageCopyRequest;
    shouldNotify?: boolean;
    textFormat?: ClipboardTextFormat;
  } & WithTabId;
  openSeenByModal: {
    chatId: string;
    messageId: number;
  } & WithTabId;
  closeSeenByModal: WithTabId | undefined;
  openPrivacySettingsNoticeModal: {
    chatId: string;
    isReadDate: boolean;
  } & WithTabId;
  closePrivacySettingsNoticeModal: WithTabId | undefined;
  closeReactorListModal: WithTabId | undefined;
  openReactorListModal: {
    chatId: string;
    messageId: number;
  } & WithTabId;
  enterMessageSelectMode: ({
    messageId: number;
  } & WithTabId) | undefined;
  toggleMessageSelection: {
    messageId: number;
    groupedId?: string;
    childMessageIds?: number[];
    withShift?: boolean;
  } & WithTabId;
  exitMessageSelectMode: WithTabId | undefined;
  openHistoryCalendar: {
    selectedAt?: number;
  } & WithTabId;
  closeHistoryCalendar: WithTabId | undefined;
  disableContextMenuHint: undefined;
  focusNextReply: WithTabId | undefined;

  openChatLanguageModal: {
    chatId: string;
    messageId?: number;
  } & WithTabId;
  closeChatLanguageModal: WithTabId | undefined;
  // poll result
  openPollResults: {
    chatId: string;
    messageId: number;
  } & WithTabId;
  closePollResults: WithTabId | undefined;
  loadPollOptionResults: {
    chat: ApiChat;
    messageId: number;
    option: string;
    offset: string;
    limit: number;
    shouldResetVoters?: boolean;
  } & WithTabId;

  // management
  setEditingExportedInvite: { chatId: string; invite?: ApiExportedInvite } & WithTabId;
  loadExportedChatInvites: {
    chatId: string;
    adminId?: string;
    isRevoked?: boolean;
    limit?: number;
  } & WithTabId;
  editExportedChatInvite: {
    chatId: string;
    link: string;
    isRevoked?: boolean;
    expireDate?: number;
    usageLimit?: number;
    isRequestNeeded?: boolean;
    title?: string;
  } & WithTabId;
  exportChatInvite: {
    chatId: string;
    expireDate?: number;
    usageLimit?: number;
    isRequestNeeded?: boolean;
    title?: string;
  } & WithTabId;
  deleteExportedChatInvite: {
    chatId: string;
    link: string;
  } & WithTabId;
  deleteRevokedExportedChatInvites: {
    chatId: string;
    adminId?: string;
  } & WithTabId;
  setOpenedInviteInfo: { chatId: string; invite?: ApiExportedInvite } & WithTabId;
  loadChatInviteImporters: {
    chatId: string;
    link?: string;
    offsetDate?: number;
    offsetUserId?: string;
    limit?: number;
  } & WithTabId;
  hideChatJoinRequest: {
    chatId: string;
    userId: string;
    isApproved: boolean;
  };
  hideAllChatJoinRequests: {
    chatId: string;
    isApproved: boolean;
    link?: string;
  };
  loadChatInviteRequesters: {
    chatId: string;
    link?: string;
    offsetDate?: number;
    offsetUserId?: string;
    limit?: number;
  } & WithTabId;
  hidePeerSettingsBar: {
    peerId: string;
  };
  toggleManagement: ({
    force?: boolean;
  } & WithTabId) | undefined;
  requestNextManagementScreen: ({
    screen?: ManagementScreens;
  } & WithTabId) | undefined;
  closeManagement: WithTabId | undefined;
  checkPublicLink: { chatId: string; username: string } & WithTabId;
  updatePublicLink: { username: string; shouldDisableUsernames?: boolean } & WithTabId;
  updatePrivateLink: WithTabId | undefined;
  resetManagementError: { chatId: string } & WithTabId;

  setShouldCloseRightColumn: {
    value?: boolean;
  } & WithTabId;
  requestChatUpdate: { chatId: string };
  requestSavedDialogUpdate: { chatId: string };
  loadChatJoinRequests: {
    chatId: string;
    offsetDate?: number;
    offsetUserId?: string;
    limit?: number;
  };
  loadTopChats: { messageToNotify?: ApiMessage } | undefined;
  showDialog: {
    data: TabState['dialogs'][number];
  } & WithTabId;
  focusMessage: {
    chatId: string;
    threadId?: ThreadId;
    messageListType?: MessageListType;
    messageId: number;
    noHighlight?: boolean;
    groupedId?: string;
    groupedChatId?: string;
    replyMessageId?: number;
    isResizingContainer?: boolean;
    shouldReplaceHistory?: boolean;
    noForumTopicPanel?: boolean;
    quote?: string;
    quoteOffset?: number;
    todoItemId?: number;
    pollOption?: string;
    scrollTargetPosition?: ScrollTargetPosition;
    timestamp?: number;
    isQuickPreview?: boolean;
    newsFeedPost?: NewsFeedQuickPreviewPost;
  } & WithTabId;
  scrollMessageListToBottom: WithTabId | undefined;

  updateDraftReplyInfo: (Partial<ApiInputMessageReplyInfo> | ApiInputEphemeralReplyInfo) & WithTabId;
  resetDraftReplyInfo: {
    chatId: string;
    threadId: ThreadId;
  };
  applyForceReply: {
    chatId: string;
    threadId: ThreadId;
    messageId: number;
  } & WithTabId;
  updateDraftSuggestedPostInfo: Partial<ApiInputSuggestedPostInfo> & WithTabId;
  resetDraftSuggestedPostInfo: WithTabId | undefined;
  initDraftFromSuggestedMessage: {
    chatId: string;
    messageId: number;
  } & WithTabId;
  updateInsertingPeerIdMention: {
    peerId?: string;
  } & WithTabId;

  // Multitab
  destroyConnection: undefined;
  initShared: { force?: boolean } | undefined;
  switchMultitabRole: {
    isMasterTab: boolean;
  } & WithTabId;
  openChatInNewTab: {
    chatId: string;
    threadId?: ThreadId;
  };
  onTabFocusChange: {
    isBlurred: boolean;
  } & WithTabId;
  onSomeTabSwitchedMultitabRole: undefined;
  afterHangUp: undefined;
  requestMasterAndCallAction: CallbackAction & WithTabId;
  clearMultitabNextAction: WithTabId | undefined;
  requestMasterAndJoinGroupCall: ActionPayloads['joinGroupCall'];
  requestMasterAndRequestCall: ActionPayloads['requestCall'];
  requestMasterAndAcceptCall: WithTabId | undefined;

  // Initial
  signOut: { forceInitApi?: boolean } | undefined;
  requestChannelDifference: {
    chatId: string;
  };

  // Misc
  setInstallPrompt: { canInstall: boolean } & WithTabId;
  openLimitReachedModal: { limit: ApiLimitTypeWithModal } & WithTabId;
  closeLimitReachedModal: WithTabId | undefined;
  checkAppVersion: undefined;
  setGlobalSearchClosing: ({
    isClosing?: boolean;
  } & WithTabId) | undefined;
  processPremiumFloodWait: {
    isUpload?: boolean;
  };

  // Accounts
  reportPeer: {
    chatId?: string;
    reason: ApiReportReason;
    description: string;
  } & WithTabId;
  reportProfilePhoto: {
    chatId?: string;
    reason: ApiReportReason;
    description: string;
    photo?: ApiPhoto;
  } & WithTabId;
  changeSessionSettings: {
    hash: string;
    areCallsEnabled?: boolean;
    areSecretChatsEnabled?: boolean;
    isConfirmed?: boolean;
  };
  changeSessionTtl: {
    days: number;
  };
  openFrozenAccountModal: WithTabId | undefined;
  closeFrozenAccountModal: WithTabId | undefined;
  openDeleteAccountModal: {
    days: number;
  } & WithTabId | undefined;
  closeDeleteAccountModal: WithTabId | undefined;
  openAgeVerificationModal: WithTabId | undefined;
  closeAgeVerificationModal: WithTabId | undefined;
  requestAgeVerification: WithTabId | undefined;
  setAccountTTL: {
    days: number;
  } & WithTabId | undefined;
  loadAccountDaysTtl: undefined;

  // Chats
  loadPeerSettings: {
    peerId: string;
  };
  fetchChat: {
    chatId: string;
  };
  loadChannelRecommendations: {
    chatId?: string;
  };
  loadBotRecommendations: {
    userId: string;
  };
  toggleChannelRecommendations: {
    chatId: string;
  };
  loadCommunities: undefined;
  loadFullCommunity: {
    communityId: string;
  };
  toggleCommunityCollapsed: {
    communityId: string;
  };
  updateChatMutedState: {
    chatId: string;
    mutedUntil: number;
  };
  updateChatSilentPosting: {
    chatId: string;
    isEnabled: boolean;
  };
  updatePaidMessagesPrice: {
    chatId: string;
    paidMessagesStars: number;
  } & WithTabId;
  toggleAutoTranslation: {
    chatId: string;
    isEnabled: boolean;
  } & WithTabId;
  setMainProfileTab: {
    chatId: string;
    tab: ApiProfileTab;
  };
  setPeerShareTheme: {
    peerId: string;
    theme?: ApiShareThemeEmojiBackdrop | ApiShareThemeGift & { inputGift: ApiInputSavedStarGift };
  };

  updateChat: {
    chatId: string;
    title: string;
    about: string;
    photo?: ApiAvatarUpload;
  } & WithTabId;
  updateChatDetectedLanguage: {
    chatId: string;
    detectedLanguage?: string;
  };
  toggleSignatures: {
    chatId: string;
    areSignaturesEnabled: boolean;
    areProfilesEnabled: boolean;
  };
  loadGroupsForDiscussion: undefined;
  linkDiscussionGroup: {
    channelId: string;
    chatId: string;
  } & WithTabId;
  unlinkDiscussionGroup: {
    channelId: string;
  };

  openSavedDialog: {
    chatId: string;
    shouldReplaceHistory?: boolean;
    shouldReplaceLast?: boolean;
    noForumTopicPanel?: boolean;
  } & WithTabId;
  openChat: {
    id: string | undefined;
    type?: MessageListType;
    shouldReplaceHistory?: boolean;
    shouldReplaceLast?: boolean;
    noForumTopicPanel?: boolean;
  } & WithTabId;
  openThread: {
    type?: MessageListType;
    shouldReplaceHistory?: boolean;
    shouldReplaceLast?: boolean;
    noForumTopicPanel?: boolean;
    focusMessageId?: number;
    todoItemId?: number;
    pollOption?: string;
  } & ({
    isComments: true;
    chatId?: string;
    originMessageId: number;
    originChannelId: string;
    threadId?: never;
  } | {
    isComments?: false;
    chatId: string;
    threadId: ThreadId;
  }) & WithTabId;
  // Used by both openThread & openChat
  processOpenChatOrThread: {
    chatId: string | undefined;
    threadId: ThreadId;
    type?: MessageListType;
    shouldReplaceHistory?: boolean;
    shouldReplaceLast?: boolean;
    noForumTopicPanel?: boolean;
    isComments?: boolean;
  } & WithTabId;
  openPrivateChannel: {
    id: string;
    threadId?: ThreadId;
    messageId?: number;
    commentId?: number;
    timestamp?: number;
    linkContext?: LinkContext;
  } & WithTabId;
  loadFullChat: {
    chatId: string;
    withPhotos?: boolean;
    force?: boolean;
  };
  invalidateFullInfo: {
    peerId: string;
  };
  updateChatPhoto: {
    chatId: string;
    photo: ApiPhoto;
  };
  deleteChatPhoto: {
    chatId: string;
    photo: ApiPhoto;
  };
  openChatWithDraft: {
    chatId?: string;
    threadId?: ThreadId;
    text: ApiFormattedText;
    files?: File[];
    filter?: ApiChatType[];
  } & WithTabId;
  resetOpenChatWithDraft: WithTabId | undefined;
  toggleJoinToSend: {
    chatId: string;
    isEnabled: boolean;
  };
  toggleJoinRequest: {
    chatId: string;
    isEnabled: boolean;
    guardBotId?: string;
    shouldClearGuardBot?: boolean;
    shouldApplyToInvites?: boolean;
  } & WithTabId;
  changeProfileTab: {
    profileTab: ProfileTabType | undefined;
    shouldScrollTo?: boolean;
  } & WithTabId;

  openForumPanel: {
    chatId: string;
  } & WithTabId;
  closeForumPanel: WithTabId | undefined;
  openCommunityPanel: {
    communityId: string;
  } & WithTabId;
  closeCommunityPanel: WithTabId | undefined;

  toggleParticipantsHidden: {
    chatId: string;
    isEnabled: boolean;
  };

  checkGiftCode: {
    slug: string;
    message?: {
      chatId: string;
      messageId: number;
    };
  } & WithTabId;
  applyGiftCode: {
    slug: string;
  } & WithTabId;
  closeGiftCodeModal: WithTabId | undefined;

  launchPrepaidGiveaway: {
    chatId: string;
    giveawayId: string;
    paymentPurpose: {
      additionalChannelIds?: string[];
      areWinnersVisible?: boolean;
      countries?: string[];
      prizeDescription?: string;
      untilDate: number;
      currency: string;
      amount: number;
    };
  } & WithTabId;

  launchPrepaidStarsGiveaway: {
    chatId: string;
    giveawayId: string;
    paymentPurpose: {
      additionalChannelIds?: string[];
      areWinnersVisible?: boolean;
      countries?: string[];
      prizeDescription?: string;
      untilDate: number;
      currency: string;
      stars: number;
      users: number;
      amount: number;
    };
  } & WithTabId;

  loadStarStatus: undefined;
  loadCurrencyRates: undefined;
  setWalletCurrency: {
    currency: string;
  };
  loadStarsTransactions: {
    type: StarsTransactionType;
    isTon?: boolean;
  };
  loadStarsSubscriptions: undefined;
  changeStarsSubscription: {
    peerId?: string;
    id: string;
    isCancelled: boolean;
  };
  fulfillStarsSubscription: {
    peerId?: string;
    id: string;
  };
  openStarsBalanceModal: {
    originStarsPayment?: TabState['starsPayment'];
    originGift?: StarGiftInfo;
    originReaction?: {
      chatId: string;
      messageId: number;
      amount: number;
    };
    topup?: {
      balanceNeeded: number;
      purpose?: string;
    };
    shouldIgnoreBalance?: boolean;
    currency?: ApiTypeCurrencyAmount['currency'];
    shouldReturnToWallet?: boolean;
  } & WithTabId;
  closeStarsBalanceModal: WithTabId | undefined;

  openWalletTonConnect: {
    dappClientId: string;
    connectRequest: ApiTonConnectConnectRequest;
    traceId?: string;
  } & WithTabId;
  openWalletTonConnectRequest: {
    sessionId: string;
    messageId: number;
  } & WithTabId;
  loadWalletTonConnectSessions: undefined;
  unlockWalletTonConnectRequest: {
    sessionId: string;
    requestMsgId: number;
    passcode?: string;
    password?: string;
  } & WithTabId;
  respondWalletTonConnect: {
    sessionId: string;
    requestMsgId?: number;
    passcode?: string;
    password?: string;
    isDeclined?: boolean;
  } & WithTabId;
  openWalletTonConnectOauth: WithTabId | undefined;
  connectWalletTonConnectOauth: {
    passcode?: string;
    password?: string;
  } & WithTabId;
  finishWalletTonConnectDisconnects: { sessionIds: string[] };
  disconnectWalletTonConnect: { sessionId: string; passcode?: string; password?: string } & WithTabId;
  disconnectAllWalletTonConnect: { passcode?: string; password?: string } & WithTabId;
  clearWalletTonConnectError: WithTabId | undefined;
  openWidgetWalletCall: {
    callId: string;
    botId: string;
    chatId: string;
    // Without it, the bot's profile widget calls
    messageId?: number;
    call: ApiWidgetWalletCall;
  } & WithTabId;
  respondWidgetWalletCall: {
    passcode?: string;
    password?: string;
  } & WithTabId;
  declineWidgetWalletCall: WithTabId | undefined;
  clearWalletTonConnect: WithTabId | undefined;

  openWalletModal: {
    shouldOpenTonConnect?: boolean;
    initialRecipient?: string;
    // Nanotons
    initialAmount?: bigint;
    initialComment?: string;
    isInitialCommentEncrypted?: boolean;
    shouldCloseAfterSend?: boolean;
    shouldCloseOnBack?: boolean;
    initialTransactionId?: string;
    shouldShowIntro?: boolean;
    shouldReleaseKey?: boolean;
    shouldOpenCollectibles?: boolean;
    shouldOpenReceive?: boolean;
  } & WithTabId | undefined;
  openWalletTransaction: {
    transactionId: string;
  } & WithTabId;
  closeWalletModal: WithTabId | undefined;
  openWalletCardModal: {
    userId: string;
  } & WithTabId;
  closeWalletCardModal: WithTabId | undefined;
  dismissWalletIntro: WithTabId | undefined;
  clearWalletReceiveRequest: WithTabId | undefined;
  loadWalletMnemonic: {
    password?: string;
    passcode?: string;
    // A wallet kept on this device instead of the current one
    savedAddress?: string;
  } & WithTabId | undefined;
  clearWalletMnemonic: WithTabId | undefined;
  enableWalletBackup: {
    // Absent when the phrase kept on the device should be used instead
    words?: string[];
    password?: string;
    passcode?: string;
  } & WithTabId;
  disableWalletBackup: {
    fromAddress: string;
    // Replaces the signing key on the chain
    shouldRotateKey?: boolean;
    password?: string;
  } & WithTabId;
  // Sends the key rotation that `disableWalletBackup` prepared, with the phrase that the user saw
  confirmWalletKeyRotation: {
    password?: string;
  } & WithTabId;
  clearWalletKeyRotation: WithTabId | undefined;
  loadWalletKeyRotationFee: undefined;
  clearWalletBackup: WithTabId | undefined;
  dropWalletVaultSecrets: WithTabId | undefined;
  replaceWallet: {
    fromAddress: string;
    // Words import a wallet, `savedAddress` restores one kept here; without either the server generates one
    words?: string[];
    savedAddress?: string;
    shouldSaveCurrent?: boolean;
    password?: string;
    // Required for `savedAddress`, because its phrase is read from the device
    passcode?: string;
  } & WithTabId;
  clearWalletReplace: WithTabId | undefined;
  keepWalletPhrase: {
    words: string[];
  } & WithTabId;
  loadSavedWallets: undefined;
  loadWalletKeyRotationPending: undefined;
  removeSavedWallet: {
    address: string;
    passcode: string;
  } & WithTabId;
  clearWalletSavedRemoval: WithTabId | undefined;
  loadWalletState: undefined;
  loadExistingWaltBalance: undefined;
  openWalletTransferLink: {
    // A wallet address or a `@username`
    to?: string;
    // A user whose current address the server is asked for
    userId?: string;
    // Nanotons
    amount?: bigint;
    comment?: string;
    isCommentEncrypted?: boolean;
    shouldCloseAfterSend?: boolean;
    shouldCloseOnBack?: boolean;
  } & WithTabId;
  watchWalletActivity: undefined;
  unwatchWalletActivity: undefined;
  loadWalletGaslessInfo: undefined;
  loadWalletTransactions: {
    shouldRefresh?: boolean;
  } | undefined;
  updateWalletCardDraft: {
    stickers: ApiWalletCardSticker[];
    backgroundAddress?: string;
  };
  saveWalletCardDraft: undefined;
  loadWalletCollectibles: {
    shouldRefresh?: boolean;
  } | undefined;
  loadWalletUserAddresses: {
    userIds?: string[];
    addresses?: string[];
    isForced?: boolean;
  };
  loadWalletDomainAddress: {
    domain: string;
  } & WithTabId;
  searchWalletRecipients: {
    query: string;
  } & WithTabId;
  loadWalletTransferFee: {
    toAddress: string;
    comment?: string;
    shouldEncryptComment?: boolean;
    collectibleAddress?: string;
  } & WithTabId;
  clearWalletTransferFee: WithTabId | undefined;
  sendWalletTransfer: {
    fromAddress: string;
    toAddress: string;
    toUserId?: string;
    // Nanotons
    amount: bigint;
    comment?: string;
    shouldEncryptComment?: boolean;
    // The fees are taken out of `amount` instead of on top of it
    shouldSendAll?: boolean;
    collectibleAddress?: string;
    giftDeposit?: ApiWalletGiftDeposit;
    // The user the deposited gift goes to instead of the current user's profile
    giftRecipientId?: string;
    isGasless?: boolean;
    // The wallet shows the sent transfer flying into its history, which takes the place of the notification
    isAnimated?: boolean;
    password?: string;
    passcode?: string;
  } & WithTabId;
  clearWalletTransfer: WithTabId | undefined;
  loadWalletStaking: undefined;
  sendWalletStaking: {
    operation: ApiWalletStakingOperation;
    fromAddress: string;
    // Nanotons. To stake: what goes into the stake, without the gas reserve. To unstake: what the pool pays out.
    amount: bigint;
    // The whole balance or the whole position
    isAll?: boolean;
    // The form told that the pool pays this request to unstake out after the round, in whole or in part
    isPayoutDelayed?: boolean;
    // The wallet shows the stake flying into its history, which takes the place of the notification
    isAnimated?: boolean;
    password?: string;
    passcode?: string;
  } & WithTabId;
  clearWalletStaking: WithTabId | undefined;
  loadWalletGiftDeposit: {
    collectibleAddress: string;
  } & WithTabId;
  clearWalletGiftDeposit: WithTabId | undefined;
  displayWalletGift: {
    collectibleAddress: string;
    shouldDisplay?: boolean;
  } & WithTabId;
  loadWalletCollectibleGift: {
    collectibleAddress: string;
  };
  decryptWalletComment: {
    transactionId: string;
    password?: string;
    passcode?: string;
  } & WithTabId;
  clearWalletCommentDecryption: WithTabId | undefined;

  openOnrampSession: WithTabId | undefined;

  checkChatlistInvite: {
    slug: string;
  } & WithTabId;
  joinChatlistInvite: {
    invite: ApiChatlistInvite;
    peerIds: string[];
  } & WithTabId;
  leaveChatlist: {
    folderId: number;
    peerIds?: string[];
  } & WithTabId;
  closeChatlistModal: WithTabId | undefined;
  loadChatlistInvites: {
    folderId: number;
  };
  createChatlistInvite: {
    folderId: number;
  } & WithTabId;
  editChatlistInvite: {
    folderId: number;
    url: string;
    peerIds: string[];
  } & WithTabId;
  deleteChatlistInvite: {
    folderId: number;
    url: string;
  } & WithTabId;

  requestChatTranslation: {
    chatId: string;
    toLanguageCode?: string;
  } & WithTabId;

  togglePeerTranslations: {
    chatId: string;
    isEnabled: boolean;
  };

  setChatTranslationTone: {
    chatId: string;
    tone: TranslationTone;
  } & WithTabId;

  setMessageTranslationTone: {
    chatId: string;
    messageId: number;
    tone: TranslationTone;
  } & WithTabId;

  // Messages
  setEditingDraft: {
    draft?: EditingDraft;
    chatId: string;
    threadId: ThreadId;
    type: MessageListType;
  };
  loadUnreadMentions: {
    chatId: string;
    threadId?: ThreadId;
    offsetId?: number;
  };
  loadUnreadReactions: {
    chatId: string;
    threadId?: ThreadId;
    offsetId?: number;
  };
  loadUnreadPollVotes: {
    chatId: string;
    threadId?: ThreadId;
    offsetId?: number;
  };
  scheduleForViewsIncrement: {
    chatId: string;
    ids: number[];
  };
  loadMessageViews: {
    chatId: string;
    ids: number[];
    shouldIncrement?: boolean;
  };
  scheduleMessageReadMetricsReport: {
    chatId: string;
    threadId?: ThreadId;
    metrics: ApiMessageReadMetric[];
  } & WithTabId;
  loadFactChecks: {
    chatId: string;
    ids: number[];
  };
  loadOutboxReadDate: {
    chatId: string;
    messageId: number;
  };
  loadQuickReplies: undefined;
  sendQuickReply: {
    chatId: string;
    quickReplyId: number;
  };
  animateUnreadReaction: {
    chatId: string;
    messageIds: number[];
  } & WithTabId;
  focusNextReaction: {
    chatId: string;
    threadId?: ThreadId;
  } & WithTabId;
  focusNextMention: {
    chatId: string;
    threadId?: ThreadId;
  } & WithTabId;
  focusNextPollVote: {
    chatId: string;
    threadId?: ThreadId;
  } & WithTabId;
  readAllReactions: {
    chatId: string;
    threadId?: ThreadId;
  };
  readAllMentions: {
    chatId: string;
    threadId?: ThreadId;
  };
  readAllPollVotes: {
    chatId: string;
    threadId?: ThreadId;
  };
  markMentionsRead: {
    chatId: string;
    messageIds: number[];
  };
  markPollVotesRead: {
    chatId: string;
    messageIds: number[];
  };
  copyMessageLink: {
    chatId: string;
    messageId: number;
    shouldIncludeThread?: boolean;
    shouldIncludeGrouped?: boolean;
  } & WithTabId;

  loadPaidReactionPrivacy: undefined;

  sendPollVote: {
    chatId: string;
    messageId: number;
    options: string[];
  };
  appendPollAnswer: {
    chatId: string;
    messageId: number;
    text: string;
  };
  toggleTodoCompleted: {
    chatId: string;
    messageId: number;
    completedIds: number[];
    incompletedIds: number[];
  };
  toggleRichMessageListItem: {
    chatId: string;
    messageId: number;
    isScheduled?: boolean;
    item: ApiPageListItem | ApiPageListOrderedItem;
    isChecked: boolean;
  };
  appendTodoList: {
    chatId: string;
    items: ApiTodoItem[];
    messageId: number;
  } & WithTabId;
  cancelPollVote: {
    chatId: string;
    messageId: number;
  };
  closePoll: {
    chatId: string;
    messageId: number;
  };

  loadExtendedMedia: {
    chatId: string;
    ids: number[];
  };

  requestMessageTranslation: {
    chatId: string;
    id: number;
    toLanguageCode?: string;
    tone?: TranslationTone;
  } & WithTabId;

  showOriginalMessage: {
    chatId: string;
    id: number;
  } & WithTabId;

  markMessagesTranslationPending: {
    chatId: string;
    messageIds: number[];
    requestId?: string;
    toLanguageCode?: string;
    tone?: TranslationTone;
  };
  translateMessages: {
    chatId: string;
    messageIds: number[];
    toLanguageCode?: string;
    tone?: TranslationTone;
  };
  summarizeMessage: {
    chatId: string;
    id: number;
    toLanguageCode?: string;
    onError?: NoneToVoidFunction;
  };

  // Reactions
  loadTopReactions: undefined;
  loadRecentReactions: undefined;
  loadAvailableReactions: undefined;
  loadDefaultTagReactions: undefined;
  clearRecentReactions: undefined;
  loadSavedReactionTags: undefined;
  editSavedReactionTag: {
    reaction: ApiReaction;
    title?: string;
  };

  loadMessageReactions: {
    chatId: string;
    ids: number[];
  };

  toggleReaction: {
    chatId: string;
    messageId: number;
    reaction: ApiReaction;
    shouldAddToRecent?: boolean;
  } & WithTabId;

  sendPaidReaction: {
    chatId: string;
    messageId: number;
    forcedAmount?: number;
    isPrivate?: boolean;
  } & WithTabId;
  addLocalPaidReaction: {
    chatId: string;
    messageId: number;
    count: number;
    peerId?: string;
    isPrivate?: boolean;
    shouldIgnoreDefaultPrivacy?: boolean;
  } & WithTabId;
  resetLocalPaidReactions: {
    chatId: string;
    messageId: number;
  };

  setDefaultReaction: {
    reaction: ApiReaction;
  };
  sendDefaultReaction: {
    chatId: string;
    messageId: number;
  } & WithTabId;

  setChatEnabledReactions: {
    chatId: string;
    enabledReactions?: ApiChatReactions;
    reactionsLimit?: number;
  };

  startActiveReaction: {
    containerId: string;
    reaction: ApiReactionWithPaid;
  } & WithTabId;
  stopActiveReaction: {
    containerId: string;
    reaction?: ApiReactionWithPaid;
  } & WithTabId;

  openEffectPicker: {
    chatId: string;
    position: IAnchorPosition;
  } & WithTabId;
  openMessageReactionPicker: {
    chatId: string;
    messageId: number;
    position: IAnchorPosition;
  } & WithTabId;
  openStoryReactionPicker: {
    peerId: string;
    storyId: number;
    position: IAnchorPosition;
    sendAsMessage?: boolean;
  } & WithTabId;
  closeReactionPicker: WithTabId | undefined;

  // Stories
  loadAllStories: undefined;
  loadAllHiddenStories: undefined;
  loadPeerStories: {
    peerId: string;
  };
  loadPeerProfileStories: {
    peerId: string;
    offsetId?: number;
  } & WithTabId;
  loadStoriesArchive: {
    peerId: string;
    offsetId?: number;
  } & WithTabId;
  loadPeerSkippedStories: {
    peerId: string;
  } & WithTabId;
  loadPeerStoriesByIds: {
    peerId: string;
    storyIds: number[];
  };
  viewStory: {
    peerId: string;
    storyId: number;
  } & WithTabId;
  deleteStory: {
    peerId: string;
    storyId: number;
  } & WithTabId;
  toggleStoryInProfile: {
    peerId: string;
    storyId: number;
    isInProfile?: boolean;
  };
  toggleStoryPinnedToTop: {
    peerId: string;
    storyId: number;
  };
  toggleStoryRibbon: {
    isShown: boolean;
    isArchived?: boolean;
  } & WithTabId;
  openStoryViewer: {
    peerId: string;
    storyId?: number;
    isSinglePeer?: boolean;
    isSingleStory?: boolean;
    isPrivate?: boolean;
    isArchive?: boolean;
    origin?: StoryViewerOrigin;
  } & WithTabId;
  openStoryViewerByUsername: {
    username: string;
    storyId: number;
    origin?: StoryViewerOrigin;
  } & WithTabId;
  openUniqueGiftBySlug: {
    slug: string;
  } & WithTabId;
  openGiftAuctionBySlug: {
    slug: string;
  } & WithTabId;
  openPreviousStory: WithTabId | undefined;
  openNextStory: WithTabId | undefined;
  removeStoryFromViewer: {
    peerId: string;
    storyId: number;
  } & WithTabId;
  setStoryViewerMuted: {
    isMuted: boolean;
  } & WithTabId;
  closeStoryViewer: WithTabId | undefined;
  loadStoryViews: {
    peerId: string;
    storyId: number;
  };
  loadStoryViewList: ({
    peerId: string;
    storyId: number;
    offset?: string;
    query?: string;
    limit?: number;
    areJustContacts?: true;
    areReactionsFirst?: true;
  }) & WithTabId;
  clearStoryViews: {
    isLoading?: boolean;
  } & WithTabId;
  updateStoryView: {
    userId: string;
    isUserBlocked?: boolean;
    areStoriesBlocked?: boolean;
  } & WithTabId;
  openStoryViewModal: {
    storyId: number;
  } & WithTabId;
  closeStoryViewModal: WithTabId | undefined;
  copyStoryLink: {
    peerId: string;
    storyId: number;
  } & WithTabId;
  reportStory: {
    peerId: string;
    option?: string;
    storyId: number;
    description?: string;
  } & WithTabId;
  openStoryPrivacyEditor: WithTabId | undefined;
  closeStoryPrivacyEditor: WithTabId | undefined;
  editStoryPrivacy: {
    peerId: string;
    storyId: number;
    privacy: ApiPrivacySettings;
  };
  toggleStoriesHidden: {
    peerId: string;
    isHidden: boolean;
  };
  loadStoriesMaxIds: {
    peerIds: string[];
  };
  sendStoryReaction: {
    peerId: string;
    storyId: number;
    containerId: string;
    reaction?: ApiReaction;
    shouldAddToRecent?: boolean;
  } & WithTabId;
  openStealthModal: ({
    targetPeerId: string;
  } | Record<string, never>) & WithTabId;
  closeStealthModal: WithTabId | undefined;
  activateStealthMode: {
    isForPast?: boolean;
    isForFuture?: boolean;
  } | undefined;
  loadStoryAlbums: {
    peerId: string;
  };
  selectStoryAlbum: {
    peerId: string;
    albumId?: number;
  } & WithTabId;
  loadAlbumStories: {
    peerId: string;
    albumId: number;
    offsetId?: number;
  };
  resetSelectedStoryAlbum: WithTabId | undefined;
  checkCanPostStory: {
    peerId: string;
    force?: true;
  } & WithTabId;
  openStoryPublisher: {
    peerId: string;
    source?: StoryPublisherSource;
    edit?: StoryPublisherEdit;
    draft?: StoryPublisherDraft;
    repost?: StoryPublisherRepost;
    caption?: ApiFormattedText;
    widget?: StoryWidget;
    music?: ApiAudio;
    loadingId?: string;
  } & WithTabId;
  openMessageStoryPublisher: {
    chatId: string;
    messageId: number;
  } & WithTabId;
  shareStoryFromWebApp: {
    mediaUrl: string;
    text?: string;
    widgetLink?: { url: string; name?: string };
  } & WithTabId;
  repostStory: {
    settings: StoryPublishSettings;
  } & WithTabId;
  openStoryDrafts: WithTabId | undefined;
  closeStoryDrafts: WithTabId | undefined;
  openStoryDraft: {
    id: string;
  } & WithTabId;
  openStoryEditor: {
    peerId: string;
    storyId: number;
  } & WithTabId;
  editStory: {
    result: MediaEditorStoryResult;
  } & WithTabId;
  setStoryPublisherStep: {
    step: StoryPublisherStep;
  } & WithTabId;
  setStoryPublisherMusic: {
    music?: ApiAudio;
  } & WithTabId;
  setStoryPublisherSource: {
    source: StoryPublisherSource;
    loadingId: string;
  } & WithTabId;
  closeStoryPublisher: {
    shouldKeepSource?: true;
  } & WithTabId | undefined;
  postStory: {
    result: MediaEditorStoryResult;
    settings: StoryPublishSettings;
  } & WithTabId;
  retryStoryUpload: {
    id: string;
  } & WithTabId;
  removeStoryUpload: {
    id: string;
  } & WithTabId;
  loadStoriesBlocklist: undefined;
  loadChatsToPostStories: undefined;
  createStoryAlbum: {
    peerId: string;
    title: string;
    onSuccess?: (albumId: number) => void;
    onError?: NoneToVoidFunction;
  };
  saveStoriesBlocklist: {
    userIds: string[];
  };

  openBoostModal: Omit<
    NonNullable<TabState['boostModal']>, 'boostStatus' | 'myBoosts' | 'requestId' | 'isApplyingBoost'
  > & WithTabId;
  closeBoostModal: WithTabId | undefined;
  openBoostStatistics: {
    chatId: string;
  } & WithTabId;
  closeBoostStatistics: WithTabId | undefined;
  loadMoreBoosters: { isGifts?: boolean } & WithTabId | undefined;
  applyBoost: {
    slots: number[];
    chatId: string;
    onSuccess?: NoneToVoidFunction;
  } & WithTabId;

  openMonetizationStatistics: {
    chatId: string;
  } & WithTabId;
  closeMonetizationStatistics: WithTabId | undefined;

  // Media Viewer & Audio Player
  openMediaViewer: {
    chatId?: string;
    threadId?: ThreadId;
    messageId?: number;
    standaloneMedia?: MediaViewerMedia[];
    pageMedia?: MediaViewerPageMedia;
    mediaIndex?: number;
    isAvatarView?: boolean;
    isSponsoredMessage?: boolean;
    // Media opened from a News post, which the ghost animation starts from
    isNewsFeedPost?: boolean;
    origin: MediaViewerOrigin;
    withDynamicLoading?: boolean;
    timestamp?: number;
  } & WithTabId;
  closeMediaViewer: ({
    shouldLandInMediaEditor?: boolean;
  } & WithTabId) | undefined;
  updateLastPlaybackTimestamp: {
    chatId: string;
    messageId: number;
    timestamp?: number;
  };
  setMediaViewerVolume: {
    volume: number;
  } & WithTabId;
  setMediaViewerPlaybackRate: {
    playbackRate: number;
  } & WithTabId;
  setMediaViewerMuted: {
    isMuted: boolean;
  } & WithTabId;
  setMediaViewerHidden: {
    isHidden: boolean;
  } & WithTabId;
  openMediaFromTimestamp: {
    chatId: string;
    messageId: number;
    threadId?: ThreadId;
    timestamp: number;
  } & WithTabId;
  openAudioPlayer: {
    item?: PlaybackItemRef;
    source?: PlaybackSource;
    volume?: number;
    playbackRate?: number;
    isMuted?: boolean;
    timestamp?: number;
  } & WithTabId;
  closeAudioPlayer: WithTabId | undefined;
  handleAudioPlaybackEnded: {
    withAutoAdvance?: boolean;
  } & WithTabId;
  setAudioPlayerVolume: {
    volume: number;
  } & WithTabId;
  setAudioPlayerPlaybackRate: {
    playbackRate: number;
    isPlaybackRateActive?: boolean;
  } & WithTabId;
  setAudioPlayerMuted: {
    isMuted: boolean;
  } & WithTabId;
  setAudioPlaybackSource: {
    source: PlaybackSource;
  } & WithTabId;
  setRoundVideoMode: {
    mode?: RoundVideoMode;
  } & WithTabId;
  playNextTrack: {
    isAuto?: boolean;
  } & WithTabId;
  playPreviousTrack: WithTabId | undefined;
  setAudioPlayerRepeatMode: {
    repeatMode: RepeatMode;
  } & WithTabId;
  setAudioPlayerOrderMode: {
    orderMode: OrderMode;
  } & WithTabId;
  openAudioPlaylistModal: WithTabId | undefined;
  closeAudioPlaylistModal: WithTabId | undefined;
  loadShufflePlaylist: WithTabId | undefined;
  loadSavedMusicIds: undefined;
  toggleMusicInProfile: { audio: ApiAudio } & WithTabId;
  reportMusicListen: { audio: ApiAudio; listenedDuration: number; isPageUnload?: boolean };
  reorderSavedMusic: { audioId: string; afterAudioId?: string } & WithTabId;

  // Downloads
  downloadSelectedMessages: WithTabId | undefined;
  downloadMedia: {
    media: DownloadableMedia;
    originMessage?: ApiMessage;
  } & WithTabId;
  cancelMediaDownload: {
    media: DownloadableMedia;
  } & WithTabId;
  cancelMediaHashDownloads: {
    mediaHashes: string[];
  } & WithTabId;

  // Users
  loadNearestCountry: undefined;
  loadContactList: undefined;

  loadCurrentUser: undefined;
  updateProfile: {
    photo?: ApiAvatarUpload;
    firstName?: string;
    lastName?: string;
    bio?: string;
    username?: string;
    personalChannelId?: string | false;
  } & WithTabId;
  loadPersonalChannels: undefined;
  updateBirthday: {
    birthday?: ApiBirthday;
  };
  suggestBirthday: {
    userId: string;
    birthday: ApiBirthday;
  };
  openBirthdaySetupModal: {
    currentBirthday?: ApiBirthday;
    suggestForUserId?: string;
    isFromSuggestion?: boolean;
  } & WithTabId;
  closeBirthdaySetupModal: WithTabId | undefined;
  setBotInfo: {
    bot?: ApiUser | undefined;
    langCode?: string;
    name?: string | undefined;
    about?: string | undefined;
    description?: string | undefined;
  } & WithTabId;
  startBotFatherConversation: {
    param: string;
  } & WithTabId;
  loadBotFreezeAppeal: undefined;
  checkUsername: {
    username: string;
  } & WithTabId;

  deleteContact: { userId: string };
  loadUser: { userId: string };
  loadCommonChats: {
    userId: string;
  };
  settlePendingPlaylistStep: {
    shouldContinue?: boolean;
  } & WithTabId;
  loadSavedMusic: {
    userId: string;
  } & WithTabId;
  reportSpam: { chatId: string } & WithTabId;
  reportNotSpam: { chatId: string } & WithTabId;
  loadFullUser: { userId: string; withPhotos?: boolean };
  setBotProfileWidgetStorage: {
    accountId: string;
    botId: string;
    values: Record<string, string>;
  };
  setBotProfileWidgetPublicData: {
    botId: string;
    publicData: string;
    publicDataHash: string;
  };
  openAddContactDialog: { userId?: string } & WithTabId;
  openNewContactDialog: WithTabId | undefined;
  closeNewContactDialog: WithTabId | undefined;
  importContact: {
    phoneNumber: string;
    firstName: string;
    lastName?: string;
  } & WithTabId;
  updateContact: {
    userId: string;
    firstName: string;
    lastName?: string;
    shouldSharePhoneNumber?: boolean;
    note?: ApiFormattedText;
  } & WithTabId;
  updateContactNote: {
    userId: string;
    note: ApiFormattedText;
  } & WithTabId;
  toggleNoPaidMessagesException: {
    userId: string;
    shouldRefundCharged: boolean;
  };
  openChatRefundModal: {
    userId: string;
  } & WithTabId;
  closeChatRefundModal: WithTabId | undefined;
  openDisableSharingAboutModal: {
    userId: string;
  } & WithTabId;
  closeDisableSharingAboutModal: WithTabId | undefined;
  openProfileRatingModal: {
    userId: string;
    level: number;
  } & WithTabId;
  closeProfileRatingModal: WithTabId | undefined;
  openRankModal: {
    chatId: string;
    userId: string;
    isAdmin?: boolean;
    isOwner?: boolean;
    rank?: string;
  } & WithTabId;
  closeRankModal: WithTabId | undefined;
  openEditRankModal: {
    chatId: string;
    userId: string;
    isAdmin?: boolean;
    isOwner?: boolean;
    rank?: string;
  } & WithTabId;
  closeEditRankModal: WithTabId | undefined;
  loadMoreProfilePhotos: {
    peerId: string;
    isPreload?: boolean;
    shouldInvalidateCache?: boolean;
  };
  deleteProfilePhoto: {
    photo: ApiPhoto;
  };
  updateProfilePhoto: {
    photo: ApiPhoto;
    isFallback?: boolean;
  };
  // Composer
  setShouldPreventComposerAnimation: {
    shouldPreventComposerAnimation: boolean;
  } & WithTabId;
  setIsRichInputExpanded: {
    isRichInputExpanded?: boolean;
  } & WithTabId;
  requestRichInputMedia: NonNullable<TabState['requestedRichInputMedia']> & WithTabId;
  resetRichInputMediaRequest: WithTabId | undefined;
  changeRichMediaUploadBlocking: {
    delta: 1 | -1;
  } & WithTabId;

  // Replies
  openReplyMenu: {
    fromChatId: string;
    messageId?: number;
    quoteText?: ApiFormattedText;
    quoteRich?: ApiRichText[];
    quoteOffset?: number;
  } & WithTabId;

  // Forwards
  openForwardMenu: {
    fromChatId: string;
    messageIds?: number[];
    storyId?: number;
    audioItem?: PlaybackItemRef;
    groupedId?: string;
    withMyScore?: boolean;
  } & WithTabId;
  openForwardMenuForSelectedMessages: WithTabId | undefined;
  setForwardChatOrTopic: {
    chatId: string;
    topicId?: number;
  } & WithTabId;
  openChatOrTopicWithReplyInDraft: {
    chatId: string;
    topicId?: number;
  } & WithTabId;
  forwardMessages: {
    isSilent?: boolean;
    scheduledAt?: number;
    scheduleRepeatPeriod?: number;
  } & WithTabId;
  setForwardNoAuthors: {
    noAuthors: boolean;
  } & WithTabId;
  setForwardNoCaptions: {
    noCaptions: boolean;
  } & WithTabId;
  exitForwardMode: WithTabId | undefined;
  changeRecipient: WithTabId | undefined;
  forwardToMultipleChats: {
    targets: ForwardTarget[];
    comment?: string;
  } & WithTabId;
  forwardToSavedMessages: {
    scheduledAt?: number;
  } & WithTabId;
  forwardStory: {
    toChatId: string;
  } & WithTabId;
  forwardAudio: { toChatId: string; toThreadId?: ThreadId; confirmedStars?: number } & WithTabId;
  sendAudioToSavedMessages: { audio: ApiAudio } & WithTabId;

  // GIFs
  loadSavedGifs: undefined;

  // Stickers
  loadStickers: {
    stickerSetInfo: ApiStickerSetInfo;
  };
  loadAnimatedEmojis: undefined;
  loadGreetingStickers: undefined;
  loadGenericEmojiEffects: undefined;
  loadBirthdayNumbersStickers: undefined;
  loadRestrictedEmojiStickers: undefined;

  loadAvailableEffects: undefined;

  addRecentSticker: {
    sticker: ApiSticker;
  };

  removeRecentSticker: {
    sticker: ApiSticker;
  };

  clearRecentStickers: undefined;

  loadStickerSets: undefined;
  loadAddedStickers: undefined;
  loadRecentStickers: undefined;
  loadFavoriteStickers: undefined;
  loadFeaturedStickers: undefined;
  hideTrendingStickers: undefined;
  loadDiceStickers: undefined;

  reorderStickerSets: {
    isCustomEmoji?: boolean;
    order: string[];
  };

  addNewStickerSet: {
    stickerSet: ApiStickerSet;
  };

  openStickerSet: {
    stickerSetInfo: ApiStickerSetInfo;
    shouldIgnoreCache?: boolean;
  } & WithTabId;
  closeStickerSetModal: WithTabId | undefined;

  loadStickersForEmoji: {
    emoji: string;
  };
  clearStickersForEmoji: undefined;

  loadCustomEmojiForEmoji: {
    emoji: string;
  };
  clearCustomEmojiForEmoji: undefined;

  addRecentEmoji: {
    emoji: string;
  };

  loadCustomEmojis: {
    ids: string[];
    ignoreCache?: boolean;
  };
  updateLastRenderedCustomEmojis: {
    ids: string[];
  };
  openCustomEmojiSets: {
    setIds: string[];
  } & WithTabId;
  closeCustomEmojiSets: WithTabId | undefined;
  addRecentCustomEmoji: {
    documentId: string;
  };
  clearRecentCustomEmoji: undefined;
  loadFeaturedEmojiStickers: undefined;
  loadDefaultStatusIcons: undefined;
  loadUserCollectibleStatuses: undefined;
  loadRecentEmojiStatuses: undefined;

  // Bots
  sendBotCommand: {
    command: string;
    chatId: string;
    threadId: ThreadId;
    botId?: string;
  } & WithTabId;
  loadTopPeers: {
    category: ApiTopPeerCategory;
    force?: boolean;
  };
  removeTopPeer: {
    category: ApiTopPeerCategory;
    peerId: string;
  };
  bumpTopPeerRating: {
    category: ApiTopPeerCategory;
    peerId: string;
    date?: number;
  };
  queryInlineBot: {
    chatId: string;
    username: string;
    query: string;
    offset?: string;
  } & WithTabId;
  sendInlineBotResult: {
    id: string;
    queryId: string;
    botId?: string;
    chatId: string;
    threadId: ThreadId;
    isSilent?: boolean;
    scheduledAt?: number;
    confirmedStars?: number;
    webAppKey?: string;
  } & WithTabId;
  sendInlineBotApiResult: {
    chat: ApiChat;
    id: string;
    queryId: string;
    botId?: string;
    replyInfo?: ApiInputMessageReplyInfo;
    sendAs?: ApiPeer;
    isSilent?: boolean;
    scheduledAt?: number;
    allowPaidStars?: number;
    webAppKey?: string;
  } & WithTabId;
  resetInlineBot: {
    username: string;
    force?: boolean;
  } & WithTabId;
  resetAllInlineBots: WithTabId | undefined;
  startBot: {
    botId: string;
    chatId?: string;
    param?: string;
  } & WithTabId;
  restartBot: {
    chatId: string;
  } & WithTabId;
  sharePhoneWithBot: {
    botId: string;
  };

  clickBotInlineButton: {
    chatId?: string;
    messageId?: number;
    threadId?: ThreadId;
    button: ApiKeyboardButton;
  } & WithTabId;
  clickSuggestedMessageButton: {
    chatId: string;
    messageId: number;
    button: KeyboardButtonSuggestedMessage;
  } & WithTabId;

  switchBotInline: {
    messageId?: number;
    botId?: string;
    query: string;
    isSamePeer?: boolean;
    filter?: ApiChatType[];
  } & WithTabId;

  openGame: {
    url: string;
    chatId: string;
    messageId: number;
  } & WithTabId;
  closeGame: WithTabId | undefined;

  requestWebView: {
    url?: string;
    botId: string;
    peerId: string;
    threadId: ThreadId;
    theme?: ApiThemeParameters;
    isSilent?: boolean;
    buttonText: string;
    isFromBotMenu?: boolean;
    startParam?: string;
    isFullscreen?: boolean;
  } & WithTabId;
  updateWebApp: {
    key: string;
    update: Partial<WebApp>;
  } & WithTabId;
  requestMainWebView: {
    botId: string;
    peerId: string;
    theme?: ApiThemeParameters;
    startParam?: string;
    mode?: string;
    shouldMarkBotTrusted?: boolean;
  } & WithTabId;
  prolongWebView: {
    key: string;
    botId: string;
    peerId: string;
    queryId: string;
    isSilent?: boolean;
    replyInfo?: ApiInputMessageReplyInfo;
    threadId?: ThreadId;
  } & WithTabId;
  requestSimpleWebView: {
    url?: string;
    botId: string;
    buttonText: string;
    theme?: ApiThemeParameters;
    startParam?: string;
    isFromSwitchWebView?: boolean;
    isFromSideMenu?: boolean;
  } & WithTabId;
  requestAppWebView: {
    botId: string;
    appName: string;
    theme?: ApiThemeParameters;
    startApp?: string;
    mode?: string;
    isWriteAllowed?: boolean;
    isFromConfirm?: boolean;
    shouldSkipBotTrustRequest?: boolean;
  } & WithTabId;
  openBrowserTab: {
    tab?: BrowserTab;
  } & WithTabId;
  openChatInviteWebView: {
    botId: string;
    url: string;
    queryId?: string;
    peerId?: string;
    isFullscreen?: boolean;
    isSameOrigin?: true;
    isBroadcast?: boolean;
  } & WithTabId;
  loadPreviewMedias: {
    botId: string;
  };

  cancelBotTrustRequest: WithTabId | undefined;
  markBotTrusted: {
    botId: string;
    isWriteAllowed?: boolean;
  } & WithTabId;

  cancelAttachBotInstall: WithTabId | undefined;
  confirmAttachBotInstall: {
    isWriteAllowed: boolean;
  } & WithTabId;

  processAttachBotParameters: {
    username: string;
    filter?: ApiChatType[];
    startParam?: string;
  } & WithTabId;
  requestAttachBotInChat: {
    bot: ApiAttachBot;
    filter: ApiChatType[];
    startParam?: string;
  } & WithTabId;
  cancelAttachBotInChat: WithTabId | undefined;

  requestBotStartGroup: {
    bot: ApiUser;
    startParam?: string;
  } & WithTabId;
  cancelBotStartGroup: WithTabId | undefined;

  sendWebViewData: {
    bot: ApiUser;
    data: string;
    buttonText: string;
  };

  loadAttachBots: undefined;

  toggleAttachBot: {
    botId: string;
    isWriteAllowed?: boolean;
    isEnabled: boolean;
  };

  callAttachBot: ({
    chatId: string;
    threadId?: ThreadId;
    url?: string;
  } | {
    isFromSideMenu: true;
  }) & {
    startParam?: string;
    bot?: ApiAttachBot;
    isFromConfirm?: boolean;
  } & WithTabId;

  requestBotUrlAuth: {
    chatId: string;
    messageId: number;
    buttonId: number;
    url: string;
  } & WithTabId;

  acceptBotUrlAuth: {
    isWriteAllowed?: boolean;
    wasPhoneShared?: boolean;
    matchCode?: string;
  } & WithTabId;

  requestLinkUrlAuth: {
    url: string;
  } & WithTabId;

  acceptLinkUrlAuth: {
    isWriteAllowed?: boolean;
    wasPhoneShared?: boolean;
    matchCode?: string;
  } & WithTabId;

  checkUrlAuthMatchCode: {
    matchCode: string;
  } & WithTabId;

  declineUrlAuth: WithTabId | undefined;

  // Settings
  loadAuthorizations: undefined;
  loadSimBindState: undefined;
  terminateAuthorization: {
    hash: string;
  };
  terminateAllAuthorizations: undefined;

  loadWebAuthorizations: undefined;
  terminateWebAuthorization: {
    hash: string;
  };
  terminateAllWebAuthorizations: undefined;
  toggleUsername: {
    username: string;
    isActive: boolean;
  };
  sortUsernames: {
    usernames: string[];
  };
  toggleChatUsername: {
    chatId: string;
    username: string;
    isActive: boolean;
  };
  sortChatUsernames: {
    chatId: string;
    usernames: string[];
  };
  openMoreAppsTab: WithTabId | undefined;
  closeMoreAppsTab: WithTabId | undefined;
  closeBrowserTab: {
    key: string;
    skipClosingConfirmation?: boolean;
  } & WithTabId;
  sendWebAppEvent: {
    webAppKey: string;
    event: WebAppOutboundEvent;
  } & WithTabId;
  closeBrowserModal: ({
    shouldSkipConfirmation?: boolean;
  } & WithTabId) | undefined;
  changeBrowserModalState: {
    state: BrowserModalStateType;
  } & WithTabId;
  updateBrowserCachedPosition: {
    position: Point;
  };
  updateBrowserCachedSize: {
    size: Size;
  };
  // Misc
  refreshLangPackFromCache: {
    langCode: string;
  };
  openRequestPeerModal: {
    botId: string;
    chatId: string;
    messageId: number;
    buttonId: number;
    maxQuantity: number;
    peerType: ApiRequestPeerType;
  } & WithTabId;
  closeRequestPeerModal: WithTabId | undefined;
  openBotCreationModal: {
    managerUsername: string;
    suggestedName?: string;
    suggestedUsername?: string;
  } & WithTabId;
  closeBotCreationModal: WithTabId | undefined;
  createBot: {
    name: string;
    username: string;
  } & WithTabId;
  openBotInviteModal: ({ botId: string } | { username: string }) & WithTabId;
  closeBotInviteModal: WithTabId | undefined;
  inviteUsersToBot: {
    userIds: string[];
  } & WithTabId;
  sendBotRequestedPeer: {
    chatId: string;
    messageId: number;
    buttonId: number;
    requestedPeerIds: string[];
  } & WithTabId;
  openPollModal: {
    chatId: string;
    threadId?: ThreadId;
    messageListType: MessageListType;
    isQuiz?: boolean;
  } & WithTabId;
  closePollModal: WithTabId | undefined;
  openMusicPicker: {
    chatId: string;
    threadId?: ThreadId;
    messageListType: MessageListType;
    shouldInsertToRichInput?: boolean;
    isForStory?: true;
  } & WithTabId;
  closeMusicPicker: WithTabId | undefined;
  loadMusicPickerShared: WithTabId | undefined;
  loadMusicPickerGlobal: {
    query: string;
  } & WithTabId;
  openTodoListModal: {
    chatId: string;
    messageId?: number;
    forNewTask?: boolean;
    initialCheckList?: ParsedCheckList;
  } & WithTabId;
  closeTodoListModal: WithTabId | undefined;
  requestConfetti: (ConfettiParams & WithTabId) | WithTabId;
  requestWave: {
    startX: number;
    startY: number;
  } & WithTabId;
  requestNewYear: {
    year: number;
  } & WithTabId;
  closeNewYear: WithTabId | undefined;

  updateAttachmentSettings: {
    defaultAttachmentCompression?: AttachmentCompression;
    shouldCompress?: boolean;
    shouldSendGrouped?: boolean;
    isInvertedMedia?: true;
    webPageMediaSize?: WebPageMediaSize;
    shouldSendInHighQuality?: boolean;
  };
  updateMediaEditorSettings: MediaEditorSettings;
  updateShouldSaveAttachmentsCompression: { shouldSave: boolean } & WithTabId;
  applyDefaultAttachmentsCompression: undefined;

  saveEffectInDraft: {
    chatId: string;
    threadId: ThreadId;
    effectId?: string;
  };

  setReactionEffect: {
    chatId: string;
    threadId: ThreadId;
    reaction?: ApiReaction;
  } & WithTabId;

  requestEffectInComposer: WithTabId;
  hideEffectInComposer: WithTabId;
  setPaidMessageAutoApprove: undefined;

  updateArchiveSettings: {
    isMinimized?: boolean;
    isHidden?: boolean;
  };

  openUrl: {
    url: string;
    shouldSkipModal?: boolean;
    ignoreDeepLinks?: boolean;
    tryInstant?: boolean;
    previewId?: string;
    linkContext?: LinkContext;
  } & WithTabId;
  openMapModal: {
    geoPoint: ApiGeoPoint;
    zoom?: number;
  } & WithTabId;
  closeMapModal: WithTabId | undefined;
  toggleSafeLinkModal: {
    url?: string;
    isWidget?: boolean;
  } & WithTabId;
  closeUrlAuthModal: WithTabId | undefined;
  showNotification: Omit<ApiNotification, 'localId'> & { localId?: string } & WithTabId;
  showAllowedMessageTypesNotification: {
    chatId: string;
    messageListType?: MessageListType;
  } & WithTabId;
  dismissNotification: { localId: string } & WithTabId;

  updatePageTitle: WithTabId | undefined;
  closeInviteViaLinkModal: WithTabId | undefined;

  openOneTimeMediaModal: TabState['oneTimeMediaModal'] & WithTabId;
  closeOneTimeMediaModal: WithTabId | undefined;

  requestCollectibleInfo: {
    peerId: string;
    type: 'phone' | 'username';
    collectible: string;
  } & WithTabId;
  closeCollectibleInfoModal: WithTabId | undefined;

  openQrCodeModal: {
    peerId: string;
  } & WithTabId;
  closeQrCodeModal: WithTabId | undefined;
  loadQrCodeUniqueGifts: WithTabId | undefined;

  // Calls
  joinGroupCall: {
    chatId?: string;
    id?: string;
    accessHash?: string;
    inviteHash?: string;
  } & WithTabId;
  toggleGroupCallMute: {
    participantId: string;
    value: boolean;
  } | undefined;
  toggleGroupCallPresentation: {
    value?: boolean;
  } | undefined;
  leaveGroupCall: ({
    isFromLibrary?: boolean;
    shouldDiscard?: boolean;
    shouldRemove?: boolean;
    rejoin?: ActionPayloads['joinGroupCall'];
    isPageUnload?: boolean;
  } & WithTabId) | undefined;

  toggleGroupCallVideo: undefined;
  requestToSpeak: {
    value: boolean;
  } | undefined;
  setGroupCallParticipantVolume: {
    participantId: string;
    volume: number;
  };
  toggleGroupCallPanel: ({ force?: boolean } & WithTabId) | undefined;

  createGroupCall: {
    chatId: string;
  } & WithTabId;
  joinVoiceChatByLink: {
    username: string;
    inviteHash?: string;
  } & WithTabId;
  closeJoinGroupCallModal: WithTabId | undefined;
  createGroupCallInviteLink: WithTabId | undefined;

  loadMoreGroupCallParticipants: undefined;
  connectToActiveGroupCall: WithTabId | undefined;

  requestCall: {
    userId: string;
    isVideo?: boolean;
  } & WithTabId;
  sendSignalingData: P2pMessage;
  hangUp: ({
    isPageUnload?: boolean;
    reason?: ApiPhoneCallDiscardReason;
    callId?: string;
  } & WithTabId) | undefined;
  checkPhoneCallTimeout: undefined;
  takeOverPhoneCall: ({
    hasLostMasterRole?: boolean;
  } & WithTabId) | undefined;
  discardOrphanedPhoneCall: ({
    isApiReady?: boolean;
  } & WithTabId) | undefined;
  releasePhoneCall: undefined;
  acceptCall: undefined;
  setCallRating: {
    rating: number;
    comment: string;
  } & WithTabId;
  closeCallRatingModal: WithTabId | undefined;
  playGroupCallSound: {
    sound: CallSound;
  };
  connectToActivePhoneCall: undefined;

  // Passcode
  setPasscode: { passcode: string } & WithTabId;
  clearPasscode: {
    // The wallet phrases of the account go with the passcode instead of blocking its removal
    shouldDropWalletKeys?: boolean;
  } | undefined;
  lockScreen: undefined;
  unlockScreen: { passcode: string };
  unlockScreenWithPasskey: { isConditional?: boolean } | undefined;
  setPasscodeKeepBackground: { shouldKeep: boolean };
  setPasscodeAutolockDuration: { duration?: number };
  setupUnlockPasskey: { passcode: string } & WithTabId;
  removeUnlockPasskey: { passcode: string } & WithTabId;
  signOutAllAccounts: undefined;
  onPasscodeStateChangedRemotely: { dek?: ArrayBuffer; generation?: string };
  onPasscodeSessionsChanged: { generation: string };
  softSignIn: undefined;
  resetInvalidUnlockAttempts: { timeoutUntil: number };
  setPasscodeError: { errorKey: RegularLangFnParameters };
  clearPasscodeError: undefined;
  // Settings
  updateShouldDebugExportedSenders: undefined;
  updateShouldEnableDebugLog: undefined;
  loadConfig: undefined;
  loadAppConfig: {
    hash: number;
  } | undefined;
  loadPromoData: undefined;
  dismissSuggestion: {
    suggestion: string;
  } & WithTabId;
  loadPeerColors: undefined;
  loadTimezones: undefined;
  loadShareThemeBackdrops: undefined;
  loadAiComposeTones: undefined;
  openLeftColumnContent: {
    contentKey?: LeftColumnContent;
  } & WithTabId;
  openSettingsScreen: {
    screen?: SettingsScreens;
    highlight?: SettingsHighlight;
  } & WithTabId;
  loadNestedSettingsData: undefined;
  openSettingsLink: {
    path: string;
  } & WithTabId;
  clearSettingsHighlight: WithTabId | undefined;
  addRecentlyFoundSettingId: {
    id: string;
  };
  removeRecentlyFoundSettingId: {
    id: string;
  };
  requestNextFoldersAction: {
    foldersAction?: ReducerAction<FoldersActions>;
  } & WithTabId;
  sortChatFolders: { folderIds: number[] };
  closeDeleteChatFolderModal: WithTabId | undefined;
  openDeleteChatFolderModal: {
    folderId: number;
    isConfirmedForChatlist?: boolean;
  } & WithTabId;
  openShareChatFolderModal: {
    folderId: number;
    url?: string;
    noRequestNextScreen?: boolean;
  } & WithTabId;
  openEditChatFolder: {
    folderId: number;
    isOnlyInvites?: boolean;
  } & WithTabId;
  closeShareChatFolderModal: undefined | WithTabId;
  loadDefaultHistoryTtl: undefined;
  setDefaultHistoryTtl: { period: number };
  loadGlobalPrivacySettings: undefined;
  updateGlobalPrivacySettings: {
    shouldArchiveAndMuteNewNonContact?: boolean;
    shouldHideReadMarks?: boolean;
    shouldNewNonContactPeersRequirePremium?: boolean;
    nonContactPeersPaidStars?: number | null;
    shouldDisplayGiftsButton?: boolean;
    disallowedGifts?: ApiDisallowedGiftsSettings;
  };

  // Premium
  openPremiumModal: ({
    initialSection?: ApiPremiumSection;
    fromUserId?: string;
    toUserId?: string;
    isSuccess?: boolean;
    isGift?: boolean;
    daysAmount?: number;
    gift?: ApiStarGift;
  } & WithTabId) | undefined;
  closePremiumModal: WithTabId | undefined;

  openAiMessageEditorModal: {
    chatId: string;
    threadId: ThreadId;
    content: AiEditorContent;
    initialTab?: 'translate' | 'style' | 'fix';
    isFromAttachment?: boolean;
    isEditing?: boolean;
  } & WithTabId;
  closeAiMessageEditorModal: WithTabId | undefined;
  setAiMessageEditorTab: {
    tab: 'translate' | 'style' | 'fix';
  } & WithTabId;
  setAiMessageEditorTranslateOptions: {
    selectedLanguage?: string;
    selectedTone?: ApiInputAiComposeTone;
    shouldEmojify?: boolean;
    clearResult?: boolean;
  } & WithTabId;
  setAiMessageEditorStyleOptions: {
    selectedTone?: ApiInputAiComposeTone;
    customPrompt?: string;
    shouldEmojify?: boolean;
    clearResult?: boolean;
  } & WithTabId;
  composeWithAiMessageEditor: {
    shouldProofread?: boolean;
    isEmojify?: boolean;
    translateToLang?: string;
    tone?: ApiInputAiComposeTone;
  } & WithTabId;
  applyAiMessageEditorResult: WithTabId | undefined;
  sendAiMessageEditorResult: ({
    isSilent?: boolean;
    scheduledAt?: number;
    scheduleRepeatPeriod?: number;
  } & WithTabId) | undefined;
  clearAiMessageEditorPendingResult: WithTabId | undefined;
  openAiToneEditorModal: {
    toneToEdit?: ApiAiComposeTone;
  } & WithTabId | undefined;
  closeAiToneEditorModal: WithTabId | undefined;
  createAiTone: {
    title: string;
    emojiId: string;
    prompt: string;
    shouldDisplayAuthor?: boolean;
  } & WithTabId;
  updateAiTone: {
    tone: ApiInputAiComposeTone;
    title?: string;
    emojiId?: string;
    prompt?: string;
    shouldDisplayAuthor?: boolean;
  } & WithTabId;
  deleteAiTone: {
    tone: ApiInputAiComposeTone;
  } & WithTabId;
  openAiTonePreview: {
    slug: string;
  } & WithTabId;
  closeAiTonePreview: WithTabId | undefined;
  saveAiTone: {
    tone: ApiInputAiComposeTone;
    unsave?: boolean;
  } & WithTabId;
  setAiChatStyle: {
    chatId: string;
    style?: ApiAiComposeStyle;
  };
  toggleAiMessageEditorAlwaysUse: WithTabId | undefined;
  rewriteMessageOnSend: {
    chatId: string;
    threadId: ThreadId;
    messageListType: MessageListType;
    route: {
      replyInfo?: ApiInputDraftReplyInfo;
      forwardFromChatId?: string;
      forwardMessageIds?: number[];
    };
    text: ApiFormattedText;
    isSilent?: boolean;
    scheduledAt?: number;
    scheduleRepeatPeriod?: number;
    confirmedStars?: number;
  } & WithTabId;
  cancelAiRewriteOnSend: {
    chatId: string;
    threadId: ThreadId;
  } & WithTabId;
  loadAiTonePreviewExample: {
    tone: ApiInputAiComposeTone;
    num: number;
  } & WithTabId;

  openGiveawayModal: ({
    chatId: string;
    gifts?: number[] | undefined;
    prepaidGiveaway?: ApiTypePrepaidGiveaway | undefined;
  } & WithTabId);
  closeGiveawayModal: WithTabId | undefined;

  openGiftRecipientPicker: WithTabId | undefined;
  closeGiftRecipientPicker: WithTabId | undefined;

  openLeaveGroupModal: {
    chatId: string;
    nextOwnerId?: string;
  } & WithTabId;
  closeLeaveGroupModal: WithTabId | undefined;

  openAutoDeleteTimerModal: {
    chatId: string;
  } & WithTabId;
  closeAutoDeleteTimerModal: WithTabId | undefined;

  openTwoFaCheckModal: WithTabId | undefined;
  closeTwoFaCheckModal: WithTabId | undefined;

  verifyTransferOwnership: {
    chatId: string;
    userId: string;
    onSuccess?: VoidFunction;
    onPasswordMissing?: VoidFunction;
    onPasswordTooFresh?: VoidFunction;
    onSessionTooFresh?: VoidFunction;
  };
  transferChatOwnership: {
    chatId: string;
    userId: string;
    password: string;
    onSuccess?: VoidFunction;
  } & WithTabId;
  openQuickChatPicker: WithTabId | undefined;
  closeQuickChatPicker: WithTabId | undefined;

  openBrowserCloseConfirmationModal: WithTabId | undefined;

  closeBrowserCloseConfirmationModal: ({
    shouldSkipInFuture?: boolean;
  } & WithTabId);

  openStarsGiftingPickerModal: WithTabId | undefined;
  closeStarsGiftingPickerModal: WithTabId | undefined;

  openPaidReactionModal: {
    chatId: string;
    messageId: number;
  } & WithTabId;
  closePaidReactionModal: WithTabId | undefined;

  openSuggestMessageModal: {
    chatId: string;
    messageId?: number;
  } & WithTabId;
  closeSuggestMessageModal: WithTabId | undefined;

  openSuggestedPostApprovalModal: {
    chatId: string;
    messageId: number;
  } & WithTabId;
  closeSuggestedPostApprovalModal: WithTabId | undefined;

  openQuickPreview: {
    id: string;
    threadId?: ThreadId;
    newsFeedPost?: NewsFeedQuickPreviewPost;
  } & WithTabId;
  closeQuickPreview: WithTabId | undefined;

  openDeleteMessageModal: ({
    chatId: string;
    messageIds: number[];
    isSchedule?: boolean;
    onConfirm?: NoneToVoidFunction;
    reactionContext?: ReactionDeletionContext;
  } & WithTabId);
  closeDeleteMessageModal: WithTabId | undefined;

  openDeleteMemberModal: ({
    chatId: string;
    peerId: string;
  } & WithTabId);
  closeDeleteMemberModal: WithTabId | undefined;

  deleteParticipantReaction: {
    chatId: string;
    messageId: number;
    peerId: string;
    notificationPluralValue?: number;
  } & WithTabId;
  deleteParticipantReactions: {
    chatId: string;
    peerId: string;
    shouldUseNotificationPluralLang?: boolean;
  } & WithTabId;
  reportMessageReaction: {
    chatId: string;
    messageId: number;
    peerId: string;
  };

  transcribeAudio: {
    chatId: string;
    messageId: number;
  };
  saveVoiceWaveform: {
    chatId: string;
    messageId: number;
    waveform: number[];
  };

  loadPremiumGifts: undefined;
  loadTonGifts: undefined;
  loadStarGifts: undefined;
  loadMyUniqueGifts: {
    shouldRefresh?: true;
  } | undefined;
  updateResaleGiftsFilter: {
    filter: Partial<ResaleGiftsFilterOptions>;
  } & WithTabId;
  updateCraftGiftsFilter: {
    filter: ResaleGiftsFilterOptions;
  } & WithTabId;
  loadResaleGifts: ({
    shouldRefresh?: boolean;
  } & WithTabId) | undefined;
  resetResaleGifts: WithTabId | undefined;
  loadDefaultTopicIcons: undefined;
  loadPremiumStickers: undefined;

  openGiftModal: {
    forUserId: string;
    selectedGift?: ApiStarGift;
    selectedResaleGift?: ApiStarGift;
    isGiftMarket?: true;
  } & WithTabId;
  openGiftMarket: WithTabId | undefined;
  addRecentResaleGiftSearch: {
    search: ResaleGiftsRecentSearch;
  };
  closeGiftModal: WithTabId | undefined;
  setGiftModalSelectedGift: {
    gift: ApiPremiumGiftCodeOption | ApiStarGift | undefined;
  } & WithTabId;
  sendStarGift: StarGiftInfo & WithTabId;
  buyStarGift: {
    peerId: string;
    slug: string;
    price: ApiTypeCurrencyAmount;
    shouldShowName?: true;
    message?: ApiFormattedText;
  } & WithTabId;
  sendPremiumGiftByStars: {
    userId: string;
    months: number;
    amount: number;
    message?: ApiFormattedText;
  } & WithTabId;

  openGiftInfoModalFromMessage: {
    chatId: string;
    messageId: number;
  } & WithTabId;
  openGiftInfoModal: ({
    peerId: string;
    recipientId?: string;
    gift: ApiSavedStarGift;
    craftSlotIndex?: number;
    isFromMessage?: boolean;
  } | {
    gift: ApiStarGift;
    craftSlotIndex?: number;
  }) & WithTabId;
  openLockedGiftModalInfo: {
    untilDate?: number;
    reason?: ApiFormattedText;
  } & WithTabId;
  checkCanSendGift: {
    gift: ApiStarGift;
    onSuccess: () => void;
  } & WithTabId;
  unlistGift: {
    gift: ApiSavedStarGift | ApiStarGiftUnique;
  } & WithTabId;
  openGiftResalePriceComposerModal: ({
    peerId?: string;
    gift: ApiSavedStarGift | ApiStarGiftUnique;
  }) & WithTabId;
  openGiftOnchainOfferModal: {
    gift: ApiStarGiftUnique;
  } & WithTabId;
  closeGiftOnchainOfferModal: WithTabId | undefined;
  openGiftOnchainOfferDeclineModal: {
    messageId: number;
    gift: ApiStarGiftUnique;
    // Nanotons
    amount: bigint;
  } & WithTabId;
  closeGiftOnchainOfferDeclineModal: WithTabId | undefined;
  openGiftWalletOperationModal: {
    gift: ApiStarGiftUnique;
    operation: GiftWalletOperation;
    recipientId?: string;
    message?: ApiFormattedText;
    shouldShowName?: boolean;
    // Nanotons
    price?: bigint;
    // Seconds
    offerDuration?: number;
    offerChatId?: string;
    offerMessageId?: number;
  } & WithTabId;
  closeGiftWalletOperationModal: WithTabId | undefined;
  clearGiftWalletSaleTransfer: WithTabId | undefined;
  loadGiftWalletEarnings: WithTabId | undefined;
  openGiftWalletEarningsPasswordStep: WithTabId | undefined;
  clearGiftWalletEarningsError: WithTabId | undefined;
  clearGiftWalletEarningsWithdrawal: WithTabId | undefined;
  withdrawGiftWalletEarnings: {
    password: string;
  } & WithTabId;
  loadGiftWalletOperation: ({ shouldRefresh?: boolean } & WithTabId) | undefined;
  sendGiftWalletOperation: {
    password?: string;
    passcode?: string;
    // The fee mode the user confirmed. The send does not switch it while the password screen is open.
    isGasless?: boolean;
  } & WithTabId;
  closeGiftInfoModal: WithTabId | undefined;
  closeLockedGiftModal: WithTabId | undefined;
  closeGiftResalePriceComposerModal: WithTabId | undefined;
  openGiftInMarket: {
    gift: ApiStarGift;
  } & WithTabId;
  closeResaleGiftsMarket: WithTabId | undefined;

  openGiftUpgradeModal: {
    giftId: string;
    peerId?: string;
    gift?: ApiSavedStarGift;
  } & WithTabId;
  closeGiftUpgradeModal: WithTabId | undefined;
  shiftGiftUpgradeNextPrice: WithTabId | undefined;

  openGiftCraftModal: {
    gift: ApiSavedStarGift;
  } & WithTabId;
  closeGiftCraftModal: WithTabId | undefined;
  resetGiftCraftResult: WithTabId | undefined;
  openGiftCraftSelectModal: {
    slotIndex: number;
  } & WithTabId;
  closeGiftCraftSelectModal: WithTabId | undefined;
  openGiftCraftInfoModal: {
    gift: ApiStarGiftUnique;
  } & WithTabId;
  closeGiftCraftInfoModal: WithTabId | undefined;
  selectGiftForCraft: {
    gift?: ApiSavedStarGift;
    slotIndex: number;
  } & WithTabId;
  selectPurchasedGiftForCraft: {
    giftId: string;
    slotIndex: number;
  } & WithTabId;
  loadMoreCraftableGifts: WithTabId | undefined;
  loadMoreMarketCraftableGifts: WithTabId | undefined;
  craftStarGift: WithTabId | undefined;

  openStarGiftPriceDecreaseInfoModal: {
    prices: ApiStarGiftUpgradePrice[];
    currentPrice: number;
    minPrice: number;
    maxPrice: number;
  } & WithTabId;
  closeStarGiftPriceDecreaseInfoModal: WithTabId | undefined;
  upgradeGift: {
    gift: ApiInputSavedStarGift;
    shouldKeepOriginalDetails?: boolean;
    upgradeStars?: number;
  } & WithTabId;
  upgradePrepaidGift: {
    peerId: string;
    hash: string;
    stars: number;
  } & WithTabId;

  openGiftWithdrawModal: {
    gift: ApiSavedStarGift;
  } & WithTabId;
  clearGiftWithdrawError: WithTabId | undefined;
  closeGiftWithdrawModal: WithTabId | undefined;
  openGiftMoveToWalletModal: {
    gift: ApiSavedStarGift;
  } & WithTabId;
  closeGiftMoveToWalletPasswordStep: WithTabId | undefined;
  clearGiftMoveToWalletError: WithTabId | undefined;
  closeGiftMoveToWalletModal: WithTabId | undefined;
  openGramWithdrawModal: {
    amount: ApiTonAmount;
  } & WithTabId;
  openGramWithdrawPasswordStep: WithTabId | undefined;
  closeGramWithdrawPasswordStep: WithTabId | undefined;
  clearGramWithdrawError: WithTabId | undefined;
  closeGramWithdrawModal: WithTabId | undefined;
  openGiftStatusInfoModal: {
    emojiStatus: ApiEmojiStatusCollectible;
  } & WithTabId;
  closeGiftStatusInfoModal: WithTabId | undefined;
  openGiftInfoValueModal: {
    gift: ApiStarGiftUnique;
  } & WithTabId;
  closeGiftInfoValueModal: WithTabId | undefined;
  openGiftPreviewModal: {
    originGift: ApiStarGift;
    shouldShowCraftableOnStart?: boolean;
  } & WithTabId;
  closeGiftPreviewModal: WithTabId | undefined;
  loadActiveGiftAuctions: undefined;
  openActiveGiftAuctionsModal: WithTabId | undefined;
  closeActiveGiftAuctionsModal: WithTabId | undefined;
  openGiftAuctionModal: {
    gift: ApiStarGiftRegular;
  } & WithTabId;
  closeGiftAuctionModal: {
    shouldKeepAuction?: boolean;
  } & WithTabId | undefined;
  openGiftAuctionBidModal: {
    auctionGiftId: string;
    peerId?: string;
    message?: ApiFormattedText;
    shouldHideName?: boolean;
  } & WithTabId;
  closeGiftAuctionBidModal: WithTabId | undefined;
  openGiftAuctionInfoModal: {
    auctionGiftId: string;
  } & WithTabId;
  closeGiftAuctionInfoModal: WithTabId | undefined;
  openAboutStarGiftModal: WithTabId | undefined;
  closeAboutStarGiftModal: WithTabId | undefined;
  openGiftAuctionChangeRecipientModal: {
    auctionGiftId: string;
    oldPeerId: string;
    newPeerId: string;
    message?: ApiFormattedText;
    shouldHideName?: boolean;
  } & WithTabId;
  closeGiftAuctionChangeRecipientModal: WithTabId | undefined;
  openGiftAuctionAcquiredModal: {
    giftId: string;
    giftTitle?: string;
    giftSticker?: ApiSticker;
  } & WithTabId;
  closeGiftAuctionAcquiredModal: WithTabId | undefined;
  sendStarGiftAuctionBid: {
    giftId: string;
    bidAmount: number;
    peerId?: string;
    message?: ApiFormattedText;
    shouldHideName?: boolean;
    isUpdateBid?: boolean;
  } & WithTabId;
  loadGiftAuction: {
    giftId: string;
  };
  processStarGiftWithdrawal: {
    gift: ApiInputSavedStarGift;
    password: string;
  } & WithTabId;
  moveGiftToWallet: {
    shouldKeepOnProfile?: boolean;
    password?: string;
  } & WithTabId;
  checkGramWithdrawal: WithTabId | undefined;
  withdrawGramEarnings: {
    password: string;
  } & WithTabId;

  openGiftTransferModal: {
    gift: ApiSavedStarGift;
  } & WithTabId;
  transferGift: {
    gift: ApiInputSavedStarGift;
    transferStars?: number;
    recipientId: string;
  } & WithTabId;
  removeGiftDescription: {
    gift: ApiInputSavedStarGift;
    price: number;
  } & WithTabId;
  closeGiftTransferModal: WithTabId | undefined;
  openGiftTransferConfirmModal: {
    gift: ApiSavedStarGift;
    recipientId: string;
  } & WithTabId;
  closeGiftTransferConfirmModal: WithTabId | undefined;
  openGiftDescriptionRemoveModal: {
    gift: ApiSavedStarGift;
    price: number;
    details: ApiStarGiftAttributeOriginalDetails;
  } & WithTabId;
  closeGiftDescriptionRemoveModal: WithTabId | undefined;
  openGiftOfferAcceptModal: {
    peerId: string;
    messageId: number;
    gift: ApiStarGiftUnique;
    price: ApiTypeCurrencyAmount;
  } & WithTabId;
  closeGiftOfferAcceptModal: WithTabId | undefined;
  updateSelectedGiftCollection: {
    peerId: string;
    collectionId: number;
  } & WithTabId;
  resetSelectedGiftCollection: {
    peerId: string;
  } & WithTabId;

  loadPeerSavedGifts: {
    peerId: string;
    shouldRefresh?: boolean;
  } & WithTabId;
  reloadPeerSavedGifts: {
    peerId: string;
  };
  changeGiftVisibility: {
    gift: ApiInputSavedStarGift;
    shouldUnsave?: boolean;
  } & WithTabId;
  convertGiftToStars: {
    gift: ApiInputSavedStarGift;
  } & WithTabId;
  deleteSavedGift: {
    gift: ApiSavedStarGift;
  } & WithTabId;
  toggleSavedGiftPinned: {
    peerId: string;
    gift: ApiSavedStarGift;
  } & WithTabId;

  updateStarGiftPrice: {
    gift: ApiInputSavedStarGift;
    price: ApiTypeCurrencyAmount;
  } & WithTabId;

  loadStarGiftCollections: {
    peerId: string;
    hash?: string;
  } & WithTabId;

  acceptStarGiftOffer: {
    messageId: number;
  } & WithTabId;
  declineStarGiftOffer: {
    messageId: number;
  } & WithTabId;
  declineStarGiftOnchainOffer: {
    // The offer card of the current user
    messageId: number;
  } & WithTabId;

  openStarsGiftModal: ({
    chatId?: string;
    forUserId?: string;
  } & WithTabId) | undefined;
  closeStarsGiftModal: WithTabId | undefined;

  setEmojiStatus: {
    emojiStatus: ApiEmojiStatusType;
    referrerWebAppKey?: string;
  } & WithTabId;
  openSuggestedStatusModal: {
    botId: string;
    webAppKey?: string;
    customEmojiId: string;
    duration?: number;
  } & WithTabId;
  closeSuggestedStatusModal: WithTabId | undefined;

  updateGiftProfileFilter: {
    peerId: string;
    filter: Partial<GiftProfileFilterOptions>;
  } & WithTabId;
  resetGiftProfileFilter: {
    peerId: string;
  } & WithTabId;

  // Invoice
  openInvoice: Exclude<ApiInputInvoice, ApiInputInvoiceStarGift> & { webAppKey?: string } & WithTabId;

  // Payment
  validatePaymentPassword: {
    password: string;
  } & WithTabId;

  processOriginStarsPayment: {
    originData: TabState['starsBalanceModal'];
    status: ApiPaymentStatus;
  } & WithTabId;

  openPaymentMessageConfirmDialogOpen: { dialogKey: string } & WithTabId;
  closePaymentMessageConfirmDialogOpen: WithTabId | undefined;
  requestPaidMessageConfirmation: {
    chatId: string;
    messagePriceInStars: number;
    messagesCount: number;
    onConfirm: PaidMessageAction;
  } & WithTabId;
  sendConfirmedPaidMessage: WithTabId | undefined;
  closePaidMessageConfirmModal: WithTabId | undefined;
  openPriceConfirmModal: {
    originalAmount: ApiTypeCurrencyAmount;
    newAmount: ApiTypeCurrencyAmount;
    directInfo: {
      formId: string;
      inputInvoice: ApiInputInvoice;
    };
  } & WithTabId;
  closePriceConfirmModal: WithTabId | undefined;

  // Forums
  toggleForum: {
    chatId: string;
    isEnabled: boolean;
  } & WithTabId;
  createTopic: {
    chatId: string;
    title: string;
    iconColor?: number;
    iconEmojiId?: string;
  } & WithTabId;
  loadTopics: {
    chatId: string;
    force?: boolean;
  };
  loadTopicById: ({
    chatId: string;
    topicId: number;
  } | {
    chatId: string;
    topicId: number;
    shouldCloseChatOnError?: boolean;
  } & WithTabId);

  deleteTopic: {
    chatId: string;
    topicId: number;
  };

  editTopic: {
    chatId: string;
    topicId: number;
    title?: string;
    iconEmojiId?: string;
    isClosed?: boolean;
    isHidden?: boolean;
  } & WithTabId;

  toggleTopicPinned: {
    chatId: string;
    topicId: number;
    isPinned: boolean;
  } & WithTabId;

  markTopicRead: {
    chatId: string;
    topicId: number;
  };

  updateTopicMutedState: {
    chatId: string;
    topicId: number;
    mutedUntil: number;
  };
  setViewForumAsMessages: {
    chatId: string;
    isEnabled: boolean;
  };

  openCreateTopicPanel: {
    chatId: string;
  } & WithTabId;
  closeCreateTopicPanel: WithTabId | undefined;

  openEditTopicPanel: {
    chatId: string;
    topicId: number;
  } & WithTabId;
  closeEditTopicPanel: WithTabId | undefined;

  loadDiscussion: {
    chatId: string;
    threadId: number;
  };

  uploadContactProfilePhoto: {
    userId: string;
    photo?: ApiAvatarUpload;
    isSuggest?: boolean;
  } & WithTabId;

  openEmojiStatusAccessModal: {
    bot?: ApiUser;
    webAppKey?: string;
  } & WithTabId;
  closeEmojiStatusAccessModal: WithTabId | undefined;

  openLocationAccessModal: {
    bot?: ApiUser;
    webAppKey?: string;
  } & WithTabId;
  closeLocationAccessModal: WithTabId | undefined;

  openMediaAccessModal: {
    bot: ApiUser;
    webAppKey: string;
    kinds: WebAppMediaKind[];
  } & WithTabId;
  closeMediaAccessModal: {
    isAccessGranted: boolean;
  } & WithTabId;

  toggleUserEmojiStatusPermission: {
    botId: string;
    isEnabled: boolean;
    isBotAccessEmojiGranted?: boolean;
  };

  toggleUserLocationPermission: {
    botId: string;
    isAccessGranted: boolean;
  };

  toggleUserMediaPermission: {
    botId: string;
    kind: WebAppMediaKind;
    isAccessGranted: boolean;
  };

  reportMessageDelivery: {
    chatId: string;
    messageId: number;
  };

  openCocoonModal: WithTabId | undefined;
  closeCocoonModal: WithTabId | undefined;

  requestMessageMediaEditor: {
    chatId: string;
    messageId: number;
    videoTime?: number;
  } & WithTabId;
  resetMessageMediaEditorRequest: WithTabId | undefined;
}

export interface RequiredActionPayloads {
  apiUpdate: ApiUpdate;
}

type Values<T> = T[keyof T];
export type CallbackAction = Values<{
  [ActionName in keyof (ActionPayloads)]: {
    action: ActionName;
    payload: (ActionPayloads)[ActionName];
  }
}>;

export type PaidMessageAction = Extract<CallbackAction, {
  action: 'sendMessage' | 'sendInlineBotResult' | 'forwardAudio';
}>;
