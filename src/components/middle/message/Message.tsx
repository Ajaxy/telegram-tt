import {
  type ElementRef,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useUnmountCleanup,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type {
  ApiAvailableEffect,
  ApiAvailableReaction,
  ApiChat,
  ApiFormattedText,
  ApiKeyboardButton,
  ApiMessage,
  ApiMessageOutgoingStatus,
  ApiMessagePoll,
  ApiPeer,
  ApiReaction,
  ApiReactionKey,
  ApiSavedReactionTag,
  ApiThreadInfo,
  ApiTopic,
  ApiTypeStory,
  ApiUser,
  ApiWebPage,
} from '../../../api/types';
import type { ObserveFn } from '../../../hooks/useIntersectionObserver';
import type {
  ActiveEmojiInteraction,
  FocusDirection,
  IAlbum,
  IDocumentGroup,
  MessageListType,
  ScrollTargetPosition,
  TextSummary,
  ThemeKey,
  ThreadId,
  TranslatedMessage,
  TranslationTone,
} from '../../../types';
import type { Signal } from '../../../util/signals';
import { MAIN_THREAD_ID } from '../../../api/types';

import { EMOJI_STATUS_LOOP_LIMIT, MESSAGE_APPEARANCE_DELAY } from '../../../config';
import {
  areReactionsEmpty,
  extractMessageText,
  getAllowedAttachmentOptions,
  getCanReplyToEphemeralMessage,
  getIsDownloading,
  getMainUsername,
  getMessageContent,
  getMessageCustomShape,
  getMessageHtmlId,
  getMessageSingleCustomEmoji,
  getMessageSingleRegularEmoji,
  getMessageWebPage,
  hasMessageMedia,
  hasMessageText,
  hasMessageTtl,
  isAnonymousForwardsChat,
  isAnonymousOwnMessage,
  isChatChannel,
  isChatGroup,
  isChatPublic,
  isGeoLiveExpired,
  isMessageLocal,
  isMessageLocalOnly,
  isMessageTranslatable,
  isMessageUnsupported,
  isOwnMessage,
  isReplyToMessage,
  isSystemBot,
} from '../../../global/helpers';
import { getPeerFullTitle, getPeerTitle } from '../../../global/helpers/peers';
import { getEphemeralReplyInfo, getMessageReplyInfo, getStoryReplyInfo } from '../../../global/helpers/replies';
import {
  selectActiveDownloads,
  selectAnimatedEmoji,
  selectCanAutoLoadMedia,
  selectCanAutoPlayMedia,
  selectCanForwardMessage,
  selectCanReplyToMessage,
  selectChat,
  selectChatFullInfo,
  selectChatMember,
  selectChatMessage,
  selectChatTranslationCacheKey,
  selectCurrentMiddleSearch,
  selectDefaultReaction,
  selectEphemeralOutgoingStatus,
  selectForwardedSender,
  selectFullWebPageFromMessage,
  selectIsChatRestricted,
  selectIsChatWithBot,
  selectIsChatWithSelf,
  selectIsCurrentUserFrozen,
  selectIsCurrentUserPremium,
  selectIsDocumentGroupSelected,
  selectIsInSelectMode,
  selectIsMessageFocused,
  selectIsMessageProtected,
  selectIsMessageSelected,
  selectIsVoiceTranscriptionLocal,
  selectMessageSummary,
  selectMessageTranslation,
  selectMessageTranslationCacheKey,
  selectOutgoingStatus,
  selectPeer,
  selectPeerStory,
  selectPerformanceSettingsValue,
  selectPollFromMessage,
  selectReplyMessage,
  selectRequestedChatTranslationLanguage,
  selectRequestedChatTranslationTone,
  selectRequestedMessageTranslationLanguage,
  selectSender,
  selectSenderFromHeader,
  selectShouldDetectChatLanguage,
  selectShouldLoopStickers,
  selectTabState,
  selectTheme,
  selectTopicFromMessage,
  selectUploadProgress,
  selectUser,
} from '../../../global/selectors';
import {
  selectIsChatMediaNsfw,
  selectIsMediaNsfw,
  selectMessageDownloadableMedia,
  selectMessageLastPlaybackTimestamp,
  selectMessageTimestampableDuration,
} from '../../../global/selectors/media';
import { selectSharedSettings } from '../../../global/selectors/sharedState';
import { selectThreadInfo, selectThreadReadState } from '../../../global/selectors/threads';
import { IS_TAURI } from '../../../util/browser/globalEnvironment';
import { IS_ANDROID, IS_TRANSLATION_SUPPORTED } from '../../../util/browser/windowEnvironment';
import buildClassName from '../../../util/buildClassName';
import buildStyle from '../../../util/buildStyle';
import { isUserId } from '../../../util/entities/ids';
import { getMessageKey } from '../../../util/keys/messageKey';
import { getTranslationCacheKey, parseTranslationCacheKey } from '../../../util/keys/translationKey';
import { getServerTime } from '../../../util/serverTime';
import stopEvent from '../../../util/stopEvent';
import { getRichQuoteTexts } from '../../../util/text/richQuote';
import { isElementInViewport } from '../../../util/visibility/isElementInViewport';
import { getStickerDimensions, REM } from '../../common/helpers/mediaDimensions';
import renderText from '../../common/helpers/renderText';
import { getCustomEmojiSize } from '../composer/helpers/customEmoji';
import { buildContentClassName } from './helpers/buildContentClassName';
import getSingularPaidMedia from './helpers/getSingularPaidMedia';

import useAppLayout from '../../../hooks/useAppLayout';
import useContextMenuHandlers from '../../../hooks/useContextMenuHandlers';
import useDerivedState from '../../../hooks/useDerivedState';
import useEffectWithPrevDeps from '../../../hooks/useEffectWithPrevDeps';
import useEnsureMessage from '../../../hooks/useEnsureMessage';
import useEnsureStory from '../../../hooks/useEnsureStory';
import useFlag from '../../../hooks/useFlag';
import { useOnIntersect } from '../../../hooks/useIntersectionObserver';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import usePeerColor from '../../../hooks/usePeerColor';
import usePreviousDeprecated from '../../../hooks/usePreviousDeprecated';
import useShowTransition from '../../../hooks/useShowTransition';
import useTextHighlight from '../../../hooks/useTextHighlight';
import useTextLanguage from '../../../hooks/useTextLanguage';
import useDetectChatLanguage from './hooks/useDetectChatLanguage';
import useFocusMessageListElement from './hooks/useFocusMessageListElement';
import useInnerHandlers from './hooks/useInnerHandlers';
import useMessageReadMetrics from './hooks/useMessageReadMetrics';
import useMessageTranslation from './hooks/useMessageTranslation';
import useOuterHandlers from './hooks/useOuterHandlers';

import Audio from '../../common/Audio';
import Avatar from '../../common/Avatar';
import BadgeButton from '../../common/BadgeButton';
import CustomEmoji from '../../common/CustomEmoji';
import Document from '../../common/Document';
import DotAnimation from '../../common/DotAnimation';
import EmbeddedMessage from '../../common/embedded/EmbeddedMessage';
import EmbeddedStory from '../../common/embedded/EmbeddedStory';
import FakeIcon from '../../common/FakeIcon';
import Icon from '../../common/icons/Icon';
import StarIcon from '../../common/icons/StarIcon';
import MessageRichText from '../../common/MessageRichText';
import MessageText from '../../common/MessageText';
import PeerColorWrapper from '../../common/PeerColorWrapper';
import RankBadge from '../../common/RankBadge';
import ReactionStaticEmoji from '../../common/reactions/ReactionStaticEmoji';
import Sparkles from '../../common/Sparkles';
import UnsupportedPlate from '../../common/UnsupportedPlate';
import Button from '../../ui/Button';
import ConfirmDialog from '../../ui/ConfirmDialog';
import InputText from '../../ui/InputText';
import Album from './Album';
import AnimatedCustomEmoji from './AnimatedCustomEmoji';
import AnimatedEmoji from './AnimatedEmoji';
import CommentButton from './CommentButton';
import Contact from './Contact';
import ContextMenuContainer from './ContextMenuContainer.async';
import DiceWrapper from './dice/DiceWrapper';
import FactCheck from './FactCheck';
import Game from './Game';
import Giveaway from './Giveaway';
import InlineButtons from './InlineButtons';
import Invoice from './Invoice';
import InvoiceMediaPreview from './InvoiceMediaPreview';
import Location from './Location';
import MessageAppendix from './MessageAppendix';
import MessageEffect from './MessageEffect';
import MessageMeta from './MessageMeta';
import MessagePhoneCall from './MessagePhoneCall';
import PaidMediaOverlay from './PaidMediaOverlay';
import Photo from './Photo';
import Poll from './poll/Poll';
import Reactions from './reactions/Reactions';
import RoundVideo from './RoundVideo';
import Sticker from './Sticker';
import Story from './Story';
import StoryMention from './StoryMention';
import TodoList from './TodoList';
import Video from './Video';
import WebPage from './WebPage';
import Widget from './Widget';

import './Message.scss';

type MessagePositionProperties = {
  isFirstInGroup: boolean;
  isLastInGroup: boolean;
  isFirstInDocumentGroup: boolean;
  isLastInDocumentGroup: boolean;
  isLastInList: boolean;
};

type OwnProps = {
  message: ApiMessage;
  album?: IAlbum;
  documentGroup?: IDocumentGroup;
  noAvatars?: boolean;
  withAvatar?: boolean;
  withSenderName?: boolean;
  threadId: ThreadId;
  messageListType: MessageListType;
  noComments: boolean;
  noReplies: boolean;
  appearanceOrder: number;
  isJustAdded: boolean;
  isThreadTop?: boolean;
  shouldIgnoreSendFocus?: boolean;
  isQuickPreview?: boolean;
  // A message not sent yet (a bot's prepared message): its widget runs as a preview
  isPreview?: boolean;
  isNewsFeedPost?: boolean;
  // Set only once the translation is there, so the message does not request one itself
  newsFeedTranslationLanguage?: string;
  newsFeedCutText?: ApiFormattedText;
  onNewsFeedTextExpand?: NoneToVoidFunction;
  memoFirstUnreadIdRef?: { current: number | undefined };
  getIsMessageListReady?: Signal<boolean>;
  containerRef?: ElementRef<HTMLDivElement>;
  isMessageListActive?: boolean;
  observeIntersectionForBottom?: ObserveFn;
  observeIntersectionForLoading?: ObserveFn;
  observeIntersectionForPlaying?: ObserveFn;
  onMessageUnmount?: (messageId: number) => void;
} & MessagePositionProperties;

type StateProps = {
  theme: ThemeKey;
  forceSenderName?: boolean;
  sender?: ApiPeer;
  canShowSender: boolean;
  originSender?: ApiPeer;
  botSender?: ApiUser;
  ephemeralBot?: ApiUser;
  shouldHideReply?: boolean;
  replyMessage?: ApiMessage;
  replyMessageSender?: ApiPeer;
  replyMessageForwardSender?: ApiPeer;
  replyMessageChat?: ApiChat;
  isReplyPrivate?: boolean;
  replyStory?: ApiTypeStory;
  storySender?: ApiPeer;
  outgoingStatus?: ApiMessageOutgoingStatus;
  uploadProgress?: number;
  isInDocumentGroup: boolean;
  isProtected?: boolean;
  canForward?: boolean;
  isFocused?: boolean;
  focusDirection?: FocusDirection;
  focusedQuote?: string;
  focusedQuoteOffset?: number;
  focusedTodoItemId?: number;
  focusedPollOption?: string;
  noFocusHighlight?: boolean;
  scrollTargetPosition?: ScrollTargetPosition;
  isResizingContainer?: boolean;
  isForwarding?: boolean;
  isChatWithSelf?: boolean;
  isBotForum?: boolean;
  isRepliesChat?: boolean;
  isAnonymousForwards?: boolean;
  isChannel?: boolean;
  isGroup?: boolean;
  canReply?: boolean;
  highlight?: string;
  animatedEmoji?: string;
  animatedCustomEmoji?: string;
  hasActiveReactions?: boolean;
  isInSelectMode?: boolean;
  isSelected?: boolean;
  isGroupSelected?: boolean;
  isDownloading?: boolean;
  threadId?: ThreadId;
  isPinnedList?: boolean;
  isPinned?: boolean;
  isMessagePrimaryEditedDateEnabled: boolean;
  canAutoLoadMedia?: boolean;
  canAutoPlayMedia?: boolean;
  hasLinkedChat?: boolean;
  shouldLoopStickers?: boolean;
  autoLoadFileMaxSizeMb: number;
  repliesThreadInfo?: ApiThreadInfo;
  reactionMessage?: ApiMessage;
  availableReactions?: ApiAvailableReaction[];
  defaultReaction?: ApiReaction;
  activeEmojiInteractions?: ActiveEmojiInteraction[];
  hasUnreadReaction?: boolean;
  hasUnreadPollVote?: boolean;
  isTranscribing?: boolean;
  transcribedText?: string;
  isPremium: boolean;
  isSenderChatMember?: boolean;
  isSenderAdmin?: boolean;
  isSenderOwner?: boolean;
  senderRank?: string;
  messageTopic?: ApiTopic;
  messageTranslation?: TranslatedMessage;
  replyMessageTranslation?: TranslatedMessage;
  areTranslationsEnabled?: boolean;
  shouldDetectChatLanguage?: boolean;
  requestedTranslationLanguage?: string;
  requestedChatTranslationLanguage?: string;
  requestedTranslationTone?: TranslationTone;
  withAnimatedEffects?: boolean;
  canAnimateTextStreaming?: boolean;
  webPageStory?: ApiTypeStory;
  isConnected?: boolean;
  isLoadingComments?: boolean;
  shouldWarnAboutFiles?: boolean;
  senderBoosts?: number;
  tags?: Record<ApiReactionKey, ApiSavedReactionTag>;
  canTranscribeVoice?: boolean;
  viaBusinessBot?: ApiUser;
  guestFromSender?: ApiPeer;
  effect?: ApiAvailableEffect;
  poll?: ApiMessagePoll;
  webPage?: ApiWebPage;
  maxTimestamp?: number;
  lastPlaybackTimestamp?: number;
  paidMessageStars?: number;
  isChatWithUser?: boolean;
  isAccountFrozen?: boolean;
  minFutureTime?: number;
  isMediaNsfw?: boolean;
  isReplyMediaNsfw?: boolean;
  summary?: TextSummary;
  canSendStickers?: boolean;
};

type MetaPosition =
  'in-text'
  | 'standalone'
  | 'none';
type ReactionsPosition =
  'inside'
  | 'outside'
  | 'none';
type QuickReactionPosition =
  'in-content'
  | 'in-meta';

const NBSP = '\u00A0';
const QUICK_REACTION_SIZE = 1.75 * REM;
const MAX_REASON_LENGTH = 200;
const MIN_MESSAGE_LENGTH_FOR_WIDE_MEDIA = 40;

const Message = ({
  message,
  album,
  noAvatars,
  withAvatar,
  withSenderName,
  noComments,
  noReplies,
  isPreview,
  isNewsFeedPost,
  newsFeedCutText,
  onNewsFeedTextExpand,
  appearanceOrder,
  isJustAdded,
  isFirstInGroup,
  isPremium,
  isLastInGroup,
  isFirstInDocumentGroup,
  isLastInDocumentGroup,
  isTranscribing,
  transcribedText,
  isLastInList,
  theme,
  forceSenderName,
  sender,
  canShowSender,
  originSender,
  botSender,
  ephemeralBot,
  isThreadTop,
  shouldHideReply,
  replyMessage,
  replyMessageSender,
  replyMessageForwardSender,
  replyMessageChat,
  replyStory,
  isReplyPrivate,
  storySender,
  outgoingStatus,
  uploadProgress,
  isInDocumentGroup,
  isLoadingComments,
  isProtected,
  canForward,
  isFocused,
  focusDirection,
  focusedQuote,
  focusedQuoteOffset,
  focusedTodoItemId,
  focusedPollOption,
  noFocusHighlight,
  scrollTargetPosition,
  isResizingContainer,
  isForwarding,
  isChatWithSelf,
  isBotForum,
  isRepliesChat,
  isAnonymousForwards,
  isChannel,
  isGroup,
  canReply,
  highlight,
  animatedEmoji,
  animatedCustomEmoji,
  hasActiveReactions,
  hasLinkedChat,
  isInSelectMode,
  isSelected,
  isGroupSelected,
  threadId,
  reactionMessage,
  availableReactions,
  defaultReaction,
  activeEmojiInteractions,
  messageListType,
  isPinnedList,
  isPinned,
  isMessagePrimaryEditedDateEnabled,
  isDownloading,
  canAutoLoadMedia,
  canAutoPlayMedia,
  shouldLoopStickers,
  autoLoadFileMaxSizeMb,
  repliesThreadInfo,
  hasUnreadReaction,
  hasUnreadPollVote,
  memoFirstUnreadIdRef,
  isSenderChatMember,
  isSenderAdmin,
  isSenderOwner,
  senderRank,
  messageTopic,
  messageTranslation,
  replyMessageTranslation,
  areTranslationsEnabled,
  shouldDetectChatLanguage,
  requestedTranslationLanguage,
  requestedChatTranslationLanguage,
  requestedTranslationTone,
  withAnimatedEffects,
  canAnimateTextStreaming,
  webPageStory,
  isConnected,
  getIsMessageListReady,
  containerRef,
  shouldWarnAboutFiles,
  senderBoosts,
  tags,
  canTranscribeVoice,
  viaBusinessBot,
  guestFromSender,
  effect,
  poll,
  maxTimestamp,
  lastPlaybackTimestamp,
  isMediaNsfw,
  isReplyMediaNsfw,
  paidMessageStars,
  isChatWithUser,
  isAccountFrozen,
  minFutureTime,
  webPage,
  summary,
  canSendStickers,
  observeIntersectionForBottom,
  observeIntersectionForLoading,
  observeIntersectionForPlaying,
  isMessageListActive,
  isQuickPreview,
  onMessageUnmount,
}: OwnProps & StateProps) => {
  const {
    toggleMessageSelection,
    clickBotInlineButton,
    clickSuggestedMessageButton,
    rejectSuggestedPost,
    openSuggestedPostApprovalModal,
    disableContextMenuHint,
    animateUnreadReaction,
    focusMessage,
    markTypingDraftDone,
    markMessageListRead,
    markMentionsRead,
    markPollVotesRead,
    openThread,
    summarizeMessage,
    openBoostModal,
  } = getActions();

  const ref = useRef<HTMLDivElement>();
  const bottomMarkerRef = useRef<HTMLDivElement>();
  const quickReactionRef = useRef<HTMLDivElement>();

  const lang = useLang();
  const {
    id: messageId, chatId, forwardInfo, viaBotId, guestChatViaId, isTranscriptionError, factCheck,
    isTypingDraft, previousLocalId, fromRank,
  } = message;

  const isLocalOnly = isMessageLocalOnly(message);

  const [isTranscriptionHidden, setIsTranscriptionHidden] = useState(false);
  const [isPlayingDeleteAnimation, setIsPlayingDeleteAnimation] = useState(false);
  const [shouldPlayEffect, requestEffect, hideEffect] = useFlag();
  const [shouldPlayDiceEffect, requestDiceEffect, hideDiceEffect] = useFlag();
  const [isDeclineDialogOpen, openDeclineDialog, closeDeclineDialog] = useFlag();
  const [isShowingSummary, showSummary, hideSummary] = useFlag();
  const [declineReason, setDeclineReason] = useState('');
  const { isMobile, isTouchScreen } = useAppLayout();

  useOnIntersect(bottomMarkerRef, isTypingDraft || isLocalOnly ? undefined : observeIntersectionForBottom);

  const {
    isContextMenuOpen,
    contextMenuAnchor,
    contextMenuTarget,
    handleBeforeContextMenu,
    handleContextMenu: onContextMenu,
    handleContextMenuClose,
    handleContextMenuHide,
  } = useContextMenuHandlers(
    ref,
    (isTouchScreen && isInSelectMode) || isAccountFrozen || isNewsFeedPost,
    !IS_TAURI,
    IS_ANDROID,
    getIsMessageListReady,
  );

  useEffect(() => {
    if (isContextMenuOpen) {
      disableContextMenuHint();
    }
  }, [isContextMenuOpen, disableContextMenuHint]);

  const contextMenuAlbumMessage = album && contextMenuTarget
    ? album.messages.find(({ id }) => contextMenuTarget.closest(`#album-media-${getMessageHtmlId(id)}`))
    : undefined;

  const noAppearanceAnimation = appearanceOrder <= 0 || message.shouldSkipTypingAnimation;
  const [isShown, markShown] = useFlag(noAppearanceAnimation);
  useEffect(() => {
    if (noAppearanceAnimation) {
      return;
    }

    // Message appearance animation works only if this timeout is not cleared. Migrate to `sibling-index()` when baseline widely available.
    setTimeout(markShown, appearanceOrder * MESSAGE_APPEARANCE_DELAY);
  }, [appearanceOrder, noAppearanceAnimation]);

  useShowTransition({
    ref,
    isOpen: isShown || isJustAdded,
    noMountTransition: message.shouldSkipTypingAnimation || (noAppearanceAnimation && !isJustAdded),
    className: false,
  });

  useUnmountCleanup(() => {
    onMessageUnmount?.(messageId);
  });

  const hasSummary = Boolean(message.summaryLanguageCode);

  const isLocal = isMessageLocal(message);
  const isOwn = isOwnMessage(message);
  const isScheduled = messageListType === 'scheduled' || message.isScheduled;
  const messageReplyInfo = getMessageReplyInfo(message) || getEphemeralReplyInfo(message);
  const isEphemeralReply = messageReplyInfo?.type === 'ephemeral';
  const storyReplyInfo = getStoryReplyInfo(message);
  const readMetricsMessage = album?.mainMessage || message;
  const canReportReadMetrics = messageListType === 'thread'
    && !isQuickPreview
    && !isNewsFeedPost
    && !isLocal
    && !isLocalOnly
    && readMetricsMessage.viewsCount !== undefined;
  const hasMessageReply = isReplyToMessage(message) && !shouldHideReply
    && (!isEphemeralReply || Boolean(replyMessage))
    && (!isInDocumentGroup || isFirstInDocumentGroup);

  useMessageReadMetrics({
    messageRef: ref,
    containerRef,
    chatId,
    threadId,
    messageId: readMetricsMessage.id,
    isEnabled: canReportReadMetrics,
    isMessageListActive,
  });

  const { paidMedia } = getMessageContent(message);
  const { photo: paidMediaPhoto, video: paidMediaVideo } = getSingularPaidMedia(paidMedia);

  const {
    photo = paidMediaPhoto, video = paidMediaVideo, audio,
    voice, document, sticker, contact,
    invoice, location,
    action, game, storyData, giveaway,
    giveawayResults, todo, dice, widget,
  } = getMessageContent(message);

  const withVoiceTranscription = Boolean(!isTranscriptionHidden && (isTranscriptionError || transcribedText));

  const hasStoryReply = Boolean(storyReplyInfo) && !isNewsFeedPost;
  const hasThread = Boolean(repliesThreadInfo) && messageListType === 'thread';
  const isUnsupported = isMessageUnsupported(message);
  const isCustomShape = !withVoiceTranscription && getMessageCustomShape(message);
  const hasAnimatedEmoji = isCustomShape && (animatedEmoji || animatedCustomEmoji);
  const hasReactions = !isNewsFeedPost && reactionMessage?.reactions && !areReactionsEmpty(reactionMessage.reactions);
  const hasViaSender = Boolean(viaBotId || guestChatViaId);

  const asForwarded = (
    forwardInfo
    && (!isChatWithSelf || isScheduled)
    && !isRepliesChat
    && !forwardInfo.isLinkedChannelPost
    && !isAnonymousForwards
    && !hasViaSender
  ) || Boolean(storyData && !storyData.isMention);
  const canShowSenderBoosts = Boolean(sender && senderBoosts) && !asForwarded && isFirstInGroup;
  const isStoryMention = storyData?.isMention;
  const isRoundVideo = video?.mediaType === 'video' && video.isRound;
  const isAlbum = Boolean(album)
    && (
      (album.isPaidMedia && paidMedia!.extendedMedia.length > 1)
      || album.messages.length > 1
    ) && !album.messages.some((msg) => Object.keys(msg.content).length === 0);
  const isInDocumentGroupNotFirst = isInDocumentGroup && !isFirstInDocumentGroup;
  const isInDocumentGroupNotLast = isInDocumentGroup && !isLastInDocumentGroup;
  const isContextMenuShown = contextMenuAnchor !== undefined;
  const canShowActionButton = (
    !(isContextMenuShown || isInSelectMode || isForwarding)
    && !isInDocumentGroupNotLast
    && !isStoryMention
    && !isNewsFeedPost
  );
  const canFocus = !isNewsFeedPost && Boolean(isPinnedList
    || (forwardInfo
      && (forwardInfo.isChannelPost || isChatWithSelf || isRepliesChat || isAnonymousForwards)
      && forwardInfo.fromMessageId
    ));

  const hasFactCheck = Boolean(factCheck?.text);

  const hasForwardedCustomShape = asForwarded && isCustomShape;
  const hasSubheader = message.isEphemeral
    || hasMessageReply || hasStoryReply || hasForwardedCustomShape
    || Boolean(isShowingSummary && summary?.text);

  const selectMessage = useLastCallback((e?: React.MouseEvent<HTMLDivElement, MouseEvent>, groupedId?: string) => {
    if (isAccountFrozen || message.isEphemeral) return;
    toggleMessageSelection({
      messageId,
      groupedId,
      ...(e?.shiftKey && { withShift: true }),
      ...(isAlbum && { childMessageIds: album.messages.map(({ id }) => id) }),
    });
  });

  const messageSender = canShowSender ? sender : undefined;

  const shouldPreferOriginSender = forwardInfo
    && (isChatWithSelf || isRepliesChat || isAnonymousForwards || !messageSender);
  const avatarPeer = shouldPreferOriginSender ? originSender : messageSender;

  const messageColorPeer = asForwarded ? originSender : sender;
  const noUserColors = isOwn && !isCustomShape;

  const senderPeer = (forwardInfo || storyData) ? originSender : messageSender;
  const hasTtl = hasMessageTtl(message);

  const {
    handleMouseDown,
    handleClick,
    handleContextMenu,
    handleDoubleClick,
    handleContentDoubleClick,
    handleMouseMove,
    handleSendQuickReaction,
    handleMouseLeave,
    isSwiped,
    shouldRenderQuickReaction,
    isQuickReactionVisible,
    handleDocumentGroupMouseEnter,
  } = useOuterHandlers(
    selectMessage,
    ref,
    messageId,
    Boolean(isInSelectMode),
    Boolean(canReply),
    Boolean(isProtected),
    onContextMenu,
    handleBeforeContextMenu,
    chatId,
    isContextMenuShown,
    quickReactionRef,
    isInDocumentGroupNotLast,
    getIsMessageListReady,
    message.isEphemeral,
  );

  const {
    handleSenderClick,
    handleViaBotClick,
    handleGuestForClick,
    handleReplyClick,
    handleMediaClick,
    handleDocumentClick,
    handleAudioPlay,
    handleAlbumMediaClick,
    handlePhotoMediaClick,
    handleVideoMediaClick,
    handleMetaClick,
    handleTranslationClick,
    handleOpenThread,
    handleReadMedia,
    handleCancelUpload,
    handleGroupForward,
    handleForward,
    handleFocus,
    handleFocusForwarded,
    handleDocumentGroupSelectAll,
    handleStoryClick,
  } = useInnerHandlers({
    selectMessage,
    message,
    webPage,
    chatId,
    threadId,
    isInDocumentGroup,
    asForwarded,
    isScheduled,
    album,
    avatarPeer,
    senderPeer,
    botSender,
    guestFromSender,
    isTranslatingChat: Boolean(requestedChatTranslationLanguage),
    story: replyStory && 'content' in replyStory ? replyStory : undefined,
    isReplyPrivate,
    isRepliesChat,
    isSavedMessages: isChatWithSelf,
    lastPlaybackTimestamp,
    isNewsFeedPost,
  });

  useEffect(() => {
    if (hasSummary && isShowingSummary && !summary) {
      summarizeMessage({
        chatId,
        id: messageId,
        toLanguageCode: requestedTranslationLanguage,
        onError: hideSummary,
      });
    }
  }, [hasSummary, chatId, messageId, requestedTranslationLanguage, isShowingSummary, summary, hideSummary]);

  const handleEffectClick = useLastCallback((e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();

    requestEffect();
  });

  const handleFocusSelf = useLastCallback(() => {
    focusMessage({
      chatId,
      threadId,
      messageId,
      scrollTargetPosition: 'start',
      noHighlight: true,
    });
  });

  useEffect(() => {
    if (!isLastInList) {
      return;
    }

    if (withVoiceTranscription && transcribedText) {
      handleFocusSelf();
    }
  }, [isLastInList, transcribedText, withVoiceTranscription]);

  useEffect(() => {
    const isPartialAlbumDelete = message.isInAlbum && album?.messages.some((msg) => !msg.isDeleting);
    if (isPartialAlbumDelete) return;

    if (!message.isDeleting) {
      setIsPlayingDeleteAnimation(false);
      return;
    }

    setIsPlayingDeleteAnimation(true);
  // eslint-disable-next-line react-hooks-static-deps/exhaustive-deps -- Synchronize animation on `isDeleting` changes
  }, [message.isDeleting]);

  const textMessage = album?.hasMultipleCaptions ? undefined : (album?.captionMessage || message);
  const hasTextContent = textMessage && hasMessageText(textMessage);
  const hasText = hasTextContent || hasFactCheck;

  const containerClassName = buildClassName(
    'Message message-list-item',
    isFirstInGroup && 'first-in-group',
    isProtected && 'hide-on-print',
    isProtected ? 'is-protected' : 'allow-selection',
    isLastInGroup && 'last-in-group',
    isFirstInDocumentGroup && 'first-in-document-group',
    isLastInDocumentGroup && 'last-in-document-group',
    isLastInList && 'last-in-list',
    isOwn && 'own',
    Boolean(message.viewsCount) && 'has-views',
    message.isEdited && 'was-edited',
    hasMessageReply && 'has-reply',
    isContextMenuOpen && 'has-menu-open',
    isFocused && !noFocusHighlight && 'focused',
    isForwarding && 'is-forwarding',
    isPlayingDeleteAnimation && 'is-deleting',
    isInDocumentGroup && 'is-in-document-group',
    isAlbum && 'is-album',
    message.hasUnreadMention && 'has-unread-mention',
    isSelected && 'is-selected',
    isInSelectMode && 'is-in-selection-mode',
    isThreadTop && !withAvatar && 'is-thread-top',
    Boolean(message.inlineButtons) && !isNewsFeedPost && 'has-inline-buttons',
    isSwiped && 'is-swiped',
    isJustAdded && 'is-just-added',
    (hasActiveReactions || shouldPlayEffect) && 'has-active-effect',
    isStoryMention && 'is-story-mention',
    guestChatViaId && 'has-guest-avatar',
  );

  const text = textMessage && getMessageContent(textMessage).text;
  // As in the native clients, News shows photos and videos under the text
  const isNewsFeedGallery = Boolean(isNewsFeedPost && !paidMedia && (isAlbum || photo || (video && !isRoundVideo)));
  // Unsupported media can keep the flag, but its plate has no caption to put above it
  const isInvertedMedia = (Boolean(message.isInvertedMedia) || isNewsFeedGallery) && !isUnsupported;

  const replyToMsgId = messageReplyInfo?.replyToMsgId;
  const replyToPeerId = messageReplyInfo?.type === 'message' ? messageReplyInfo.replyToPeerId : undefined;
  const { peerId: storyReplyPeerId, storyId: storyReplyId } = storyReplyInfo || {};

  useEffect(() => {
    if ((sticker?.hasEffect || effect) && ((
      memoFirstUnreadIdRef?.current && messageId >= memoFirstUnreadIdRef.current
    ) || isLocal)) {
      requestEffect();
    }
  }, [effect, isLocal, memoFirstUnreadIdRef, messageId, sticker?.hasEffect]);

  useEffect(() => {
    if (dice && ((
      memoFirstUnreadIdRef?.current && messageId >= memoFirstUnreadIdRef.current
    ) || isLocal)) {
      requestDiceEffect();
    }
  }, [dice, memoFirstUnreadIdRef, messageId, isLocal]);

  const textForLanguageDetection = useMemo(() => textMessage && extractMessageText(textMessage)?.text, [textMessage]);
  const getDetectedLanguage = useTextLanguage(
    textForLanguageDetection,
    !(areTranslationsEnabled && shouldDetectChatLanguage) || isTypingDraft,
    getIsMessageListReady,
  );
  useDetectChatLanguage(message, getDetectedLanguage, !shouldDetectChatLanguage, getIsMessageListReady);
  // Only the context menu reads the language, so detection re-renders the message only while the menu is mounted
  const detectedLanguage = useDerivedState(
    () => (contextMenuAnchor ? getDetectedLanguage() : undefined),
    [contextMenuAnchor, getDetectedLanguage],
  );

  // A News post translates the caption of its album, which may be in another message than the main one
  const translationMessage = isNewsFeedPost && album?.captionMessage ? album.captionMessage : message;
  const shouldTranslate = isMessageTranslatable(translationMessage, !requestedChatTranslationLanguage);

  const isManualMessageTranslation = !requestedChatTranslationLanguage && requestedTranslationLanguage;
  const parsedManualTranslation = isManualMessageTranslation
    ? parseTranslationCacheKey(requestedTranslationLanguage) : undefined;
  const translationLanguageForHook = parsedManualTranslation?.languageCode || requestedChatTranslationLanguage;
  const translationToneForHook = parsedManualTranslation?.tone || requestedTranslationTone;

  const { isPending: isTranslationPending, translatedText, translatedRichMessage } = useMessageTranslation(
    messageTranslation, chatId, shouldTranslate ? translationMessage.id : undefined, translationLanguageForHook,
    translationToneForHook,
  );
  const isSummaryPending = Boolean(summary?.isPending);
  const isNewTextPending = isTranslationPending || isSummaryPending;
  const previousTranslatedText = usePreviousDeprecated(translatedText, Boolean(shouldTranslate));
  const previousTranslatedRichMessage = usePreviousDeprecated(translatedRichMessage, Boolean(shouldTranslate));

  useEffectWithPrevDeps(([prevIsShowingSummary]) => {
    if (summary?.text || (prevIsShowingSummary && !isShowingSummary)) {
      handleFocusSelf();
    }
  }, [isShowingSummary, summary?.text]);

  const currentTranslatedText = shouldTranslate ? translatedText || previousTranslatedText : undefined;
  const currentTranslatedRichMessage = shouldTranslate
    ? translatedRichMessage || (isTranslationPending !== false ? previousTranslatedRichMessage : undefined) : undefined;
  const forcedText = newsFeedCutText
    || (isShowingSummary && summary?.text)
    || (requestedTranslationLanguage ? currentTranslatedText : undefined);
  const forcedRichMessage = requestedTranslationLanguage ? currentTranslatedRichMessage : undefined;
  // Quote offsets refer to the original text, not a summary or translation
  const quoteToHighlight = forcedText || forcedRichMessage ? undefined : focusedQuote;
  const textRef = useRef<HTMLDivElement>();
  const richMessage = forcedRichMessage || textMessage?.content.richMessage;
  const shouldHighlight = Boolean(highlight || quoteToHighlight);
  const richQuoteTexts = useMemo(
    () => shouldHighlight && richMessage ? getRichQuoteTexts(richMessage.blocks) : undefined,
    [richMessage, shouldHighlight],
  );
  const quoteSelector = focusedTodoItemId !== undefined
    ? `.todo-list .Checkbox:has(input[value="${focusedTodoItemId}"]) .label, `
    + `.todo-list [data-todo-item-id="${focusedTodoItemId}"]`
    : focusedPollOption !== undefined ? `[data-poll-option="${btoa(focusedPollOption)}"]` : undefined;
  const highlightedText = forcedText?.text ?? textForLanguageDetection;
  useTextHighlight(textRef, { text: highlightedText, richTexts: richQuoteTexts, search: highlight });
  const getQuoteRange = useTextHighlight(quoteSelector ? ref : textRef, {
    text: highlightedText,
    richTexts: richQuoteTexts,
    quote: quoteToHighlight,
    quoteOffset: focusedQuoteOffset,
    quoteSelector,
  });

  const phoneCall = action?.type === 'phoneCall' ? action : undefined;

  const commentsThreadInfo = repliesThreadInfo?.isCommentsInfo ? repliesThreadInfo : undefined;
  const isLocalWithCommentButton = hasLinkedChat && isChannel && isLocal;

  const isMediaWithCommentButton = (commentsThreadInfo || isLocalWithCommentButton)
    && !isInDocumentGroupNotLast
    && messageListType === 'thread'
    && !noComments;
  const withCommentButton = (commentsThreadInfo || isLocalWithCommentButton)
    && !isInDocumentGroupNotLast && messageListType === 'thread'
    && !noComments;
  // Menu animations delay visibility updates, so chips mount their animated emoji before a reaction is picked there
  const withAnimatedReactions = hasActiveReactions || isContextMenuOpen;
  const withQuickReactionButton = !message.isEphemeral
    && !isTouchScreen && !phoneCall && !isInSelectMode && defaultReaction
    && !isInDocumentGroupNotLast && !isStoryMention && !hasTtl && !isAccountFrozen;

  const hasOutsideReactions = !withVoiceTranscription && hasReactions
    && (isCustomShape || (
      (photo || video || storyData || (location?.mediaType === 'geo')) && (!hasText || isInvertedMedia))
    );

  const { className: peerColorClass, style: peerColorStyle } = usePeerColor({
    peer: messageColorPeer,
    noUserColors,
    shouldReset: true,
    theme,
  });

  const hasWideMedia = Boolean(
    (photo || video || isAlbum || invoice?.extendedMedia || invoice?.photo)
    && ((text?.text.length || 0) > MIN_MESSAGE_LENGTH_FOR_WIDE_MEDIA || isMediaWithCommentButton),
  );
  const hasWidgetTimeOverlay = Boolean(widget && (!hasText || isInvertedMedia) && !hasReactions);
  const contentClassName = buildClassName(buildContentClassName(message, album, {
    poll,
    webPage,
    hasSubheader,
    isCustomShape,
    isLastInGroup,
    asForwarded,
    hasThread: (hasThread && !noComments) || withCommentButton,
    forceSenderName,
    hasCommentCounter: hasThread && repliesThreadInfo.messagesCount !== undefined
      && repliesThreadInfo.messagesCount > 0,
    hasBottomCommentButton: withCommentButton && !isCustomShape,
    hasActionButton: canForward || canFocus || (withCommentButton && isCustomShape),
    hasReactions,
    isGeoLiveActive: location?.mediaType === 'geoLive' && !isGeoLiveExpired(message),
    withVoiceTranscription,
    peerColorClass,
    hasOutsideReactions,
    isInvertedMedia,
  }), hasWideMedia && 'with-wide-media', hasWidgetTimeOverlay && 'widget-time-overlay',
  // The time takes the widget's corner on the interface's side, whatever the direction of the message's content
  hasWidgetTimeOverlay && lang.isRtl && 'widget-time-overlay-rtl');

  const withAppendix = !isNewsFeedPost && contentClassName.includes('has-appendix');
  const emojiSize = getCustomEmojiSize(text?.emojiOnlyCount);

  const paidMessageStarsInMeta = !isChatWithUser
    ? (isAlbum && paidMessageStars ? album.messages.length * paidMessageStars : paidMessageStars)
    : undefined;

  let metaPosition!: MetaPosition;
  if (phoneCall || isNewsFeedPost) {
    metaPosition = 'none';
  } else if (isInDocumentGroupNotLast) {
    metaPosition = 'none';
  } else if (isUnsupported) {
    // The plate replaces the text, so the meta stands over its corner, as on a sticker
    metaPosition = 'standalone';
  } else if (hasText && !webPage && !emojiSize && !isInvertedMedia) {
    metaPosition = 'in-text';
  } else if (isInvertedMedia && !emojiSize && (hasFactCheck || webPage)) {
    metaPosition = 'in-text';
  } else {
    metaPosition = 'standalone';
  }

  let reactionsPosition!: ReactionsPosition;
  if (hasReactions) {
    if (hasOutsideReactions) {
      reactionsPosition = 'outside';
    } else if (asForwarded) {
      metaPosition = 'standalone';
      reactionsPosition = 'inside';
    } else {
      reactionsPosition = 'inside';
    }
  } else {
    reactionsPosition = 'none';
  }

  const quickReactionPosition: QuickReactionPosition = isCustomShape ? 'in-meta' : 'in-content';

  useEnsureMessage(
    replyToPeerId || chatId,
    replyToMsgId,
    replyMessage,
    message.id,
    shouldHideReply || isReplyPrivate || isEphemeralReply,
  );

  useEnsureStory(
    storyReplyPeerId || chatId,
    storyReplyId,
    replyStory,
  );

  useFocusMessageListElement({
    elementRef: ref,
    isFocused,
    focusDirection,
    noFocusHighlight,
    isResizingContainer,
    isJustAdded,
    isQuotePending: Boolean(quoteToHighlight && richMessage?.isPart),
    getQuoteRange,
    scrollTargetPosition,
  });

  const viaBusinessBotTitle = viaBusinessBot ? getPeerFullTitle(lang, viaBusinessBot) : undefined;

  const canShowPostAuthor = !message.senderId;
  const signature = viaBusinessBotTitle || (canShowPostAuthor && message.postAuthorTitle)
    || ((asForwarded || isChatWithSelf) && forwardInfo?.postAuthorTitle)
    || undefined;

  useEffect(() => {
    if (isTypingDraft || isLocalOnly) {
      return;
    }

    const shouldMarkTypingDraftRead = Boolean(
      message.wasTypingDraft
      && !isQuickPreview
      && !isOwn
      && memoFirstUnreadIdRef?.current
      && messageId >= memoFirstUnreadIdRef.current,
    );

    let unreadMentionIds: number[] = [];
    if (message.hasUnreadMention) {
      unreadMentionIds = [messageId];
    }

    if (album) {
      unreadMentionIds = album.messages.filter((msg) => msg.hasUnreadMention).map((msg) => msg.id);
    }

    // Most messages have nothing to mark, so they skip the layout read
    if (!shouldMarkTypingDraftRead && !hasUnreadReaction && !hasUnreadPollVote && !unreadMentionIds.length) return;

    const bottomMarker = bottomMarkerRef.current;
    if (!bottomMarker || !isElementInViewport(bottomMarker)) return;

    if (shouldMarkTypingDraftRead) {
      markMessageListRead({ maxId: messageId });
    }

    if (hasUnreadReaction) {
      animateUnreadReaction({ chatId, messageIds: [messageId] });
    }

    if (hasUnreadPollVote) {
      markPollVotesRead({ chatId, messageIds: [messageId] });
    }

    if (unreadMentionIds.length) {
      markMentionsRead({ chatId, messageIds: unreadMentionIds });
    }
  }, [
    hasUnreadReaction,
    hasUnreadPollVote,
    album,
    chatId,
    isQuickPreview,
    isOwn,
    isTypingDraft,
    isLocalOnly,
    markMessageListRead,
    messageId,
    memoFirstUnreadIdRef,
    animateUnreadReaction,
    markPollVotesRead,
    message.hasUnreadMention,
    message.wasTypingDraft,
  ]);

  const extraPadding = asForwarded && !isCustomShape ? 28 : 0;

  const sizeCalculations = useMemo(() => {
    let style = '';

    if (sticker && !hasSubheader) {
      const { width } = getStickerDimensions(sticker, isMobile);
      style = `width: ${width + extraPadding}px`;
    }

    return style;
  }, [
    extraPadding, hasSubheader, isMobile, sticker,
  ]);

  const contentStyle = buildStyle(peerColorStyle, sizeCalculations);

  const handleTypingAnimationEnd = useLastCallback(() => {
    if (!isTypingDraft || !previousLocalId) {
      return;
    }

    markTypingDraftDone({ chatId, messageId });
  });

  function renderMessageText() {
    if (!textMessage) return undefined;

    if (textMessage.content.richMessage) {
      const isAtBubbleTop = !hasMessageMedia(textMessage) && !webPage && !asForwarded && !hasSubheader
        && !shouldRenderSenderName();

      return (
        <MessageRichText
          message={textMessage}
          forcedRichMessage={forcedRichMessage}
          focusedQuote={quoteToHighlight}
          focusedQuoteOffset={focusedQuoteOffset}
          isOwn={isOwn}
          noAvatars={noAvatars}
          canAutoLoadMedia={canAutoLoadMedia}
          isProtected={isProtected}
          isMediaNsfw={isMediaNsfw}
          noPlaylist={isScheduled}
          isScheduled={isScheduled}
          canCheckListItems={!isInSelectMode && !isPinnedList && !isQuickPreview && !isAccountFrozen}
          isAtBubbleTop={isAtBubbleTop}
          theme={theme}
          observeIntersectionForLoading={observeIntersectionForLoading}
          observeIntersectionForPlaying={observeIntersectionForPlaying}
          threadId={threadId}
        />
      );
    }

    return (
      <MessageText
        messageOrStory={textMessage}
        forcedText={forcedText}
        className={isNewTextPending ? 'text-loading' : undefined}
        emojiSize={emojiSize}
        isProtected={isProtected}
        observeIntersectionForLoading={observeIntersectionForLoading}
        observeIntersectionForPlaying={observeIntersectionForPlaying}
        withTranslucentThumbs={isCustomShape}
        isInSelectMode={isInSelectMode}
        canBeEmpty={hasFactCheck || isTypingDraft}
        maxTimestamp={maxTimestamp}
        threadId={threadId}
        shouldAnimateTyping={isTypingDraft}
        noInitialTypingAnimation={message.shouldSkipTypingAnimation}
        canAnimateTextStreaming={canAnimateTextStreaming}
        onTypingAnimationEnd={handleTypingAnimationEnd}
      />
    );
  }

  const renderQuickReactionButton = useCallback(() => {
    if (!defaultReaction) return undefined;

    return (
      <div
        className={buildClassName(
          'quick-reaction',
          'no-selection',
          isQuickReactionVisible && !hasActiveReactions && 'visible',
        )}
        onClick={handleSendQuickReaction}
        ref={quickReactionRef}
      >
        <ReactionStaticEmoji
          reaction={defaultReaction}
          size={QUICK_REACTION_SIZE}
          availableReactions={availableReactions}
          observeIntersection={observeIntersectionForPlaying}
        />
      </div>
    );
  }, [
    hasActiveReactions, availableReactions, defaultReaction, handleSendQuickReaction, isQuickReactionVisible,
    observeIntersectionForPlaying,
  ]);

  function renderReactionsAndMeta() {
    const meta = (
      <MessageMeta
        message={message}
        isPinned={isPinned}
        withFullDate={isChatWithSelf && !isOwn}
        isMessagePrimaryEditedDateEnabled={isMessagePrimaryEditedDateEnabled}
        noReplies={noReplies}
        repliesThreadInfo={repliesThreadInfo}
        outgoingStatus={outgoingStatus}
        signature={signature}
        withReactionOffset={reactionsPosition === 'inside'}
        renderQuickReactionButton={
          withQuickReactionButton && shouldRenderQuickReaction && quickReactionPosition === 'in-meta'
            ? renderQuickReactionButton
            : undefined
        }
        availableReactions={availableReactions}
        isTranslated={Boolean(requestedTranslationLanguage && (currentTranslatedText || currentTranslatedRichMessage))}
        effectEmoji={effect?.emoticon}
        onClick={handleMetaClick}
        onEffectClick={handleEffectClick}
        onTranslationClick={handleTranslationClick}
        onOpenThread={handleOpenThread}
        paidMessageStars={paidMessageStarsInMeta}
      />
    );

    if (reactionsPosition !== 'inside') {
      return meta;
    }

    return (
      <Reactions
        message={reactionMessage!}
        threadId={threadId}
        metaChildren={meta}
        availableReactions={availableReactions}
        withAnimatedEmoji={withAnimatedReactions}
        observeIntersection={observeIntersectionForPlaying}
        noRecentReactors={isChannel}
        tags={tags}
        isCurrentUserPremium={isPremium}
        isAccountFrozen={isAccountFrozen}
      />
    );
  }

  function renderContent() {
    const className = buildClassName(
      'content-inner',
      asForwarded && 'forwarded-message',
      hasForwardedCustomShape && 'forwarded-custom-shape',
      hasSubheader && 'with-subheader',
    );
    const hasCustomAppendix = !isNewsFeedPost && isLastInGroup
      && (!hasText || (isInvertedMedia && !hasFactCheck && reactionsPosition !== 'inside')) && !withCommentButton;
    const textContentClass = buildClassName(
      'text-content',
      'clearfix',
      metaPosition === 'in-text' && 'with-meta',
      outgoingStatus && 'with-outgoing-icon',
    );
    const shouldReadMedia = !hasTtl || !isOwn || isChatWithSelf;
    let ephemeralBotName: string | undefined;
    if (isLocalOnly && message.isOutgoing) {
      if (!ephemeralBot) {
        ephemeralBotName = lang('Bot');
      } else if (ephemeralBot.hasUsername) {
        ephemeralBotName = `@${getMainUsername(ephemeralBot)}`;
      } else {
        ephemeralBotName = getPeerFullTitle(lang, ephemeralBot);
      }
    }

    return (
      <div className={className} onDoubleClick={handleContentDoubleClick} dir="auto">
        {!asForwarded && shouldRenderSenderName() && renderSenderName()}
        {hasSubheader && (
          <div className="message-subheader">
            {message.isEphemeral && (
              <BadgeButton className="ephemeral-header">
                <Icon name="eye-outline" />
                <span dir="auto">
                  {message.isOutgoing && isLocalOnly
                    ? lang('EphemeralOnlyVisibleToBot', { bot: ephemeralBotName! })
                    : lang('EphemeralOnlyVisible')}
                </span>
              </BadgeButton>
            )}
            {hasForwardedCustomShape && (
              <div className="forward-custom-shape-subheader">
                <div className="message-title">
                  {renderForwardTitle()}
                </div>
                {renderSenderName(true, true)}
              </div>
            )}
            {hasMessageReply && (
              <EmbeddedMessage
                message={replyMessage}
                replyInfo={messageReplyInfo}
                noUserColors={noUserColors}
                isProtected={isProtected}
                sender={replyMessageSender}
                senderChat={replyMessageChat}
                forwardSender={replyMessageForwardSender}
                translation={replyMessageTranslation}
                isMediaNsfw={isReplyMediaNsfw}
                requestedChatTranslationLanguage={requestedChatTranslationLanguage}
                requestedChatTranslationTone={requestedTranslationTone}
                observeIntersectionForLoading={observeIntersectionForLoading}
                observeIntersectionForPlaying={observeIntersectionForPlaying}
                onClick={message.isEphemeral ? undefined : handleReplyClick}
              />
            )}
            {hasStoryReply && (
              <EmbeddedStory
                story={replyStory}
                sender={storySender}
                noUserColors={noUserColors}
                isProtected={isProtected}
                observeIntersectionForLoading={observeIntersectionForLoading}
                observeIntersectionForPlaying={observeIntersectionForPlaying}
                onClick={handleStoryClick}
              />
            )}
            {hasSummary && isShowingSummary && !summary?.isPending && (
              <PeerColorWrapper
                className="message-summary"
                onClick={hideSummary}
              >
                <Sparkles preset="button" className="message-summary-sparkles" />
                <span className="message-summary-title">
                  {lang('MessageSummaryTitle')}
                </span>
                <span className="message-summary-description">
                  {lang('MessageSummaryDescription')}
                </span>
              </PeerColorWrapper>
            )}
          </div>
        )}
        {sticker && observeIntersectionForLoading && observeIntersectionForPlaying && (
          <Sticker
            message={message}
            observeIntersection={observeIntersectionForLoading}
            observeIntersectionForPlaying={observeIntersectionForPlaying}
            shouldLoop={shouldLoopStickers}
            shouldPlayEffect={shouldPlayEffect}
            withEffect={withAnimatedEffects}
            isMediaNsfw={isMediaNsfw}
            onStopEffect={hideEffect}
          />
        )}
        {hasAnimatedEmoji && animatedCustomEmoji && (
          <AnimatedCustomEmoji
            customEmojiId={animatedCustomEmoji}
            withEffects={withAnimatedEffects && isChatWithUser && !effect}
            isOwn={isOwn}
            observeIntersection={observeIntersectionForLoading}
            forceLoadPreview={isLocal}
            messageId={messageId}
            chatId={chatId}
            activeEmojiInteractions={activeEmojiInteractions}
          />
        )}
        {hasAnimatedEmoji && animatedEmoji && (
          <AnimatedEmoji
            emoji={animatedEmoji}
            withEffects={withAnimatedEffects && isChatWithUser && !effect}
            isOwn={isOwn}
            observeIntersection={observeIntersectionForLoading}
            forceLoadPreview={isLocal}
            messageId={messageId}
            chatId={chatId}
            activeEmojiInteractions={activeEmojiInteractions}
          />
        )}
        {withAnimatedEffects && effect && !isLocal && (
          <MessageEffect
            shouldPlay={shouldPlayEffect}
            messageId={message.id}
            isMirrored={!message.isOutgoing}
            effect={effect}
            observeIntersectionForLoading={observeIntersectionForLoading}
            observeIntersectionForPlaying={observeIntersectionForPlaying}
            onStop={hideEffect}
          />
        )}
        {phoneCall && (
          <MessagePhoneCall
            message={message}
            phoneCall={phoneCall}
            chatId={chatId}
          />
        )}
        {!isAlbum && isRoundVideo && (
          <RoundVideo
            message={message}
            className={withVoiceTranscription ? 'under-transcription' : undefined}
            threadId={threadId}
            isInScheduled={isScheduled}
            observeIntersection={observeIntersectionForLoading}
            canAutoLoad={canAutoLoadMedia}
            isDownloading={isDownloading}
            onReadMedia={shouldReadMedia ? handleReadMedia : undefined}
            onHideTranscription={setIsTranscriptionHidden}
            isTranscriptionError={isTranscriptionError}
            isTranscribed={Boolean(transcribedText)}
            canTranscribe={canTranscribeVoice && !hasTtl}
            isTranscriptionHidden={isTranscriptionHidden}
            isTranscribing={isTranscribing}
          />
        )}
        {(audio || voice || withVoiceTranscription) && (
          <Audio
            theme={theme}
            message={message}
            variant="inline"
            threadId={threadId}
            isInScheduled={isScheduled}
            noPlaylist={isScheduled}
            uploadProgress={uploadProgress}
            isSelectable={isInDocumentGroup}
            isSelected={isSelected}
            noAvatars={noAvatars}
            onPlay={handleAudioPlay}
            onReadMedia={voice && shouldReadMedia ? handleReadMedia : undefined}
            onCancelUpload={handleCancelUpload}
            isDownloading={isDownloading}
            isTranscribing={isTranscribing}
            isTranscriptionHidden={isTranscriptionHidden}
            isTranscribed={Boolean(transcribedText)}
            isTranscriptionError={isTranscriptionError}
            canDownload={!isProtected}
            onHideTranscription={setIsTranscriptionHidden}
            canTranscribe={canTranscribeVoice && !hasTtl}
          />
        )}
        {document && (
          <Document
            document={document}
            message={message}
            observeIntersection={observeIntersectionForLoading}
            canAutoLoad={canAutoLoadMedia}
            autoLoadFileMaxSizeMb={autoLoadFileMaxSizeMb}
            uploadProgress={uploadProgress}
            isSelectable={isInDocumentGroup}
            isSelected={isSelected}
            onMediaClick={handleDocumentClick}
            onCancelUpload={handleCancelUpload}
            isDownloading={isDownloading}
            shouldWarnAboutFiles={shouldWarnAboutFiles}
            isMediaNsfw={isMediaNsfw}
          />
        )}
        {storyData && !isStoryMention && (
          <Story
            message={message}
            isProtected={isProtected}
          />
        )}
        {isStoryMention && <StoryMention message={message} />}
        {contact && (
          <Contact contact={contact} noUserColors={isOwn} />
        )}
        {poll && (
          <Poll
            key={poll.summary.id}
            chatId={chatId}
            messageId={messageId}
            isNewsFeedPost={isNewsFeedPost}
            isMediaNsfw={isMediaNsfw}
            poll={poll}
            messageText={text}
            theme={theme}
            isInScheduled={isScheduled}
            observeIntersectionForLoading={observeIntersectionForLoading}
            observeIntersectionForPlaying={observeIntersectionForPlaying}
          />
        )}
        {todo && (
          <TodoList message={message} todoList={todo} />
        )}
        {(giveaway || giveawayResults) && (
          <Giveaway message={message} />
        )}
        {game && (
          <Game
            message={message}
            threadId={threadId}
            canAutoLoadMedia={canAutoLoadMedia}
          />
        )}
        {dice && (
          <DiceWrapper
            canSendDice={canSendStickers}
            isLocal={isLocal}
            dice={dice}
            isOutgoing={isOwn}
            canPlayWinEffect={shouldPlayDiceEffect}
            onEffectPlayed={hideDiceEffect}
          />
        )}
        {invoice?.extendedMedia && (
          <InvoiceMediaPreview
            message={message}
            isConnected={isConnected}
          />
        )}

        {withVoiceTranscription && (
          <p
            className={buildClassName(
              'transcription',
              !isTranscriptionHidden && isTranscriptionError && 'transcription-error',
            )}
            dir="auto"
          >
            {(isTranscriptionError ? lang('NoWordsRecognized') : (
              isTranscribing && transcribedText ? <DotAnimation content={transcribedText} /> : transcribedText
            ))}
          </p>
        )}

        {isInvertedMedia && renderInvertedMediaContent(hasCustomAppendix)}

        {!isInvertedMedia && (
          <>
            {renderInvertibleMediaContent(hasCustomAppendix)}
            {isUnsupported && (
              <UnsupportedPlate
                className="unsupported-plate"
                title={lang('UnsupportedMessageTitle')}
                text={lang('MessageUnsupported')}
              />
            )}
            {hasText && !hasAnimatedEmoji && !isUnsupported && (
              <div className={textContentClass} dir="auto" ref={textRef}>
                {renderMessageText()}
                {newsFeedCutText && renderNewsFeedShowMore()}
                {hasFactCheck && (
                  <FactCheck factCheck={factCheck} isToggleDisabled={isInSelectMode} />
                )}
                {metaPosition === 'in-text' && renderReactionsAndMeta()}
              </div>
            )}
            {renderWebPage()}
          </>
        )}

        {invoice && !invoice.extendedMedia && (
          <Invoice
            message={message}
            shouldAffectAppendix={hasCustomAppendix && !hasReactions}
            isInSelectMode={isInSelectMode}
            isSelected={isSelected}
            theme={theme}
          />
        )}
        {location && (
          <Location
            message={message}
            isInSelectMode={isInSelectMode}
            isSelected={isSelected}
            theme={theme}
            peer={sender}
          />
        )}
      </div>
    );
  }

  function renderInvertedMediaContent(hasCustomAppendix: boolean) {
    const textContentClass = buildClassName(
      'text-content',
      'clearfix',
    );
    const footerClass = buildClassName(
      'text-content',
      'clearfix',
      metaPosition === 'in-text' && 'with-meta',
      outgoingStatus && 'with-outgoing-icon',
    );

    const hasMediaAfterText = isAlbum || widget || (!isAlbum && photo) || (!isAlbum && video && !isRoundVideo);
    const hasContentAfterText = hasMediaAfterText || (!hasAnimatedEmoji && hasFactCheck);
    const isMetaInText = metaPosition === 'in-text';

    return (
      <>
        {renderWebPage()}
        {hasText && !hasAnimatedEmoji && (
          <div className={textContentClass} dir="auto" ref={textRef}>
            {renderMessageText()}
            {newsFeedCutText && renderNewsFeedShowMore()}
            {!hasContentAfterText && isMetaInText && renderReactionsAndMeta()}
          </div>
        )}

        {hasContentAfterText && (
          <>
            {renderInvertibleMediaContent(hasCustomAppendix)}
            {!hasAnimatedEmoji && (
              <div className={footerClass} dir="auto">
                {hasFactCheck && (
                  <FactCheck factCheck={factCheck} isToggleDisabled={isInSelectMode} />
                )}
                {isMetaInText && renderReactionsAndMeta()}
              </div>
            )}
          </>
        )}

      </>
    );
  }

  function renderNewsFeedShowMore() {
    return (
      <button type="button" className="news-feed-show-more" onClick={onNewsFeedTextExpand}>
        {lang('ShowMore')}
      </button>
    );
  }

  function renderWebPage() {
    const messageWebPage = getMessageWebPage(message);
    if (!messageWebPage || !webPage) return undefined;
    return (
      <WebPage
        messageWebPage={messageWebPage}
        webPage={webPage}
        message={message}
        observeIntersectionForLoading={observeIntersectionForLoading}
        observeIntersectionForPlaying={observeIntersectionForPlaying}
        noAvatars={noAvatars}
        canAutoLoad={canAutoLoadMedia}
        canAutoPlay={canAutoPlayMedia}
        isDownloading={isDownloading}
        isProtected={isProtected}
        isMediaNsfw={isMediaNsfw}
        theme={theme}
        story={webPageStory}
        isConnected={isConnected}
        lastPlaybackTimestamp={lastPlaybackTimestamp}
        backgroundEmojiId={messageColorPeer?.color?.backgroundEmojiId}
        shouldWarnAboutFiles={shouldWarnAboutFiles}
        autoLoadFileMaxSizeMb={autoLoadFileMaxSizeMb}
        onAudioPlay={handleAudioPlay}
        onMediaClick={handleMediaClick}
        onDocumentClick={handleDocumentClick}
        onCancelMediaTransfer={handleCancelUpload}
      />
    );
  }

  function renderInvertibleMediaContent(hasCustomAppendix: boolean) {
    const content = (
      <>
        {widget && (
          <Widget
            message={message}
            theme={theme}
            isInSelectMode={isInSelectMode}
            isProtected={isProtected}
            isActive={isMessageListActive}
            canReply={canReply}
            hasHeader={Boolean(asForwarded || hasSubheader || shouldRenderSenderName() || (isInvertedMedia && hasText))}
            hasTimeOverlay={hasWidgetTimeOverlay}
            observeIntersectionForLoading={observeIntersectionForLoading}
            observeIntersectionForPlaying={observeIntersectionForPlaying}
            isPreview={isPreview}
          />
        )}
        {isAlbum && observeIntersectionForLoading && (
          <Album
            album={album}
            observeIntersection={observeIntersectionForLoading}
            isOwn={isOwn}
            isProtected={isProtected}
            hasCustomAppendix={hasCustomAppendix}
            noSelectControls={isNewsFeedPost}
            onMediaClick={handleAlbumMediaClick}
          />
        )}
        {!isAlbum && photo && (
          <Photo
            photo={photo}
            isOwn={isOwn}
            observeIntersection={observeIntersectionForLoading}
            canAutoLoad={canAutoLoadMedia}
            uploadProgress={uploadProgress}
            shouldAffectAppendix={hasCustomAppendix}
            isDownloading={isDownloading}
            isProtected={isProtected}
            theme={theme}
            isMediaNsfw={isMediaNsfw}
            onClick={handlePhotoMediaClick}
            onCancelUpload={handleCancelUpload}
          />
        )}
        {!isAlbum && video && !isRoundVideo && (
          <Video
            video={video}
            observeIntersectionForLoading={observeIntersectionForLoading}
            observeIntersectionForPlaying={observeIntersectionForPlaying}
            canAutoLoad={canAutoLoadMedia}
            canAutoPlay={canAutoPlayMedia}
            uploadProgress={uploadProgress}
            isDownloading={isDownloading}
            isProtected={isProtected}
            isMediaNsfw={isMediaNsfw}
            lastPlaybackTimestamp={lastPlaybackTimestamp}
            onClick={handleVideoMediaClick}
            onCancelUpload={handleCancelUpload}
          />
        )}
      </>
    );

    if (paidMedia) {
      return (
        <PaidMediaOverlay chatId={chatId} messageId={messageId} paidMedia={paidMedia} isOutgoing={isOwn}>
          {content}
        </PaidMediaOverlay>
      );
    }

    return content;
  }

  function shouldRenderSenderName() {
    const media = photo || video || location || paidMedia;
    return (asForwarded || !isNewsFeedPost) && !(isCustomShape && !hasViaSender) && (
      (withSenderName && !media) || asForwarded || viaBotId
      || (guestChatViaId && isFirstInGroup) || forceSenderName
    ) && !isInDocumentGroupNotFirst && !(hasMessageReply && isCustomShape);
  }

  function renderForwardTitle() {
    return (
      <span className="forward-title-container">
        {asForwarded && (
          <Icon name={forwardInfo?.hiddenUserName ? 'forward' : 'share-filled'} />
        )}
        {asForwarded && (
          <span className="forward-title">
            {lang('ForwardedFrom')}
          </span>
        )}
      </span>
    );
  }

  const handleInlineButtonClick = useLastCallback((button: ApiKeyboardButton) => {
    clickBotInlineButton({
      chatId,
      messageId: message.id,
      threadId,
      button,
    });
  });

  const handleLocalInlineButtonClick = useLastCallback((button: ApiKeyboardButton) => {
    if (button.action.type === 'openThread') {
      openThread({
        chatId,
        threadId: messageTopic!.id,
      });
      return;
    }

    if (button.action.type === 'suggestedMessage') {
      if (button.action.buttonType === 'approve') {
        openSuggestedPostApprovalModal({
          chatId,
          messageId: message.id,
        });
        return;
      }

      if (button.action.buttonType === 'decline') {
        openDeclineDialog();
        return;
      }

      clickSuggestedMessageButton({
        chatId,
        messageId: message.id,
        button: { ...button, action: button.action },
      });
      return;
    }
  });

  const handleSenderBoostsClick = useLastCallback((e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    openBoostModal({ chatId, booster: { peerId: sender!.id, boosts: senderBoosts! } });
  });

  const handleDeclineReasonChange = useLastCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setDeclineReason(e.target.value);
  });

  const handleDeclineConfirm = useLastCallback(() => {
    rejectSuggestedPost({
      chatId,
      messageId: message.id,
      rejectComment: declineReason.trim() || undefined,
    });
    closeDeclineDialog();
    setDeclineReason('');
  });

  function renderSenderName(
    shouldSkipRenderForwardTitle: boolean = false, shouldSkipRenderAdminTitle: boolean = false,
  ) {
    let senderTitle;
    if (senderPeer && !(isCustomShape && hasViaSender)) {
      senderTitle = getPeerFullTitle(lang, senderPeer);
    } else if (forwardInfo?.hiddenUserName) {
      senderTitle = forwardInfo.hiddenUserName;
    } else if (storyData && originSender) {
      senderTitle = getPeerFullTitle(lang, originSender);
    }
    const senderEmojiStatus = senderPeer && 'emojiStatus' in senderPeer && senderPeer.emojiStatus;
    const senderIsPremium = senderPeer && 'isPremium' in senderPeer && senderPeer.isPremium;
    const guestFromSenderTitle = guestFromSender ? getPeerTitle(lang, guestFromSender) : undefined;

    const shouldRenderForwardAvatar = asForwarded && senderPeer;
    const adminTitle = (!shouldSkipRenderAdminTitle && !signature) ? (forwardInfo?.isLinkedChannelPost ? (
      <span className="admin-title" dir="auto">{lang('DiscussChannel')}</span>
    ) : message.postAuthorTitle && isGroup && !asForwarded ? (
      <span className="admin-title" dir="auto">{message.postAuthorTitle}</span>
    ) : (isSenderChatMember || fromRank) && sender && !asForwarded ? (
      <RankBadge
        chatId={chatId}
        userId={sender.id}
        isAdmin={isSenderAdmin}
        isOwner={isSenderOwner}
        rank={senderRank || fromRank}
        className="admin-title-badge"
        isClickable
      />
    ) : undefined) : undefined;

    return (
      <div className="message-title" dir="ltr">
        {(senderTitle || asForwarded) ? (
          <span
            className={buildClassName(
              'message-title-name-container',
              forwardInfo?.hiddenUserName ? 'sender-hidden' : 'interactive',
            )}
            dir="ltr"
          >
            {!shouldSkipRenderForwardTitle && renderForwardTitle()}
            <span className="message-title-name">
              {storyData && <Icon name="play-story" />}
              {shouldRenderForwardAvatar && (
                <Avatar
                  className="forward-avatar"
                  peer={senderPeer}
                  size="micro"
                />
              )}
              <span
                className="sender-title"
                onClick={handleSenderClick}
              >
                {senderTitle ? renderText(senderTitle) : (asForwarded ? NBSP : undefined)}
              </span>
              {!asForwarded && senderEmojiStatus && (
                <CustomEmoji
                  documentId={senderEmojiStatus.documentId}
                  className="no-selection"
                  loopLimit={EMOJI_STATUS_LOOP_LIMIT}
                  observeIntersectionForLoading={observeIntersectionForLoading}
                  observeIntersectionForPlaying={observeIntersectionForPlaying}
                />
              )}
              {!asForwarded && !senderEmojiStatus && senderIsPremium && <StarIcon />}
              {senderPeer?.fakeType && <FakeIcon fakeType={senderPeer.fakeType} />}
            </span>
          </span>
        ) : (!botSender && !guestFromSender) ? (
          NBSP
        ) : undefined}
        {botSender?.hasUsername && (
          <span className="interactive via-sender">
            <span className="via">{lang('ViaBot')}</span>
            <span
              className="sender-title"
              onClick={handleViaBotClick}
            >
              {renderText(`@${getMainUsername(botSender)}`)}
            </span>
          </span>
        )}
        {guestFromSenderTitle && (
          <span className="interactive via-sender">
            <span className="via">{lang('ForBot')}</span>
            <span
              className="sender-title"
              onClick={handleGuestForClick}
            >
              {renderText(guestFromSenderTitle)}
            </span>
          </span>
        )}
        <div className="title-spacer" />
        {(adminTitle || canShowSenderBoosts) && (
          <span className="message-title-meta">
            {adminTitle}
            {canShowSenderBoosts && (
              <BadgeButton
                className="sender-boosts"
                isPlain
                isNestedControl
                ariaLabel={lang('AriaLabelSenderBoosts', { count: senderBoosts }, { pluralValue: senderBoosts! })}
                onClick={handleSenderBoostsClick}
              >
                <Icon name={senderBoosts! > 1 ? 'boosts' : 'boost'} />
                {senderBoosts! > 1 ? senderBoosts : undefined}
              </BadgeButton>
            )}
          </span>
        )}
      </div>
    );
  }

  const forwardAuthor = isGroup && asForwarded ? message.postAuthorTitle : undefined;
  const shouldRenderSuggestedPostButtons = message.suggestedPostInfo
    && !message.isOutgoing && !message.suggestedPostInfo.isAccepted && !message.suggestedPostInfo.isRejected;

  const isSuggestedPostExpired = (() => {
    if (!message.suggestedPostInfo?.scheduleDate || !minFutureTime) return false;
    const now = getServerTime();
    return message.suggestedPostInfo.scheduleDate <= now + minFutureTime;
  })();

  const suggestedPostButtons: ApiKeyboardButton[][] | undefined = useMemo(() => {
    if (!shouldRenderSuggestedPostButtons) return undefined;
    return [
      [
        {
          action: { type: 'suggestedMessage', buttonType: 'decline' },
          text: lang('SuggestedPostDecline'),
        },
        {
          action: { type: 'suggestedMessage', buttonType: 'approve', disabled: isSuggestedPostExpired },
          text: lang('SuggestedPostApprove'),
        },
      ],
      [
        {
          action: { type: 'suggestedMessage', buttonType: 'suggestChanges' },
          text: lang('SuggestedPostSuggestChanges'),
        },
      ],
    ];
  }, [isSuggestedPostExpired, lang, shouldRenderSuggestedPostButtons]);

  const openThreadButtons: ApiKeyboardButton[][] | undefined = useMemo(() => {
    if (!isBotForum || message.inlineButtons || !messageTopic || !isLastInList ||
      threadId !== MAIN_THREAD_ID
    ) return undefined;

    return [
      [{
        action: { type: 'openThread' },
        text: lang('BotForumContinueThreadButton'),
      }],
    ];
  }, [isBotForum, lang, message.inlineButtons, messageTopic, isLastInList, threadId]);

  const additionalInlineButtons = suggestedPostButtons || openThreadButtons;

  return (
    <div
      ref={ref}
      id={getMessageHtmlId(message.id)}
      className={containerClassName}
      data-message-id={messageId}
      data-testid="message"
      onCopy={isProtected ? stopEvent : undefined}
      onMouseDown={!isNewsFeedPost ? handleMouseDown : undefined}
      onClick={!isNewsFeedPost ? handleClick : undefined}
      onContextMenu={!isNewsFeedPost ? handleContextMenu : undefined}
      onDoubleClick={!isNewsFeedPost ? handleDoubleClick : undefined}
      onMouseEnter={isInDocumentGroupNotLast ? handleDocumentGroupMouseEnter : undefined}
      onMouseMove={withQuickReactionButton ? handleMouseMove : undefined}
      onMouseLeave={(withQuickReactionButton || isInDocumentGroupNotLast) ? handleMouseLeave : undefined}
    >
      <div
        ref={bottomMarkerRef}
        className="bottom-marker"
        data-message-id={messageId}
        data-last-message-id={album ? album.messages[album.messages.length - 1].id : undefined}
        data-album-main-id={album ? album.mainMessage.id : undefined}
        data-has-unread-mention={message.hasUnreadMention || undefined}
        data-has-unread-poll-vote={hasUnreadPollVote || undefined}
        data-has-unread-reaction={hasUnreadReaction || undefined}
        data-is-pinned={isPinned || undefined}
        data-should-update-views={message.viewsCount !== undefined}
      />
      {!isInDocumentGroup && (
        <div className="message-select-control no-selection">
          {isSelected && <Icon name="check" className="message-select-control-icon" />}
        </div>
      )}
      {isLastInDocumentGroup && (
        <div
          className={buildClassName(
            'message-select-control group-select no-selection', isGroupSelected && 'is-selected',
          )}
          onClick={handleDocumentGroupSelectAll}
        >
          {isGroupSelected && (
            <Icon name="check" className="message-select-control-icon" />
          )}
        </div>
      )}
      <div
        className={buildClassName('message-content-wrapper',
          contentClassName.includes('text') && 'can-select-text',
          contentClassName.includes('giveaway') && 'giveaway-result-content')}
      >
        <div
          className={contentClassName}
          style={contentStyle}
          dir="auto"
        >
          {asForwarded && !isInDocumentGroupNotFirst && (
            <>
              {shouldRenderSenderName() && renderSenderName()}
              {forwardAuthor && <span className="admin-title" dir="auto">{forwardAuthor}</span>}
            </>
          )}
          {renderContent()}
          {!isInDocumentGroupNotLast && metaPosition === 'standalone' && !isStoryMention && renderReactionsAndMeta()}
          {canShowActionButton && (
            <div className="message-action-buttons-container">
              <div className="message-action-buttons-sticky-zone">
                <div className="message-action-buttons message-action-button-sticky">
                  {hasSummary && (
                    <Button
                      className="message-action-button action-summary"
                      color="translucent-white"
                      round
                      withSparkleEffect
                      ariaLabel={isShowingSummary ? lang('AriaHideSummary') : lang('AriaShowSummary')}
                      onClick={isShowingSummary ? hideSummary : showSummary}
                      iconName={isShowingSummary ? 'expand' : 'collapse'}
                    />
                  )}
                </div>
              </div>
              <div className={buildClassName(
                'message-action-buttons',
                isLoadingComments && 'message-action-buttons-shown',
              )}
              >
                {withCommentButton && isCustomShape && (
                  <CommentButton
                    threadInfo={commentsThreadInfo}
                    disabled={noComments || !commentsThreadInfo}
                    isLoading={isLoadingComments}
                    isCustomShape
                  />
                )}
                {canForward && (
                  <Button
                    className="message-action-button"
                    color="translucent-white"
                    round
                    ariaLabel={lang('Forward')}
                    onClick={isLastInDocumentGroup ? handleGroupForward : handleForward}
                    iconName="share-filled"
                  />
                )}
                {canFocus && (
                  <Button
                    className="message-action-button"
                    color="translucent-white"
                    round
                    ariaLabel={lang('FocusMessage')}
                    onClick={isPinnedList ? handleFocus : handleFocusForwarded}
                    iconName="arrow-right"
                  />
                )}
              </div>
            </div>
          )}
          {withCommentButton && !isCustomShape && (
            <CommentButton
              threadInfo={commentsThreadInfo}
              disabled={noComments || !commentsThreadInfo}
              isLoading={isLoadingComments}
            />
          )}
          {withAppendix && <MessageAppendix isOwn={isOwn} />}
          {withQuickReactionButton && shouldRenderQuickReaction && quickReactionPosition === 'in-content'
            && renderQuickReactionButton()}
        </div>
        {message.inlineButtons && !isNewsFeedPost && (
          <InlineButtons
            inlineButtons={message.inlineButtons}
            isReceipt={Boolean(invoice?.receiptMessageId)}
            isEphemeral={message.isEphemeral}
            onClick={handleInlineButtonClick}
          />
        )}
        {additionalInlineButtons && !isNewsFeedPost && (
          <InlineButtons
            inlineButtons={additionalInlineButtons}
            isEphemeral={message.isEphemeral}
            onClick={handleLocalInlineButtonClick}
          />
        )}
        {reactionsPosition === 'outside' && !isStoryMention && (
          <Reactions
            message={reactionMessage!}
            threadId={threadId}
            isOutside
            availableReactions={availableReactions}
            withAnimatedEmoji={withAnimatedReactions}
            isCurrentUserPremium={isPremium}
            observeIntersection={observeIntersectionForPlaying}
            noRecentReactors={isChannel}
            tags={tags}
            isAccountFrozen={isAccountFrozen}
          />
        )}
      </div>
      {contextMenuAnchor && (
        <ContextMenuContainer
          isOpen={isContextMenuOpen}
          anchor={contextMenuAnchor}
          targetHref={contextMenuTarget?.matches('a[href]') ? (contextMenuTarget as HTMLAnchorElement).href : undefined}
          message={message}
          album={album}
          albumTargetMessage={contextMenuAlbumMessage}
          messageListType={messageListType}
          threadId={threadId}
          onClose={handleContextMenuClose}
          onCloseAnimationEnd={handleContextMenuHide}
          repliesThreadInfo={repliesThreadInfo}
          noReplies={noReplies}
          detectedLanguage={detectedLanguage}
        />
      )}
      {isDeclineDialogOpen && (
        <ConfirmDialog
          isOpen={isDeclineDialogOpen}
          onClose={closeDeclineDialog}
          title={lang('SuggestedPostDecline')}
          confirmLabel={lang('SuggestedPostDecline')}
          confirmHandler={handleDeclineConfirm}
          confirmIsDestructive
        >
          <div className="decline-dialog-question">
            {renderText(lang('DeclinePostDialogQuestion', {
              sender: sender ? getPeerFullTitle(lang, sender) : '',
            }, { withNodes: true, withMarkdown: true }))}
          </div>
          <InputText
            placeholder={lang('DeclineReasonPlaceholder')}
            value={declineReason}
            onChange={handleDeclineReasonChange}
            maxLength={MAX_REASON_LENGTH}
          />
        </ConfirmDialog>
      )}
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, ownProps): Complete<StateProps> => {
    const {
      focusedMessage, forwardMessages, activeReactions, activeEmojiInteractions,
      loadingThread,
    } = selectTabState(global);
    const {
      message, album, documentGroup, withSenderName, withAvatar, threadId, messageListType,
      isLastInDocumentGroup, shouldIgnoreSendFocus, isNewsFeedPost, newsFeedTranslationLanguage,
    } = ownProps;
    const {
      id, chatId, viaBotId, guestChatViaId, isOutgoing, forwardInfo, transcriptionId, isPinned,
      viaBusinessBotId, effectId, paidMessageStars,
    } = message;

    const webPage = selectFullWebPageFromMessage(global, message);

    const { shouldWarnAboutFiles } = selectSharedSettings(global);
    const isChatWithUser = isUserId(chatId);

    const chat = selectChat(global, chatId);
    const isChatWithSelf = selectIsChatWithSelf(global, chatId);
    const isChatWithBot = selectIsChatWithBot(global, chatId);
    const isSystemBotChat = isSystemBot(chatId);
    const isAnonymousForwards = isAnonymousForwardsChat(chatId);
    const isChannel = chat && isChatChannel(chat);
    const isGroup = chat && isChatGroup(chat);
    const chatFullInfo = !isChatWithUser ? selectChatFullInfo(global, chatId) : undefined;
    const { boostsApplied } = chatFullInfo || {};
    const webPageStoryData = webPage?.story;
    const webPageStory = webPageStoryData
      ? selectPeerStory(global, webPageStoryData.peerId, webPageStoryData.id)
      : undefined;

    const isForwarding = forwardMessages.messageIds && forwardMessages.messageIds.includes(id);
    const forceSenderName = !isChatWithSelf && isAnonymousOwnMessage(message);
    const canShowSender = withSenderName || withAvatar || forceSenderName;
    const sender = selectSender(global, message);
    const originSender = selectForwardedSender(global, message);
    const botSender = viaBotId ? selectUser(global, viaBotId) : undefined;
    const ephemeralBot = message.ephemeralBotId ? selectUser(global, message.ephemeralBotId) : undefined;
    const guestFromSender = guestChatViaId ? selectPeer(global, guestChatViaId) : undefined;
    const senderChatMember = sender?.id && chatFullInfo ? selectChatMember(global, chatId, sender.id) : undefined;

    const replyInfo = getMessageReplyInfo(message) || getEphemeralReplyInfo(message);
    const replyToMsgId = replyInfo?.replyToMsgId;
    const replyToPeerId = replyInfo?.type === 'message' ? replyInfo.replyToPeerId : undefined;
    const replyFrom = replyInfo?.type === 'message' ? replyInfo.replyFrom : undefined;
    const { peerId: storyReplyPeerId, storyId: storyReplyId } = getStoryReplyInfo(message) || {};

    const shouldHideReply = replyToMsgId && replyToMsgId === threadId;
    const replyMessage = selectReplyMessage(global, message);
    const forwardHeader = forwardInfo || replyFrom;
    const replyMessageSender = replyMessage ? selectSender(global, replyMessage)
      : forwardHeader && !isSystemBotChat && !isAnonymousForwards
        ? selectSenderFromHeader(global, forwardHeader) : undefined;
    const replyMessageForwardSender = replyMessage && selectForwardedSender(global, replyMessage);
    const replyMessageChat = replyToPeerId ? selectChat(global, replyToPeerId) : undefined;
    const isReplyPrivate = !isSystemBotChat && !isAnonymousForwards && replyMessageChat
      && !isChatPublic(replyMessageChat)
      && (replyMessageChat.isNotJoined || selectIsChatRestricted(global, replyMessageChat.id));
    const isReplyToTopicStart = replyMessage?.content.action?.type === 'topicCreate';
    const replyStory = storyReplyId && storyReplyPeerId
      ? selectPeerStory(global, storyReplyPeerId, storyReplyId)
      : undefined;
    const storySender = storyReplyPeerId ? selectPeer(global, storyReplyPeerId) : undefined;

    const uploadProgress = selectUploadProgress(global, message);
    const isFocusTarget = messageListType === 'thread' && !isNewsFeedPost && (
      album
        ? album.messages.some((m) => selectIsMessageFocused(global, m, threadId))
        : selectIsMessageFocused(global, message, threadId)
    );
    const shouldIgnoreFocus = Boolean(
      isFocusTarget
      && shouldIgnoreSendFocus
      && focusedMessage?.noHighlight
      && focusedMessage.isResizingContainer,
    );
    const isFocused = isFocusTarget && !shouldIgnoreFocus;

    const {
      direction: focusDirection, noHighlight: noFocusHighlight, isResizingContainer,
      quote: focusedQuote, quoteOffset: focusedQuoteOffset, scrollTargetPosition,
      todoItemId: focusedTodoItemId, pollOption: focusedPollOption,
    } = (isFocused && focusedMessage) || {};

    const middleSearch = selectCurrentMiddleSearch(global);
    const highlight = middleSearch?.results?.query
      && `${middleSearch.isHashtag ? '#' : ''}${middleSearch.results.query}`;

    const singleEmoji = getMessageSingleRegularEmoji(message);
    const animatedEmoji = singleEmoji && selectAnimatedEmoji(global, singleEmoji) ? singleEmoji : undefined;
    const animatedCustomEmoji = getMessageSingleCustomEmoji(message);

    let isSelected: boolean;
    if (album?.messages) {
      isSelected = album.messages.every(({ id: messageId }) => selectIsMessageSelected(global, messageId));
    } else {
      isSelected = selectIsMessageSelected(global, id);
    }

    const canReply = messageListType === 'thread' && selectCanReplyToMessage(global, message, threadId);
    const activeDownloads = selectActiveDownloads(global);
    const downloadableMedia = selectMessageDownloadableMedia(global, message);
    const isDownloading = downloadableMedia && getIsDownloading(activeDownloads, downloadableMedia);

    const isInDocumentGroup = Boolean(message.groupedId) && !message.isInAlbum;

    const repliesThreadInfo = selectThreadInfo(
      global, chatId, album?.commentsMessage?.id || documentGroup?.commentsMessage?.id || id,
    );
    const reactionMessage = isInDocumentGroup ? (
      isLastInDocumentGroup && documentGroup?.firstMessageId
        ? selectChatMessage(global, chatId, documentGroup.firstMessageId)
        : undefined
    ) : message;

    const readState = selectThreadReadState(global, chatId, threadId);
    const hasUnreadReaction = Boolean(readState?.unreadReactions?.includes(message.id));
    const hasUnreadPollVote = Boolean(readState?.unreadPollVotes?.includes(message.id));

    const messageTopic = selectTopicFromMessage(global, message);

    const requestedTranslationLanguage = !isNewsFeedPost
      ? selectRequestedMessageTranslationLanguage(global, chatId, message.id)
      : newsFeedTranslationLanguage && getTranslationCacheKey(newsFeedTranslationLanguage);
    const requestedChatTranslationLanguage = !isNewsFeedPost
      ? selectRequestedChatTranslationLanguage(global, chatId) : undefined;
    const requestedTranslationTone = selectRequestedChatTranslationTone(global, chatId);

    const areTranslationsEnabled = !isNewsFeedPost && IS_TRANSLATION_SUPPORTED && global.settings.byKey.canTranslate
      && !requestedChatTranslationLanguage; // Stop separate language detection if chat translation is requested

    // Only web page previews and paid media previews read the connection state
    const isConnected = webPage || message.content.invoice?.extendedMedia
      ? global.connectionState === 'connectionStateReady' : undefined;

    const hasActiveReactions = Boolean(reactionMessage && activeReactions[getMessageKey(reactionMessage)]?.length);

    const isPremium = selectIsCurrentUserPremium(global);
    const senderBoosts = sender && selectIsChatWithSelf(global, sender.id)
      ? (boostsApplied ?? message.senderBoosts) : message.senderBoosts;

    const chatLevel = chat?.boostLevel || 0;
    const transcribeMinLevel = global.appConfig.groupTranscribeLevelMin;
    const canTranscribeVoice = !message.isEphemeral && (isPremium
      || Boolean(transcribeMinLevel && chatLevel >= transcribeMinLevel)
      || Boolean(message.content.voice && selectIsVoiceTranscriptionLocal(global)));

    const viaBusinessBot = viaBusinessBotId ? selectUser(global, viaBusinessBotId) : undefined;

    const effect = effectId ? global.availableEffectById[effectId] : undefined;

    const poll = selectPollFromMessage(global, message);

    const maxTimestamp = selectMessageTimestampableDuration(global, message);

    const lastPlaybackTimestamp = selectMessageLastPlaybackTimestamp(global, chatId, message.id);
    const isAccountFrozen = selectIsCurrentUserFrozen(global);

    const minFutureTime = global.appConfig.starsSuggestedPostFutureMin;

    const isMediaNsfw = selectIsMediaNsfw(global, message);
    // A reply snapshot from another chat follows the restriction of that chat
    const isReplyMediaNsfw = replyMessage
      ? selectIsMediaNsfw(global, replyMessage)
      : Boolean(replyToPeerId && selectIsChatMediaNsfw(global, replyToPeerId));

    const summary = !message.isEphemeral
      ? selectMessageSummary(global, chatId, message.id, requestedTranslationLanguage) : undefined;

    const allowedAttachmentOptions = getAllowedAttachmentOptions(chat, chatFullInfo, isChatWithBot);

    return {
      theme: selectTheme(global),
      forceSenderName,
      sender,
      canShowSender,
      originSender,
      botSender,
      ephemeralBot,
      guestFromSender,
      shouldHideReply: isNewsFeedPost || shouldHideReply || isReplyToTopicStart,
      replyMessage,
      replyMessageSender,
      replyMessageForwardSender,
      replyMessageChat,
      replyStory,
      isReplyPrivate,
      storySender,
      isInDocumentGroup,
      isProtected: selectIsMessageProtected(global, message),
      canForward: Boolean(
        isChannel && messageListType !== 'scheduled' && !isNewsFeedPost && selectCanForwardMessage(global, message),
      ),
      isFocused,
      isForwarding,
      reactionMessage,
      isChatWithSelf,
      isBotForum: chat?.isBotForum,
      isRepliesChat: isSystemBotChat,
      isAnonymousForwards,
      isChannel,
      isGroup,
      canReply: message.isEphemeral ? getCanReplyToEphemeralMessage(message) : canReply,
      highlight,
      animatedEmoji,
      animatedCustomEmoji,
      isInSelectMode: !message.isEphemeral && !isNewsFeedPost && selectIsInSelectMode(global),
      isSelected: message.isEphemeral ? false : isSelected,
      isGroupSelected: !message.isEphemeral && (
        Boolean(message.groupedId)
        && !message.isInAlbum
        && selectIsDocumentGroupSelected(global, chatId, message.groupedId)
      ),
      threadId,
      isDownloading,
      isPinnedList: messageListType === 'pinned',
      isPinned,
      isMessagePrimaryEditedDateEnabled: Boolean(global.appConfig.isMessagePrimaryEditedDateEnabled),
      canAutoLoadMedia: selectCanAutoLoadMedia(global, message),
      canAutoPlayMedia: selectCanAutoPlayMedia(global, message),
      autoLoadFileMaxSizeMb: global.settings.byKey.autoLoadFileMaxSizeMb,
      shouldLoopStickers: selectShouldLoopStickers(global),
      repliesThreadInfo,
      availableReactions: global.reactions.availableReactions,
      defaultReaction: message.isEphemeral || isMessageLocal(message) || messageListType === 'scheduled'
        || isNewsFeedPost ? undefined : selectDefaultReaction(global, chatId),
      hasActiveReactions: message.isEphemeral ? false : hasActiveReactions,
      activeEmojiInteractions: animatedEmoji || animatedCustomEmoji ? activeEmojiInteractions : undefined,
      hasUnreadReaction,
      hasUnreadPollVote,
      isTranscribing: transcriptionId !== undefined && global.transcriptions[transcriptionId]?.isPending,
      transcribedText: transcriptionId !== undefined ? global.transcriptions[transcriptionId]?.text : undefined,
      isPremium,
      isSenderChatMember: Boolean(senderChatMember),
      isSenderAdmin: senderChatMember?.isAdmin,
      isSenderOwner: senderChatMember?.isOwner,
      senderRank: senderChatMember?.rank,
      messageTopic,
      messageTranslation: selectMessageTranslation(
        global,
        chatId,
        isNewsFeedPost && album?.captionMessage ? album.captionMessage.id : id,
        isNewsFeedPost ? requestedTranslationLanguage : selectMessageTranslationCacheKey(global, chatId, id),
      ),
      replyMessageTranslation: replyMessage
        && selectMessageTranslation(global, chatId, replyMessage.id, selectChatTranslationCacheKey(global, chatId)),
      areTranslationsEnabled,
      shouldDetectChatLanguage: selectShouldDetectChatLanguage(global, chatId),
      requestedTranslationLanguage,
      requestedChatTranslationLanguage,
      requestedTranslationTone,
      hasLinkedChat: Boolean(chatFullInfo?.linkedChatId),
      withAnimatedEffects: selectPerformanceSettingsValue(global, 'stickerEffects'),
      canAnimateTextStreaming: selectPerformanceSettingsValue(global, 'textStreaming'),
      webPageStory,
      isConnected,
      isLoadingComments: repliesThreadInfo?.isCommentsInfo
        && loadingThread?.loadingChatId === repliesThreadInfo?.originChannelId
        && loadingThread?.loadingMessageId === repliesThreadInfo?.originMessageId,
      shouldWarnAboutFiles,
      outgoingStatus: isOutgoing
        ? message.isEphemeral
          ? selectEphemeralOutgoingStatus(global, chatId, message.id)
          : selectOutgoingStatus(global, chatId, threadId, message.id, messageListType)
        : undefined,
      uploadProgress: typeof uploadProgress === 'number' ? uploadProgress : undefined,
      focusDirection: isFocused ? focusDirection : undefined,
      noFocusHighlight: isFocused ? noFocusHighlight : undefined,
      isResizingContainer: isFocused ? isResizingContainer : undefined,
      focusedQuote: isFocused ? focusedQuote : undefined,
      focusedQuoteOffset: isFocused ? focusedQuoteOffset : undefined,
      focusedTodoItemId: isFocused ? focusedTodoItemId : undefined,
      focusedPollOption: isFocused ? focusedPollOption : undefined,
      scrollTargetPosition: isFocused ? scrollTargetPosition : undefined,
      senderBoosts,
      tags: global.savedReactionTags?.byKey,
      canTranscribeVoice,
      viaBusinessBot,
      minFutureTime,
      effect,
      poll,
      maxTimestamp,
      lastPlaybackTimestamp,
      paidMessageStars,
      isChatWithUser,
      isAccountFrozen,
      isMediaNsfw,
      isReplyMediaNsfw,
      webPage,
      summary,
      canSendStickers: allowedAttachmentOptions.canSendStickers,
    };
  },
)(Message));
