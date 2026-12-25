import type { TeactNode } from '../../lib/teact/teact';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from '../../lib/teact/teact';
import { getActions, getGlobal, withGlobal } from '../../global';

import type {
  ApiAiComposeStyle,
  ApiAiComposeToneType,
  ApiAttachment,
  ApiAttachMenuPeerType,
  ApiAvailableEffect,
  ApiAvailableReaction,
  ApiBotCommand,
  ApiBotInlineMediaResult,
  ApiBotInlineResult,
  ApiBotMenuButton,
  ApiChat,
  ApiChatFullInfo,
  ApiDisallowedGifts,
  ApiDraft,
  ApiFormattedText,
  ApiInputRichMessage,
  ApiMessage,
  ApiMessageEntity,
  ApiNewMediaTodo,
  ApiPeer,
  ApiQuickReply,
  ApiReaction,
  ApiStealthMode,
  ApiSticker,
  ApiTopic,
  ApiUser,
  ApiVideo,
  ApiWebPage,
} from '../../api/types';
import type { ActionPayloads, GlobalState, TabState } from '../../global/types';
import type {
  EditingDraft,
  IAnchorPosition,
  InlineBotSettings,
  MessageList,
  MessageListType,
  ThemeKey,
  ThreadId,
} from '../../types';
import type { RegularLangKey } from '../../types/language';
import type { ActiveRecording } from '../../util/voiceRecording';
import type { RichEditor } from '../middle/composer/richEditorTypes';
import type { MediaEditorResult } from '../ui/mediaEditor/MediaEditor';
import type { RichEditorTooltipsConfig } from './tooltips/types';
import { ApiMediaFormat, ApiMessageEntityTypes, MAIN_THREAD_ID } from '../../api/types';

import {
  BASE_EMOJI_KEYWORD_LANG,
  HEART_REACTION,
  MAX_UPLOAD_FILEPART_SIZE,
  MIN_ROUND_VIDEO_RECORDING_TIME,
  ONE_TIME_MEDIA_TTL_SECONDS,
  ROUND_VIDEO_RECORDING_SIZE,
  SCHEDULED_WHEN_ONLINE,
  SEND_MESSAGE_ACTION_INTERVAL,
  SERVICE_NOTIFICATIONS_USER_ID,
  STARS_CURRENCY_CODE,
  VIDEO_RECORDING_FILENAME,
} from '../../config';
import { requestMeasure, requestMutation, requestNextMutation } from '../../lib/fasterdom/fasterdom';
import {
  canEditMedia,
  getAllowedAttachmentOptions,
  getMainUsername,
  getMediaFilename,
  getMediaHash,
  getMessageDocumentPhoto,
  getMessagePhoto,
  getMessageVideo,
  getOutgoingMessagesCount,
  getPhotoFullDimensions,
  getReactionKey,
  getStoryKey,
  hasMessageMedia,
  isChatAdmin,
  isChatChannel,
  isChatPublic,
  isChatSuperGroup,
  isSameReaction,
  isSystemBot,
  isUserRightBanned,
  resolveEphemeralCommand,
} from '../../global/helpers';
import { canRewriteTextWithAi, getAiChatStyleTitle } from '../../global/helpers/aiMessageEditor';
import { getChatNotifySettings } from '../../global/helpers/notifications';
import { getSuggestedPostTopUp } from '../../global/helpers/payments';
import { getPeerTitle } from '../../global/helpers/peers';
import { getRichMessageUsage } from '../../global/helpers/richMessage';
import { containsCustomEmoji, stripCustomEmoji } from '../../global/helpers/symbols';
import {
  selectAiChatStyle,
  selectBot,
  selectCanManageAutoDelete,
  selectCanPlayAnimatedEmojis,
  selectCanScheduleUntilOnline,
  selectCanSendMoneyToUser,
  selectChat,
  selectChatFullInfo,
  selectChatHistoryTtl,
  selectChatMessage,
  selectChatType,
  selectComposerTargetRequest,
  selectCurrentMessageList,
  selectCurrentMiddleSearch,
  selectCustomEmoji,
  selectDraftReplyMessage,
  selectEditingMessage,
  selectEphemeralMessage,
  selectIsChatWithSelf,
  selectIsCurrentUserFrozen,
  selectIsCurrentUserPremium,
  selectIsForceReplyPending,
  selectIsInSelectMode,
  selectIsPeerPaidMessagesStarsUnknown,
  selectIsPremiumPurchaseBlocked,
  selectIsReactionPickerOpen,
  selectIsRightColumnShown,
  selectIsSpeechToTextAvailable,
  selectLanguageCode,
  selectMessageReplyInfo,
  selectNewestMessageWithReplyMarkup,
  selectNotifyDefaults,
  selectNotifyException,
  selectPeer,
  selectPeerPaidMessagesStars,
  selectPeerStory,
  selectPerformanceSettingsValue,
  selectRequestedDraft,
  selectRequestedDraftFiles,
  selectStoppableTypingDraftId,
  selectTabState,
  selectTheme,
  selectTopicFromMessage,
  selectUser,
  selectUserFullInfo,
  selectWebPagePreview,
} from '../../global/selectors';
import { selectCurrentLimit } from '../../global/selectors/limits';
import { selectSharedSettings } from '../../global/selectors/sharedState';
import {
  selectDraft,
  selectEditingDraft,
  selectEditingId,
  selectEditingScheduledDraft,
  selectEditingScheduledId,
  selectNoWebPage,
  selectTabThreadParam,
} from '../../global/selectors/threads';
import { areAiChatStylesEqual } from '../../util/aiComposeTones';
import { areDeepEqual } from '../../util/areDeepEqual';
import { revokeAttachmentUrls } from '../../util/attachments';
import {
  IS_ANDROID, IS_IOS, IS_TOUCH_ENV, IS_VIDEO_RECORDING_SUPPORTED, IS_VOICE_RECORDING_SUPPORTED,
} from '../../util/browser/windowEnvironment';
import buildClassName from '../../util/buildClassName';
import captureEscKeyListener from '../../util/captureEscKeyListener';
import { formatCountdown, formatMediaDuration } from '../../util/dates/duration';
import { processDeepLink } from '../../util/deeplink';
import { tryParseDeepLink } from '../../util/deepLinkParser';
import calcTextLineHeightAndCount from '../../util/element/calcTextLineHeightAndCount';
import { isUserId } from '../../util/entities/ids';
import { fetchBlob } from '../../util/files';
import focusEditableElement from '../../util/focusEditableElement';
import { formatStarsAsIcon } from '../../util/localization/format';
import { fetch } from '../../util/mediaLoader';
import { MEMO_EMPTY_ARRAY } from '../../util/memo';
import { Bundles } from '../../util/moduleLoader';
import { getServerTime } from '../../util/serverTime';
import stopEvent from '../../util/stopEvent';
import { getUtf8Length } from '../../util/text/textFormat';
import { EMPTY_RICH_MEDIA_CAPTION } from '../../util/tiptap/richMedia';
import windowSize from '../../util/windowSize';
import applyIosAutoCapitalizationFix from '../middle/composer/helpers/applyIosAutoCapitalizationFix';
import buildAttachment, {
  buildAttachmentWithVideoCover,
  buildGifAttachment,
  prepareAttachment,
  prepareAttachmentsToSend,
} from '../middle/composer/helpers/buildAttachment';
import { parseCheckList } from '../middle/composer/helpers/parseCheckList';
import { getRichMessageText } from '../middle/composer/helpers/richEditorComposer';
import { armSendCollapseReserve } from '../middle/helpers/messageListReserves';
import {
  buildRichMessageFromFormatted,
  getRichInputAsFormatted,
  hasUnsupportedRichBlocks,
  isValidInputRichMessage,
  removeUnsupportedRichBlocks,
} from '../ui/textInput/richText';
import { type AiRewriteReveal, createAiRewriteReveal } from './helpers/aiRewriteReveal';
import renderText from './helpers/renderText';
import { hasActiveRichEditorTooltip } from './tooltips/helpers';

import useInterval from '../../hooks/schedulers/useInterval';
import useTimeout from '../../hooks/schedulers/useTimeout';
import useContextMenuHandlers from '../../hooks/useContextMenuHandlers';
import useCurrentOrPrev from '../../hooks/useCurrentOrPrev';
import useDerivedSignal from '../../hooks/useDerivedSignal';
import useDerivedState from '../../hooks/useDerivedState';
import useEffectWithPrevDeps from '../../hooks/useEffectWithPrevDeps';
import useFlag from '../../hooks/useFlag';
import useForceUpdate from '../../hooks/useForceUpdate';
import useKeyboardShortcutHint from '../../hooks/useKeyboardShortcutHint';
import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';
import useModuleLoader from '../../hooks/useModuleLoader';
import usePeerColor from '../../hooks/usePeerColor';
import usePreviousDeprecated from '../../hooks/usePreviousDeprecated';
import useResizeObserver from '../../hooks/useResizeObserver';
import useSchedule from '../../hooks/useSchedule';
import useSendMessageAction from '../../hooks/useSendMessageAction';
import useShowTransition from '../../hooks/useShowTransition';
import useShowTransitionDeprecated from '../../hooks/useShowTransitionDeprecated';
import { useStateRef } from '../../hooks/useStateRef';
import useSyncEffect from '../../hooks/useSyncEffect';
import useAttachmentModal from '../middle/composer/hooks/useAttachmentModal';
import useClipboardPaste from '../middle/composer/hooks/useClipboardPaste';
import useDraft from '../middle/composer/hooks/useDraft';
import useEditing from '../middle/composer/hooks/useEditing';
import useIsEditHidden from '../middle/composer/hooks/useIsEditHidden';
import useLoadLinkPreview, { getLinkPreviewUrl } from '../middle/composer/hooks/useLoadLinkPreview';
import usePaidMessageConfirmation from '../middle/composer/hooks/usePaidMessageConfirmation';
import useRichEditor from '../middle/composer/hooks/useRichEditor';
import useRichMedia from '../middle/composer/hooks/useRichMedia';
import useVideoRecording from '../middle/composer/hooks/useVideoRecording';
import useVoiceRecording from '../middle/composer/hooks/useVoiceRecording';

import AttachmentModal from '../middle/composer/AttachmentModal.async';
import AttachMenu from '../middle/composer/AttachMenu';
import BotCommandMenu from '../middle/composer/BotCommandMenu.async';
import BotKeyboard from '../middle/composer/BotKeyboard';
import BotMenuButton from '../middle/composer/BotMenuButton';
import ComposerEmbeddedMessage from '../middle/composer/ComposerEmbeddedMessage';
import CustomSendMenu from '../middle/composer/CustomSendMenu.async';
import DropArea, { DropAreaState } from '../middle/composer/DropArea.async';
import MessageInput from '../middle/composer/MessageInput.async';
import RecordModeMenu, { type RecordMode } from '../middle/composer/RecordModeMenu';
import RoundVideoRecorder from '../middle/composer/RoundVideoRecorder';
import SendAsMenu from '../middle/composer/SendAsMenu.async';
import SymbolMenuButton from '../middle/composer/SymbolMenuButton';
import ToDoListModal from '../middle/composer/ToDoListModal.async';
import VoiceLevelBars from '../middle/composer/VoiceLevelBars';
import VoiceRecordBar from '../middle/composer/VoiceRecordBar';
import WebPagePreview from '../middle/composer/WebPagePreview';
import MessageEffect from '../middle/message/MessageEffect';
import ReactionSelector from '../middle/message/reactions/ReactionSelector';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import MediaEditor from '../ui/mediaEditor/MediaEditor.async';
import ResponsiveHoverButton from '../ui/ResponsiveHoverButton';
import Spinner from '../ui/Spinner';
import TextTimer from '../ui/TextTimer';
import Transition from '../ui/Transition';
import AnimatedCounter from './AnimatedCounter';
import Avatar from './Avatar';
import AutoDeleteOutlinedIcon from './icons/AutoDeleteOutlinedIcon';
import Icon from './icons/Icon';
import PaymentMessageConfirmDialog from './PaymentMessageConfirmDialog';
import ReactionAnimatedEmoji from './reactions/ReactionAnimatedEmoji';
import RemoveFormattingModal from './RemoveFormattingModal';

import './Composer.scss';

type ComposerType = 'messageList' | 'story';

type OwnProps = {
  type: ComposerType;
  chatId: string;
  threadId: ThreadId;
  storyId?: number;
  messageListType: MessageListType;
  dropAreaState?: string;
  isReady: boolean;
  isMobile?: boolean;
  inputId: string;
  editableInputCssSelector: string;
  editableInputId: string;
  className?: string;
  inputPlaceholder?: TeactNode | string;
  onDropHide?: NoneToVoidFunction;
  onForward?: NoneToVoidFunction;
  onFocus?: NoneToVoidFunction;
  onBlur?: NoneToVoidFunction;
  captureEmbeddedMessageEsc?: (handler: () => boolean | undefined) => NoneToVoidFunction;
};

type StateProps = {
  stoppableTypingDraftId?: string;
  isOnActiveTab: boolean;
  recordMode: RecordMode;
  editingMessage?: ApiMessage;
  chat?: ApiChat;
  user?: ApiUser;
  chatFullInfo?: ApiChatFullInfo;
  draft?: ApiDraft;
  replyToTopic?: ApiTopic;
  currentMessageList?: MessageList;
  isChatWithBot?: boolean;
  isChatWithSelf?: boolean;
  canSendMoney?: boolean;
  isChannel?: boolean;
  isForCurrentMessageList: boolean;
  isRightColumnShown?: boolean;
  isSelectModeActive?: boolean;
  isReactionPickerOpen?: boolean;
  shouldDisplayGiftsButton?: boolean;
  isForwarding?: boolean;
  isReplying?: boolean;
  hasSuggestedPost?: boolean;
  forwardedMessagesCount?: number;
  todoListModal: TabState['todoListModal'];
  aiMessageEditorPendingResult: TabState['aiMessageEditorPendingResult'];
  aiRewriteOnSend: TabState['aiRewriteOnSend'];
  aiChatStyle?: ApiAiComposeStyle;
  aiTones?: ApiAiComposeToneType[];
  botKeyboardMessageId?: number;
  botKeyboardPlaceholder?: string;
  replyPlaceholder?: string;
  pendingForceReplyId?: number;
  hiddenBotKeyboardId?: number;
  hasActiveMiddleSearch?: boolean;
  withScheduledButton?: boolean;
  autoDeletePeriod?: number;
  isInScheduledList?: boolean;
  canScheduleUntilOnline?: boolean;
  currentUserId?: string;
  currentUser?: ApiUser;
  recentEmojis: string[];
  contentToBeScheduled?: TabState['contentToBeScheduled'];
  shouldSuggestStickers?: boolean;
  shouldSuggestCustomEmoji?: boolean;
  baseEmojiKeywords?: Record<string, string[]>;
  emojiKeywords?: Record<string, string[]>;
  topInlineBotIds?: string[];
  topGuestBotIds?: string[];
  isInlineBotLoading: boolean;
  inlineBots?: Record<string, false | InlineBotSettings>;
  botCommands?: ApiBotCommand[] | false;
  botMenuButton?: ApiBotMenuButton;
  sendAsPeer?: ApiPeer;
  sendAsId?: string;
  editingId?: number;
  editingDraft?: EditingDraft;
  composerTargetRequest?: TabState['composerTargetRequest'];
  canShowReply?: boolean;
  requestedDraft?: ApiFormattedText;
  requestedDraftFiles?: File[];
  requestedRichInputMedia?: TabState['requestedRichInputMedia'];
  attachBots: GlobalState['attachMenu']['bots'];
  attachMenuPeerType?: ApiAttachMenuPeerType;
  theme: ThemeKey;
  fileSizeLimit: number;
  captionLimit: number;
  isCurrentUserPremium?: boolean;
  canSendVoiceByPrivacy?: boolean;
  attachmentSettings: GlobalState['attachmentSettings'];
  slowMode?: ApiChatFullInfo['slowMode'];
  shouldUpdateStickerSetOrder?: boolean;
  availableReactions?: ApiAvailableReaction[];
  topReactions?: ApiReaction[];
  canPlayAnimatedEmojis?: boolean;
  canBuyPremium?: boolean;
  shouldCollectDebugLogs?: boolean;
  isLiveVoiceTextEnabled?: boolean;
  sentStoryReaction?: ApiReaction;
  stealthMode?: ApiStealthMode;
  canSendOneTimeMedia?: boolean;
  quickReplyMessages?: Record<number, ApiMessage>;
  quickReplies?: Record<number, ApiQuickReply>;
  canSendQuickReplies?: boolean;
  webPagePreview?: ApiWebPage;
  noWebPage?: boolean;
  isContactRequirePremium?: boolean;
  paidMessagesStars?: number;
  isPaidMessagesStarsUnknown?: boolean;
  effect?: ApiAvailableEffect;
  effectReactions?: ApiReaction[];
  areEffectsSupported?: boolean;
  canPlayEffect?: boolean;
  shouldPlayEffect?: boolean;
  maxMessageLength: number;
  richMessageLengthLimit: number;
  richMessageMaxBlocks: number;
  richMessageMaxDepth: number;
  richMessageMaxMedia: number;
  richMessageMaxTableColumns: number;
  shouldPaidMessageAutoApprove?: boolean;
  isSilentPosting?: boolean;
  paymentMessageConfirmDialogKey?: string;
  starsBalance: number;
  isStarsBalanceModalOpen: boolean;
  disallowedGifts?: ApiDisallowedGifts;
  isAccountFrozen?: boolean;
  isAppConfigLoaded?: boolean;
  insertingPeerIdMention?: string;
  isRichInputExpanded?: boolean;
  mediaEditorMessage?: ApiMessage;
};

enum MainButtonState {
  Stop = 'stop',
  Send = 'send',
  Record = 'record',
  Edit = 'edit',
  Schedule = 'schedule',
  Forward = 'forward',
  SendOneTime = 'sendOneTime',
}

type ConvertedCheckListSource = {
  chatId: string;
  threadId: ThreadId;
};

type ScheduledMessageArgs = TabState['contentToBeScheduled'] | {
  id: string; queryId: string; isSilent?: boolean;
};

const VOICE_RECORDING_FILENAME = 'wonderful-voice-message.ogg';
// Must match the transition in `VoiceTranscription.module.scss`
const VOICE_TRANSCRIPTION_CLOSE_DURATION = 300;
const CAN_SWITCH_RECORD_MODE = IS_VOICE_RECORDING_SUPPORTED && IS_VIDEO_RECORDING_SUPPORTED;
// When voice recording is active, composer placeholder will hide to prevent overlapping
const SCREEN_WIDTH_TO_HIDE_PLACEHOLDER = 600; // px

const MOBILE_KEYBOARD_HIDE_DELAY_MS = 100;
const SELECT_MODE_TRANSITION_MS = 200;
const SENDING_ANIMATION_DURATION = 350;
const MOUNT_ANIMATION_DURATION = 430;
const PAID_STARS_CLOSE_DURATION = 300;
const APPROXIMATE_RICH_INPUT_FORMAT_OPTIONS = { isApproximate: true };
const MIN_COMPOSER_LINES = 3;

function selectIsForCurrentMessageList(
  global: GlobalState, chatId: string, threadId: ThreadId, messageListType: MessageListType,
) {
  const currentMessageList = selectCurrentMessageList(global);
  return chatId === currentMessageList?.chatId
    && threadId === currentMessageList.threadId
    && messageListType === currentMessageList.type
    && !selectTabState(global).storyViewer.storyId;
}

const Composer = ({
  type,
  isOnActiveTab,
  recordMode,
  dropAreaState,
  isInScheduledList,
  canScheduleUntilOnline,
  isReady,
  stoppableTypingDraftId,
  isMobile,
  editingMessage: currentEditingMessage,
  chatId,
  threadId,
  storyId,
  currentMessageList: currentMessageListProp,
  messageListType,
  draft,
  chat,
  chatFullInfo,
  user,
  replyToTopic,
  isForCurrentMessageList,
  isCurrentUserPremium,
  canSendVoiceByPrivacy,
  isChatWithBot,
  isChatWithSelf,
  canSendMoney,
  isChannel,
  fileSizeLimit,
  isRightColumnShown,
  isSelectModeActive,
  isReactionPickerOpen,
  shouldDisplayGiftsButton,
  isForwarding,
  isReplying,
  hasSuggestedPost,
  forwardedMessagesCount,
  todoListModal,
  aiMessageEditorPendingResult,
  aiRewriteOnSend,
  aiChatStyle,
  aiTones,
  botKeyboardMessageId,
  botKeyboardPlaceholder,
  replyPlaceholder,
  pendingForceReplyId,
  hiddenBotKeyboardId,
  hasActiveMiddleSearch,
  inputPlaceholder,
  withScheduledButton,
  autoDeletePeriod,
  topInlineBotIds,
  topGuestBotIds,
  currentUserId,
  currentUser,
  captionLimit,
  contentToBeScheduled,
  shouldSuggestStickers,
  shouldSuggestCustomEmoji,
  baseEmojiKeywords,
  emojiKeywords,
  recentEmojis,
  inlineBots,
  isInlineBotLoading,
  botCommands,
  sendAsPeer,
  sendAsId,
  editingId,
  editingDraft,
  composerTargetRequest,
  canShowReply,
  requestedDraft,
  requestedDraftFiles,
  requestedRichInputMedia,
  botMenuButton,
  attachBots,
  attachMenuPeerType,
  attachmentSettings,
  theme,
  slowMode,
  shouldUpdateStickerSetOrder,
  editableInputCssSelector,
  editableInputId,
  inputId,
  className,
  availableReactions,
  topReactions,
  canBuyPremium,
  canPlayAnimatedEmojis,
  shouldCollectDebugLogs,
  isLiveVoiceTextEnabled,
  sentStoryReaction,
  stealthMode,
  canSendOneTimeMedia,
  quickReplyMessages,
  quickReplies,
  canSendQuickReplies,
  webPagePreview,
  noWebPage,
  isContactRequirePremium,
  paidMessagesStars,
  isPaidMessagesStarsUnknown,
  effect,
  effectReactions,
  areEffectsSupported,
  canPlayEffect,
  shouldPlayEffect,
  maxMessageLength,
  richMessageLengthLimit,
  richMessageMaxBlocks,
  richMessageMaxDepth,
  richMessageMaxMedia,
  richMessageMaxTableColumns,
  isSilentPosting,
  paymentMessageConfirmDialogKey,
  starsBalance,
  isStarsBalanceModalOpen,
  disallowedGifts,
  isAccountFrozen,
  isAppConfigLoaded,
  insertingPeerIdMention,
  isRichInputExpanded,
  mediaEditorMessage,
  onDropHide,
  onFocus,
  onBlur,
  onForward,
  captureEmbeddedMessageEsc,
}: OwnProps & StateProps) => {
  const {
    sendMessage,
    stopTypingDraft,
    clearDraft,
    showDialog,
    openTodoListModal,
    closeTodoListModal,
    clearAiMessageEditorPendingResult,
    rewriteMessageOnSend,
    cancelAiRewriteOnSend,
    setAiChatStyle,
    loadScheduledHistory,
    openThread,
    addRecentEmoji,
    sendInlineBotResult,
    loadSendAs,
    resetOpenChatWithDraft,
    resetRichInputMediaRequest,
    callAttachBot,
    addRecentCustomEmoji,
    showNotification,
    showAllowedMessageTypesNotification,
    openStoryReactionPicker,
    openGiftModal,
    openAutoDeleteTimerModal,
    closeReactionPicker,
    sendStoryReaction,
    editMessage,
    updateAttachmentSettings,
    saveEffectInDraft,
    setReactionEffect,
    hideEffectInComposer,
    updateChatSilentPosting,
    updateInsertingPeerIdMention,
    updateDraftSuggestedPostInfo,
    updateShouldSaveAttachmentsCompression,
    applyDefaultAttachmentsCompression,
    setIsRichInputExpanded,
    setSettingOption,
    openPremiumModal,
    openAiMessageEditorModal,
    openStarsBalanceModal,
    setHiddenBotKeyboardId,
    applyForceReply,
  } = getActions();

  const lang = useLang();

  const {
    startRecordingVoice,
    stopRecordingVoice,
    cancelRecordingVoice,
    getLiveVoiceRecording,
    pauseRecordingVoice,
    resumeRecordingVoice,
    toggleViewOnceEnabled,
    subscribeToRecordingPeaks,
    activeVoiceRecording,
    isRecordingPaused,
    recordButtonRef: mainButtonRef,
    isViewOnceEnabled,
    setIsViewOnceEnabled,
  } = useVoiceRecording();
  // A transcript put into the input, to be sent once the render no longer has the recording. The state lasts until the
  // input is empty, as the send may wait there. The ref is the send itself, taken at once by a send by hand: an effect
  // already scheduled still sees the state of its render.
  const [isVoiceTextHandedOff, setIsVoiceTextHandedOff] = useState(false);
  const voiceTextHandOffRef = useRef<{ chatId: string; threadId: ThreadId; type: MessageListType }>();

  const {
    startRecordingVideo,
    stopRecordingVideo,
    finishRecordingVideo,
    discardRecordingVideo,
    pauseRecordingVideo,
    resumeRecordingVideo,
    activeVideoRecording,
    previewStream,
    isVideoRecordingStarting,
    isVideoRecordingReady,
    isVideoRecordingPaused,
    isRecordingFinished,
    getProgress,
    subscribeToVideoRecordingPeaks,
  } = useVideoRecording();

  const activeRecording = activeVoiceRecording || activeVideoRecording;
  // `activeRecording` is not set yet while one is starting, and no longer set while one is being sent
  const [isRecordingPending, markRecordingPending, unmarkRecordingPending] = useFlag();
  const [attachments, setAttachments] = useState<ApiAttachment[]>([]);
  const [attachingFileRequestsCount, setAttachingFileRequestsCount] = useState(0);
  // `useRichEditor` needs the edit on show, so this is the editor of the previous render. It still reads the current input.
  const richEditorRef = useRef<RichEditor>();

  const isEditHidden = useIsEditHidden({
    editingId,
    editedMessage: currentEditingMessage,
    draft,
    composerTargetRequest,
    chatId,
    threadId,
    messageListType,
    canShowReply,
    hasRequestedText: Boolean(requestedDraft),
    hasRequestedFiles: Boolean(requestedDraftFiles?.length || attachingFileRequestsCount),
    hasUnsentContent: Boolean(activeRecording || isRecordingPending || isVoiceTextHandedOff || attachments.length),
    hasInputContent: Boolean(richEditorRef.current && !richEditorRef.current.isEmpty()),
  });
  const editingMessage = isEditHidden ? undefined : currentEditingMessage;
  const isEditingMedia = Boolean(editingMessage && hasMessageMedia(editingMessage));

  const inputRef = useRef<HTMLDivElement>();
  const aiRewriteRevealRef = useRef<AiRewriteReveal>();
  const aiRewriteAppliedValueRef = useRef<ApiInputRichMessage>();
  const composerRef = useRef<HTMLDivElement>();
  const symbolMenuSlotRef = useRef<HTMLDivElement>();
  const counterRef = useRef<HTMLSpanElement>();

  const storyReactionRef = useRef<HTMLButtonElement>();

  const [isMounted, setIsMounted] = useState(false);
  const lastMessageSendTimeSecondsRef = useRef<number>();
  const prevDropAreaState = usePreviousDeprecated(dropAreaState);
  const { width: windowWidth } = windowSize.get();
  const forceUpdate = useForceUpdate();

  const isInMessageList = type === 'messageList';
  // Its own list, as the composer stays with its chat while the next one opens and the current list is already that
  const currentMessageList = useMemo<MessageList | undefined>(() => (
    isInMessageList ? { chatId, threadId, type: messageListType } : currentMessageListProp
  ), [isInMessageList, chatId, threadId, messageListType, currentMessageListProp]);
  const ownAiRewrite = aiRewriteOnSend?.chatId === chatId && aiRewriteOnSend.threadId === threadId
    && aiRewriteOnSend.messageListType === messageListType ? aiRewriteOnSend : undefined;
  const aiRewrite = isForCurrentMessageList ? ownAiRewrite : undefined;
  const isAiRewriteActive = aiRewrite?.status === 'loading' || aiRewrite?.status === 'applying';
  const isRichInputExpansionActive = Boolean(isInMessageList && isRichInputExpanded);
  const isInStoryViewer = type === 'story';
  const sendAsPeerIds = isInMessageList ? chat?.sendAsPeerIds : undefined;
  const canShowSendAs = Boolean(sendAsPeerIds?.length);
  // Prevent Symbol Menu from closing when calendar is open
  const [isSymbolMenuForced, forceShowSymbolMenu, cancelForceShowSymbolMenu] = useFlag();
  const sendMessageAction = useSendMessageAction(chatId, threadId);
  const [isInputHasFocus, markInputHasFocus, unmarkInputHasFocus] = useFlag();
  const [isAttachMenuOpen, onAttachMenuOpen, onAttachMenuClose] = useFlag();
  const [
    isRemoveFormattingModalOpen,
    openRemoveFormattingModal,
    closeRemoveFormattingModal,
  ] = useFlag();
  const shouldFocusAfterFormattingRemovalRef = useRef(false);
  const [
    isRemoveUnsupportedDialogOpen,
    openRemoveUnsupportedDialog,
    closeRemoveUnsupportedDialog,
  ] = useFlag();

  const canMediaBeReplaced = isEditingMedia && canEditMedia(editingMessage!);

  const isMonoforum = chat?.isMonoforum;
  const { emojiSet, members: groupChatMembers, botCommands: chatBotCommands } = chatFullInfo || {};
  const chatEmojiSetId = emojiSet?.id;

  const isEphemeralReply = draft?.replyInfo?.type === 'ephemeral';
  const canSchedule = !paidMessagesStars && !isPaidMessagesStarsUnknown && !isMonoforum && !isEphemeralReply;

  const {
    canSendStickers, canSendGifs, canAttachMedia, canAttachPolls, canAttachEmbedLinks, canAttachToDoLists,
    canSendVoices, canSendRoundVideos, canSendPlainText, canSendAudios, canSendVideos, canSendPhotos, canSendDocuments,
  } = useMemo(
    () => getAllowedAttachmentOptions(
      chat,
      chatFullInfo,
      isChatWithBot,
      isChatWithSelf,
      isInStoryViewer,
      Boolean(paidMessagesStars) || isPaidMessagesStarsUnknown,
      isInScheduledList,
      isEphemeralReply,
    ),
    [
      chat, chatFullInfo, isChatWithBot, isChatWithSelf, isInStoryViewer, paidMessagesStars, isPaidMessagesStarsUnknown,
      isInScheduledList, isEphemeralReply,
    ],
  );

  const richEditor = useRichEditor(
    canSendPhotos && !isEditingMedia, canSendVideos && !isEditingMedia, canSendDocuments && !isEditingMedia,
    canSendAudios && !isEditingMedia,
  );
  richEditorRef.current = richEditor;

  const isSentStoryReactionHeart = sentStoryReaction && isSameReaction(sentStoryReaction, HEART_REACTION);

  const customEmojiNotificationNumberRef = useRef(0);

  const [requestCalendar, calendar] = useSchedule(
    isInMessageList && canSchedule && canScheduleUntilOnline,
    cancelForceShowSymbolMenu,
  );
  const requestMessageSchedule = useLastCallback((callback: Parameters<typeof requestCalendar>[0]) => {
    if (isEphemeralReply) return;

    requestCalendar(callback);
  });

  useTimeout(() => {
    setIsMounted(true);
  }, MOUNT_ANIMATION_DURATION);

  useEffect(() => {
    if (isInMessageList) return;

    closeReactionPicker();
  }, [isInMessageList, storyId]);

  useEffect(() => {
    lastMessageSendTimeSecondsRef.current = undefined;
  }, [chatId]);

  useEffect(() => {
    if (isAppConfigLoaded && chatId && isReady && !isInStoryViewer && !isMonoforum) {
      loadScheduledHistory({ chatId });
    }
  }, [isReady, chatId, threadId, isInStoryViewer, isAppConfigLoaded, isMonoforum]);

  useEffect(() => {
    const isChannelWithProfiles = isChannel && chat?.areProfilesShown;
    const isChatWithSendAs = chat && isChatSuperGroup(chat)
      && Boolean(isChatPublic(chat) || chat.isLinkedInDiscussion || chat.hasGeo);
    if (!sendAsPeerIds && isReady && (isChatWithSendAs || isChannelWithProfiles)) {
      loadSendAs({ chatId });
    }
  }, [chat, chatId, isChannel, isReady, loadSendAs, sendAsPeerIds]);

  const shouldAnimateSendAsButtonRef = useRef(false);
  useSyncEffect(([prevChatId, prevSendAsPeerIds]) => {
    // We only animate send-as button if `sendAsPeerIds` was missing when opening the chat
    shouldAnimateSendAsButtonRef.current = Boolean(chatId === prevChatId && sendAsPeerIds && !prevSendAsPeerIds);
  }, [chatId, sendAsPeerIds]);

  const {
    handleFiles: handleRichMediaFiles,
    handleEditMedia: handleRichMediaEdit,
    handleCloseMediaEditor: handleCloseRichMediaEditor,
    handleSaveMediaEdit: handleSaveRichMediaEdit,
    editingAttachment: editingRichMediaAttachment,
    hasBlockingMedia: hasRichMediaBlocking,
  } = useRichMedia({
    richEditor,
    chat,
    chatId,
    threadId,
    fileSizeLimit,
    canSendPhotos: canSendPhotos && !isEditingMedia,
    canSendVideos: canSendVideos && !isEditingMedia,
    canSendDocuments: canSendDocuments && !isEditingMedia,
    canSendAudios: canSendAudios && !isEditingMedia,
    shouldSendInHighQuality: attachmentSettings.shouldSendInHighQuality,
  });
  const richMediaEditorSource = useMemo(() => (editingRichMediaAttachment ? {
    blobUrl: editingRichMediaAttachment.sourceBlobUrl ?? editingRichMediaAttachment.blobUrl,
    mimeType: editingRichMediaAttachment.mimeType,
    filename: editingRichMediaAttachment.filename,
  } : undefined), [editingRichMediaAttachment]);
  const handleApplyRichMediaEdit = useLastCallback((result: MediaEditorResult) => {
    if (result.kind === 'photo') void handleSaveRichMediaEdit(result.file, result.editState);
  });
  const hasAttachments = Boolean(attachments.length);
  const handleRichMediaSelect = useLastCallback((files: File[], shouldSendAsFile?: boolean) => {
    handleRichMediaFiles(files, undefined, undefined, shouldSendAsFile);
  });
  const getRichMessage = richEditor.getCurrentValue;
  const getHasInputContent = useDerivedSignal(
    () => richEditor.isReady && !richEditor.isEmpty(),
    // The value signal in deps is required to subscribe to its updates
    // eslint-disable-next-line react-hooks-static-deps/exhaustive-deps
    [getRichMessage, richEditor],
  );
  const getHasRichOnlyContent = useDerivedSignal(() => {
    if (!getHasInputContent()) return false;

    const richMessageAsFormatted = getRichInputAsFormatted(getRichMessage());
    return !richMessageAsFormatted
      || Boolean(isCurrentUserPremium && getUtf8Length(richMessageAsFormatted.text) > maxMessageLength);
  }, [getHasInputContent, getRichMessage, isCurrentUserPremium, maxMessageLength]);
  const hasInputContent = useDerivedState(getHasInputContent);
  const hasRichOnlyContent = useDerivedState(getHasRichOnlyContent);
  const canUndo = useDerivedState(richEditor.getCanUndo);
  const canRedo = useDerivedState(richEditor.getCanRedo);

  const expandRichInput = useLastCallback(() => {
    setIsRichInputExpanded({ isRichInputExpanded: true });
  });

  const collapseRichInput = useLastCallback(() => {
    if (hasRichMediaBlocking) return;

    setIsRichInputExpanded({ isRichInputExpanded: undefined });
  });

  useEffect(() => {
    if (isEditingMedia && isRichInputExpansionActive) {
      collapseRichInput();
    }
  }, [isEditingMedia, collapseRichInput, isRichInputExpansionActive]);

  const handleRichInputEscape = useLastCallback(() => {
    const editor = richEditor.editor;
    if (editor && hasActiveRichEditorTooltip(editor)) {
      return false;
    }

    collapseRichInput();
    return undefined;
  });

  const updateRichMessage = useLastCallback((value?: ApiInputRichMessage, shouldKeepHistory?: boolean) => {
    if (value && !isCurrentUserPremium && !isChatWithSelf) {
      const formattedValue = getRichInputAsFormatted(value);
      if (formattedValue && containsCustomEmoji(formattedValue)) {
        showCustomEmojiPremiumNotification();
        value = buildRichMessageFromFormatted(stripCustomEmoji(formattedValue));
      }
    }

    if (value && shouldKeepHistory) {
      richEditor.replaceValue(value);
    } else {
      richEditor.setValue(value);
    }
    return value;
  });

  const checkCanSendRichContent = useLastCallback(() => {
    if (hasRichMediaBlocking) {
      return false;
    }

    if (hasUnsupportedRichBlocks(richEditor.getValue())) {
      openRemoveUnsupportedDialog();
      return false;
    }

    if (!isInMessageList || isCurrentUserPremium) {
      return true;
    }

    const currentValue = richEditor.getValue();
    if (!currentValue.blocks.length || getRichInputAsFormatted(currentValue)) {
      return true;
    }

    const approximateValue = getRichInputAsFormatted(currentValue, APPROXIMATE_RICH_INPUT_FORMAT_OPTIONS);
    if (!isValidInputRichMessage(currentValue) || !approximateValue) {
      return true;
    }

    openRemoveFormattingModal();
    return false;
  });

  const handleCloseRemoveFormattingModal = useLastCallback(() => {
    shouldFocusAfterFormattingRemovalRef.current = false;
    closeRemoveFormattingModal();
  });

  const handleRemoveFormatting = useLastCallback(() => {
    const currentValue = richEditor.getValue();
    const formattedValue = getRichInputAsFormatted(
      currentValue,
      APPROXIMATE_RICH_INPUT_FORMAT_OPTIONS,
    )!;
    richEditor.replaceValue(buildRichMessageFromFormatted(formattedValue));
    shouldFocusAfterFormattingRemovalRef.current = true;
    closeRemoveFormattingModal();
  });

  // The message is not sent right away, so the user can review what remains
  const handleRemoveUnsupported = useLastCallback(() => {
    richEditor.replaceValue(removeUnsupportedRichBlocks(richEditor.getValue()));
    closeRemoveUnsupportedDialog();
  });

  const handleSubscribeToPremium = useLastCallback(() => {
    shouldFocusAfterFormattingRemovalRef.current = false;
    closeRemoveFormattingModal();
    openPremiumModal();
  });

  const handleRemoveFormattingModalCloseAnimationEnd = useLastCallback(() => {
    if (!shouldFocusAfterFormattingRemovalRef.current) {
      return;
    }

    shouldFocusAfterFormattingRemovalRef.current = false;
    richEditor.focus();
  });

  useEffect(() => {
    handleCloseRemoveFormattingModal();
  }, [chatId, threadId, isCurrentUserPremium, handleCloseRemoveFormattingModal]);

  useEffect(() => {
    if (!attachments.length || !attachments) {
      updateShouldSaveAttachmentsCompression({ shouldSave: false });
    }
  }, [attachments]);

  const canUseInlineBots = !chat || isChatAdmin(chat) || !isUserRightBanned(chat, 'sendInline', chatFullInfo);

  const isNeedPremium = isContactRequirePremium && isInStoryViewer;
  const isSendTextBlocked = isNeedPremium || (Boolean(chat) && !canSendPlainText);

  const [shouldSendGrouped, setShouldSendGrouped] = useState(attachmentSettings.shouldSendGrouped);
  const messagesCount = useDerivedState(() => getOutgoingMessagesCount({
    attachmentsCount: attachments.length,
    hasText: hasInputContent,
    isGrouped: shouldSendGrouped,
    forwardedCount: isForwarding ? forwardedMessagesCount : undefined,
  }), [hasInputContent, attachments, shouldSendGrouped, isForwarding, forwardedMessagesCount]);
  const paymentDialogKey = `composer-${type}-${messageListType}-${chatId}-${threadId}-${storyId}`;
  const starsForAllMessages = paidMessagesStars ? messagesCount * paidMessagesStars : 0;

  const {
    closeConfirmDialog: closeConfirmModalPayForMessage,
    dialogHandler: paymentMessageConfirmDialogHandler,
    shouldAutoApprove: shouldPaidMessageAutoApprove,
    setAutoApprove: setShouldPaidMessageAutoApprove,
    handleWithConfirmation: handleWithMainPaymentConfirmation,
    cancelWaitingForStars: cancelWaitingForPaidMessagesStars,
  } = usePaidMessageConfirmation(paymentDialogKey, chatId, starsForAllMessages, isStarsBalanceModalOpen, starsBalance);

  const singleMessagePaymentDialogKey = `${paymentDialogKey}-single`;
  const {
    closeConfirmDialog: closeSingleMessagePaymentDialog,
    dialogHandler: singleMessagePaymentDialogHandler,
    shouldAutoApprove: shouldSingleMessageAutoApprove,
    setAutoApprove: setShouldSingleMessageAutoApprove,
    handleWithConfirmation: handleWithSingleMessagePaymentConfirmation,
    cancelWaitingForStars: cancelWaitingForSingleMessageStars,
  } = usePaidMessageConfirmation(
    singleMessagePaymentDialogKey, chatId, paidMessagesStars || 0, isStarsBalanceModalOpen, starsBalance,
  );

  const prevPaidSendRichMessageRef = useRef<ApiInputRichMessage>();
  useEffect(() => {
    const richMessage = getRichMessage();
    if (areDeepEqual(richMessage, prevPaidSendRichMessageRef.current)) return;

    prevPaidSendRichMessageRef.current = richMessage;
    cancelWaitingForPaidMessagesStars();
    cancelWaitingForSingleMessageStars();
  }, [getRichMessage, cancelWaitingForPaidMessagesStars, cancelWaitingForSingleMessageStars]);

  const handleActionWithPaymentConfirmation = useLastCallback(<T extends (...args: any[]) => void>(
    handler: T,
    ...args: Parameters<T>
  ) => {
    cancelWaitingForSingleMessageStars();
    handleWithMainPaymentConfirmation(handler, ...args);
  });

  const handleSingleMessageWithPaymentConfirmation = useLastCallback(<T extends (...args: any[]) => void>(
    handler: T,
    ...args: Parameters<T>
  ) => {
    cancelWaitingForPaidMessagesStars();
    handleWithSingleMessagePaymentConfirmation(handler, ...args);
  });

  const sendMessageWithPrice = useLastCallback((
    params: ActionPayloads['sendMessage'], confirmedStars = paidMessagesStars || 0,
  ) => {
    // A story opened while the send waits is not what a message-list composer replies to
    sendMessage({ ...params, confirmedStars, ...(isInMessageList && { noCurrentStoryReply: true }) });
  });

  const clearSentDraft = useLastCallback((options?: Partial<ActionPayloads['clearDraft']>) => {
    // A story composer saves no draft, so the one its chat has comes from the message list
    if (isInStoryViewer) return;

    clearDraft({ chatId, threadId, ...options });
  });

  const sendMessageAndResetComposer = useLastCallback((
    params: ActionPayloads['sendMessage'], shouldPreserveInput?: boolean,
  ) => {
    if (!checkSuggestedPostBalance()) return;

    sendMessageWithPrice(params);
    clearSentDraft({ shouldKeepText: shouldPreserveInput });
    requestMeasure(() => {
      resetComposer(shouldPreserveInput);
    });
  });

  const sendInlineBotResultAndResetComposer = useLastCallback((params: ActionPayloads['sendInlineBotResult']) => {
    sendInlineBotResult({ ...params, confirmedStars: paidMessagesStars || 0 });
    clearSentDraft();
    requestMeasure(() => {
      resetComposer();
    });
  });

  const hasWebPagePreview = !hasAttachments && canAttachEmbedLinks && !noWebPage
    && webPagePreview?.webpageType === 'full';
  const isComposerBlocked = isSendTextBlocked && !editingMessage;

  useEffect(() => {
    if (!hasWebPagePreview) {
      updateAttachmentSettings({ isInvertedMedia: undefined });
    }
  }, [hasWebPagePreview]);

  const insertTextAndUpdateCursor = useLastCallback((text: string) => {
    if (isComposerBlocked || isAiRewriteActive) return;

    richEditor.insertContent({ type: 'text', text });
  });

  const insertFormattedTextAndUpdateCursor = useLastCallback((
    text: ApiFormattedText, shouldPrepend = false,
  ) => {
    if (isComposerBlocked) return;

    if (!richEditor.isReady && shouldPrepend) {
      updateRichMessage(buildRichMessageFromFormatted(text));
      return;
    }

    if (!richEditor.isReady) {
      return;
    }

    richEditor.insertContent({ type: 'formattedText', text }, shouldPrepend);
  });

  const insertCustomEmojiAndUpdateCursor = useLastCallback((emoji: ApiSticker) => {
    if (isComposerBlocked || isAiRewriteActive) return;

    richEditor.insertContent({ type: 'customEmoji', emoji });
  });

  const {
    shouldForceCompression,
    shouldForceAsFile,
    handleAppendFiles,
    handleFileSelect,
    handleClearAttachments,
    handleSetAttachments,
  } = useAttachmentModal({
    attachments,
    setAttachments,
    fileSizeLimit,
    chatId,
    getHasRichOnlyContent,
    canSendAudios,
    canSendVideos,
    canSendPhotos,
    canSendDocuments,
    editedMessage: editingMessage,
    shouldSendInHighQuality: attachmentSettings.shouldSendInHighQuality,
  });

  useEffect(() => {
    if (!mediaEditorMessage) return undefined;
    const media = getMessagePhoto(mediaEditorMessage) || getMessageDocumentPhoto(mediaEditorMessage)
      || getMessageVideo(mediaEditorMessage);
    if (!media) return undefined;
    const mediaHash = getMediaHash(media, 'full');
    if (!mediaHash) return undefined;
    let isCancelled = false;
    fetch(mediaHash, ApiMediaFormat.BlobUrl).then(async (blobUrl) => {
      if (isCancelled || !blobUrl) return;
      const blob = await fetchBlob(blobUrl);
      const attachment = await buildAttachment(getMediaFilename(media), blob, {
        isFromMessageMedia: true,
        shouldSendAsSpoiler: (media.mediaType !== 'document' && media.isSpoiler) || undefined,
      });
      const cover = media.mediaType === 'video' ? media.cover : undefined;
      const coverHash = cover && getMediaHash(cover, 'full');
      const coverBlobUrl = coverHash ? await fetch(coverHash, ApiMediaFormat.BlobUrl) : undefined;
      const coverBlob = coverBlobUrl ? await fetchBlob(coverBlobUrl) : undefined;
      if (isCancelled || (cover && !coverBlob)) {
        revokeAttachmentUrls(attachment);
        return;
      }

      handleSetAttachments([coverBlob
        ? buildAttachmentWithVideoCover(attachment, coverBlob, getPhotoFullDimensions(cover!))
        : attachment]);
    });

    return () => {
      isCancelled = true;
    };
  }, [mediaEditorMessage, handleSetAttachments]);

  const [isBotCommandMenuOpen, openBotCommandMenu, closeBotCommandMenu] = useFlag();
  const [isSymbolMenuOpen, openSymbolMenu, closeSymbolMenu] = useFlag();
  const [isSymbolMenuLoaded, markSymbolMenuLoaded] = useFlag();
  const [isSendAsMenuOpen, openSendAsMenu, closeSendAsMenu] = useFlag();
  const [isHoverDisabled, disableHover, enableHover] = useFlag();

  const [isEmbeddedMessageOpen, setIsEmbeddedMessageOpen] = useState(false);

  const hasBotKeyboard = Boolean(botKeyboardMessageId) && isInMessageList && messageListType === 'thread';
  const canShowBotKeyboard = hasBotKeyboard && !editingMessage && !isSelectModeActive && !activeRecording;
  const canShowSymbolMenu = (!isComposerBlocked || canSendGifs || canSendStickers)
    && !isNeedPremium && !isAccountFrozen;
  const isSymbolMenuShown = canShowSymbolMenu && (isSymbolMenuOpen || isSymbolMenuForced) && isSymbolMenuLoaded;
  const isSymbolMenuInKeyboardSlot = Boolean(isMobile && hasBotKeyboard);
  const isBotKeyboardSuppressed = (IS_TOUCH_ENV && isInputHasFocus) || hasInputContent
    || Boolean(isMobile && (isSymbolMenuShown || hasActiveMiddleSearch));
  const isBotKeyboardShown = canShowBotKeyboard && botKeyboardMessageId !== hiddenBotKeyboardId
    && !isBotKeyboardSuppressed;
  const isBotKeyboardOpen = isBotKeyboardShown && !isRichInputExpansionActive;
  const isKeyboardSlotOpen = isBotKeyboardShown || (isSymbolMenuInKeyboardSlot && isSymbolMenuShown);

  useEffect(() => {
    if (!pendingForceReplyId) return;
    applyForceReply({ chatId, threadId, messageId: pendingForceReplyId });
  }, [chatId, pendingForceReplyId, threadId]);

  const hideBotKeyboard = useLastCallback(() => {
    setHiddenBotKeyboardId({ chatId, threadId, messageId: botKeyboardMessageId });
  });

  const showBotKeyboard = useLastCallback(() => {
    setHiddenBotKeyboardId({ chatId, threadId, messageId: undefined });
  });

  useEffectWithPrevDeps(([prevHasInputContent, wasBotKeyboardOpen, prevChatId, prevThreadId]) => {
    if (!hasInputContent || prevHasInputContent || !wasBotKeyboardOpen) return;
    if (chatId !== prevChatId || threadId !== prevThreadId) return;

    hideBotKeyboard();
  }, [hasInputContent, isBotKeyboardOpen, chatId, threadId]);

  useEffect(() => {
    if (!activeRecording) return;
    const input = document.getElementById(editableInputId);
    if (input && document.activeElement === input) {
      input.blur();
    }
  }, [activeRecording, editableInputId]);

  const isRecordingVoiceNow = Boolean(activeVoiceRecording && !isRecordingPaused);
  const isRecordingVideoNow = Boolean(activeVideoRecording && !isVideoRecordingPaused && !isRecordingFinished);
  const shouldSendRecordingStatus = isForCurrentMessageList && !isInStoryViewer;
  useInterval(() => {
    sendMessageAction({ type: 'recordAudio' });
  }, shouldSendRecordingStatus && isRecordingVoiceNow ? SEND_MESSAGE_ACTION_INTERVAL : undefined);
  useInterval(() => {
    sendMessageAction({ type: 'recordRound' });
  }, shouldSendRecordingStatus && isRecordingVideoNow ? SEND_MESSAGE_ACTION_INTERVAL : undefined);

  useEffect(() => {
    if (!isForCurrentMessageList || isInStoryViewer) return;
    if (!isRecordingVoiceNow && !isRecordingVideoNow) {
      sendMessageAction({ type: 'cancel' });
    }
  }, [isRecordingVoiceNow, isRecordingVideoNow, isForCurrentMessageList, isInStoryViewer, sendMessageAction]);

  useEffect(() => {
    return () => {
      discardRecordingVideo();
    };
  }, [chatId, threadId, discardRecordingVideo]);

  const canSendTyping = isForCurrentMessageList && !isInStoryViewer && !isRichInputExpansionActive && !editingMessage;
  const prevTypingRichMessageRef = useRef<ApiInputRichMessage>();
  useEffect(() => {
    const richMessage = getRichMessage();
    const isChanged = richMessage !== prevTypingRichMessageRef.current;
    prevTypingRichMessageRef.current = richMessage;
    // Content flags come from signals, as a value change runs this before the render that updates them
    if (canSendTyping && isChanged && richEditor.getIsValueEdited()
      && getHasInputContent() && !getHasRichOnlyContent()) {
      sendMessageAction({ type: 'typing' });
    }
  }, [canSendTyping, getHasInputContent, getHasRichOnlyContent, getRichMessage, richEditor, sendMessageAction]);

  const isAdmin = chat && isChatAdmin(chat);

  const insertMention = useLastCallback((peer: ApiPeer, forceFocus = false) => {
    if (isAiRewriteActive) return;

    const username = getMainUsername(peer);
    const text = username ? `@${username}` : getPeerTitle(lang, peer);
    if (!text) {
      return;
    }

    if (forceFocus) {
      richEditor.focus();
    }
    richEditor.insertContent([{
      type: 'mention',
      userId: peer.id,
      username,
      text,
    }, { type: 'text', text: ' ' }]);
  });

  useEffect(() => {
    if (!insertingPeerIdMention) return;
    const peer = selectPeer(getGlobal(), insertingPeerIdMention);
    if (peer) {
      insertMention(peer, true);
    }
    updateInsertingPeerIdMention({ peerId: undefined });
  }, [insertingPeerIdMention, insertMention]);

  const [aiMessageToSend, setAiMessageToSend] = useState<ApiInputRichMessage>();
  useEffect(() => {
    if (!isInMessageList || !aiMessageEditorPendingResult) return;

    const {
      content, shouldSendWithAttachments, shouldSend,
      chatId: resultChatId, threadId: resultThreadId,
    } = aiMessageEditorPendingResult;

    if (shouldSendWithAttachments) return;
    if (resultChatId !== chatId || resultThreadId !== threadId) return;

    setAiMessageToSend(updateRichMessage(
      content.type === 'rich' ? content.richMessage : buildRichMessageFromFormatted(content.text), true,
    ));

    if (!shouldSend) clearAiMessageEditorPendingResult();
  }, [isInMessageList, aiMessageEditorPendingResult, chatId,
    clearAiMessageEditorPendingResult, threadId, updateRichMessage]);

  const hasQuickReplies = Boolean(quickReplies && Object.keys(quickReplies).length);

  const cancelAiRewrite = useLastCallback((rewrite: NonNullable<TabState['aiRewriteOnSend']>) => {
    if (rewrite.status === 'applying' && richEditor.getCurrentValue() === aiRewriteAppliedValueRef.current) {
      updateRichMessage(buildRichMessageFromFormatted(rewrite.source), true);
      setAiMessageToSend(undefined);
    }

    cancelAiRewriteOnSend({ chatId: rewrite.chatId, threadId: rewrite.threadId });
  });

  const leaveAiRewrite = useLastCallback((rewrite: NonNullable<TabState['aiRewriteOnSend']>) => {
    if (rewrite.status !== 'failed') {
      showNotification({ message: { key: 'AiAlwaysUseLeftChatNotSent' } });
    }
    cancelAiRewrite(rewrite);
  });

  const cancelOwnAiRewrite = useLastCallback(() => {
    if (ownAiRewrite) cancelAiRewrite(ownAiRewrite);
  });

  // Should be placed before `useDraft` to save the restored source text into the draft
  useLayoutEffect(() => () => {
    if (!isInMessageList) return;

    const rewrite = selectTabState(getGlobal()).aiRewriteOnSend;
    if (rewrite?.chatId === chatId && rewrite.threadId === threadId && rewrite.messageListType === messageListType) {
      leaveAiRewrite(rewrite);
    }
  }, [isInMessageList, chatId, threadId, messageListType, leaveAiRewrite]);

  useDraft({
    draft,
    chatId,
    threadId,
    messageListType,
    getRichMessage,
    replaceRichMessage: updateRichMessage,
    editedMessage: editingMessage,
    isEditHidden,
    isDisabled: isInStoryViewer || Boolean(requestedDraft) || (!hasSuggestedPost && isMonoforum),
    isBlocked: isComposerBlocked,
    hasUnresolvedMedia: hasRichMediaBlocking,
  });

  useLoadLinkPreview({
    chatId,
    threadId,
    getRichMessage,
  });

  const resetComposer = useLastCallback((shouldPreserveInput = false, shouldSkipCollapseLatch = false) => {
    if (!shouldPreserveInput) {
      if (!shouldSkipCollapseLatch && !isKeyboardSlotOpen) {
        const footer = inputRef.current?.closest<HTMLElement>('.middle-column-footer');
        const scroller = footer?.parentElement?.querySelector<HTMLElement>(':scope > .MessageList');
        if (scroller) {
          armSendCollapseReserve(scroller);
        }
      }

      updateRichMessage(undefined);
    }

    setAttachments(MEMO_EMPTY_ARRAY);
    collapseRichInput();

    if (isMobile) {
      // @optimization
      setTimeout(() => closeSymbolMenu(), SENDING_ANIMATION_DURATION);
    } else {
      closeSymbolMenu();
    }
  });

  const validateTextLength = useLastCallback((text: string, isAttachmentModal?: boolean) => {
    const maxLength = isAttachmentModal ? captionLimit : maxMessageLength;
    const textLength = getUtf8Length(text);
    if (textLength > maxLength) {
      const extraLength = textLength - maxLength;
      showNotification({
        message: {
          key: 'ErrorMessageTooLong',
          variables: {
            count: extraLength,
          },
          options: {
            pluralValue: extraLength,
          },
        },
      });

      return false;
    }
    return true;
  });

  const validateRichMessageLimits = useLastCallback((value: ApiInputRichMessage) => {
    const usage = getRichMessageUsage(value);

    if (usage.textLength > richMessageLengthLimit) {
      const extraLength = usage.textLength - richMessageLengthLimit;
      showNotification({
        message: {
          key: 'ErrorMessageTooLong',
          variables: { count: extraLength },
          options: { pluralValue: extraLength },
        },
      });
      return false;
    }

    if (usage.blockCount > richMessageMaxBlocks) {
      const extraCount = usage.blockCount - richMessageMaxBlocks;
      showNotification({
        message: {
          key: 'ErrorRichMessageTooManyBlocks',
          variables: { count: extraCount },
          options: { pluralValue: extraCount },
        },
      });
      return false;
    }

    if (usage.maxDepth > richMessageMaxDepth) {
      showNotification({
        message: {
          key: 'ErrorRichMessageTooDeep',
          variables: { count: richMessageMaxDepth },
        },
      });
      return false;
    }

    if (usage.mediaCount > richMessageMaxMedia) {
      const extraCount = usage.mediaCount - richMessageMaxMedia;
      showNotification({
        message: {
          key: 'ErrorRichMessageTooManyMedia',
          variables: { count: extraCount },
          options: { pluralValue: extraCount },
        },
      });
      return false;
    }

    if (usage.maxTableColumnCount > richMessageMaxTableColumns) {
      showNotification({
        message: {
          key: 'ErrorRichMessageTableTooWide',
          variables: { count: richMessageMaxTableColumns },
        },
      });
      return false;
    }

    return true;
  });

  const [handleEditComplete, finishEditing] = useEditing(
    getRichMessage,
    updateRichMessage,
    editingMessage,
    resetComposer,
    validateTextLength,
    chatId,
    threadId,
    messageListType,
    isSendTextBlocked ? undefined : draft,
    editingDraft,
  );

  // Handle chat change (should be placed after `useDraft` and `useEditing`)
  const resetComposerRef = useStateRef(resetComposer);
  const cancelRecordingVoiceRef = useStateRef(cancelRecordingVoice);
  useLayoutEffect(() => {
    return () => {
      // eslint-disable-next-line react-hooks-static-deps/exhaustive-deps
      cancelRecordingVoiceRef.current();
      // eslint-disable-next-line react-hooks-static-deps/exhaustive-deps
      resetComposerRef.current(false, true);
    };
  }, [chatId, threadId, resetComposerRef, cancelRecordingVoiceRef]);

  const areAllGiftsDisallowed = useMemo(() => {
    if (!disallowedGifts) {
      return undefined;
    }
    return Object.values(disallowedGifts).every(Boolean);
  }, [disallowedGifts]);

  const shouldShowGiftButton = Boolean(!isChatWithSelf && shouldDisplayGiftsButton && !areAllGiftsDisallowed);
  const shouldShowSuggestedPostButton = isMonoforum && !editingMessage
    && !isForwarding && !isReplying && !draft?.suggestedPostInfo;

  const showCustomEmojiPremiumNotification = useLastCallback(() => {
    const notificationNumber = customEmojiNotificationNumberRef.current;
    if (!notificationNumber) {
      showNotification({
        message: lang('UnlockPremiumEmojiHint'),
        action: {
          action: 'openPremiumModal',
          payload: { initialSection: 'animated_emoji' },
        },
        actionText: lang('PremiumMore'),
      });
    } else {
      showNotification({
        message: lang('UnlockPremiumEmojiHint2'),
        action: {
          action: 'openChat',
          payload: { id: currentUserId, shouldReplaceHistory: true },
        },
        actionText: lang('Open'),
      });
    }
    customEmojiNotificationNumberRef.current = Number(!notificationNumber);
  });

  const isStoryReactionPickerOpen = isInStoryViewer && Boolean(isReactionPickerOpen);
  const isComposerEngaged = isInputHasFocus || isSymbolMenuOpen || isSymbolMenuForced || isBotKeyboardOpen
    || isSendAsMenuOpen || isStoryReactionPickerOpen || Boolean(activeRecording) || attachments.length > 0;
  const isComposerActive = isComposerEngaged || isAttachMenuOpen;

  const mainButtonState = useDerivedState(() => {
    if (!isComposerEngaged && onForward && !(hasInputContent && !hasAttachments)) {
      return MainButtonState.Forward;
    }

    if (editingMessage) {
      return MainButtonState.Edit;
    }

    if (isInMessageList && stoppableTypingDraftId && !editingMessage && !isInScheduledList && !isForwarding
      && !activeVoiceRecording && !activeVideoRecording) {
      return MainButtonState.Stop;
    }

    if ((IS_VOICE_RECORDING_SUPPORTED || IS_VIDEO_RECORDING_SUPPORTED)
      && !activeVoiceRecording && !activeVideoRecording && !isForwarding && !isRichInputExpansionActive
      && !(hasInputContent && !hasAttachments)) {
      return MainButtonState.Record;
    }

    if (isInScheduledList) {
      return MainButtonState.Schedule;
    }

    return MainButtonState.Send;
  }, [
    activeVoiceRecording, activeVideoRecording, editingMessage, hasAttachments, isForwarding, isComposerEngaged,
    onForward, isInScheduledList, hasInputContent, isRichInputExpansionActive,
    isInMessageList, stoppableTypingDraftId,
  ]);
  const canShowCustomSendMenu = !isInScheduledList;

  const {
    isContextMenuOpen: isCustomSendMenuOpen,
    handleContextMenu,
    handleContextMenuClose,
    handleContextMenuHide,
  } = useContextMenuHandlers(
    mainButtonRef, !(mainButtonState === MainButtonState.Send && canShowCustomSendMenu) || isAiRewriteActive,
  );

  const canSwitchRecordMode = CAN_SWITCH_RECORD_MODE
    && canSendVoiceByPrivacy && canSendVoices && canSendRoundVideos;

  const {
    isContextMenuOpen: isRecordModeMenuOpen,
    handleContextMenu: handleRecordModeContextMenu,
    handleContextMenuClose: handleRecordModeMenuClose,
    handleContextMenuHide: handleRecordModeMenuHide,
  } = useContextMenuHandlers(
    mainButtonRef, !(mainButtonState === MainButtonState.Record && canSwitchRecordMode),
  );

  const handleSelectRecordMode = useLastCallback((mode: RecordMode) => {
    setSettingOption({ lastRecordMessageMode: mode });
    handleRecordModeMenuClose();
  });

  const {
    contextMenuAnchor: storyReactionPickerAnchor,
    handleContextMenu: handleStoryPickerContextMenu,
    handleBeforeContextMenu: handleBeforeStoryPickerContextMenu,
    handleContextMenuHide: handleStoryPickerContextMenuHide,
  } = useContextMenuHandlers(storyReactionRef, !isInStoryViewer);

  useEffect(() => {
    if (isReactionPickerOpen) return;

    if (storyReactionPickerAnchor) {
      openStoryReactionPicker({
        peerId: chatId,
        storyId: storyId!,
        position: storyReactionPickerAnchor,
      });
      handleStoryPickerContextMenuHide();
    }
  }, [chatId, handleStoryPickerContextMenuHide, isReactionPickerOpen, storyId, storyReactionPickerAnchor]);

  const { className: peerColorClass, style: peerColorStyle } = usePeerColor({
    peer: sendAsPeer || currentUser,
    theme,
  });

  const hasGifFromPicker = attachments.some((a) => a.gif);

  const resolveFilePasteTarget = useLastCallback(() => {
    if (isRichInputExpansionActive) {
      return 'richMedia';
    }

    const currentRichMessage = richEditor.getValue();
    const hasUnrepresentableRichContent = Boolean(
      currentRichMessage.blocks.length && !getRichInputAsFormatted(currentRichMessage),
    );

    return hasUnrepresentableRichContent ? 'none' : 'attachmentModal';
  });
  const getRichMediaPastePosition = useLastCallback(() => richEditor.editor?.state.selection.from);

  useClipboardPaste(
    (isForCurrentMessageList || isInStoryViewer) && !isAiRewriteActive,
    insertFormattedTextAndUpdateCursor,
    handleSetAttachments,
    editingMessage,
    resolveFilePasteTarget,
    !attachments.length,
    hasGifFromPicker,
    handleRichMediaFiles,
    getRichMediaPastePosition,
  );

  const handleEmbeddedClear = useLastCallback(() => {
    if (hasRichMediaBlocking) return;

    if (editingMessage) {
      finishEditing();
    }
  });

  const checkSlowMode = useLastCallback(() => {
    if (slowMode && !isAdmin) {
      const messageInput = document.querySelector<HTMLDivElement>(editableInputCssSelector);

      const nowSeconds = getServerTime();
      const secondsSinceLastMessage = lastMessageSendTimeSecondsRef.current
        && Math.floor(nowSeconds - lastMessageSendTimeSecondsRef.current);
      const nextSendDateNotReached = slowMode.nextSendDate && slowMode.nextSendDate > nowSeconds;

      if (
        (secondsSinceLastMessage !== undefined && secondsSinceLastMessage < slowMode.seconds)
        || nextSendDateNotReached
      ) {
        const secondsRemaining = nextSendDateNotReached
          ? slowMode.nextSendDate! - nowSeconds
          : slowMode.seconds - secondsSinceLastMessage!;

        showDialog({
          data: {
            type: 'localized',
            text: {
              key: 'SlowModeHint',
              variables: {
                time: formatMediaDuration(secondsRemaining),
              },
            },
          },
        });

        messageInput?.blur();

        return false;
      }
    }
    return true;
  });

  const validateEphemeralReply = useLastCallback(() => {
    if (
      draft?.replyInfo?.type === 'ephemeral'
      && !selectEphemeralMessage(getGlobal(), chatId, draft.replyInfo.replyToMsgId)
    ) {
      showNotification({ message: { key: 'EphemeralReplyUnavailable' } });
      return false;
    }

    return true;
  });

  // Runs before the input is cleared, as the `sendMessage` action drops such commands instead of sending them publicly
  const validateEphemeralCommand = useLastCallback((isScheduled: boolean) => {
    if (!chat || editingMessage || isEphemeralReply) return true;

    const command = resolveEphemeralCommand(getGlobal(), {
      chat, commandText: getRichMessageText(richEditor.getValue()),
    });
    if (!command) return true;

    if (isScheduled || isInScheduledList) {
      showNotification({ message: { key: 'EphemeralCantSchedule' } });
      return false;
    }

    if (command === 'ambiguous') {
      showNotification({ message: { key: 'EphemeralCommandAmbiguous' } });
      return false;
    }

    return true;
  });

  const requestInputSchedule = useLastCallback((callback: Parameters<typeof requestCalendar>[0]) => {
    if (validateEphemeralCommand(true)) requestMessageSchedule(callback);
  });

  // Runs before the input and the draft are cleared, so the message and the offer stay for after the top-up
  const checkSuggestedPostBalance = useLastCallback(() => {
    const global = getGlobal();
    const currentDraft = selectDraft(global, chatId, threadId);
    // As the send does, which leaves the offer out when forwarding
    const topUp = !currentDraft?.replyInfo && !isForwarding
      ? getSuggestedPostTopUp(global, currentDraft?.suggestedPostInfo)
      : undefined;
    if (!topUp) return true;

    openStarsBalanceModal(topUp);
    return false;
  });

  const canSendAttachments = (attachmentsToSend: ApiAttachment[]): boolean => {
    if (!currentMessageList && !storyId) {
      return false;
    }
    if (attachmentsToSend.some(({ isPreparing }) => isPreparing)) {
      return false;
    }

    const currentRichMessage = richEditor.getValue();
    if (hasUnsupportedRichBlocks(currentRichMessage)) {
      openRemoveUnsupportedDialog();
      return false;
    }

    const formattedRichMessage = currentRichMessage.blocks.length
      ? getRichInputAsFormatted(currentRichMessage) : undefined;
    if (currentRichMessage.blocks.length && !formattedRichMessage) {
      return false;
    }

    const { text } = formattedRichMessage || { text: '' };
    if (!text && !attachmentsToSend.length) {
      return false;
    }
    if (!validateTextLength(text, true)) return false;
    if (!checkSlowMode()) return false;

    return true;
  };

  const sendAttachments = useLastCallback(({
    attachments: attachmentsToSend,
    sendCompressed = attachmentSettings.shouldCompress,
    sendGrouped = attachmentSettings.shouldSendGrouped,
    isSilent,
    scheduledAt,
    scheduleRepeatPeriod,
    isInvertedMedia,
    confirmedStars,
  }: {
    attachments: ApiAttachment[];
    sendCompressed?: boolean;
    sendGrouped?: boolean;
    isSilent?: boolean;
    scheduledAt?: number;
    scheduleRepeatPeriod?: number;
    isInvertedMedia?: true;
    confirmedStars?: number;
  }) => {
    if (!validateEphemeralReply() || !validateEphemeralCommand(Boolean(scheduledAt))) return;

    if (!currentMessageList && !storyId) {
      return;
    }
    isSilent = isSilent || isSilentPosting;

    const currentRichMessage = richEditor.getValue();
    const formattedRichMessage = currentRichMessage.blocks.length
      ? getRichInputAsFormatted(currentRichMessage) : undefined;
    const { text, entities } = formattedRichMessage || { text: '' };

    isInvertedMedia = text && sendCompressed && sendGrouped ? isInvertedMedia : undefined;

    if (editingMessage) {
      editMessage({
        messageList: currentMessageList,
        text,
        entities,
        attachments: prepareAttachmentsToSend(attachmentsToSend, sendCompressed),
      });
      finishEditing();
      return;
    }

    if (!checkSuggestedPostBalance()) return;

    sendMessageWithPrice({
      messageList: currentMessageList,
      text,
      entities,
      scheduledAt,
      scheduleRepeatPeriod,
      isSilent,
      shouldUpdateStickerSetOrder,
      // Stickers cannot have a caption
      attachments: prepareAttachmentsToSend(attachmentsToSend, sendCompressed, canSendStickers && !text),
      shouldGroupMessages: sendGrouped,
      isInvertedMedia,
      shouldSendForwards: true,
      shouldClearDraft: isInMessageList && !isComposerBlocked,
    }, confirmedStars);

    lastMessageSendTimeSecondsRef.current = getServerTime();

    clearSentDraft({ isLocalOnly: !isComposerBlocked, shouldKeepText: isComposerBlocked });

    // Wait until message animation starts
    requestMeasure(() => {
      resetComposer(false, Boolean(scheduledAt && !isInScheduledList));
    });
  });

  const handleSendAttachmentsFromModal = useLastCallback((
    sendCompressed: boolean,
    sendGrouped: boolean,
    isInvertedMedia?: true,
    isSilent?: boolean,
  ) => {
    if (canSendAttachments(attachments)) {
      if (editingMessage) {
        sendAttachments({
          attachments,
          sendCompressed,
          sendGrouped,
          isInvertedMedia,
        });
        return;
      }

      handleActionWithPaymentConfirmation(sendModalAttachments, sendCompressed, isInvertedMedia, isSilent);
    }
  });

  const sendModalAttachments = useLastCallback((
    sendCompressed: boolean, isInvertedMedia?: true, isSilent?: boolean,
  ) => {
    if (!attachments.length) return;

    sendAttachments({
      attachments,
      sendCompressed,
      sendGrouped: shouldSendGrouped,
      isInvertedMedia,
      isSilent,
    });
  });

  const handleAttachmentModalClear = useLastCallback(() => {
    cancelWaitingForPaidMessagesStars();
    handleClearAttachments();
  });

  const handleTodoListModalClear = useLastCallback(() => {
    cancelWaitingForSingleMessageStars();
    closeTodoListModal();
  });

  const handleSendAttachments = useLastCallback((
    sendCompressed: boolean,
    sendGrouped: boolean,
    isSilent?: boolean,
    scheduledAt?: number,
    isInvertedMedia?: true,
    scheduleRepeatPeriod?: number,
  ) => {
    if (canSendAttachments(attachments)) {
      sendAttachments({
        attachments,
        sendCompressed,
        sendGrouped,
        isSilent,
        scheduledAt,
        scheduleRepeatPeriod,
        isInvertedMedia,
      });
    }
  });

  const canRewriteOnSend = Boolean(isInMessageList && aiChatStyle && !editingMessage && !hasAttachments
    && !hasRichOnlyContent && !activeRecording && !hasSuggestedPost);
  const aiRewriteFailedSource = aiRewrite?.status === 'failed' ? aiRewrite.source : undefined;
  const getIsRewritableContent = useDerivedSignal(() => {
    if (!aiChatStyle || !getHasInputContent() || getRichMessage() === aiMessageToSend) return false;

    const formatted = getRichInputAsFormatted(getRichMessage());
    return Boolean(formatted && canRewriteTextWithAi(formatted.text)
      && !areDeepEqual(aiRewriteFailedSource, { text: formatted.text, entities: formatted.entities }));
  }, [aiChatStyle, aiMessageToSend, aiRewriteFailedSource, getHasInputContent, getRichMessage]);
  const isRewritableContent = useDerivedState(getIsRewritableContent);
  const willRewriteOnSend = canRewriteOnSend && isRewritableContent;
  const aiStyleTitle = useMemo(() => (
    willRewriteOnSend ? getAiChatStyleTitle(lang, aiChatStyle!, aiTones) : undefined
  ), [willRewriteOnSend, aiChatStyle, aiTones, lang]);

  const handleSendCore = useLastCallback(
    (
      currentAttachments: ApiAttachment[],
      confirmedStars: number,
      isSilent = false,
      scheduledAt?: number,
      scheduleRepeatPeriod?: number,
      shouldSkipWebPagePreview?: boolean,
      shouldSkipAiRewrite?: boolean,
    ) => {
      const richEditorValue = richEditor.getValue();
      const currentRichMessage = richEditorValue.blocks.length ? richEditorValue : undefined;
      const formattedRichMessage = currentRichMessage ? getRichInputAsFormatted(currentRichMessage) : undefined;
      const richMessageToSend = hasRichOnlyContent ? currentRichMessage : undefined;
      const { text, entities } = richMessageToSend
        ? { text: '' }
        : formattedRichMessage || { text: '' };

      if (currentAttachments.length) {
        if (canSendAttachments(currentAttachments)) {
          sendAttachments({
            attachments: currentAttachments,
            scheduledAt,
            scheduleRepeatPeriod,
            isSilent,
            confirmedStars,
          });
        }
        return;
      }

      if (richMessageToSend) {
        if (
          !currentMessageList
          || !isValidInputRichMessage(richMessageToSend)
          || !validateRichMessageLimits(richMessageToSend)
        ) {
          return;
        }
        if (!checkSlowMode()) return;

        if (editingMessage) {
          editMessage({
            messageList: currentMessageList,
            text: '',
            richMessage: richMessageToSend,
          });
          finishEditing();
          return;
        }

        const effectId = effect?.id;
        if (areEffectsSupported) saveEffectInDraft({ chatId, threadId, effectId: undefined });

        sendMessageWithPrice({
          messageList: currentMessageList,
          richMessage: richMessageToSend,
          scheduledAt,
          scheduleRepeatPeriod,
          isSilent,
          shouldUpdateStickerSetOrder,
          effectId,
          shouldSendForwards: true,
          shouldClearDraft: isInMessageList,
        }, confirmedStars);

        lastMessageSendTimeSecondsRef.current = getServerTime();
        clearSentDraft({ isLocalOnly: true, shouldKeepReply: isForwarding });

        requestMeasure(() => {
          resetComposer(false, Boolean(scheduledAt && !isInScheduledList));
        });
        return;
      }

      if (!text && !isForwarding) {
        return;
      }

      if (!validateTextLength(text)) return;

      const messageInput = document.querySelector<HTMLDivElement>(editableInputCssSelector);

      const effectId = effect?.id;

      if (text || isForwarding) {
        if (!checkSlowMode()) return;

        const isAiRewriteFailed = aiRewrite?.status === 'failed';
        const shouldSendAsWritten = isAiRewriteFailed && areDeepEqual(aiRewrite.source, { text, entities });
        if (isAiRewriteFailed) cancelAiRewriteOnSend({ chatId, threadId });

        if (shouldSendAsWritten && ((aiRewrite.isSilent && !isSilent) || (aiRewrite.scheduledAt && !scheduledAt))
          && areDeepEqual(aiRewrite.route, getSendRoute())) {
          handleSendCore(
            currentAttachments,
            confirmedStars,
            isSilent || aiRewrite.isSilent,
            scheduledAt || aiRewrite.scheduledAt,
            scheduledAt ? scheduleRepeatPeriod : aiRewrite.scheduleRepeatPeriod,
            shouldSkipWebPagePreview,
            true,
          );
          return;
        }

        if (canRewriteOnSend && !shouldSkipAiRewrite && !shouldSendAsWritten && canRewriteTextWithAi(text)
          && richEditor.getCurrentValue() !== aiMessageToSend) {
          closeSymbolMenu();
          rewriteMessageOnSend({
            chatId,
            threadId,
            messageListType,
            route: getSendRoute(),
            text: { text, entities },
            isSilent,
            scheduledAt,
            scheduleRepeatPeriod,
            confirmedStars: starsForAllMessages,
          });
          return;
        }

        const shouldUseWebPagePreview = hasWebPagePreview && !shouldSkipWebPagePreview;
        const isInvertedMedia = shouldUseWebPagePreview ? attachmentSettings.isInvertedMedia : undefined;

        if (areEffectsSupported) saveEffectInDraft({ chatId, threadId, effectId: undefined });

        sendMessageWithPrice({
          messageList: currentMessageList,
          text,
          entities,
          scheduledAt,
          scheduleRepeatPeriod,
          isSilent,
          shouldUpdateStickerSetOrder,
          isInvertedMedia,
          effectId,
          webPageMediaSize: shouldSkipWebPagePreview ? undefined : attachmentSettings.webPageMediaSize,
          webPageUrl: shouldUseWebPagePreview ? webPagePreview.url : undefined,
          shouldSendForwards: true,
          shouldClearDraft: isInMessageList,
        }, confirmedStars);
      }

      lastMessageSendTimeSecondsRef.current = getServerTime();
      clearSentDraft({ isLocalOnly: true, shouldKeepText: isComposerBlocked, shouldKeepReply: isForwarding });

      if (IS_IOS && messageInput && messageInput === document.activeElement) {
        applyIosAutoCapitalizationFix(messageInput);
      }

      // Wait until message animation starts
      requestMeasure(() => {
        resetComposer(false, Boolean(scheduledAt && !isInScheduledList));
      });
    },
  );

  const handleSend = useLastCallback(async (
    isSilent = false,
    scheduledAt?: number,
    scheduleRepeatPeriod?: number,
    shouldSkipWebPagePreview?: boolean,
    shouldSkipAiRewrite?: boolean,
  ) => {
    if (!validateEphemeralReply() || !validateEphemeralCommand(Boolean(scheduledAt))) return;
    if (!checkSuggestedPostBalance()) return;

    if (!currentMessageList && !storyId) {
      return;
    }

    isSilent = isSilent || isSilentPosting;
    const confirmedStars = paidMessagesStars || 0;

    let currentAttachments = attachments;

    if (activeRecording) markRecordingPending();
    try {
      // The live one, as the recording may have gone while the confirmation waited
      if (getLiveVoiceRecording()) {
        const record = await stopRecordingVoice();
        const ttlSeconds = isViewOnceEnabled ? ONE_TIME_MEDIA_TTL_SECONDS : undefined;
        if (record) {
          const { blob, duration, waveform } = record;
          currentAttachments = [await buildAttachment(
            VOICE_RECORDING_FILENAME,
            blob,
            { voice: { duration, waveform }, ttlSeconds },
          )];
        }
      }

      if (activeVideoRecording) {
        const record = await stopRecordingVideo();
        const ttlSeconds = isViewOnceEnabled ? ONE_TIME_MEDIA_TTL_SECONDS : undefined;
        if (record && record.durationMs >= MIN_ROUND_VIDEO_RECORDING_TIME) {
          const { blob, duration } = record;
          currentAttachments = [await prepareAttachment(await buildAttachment(
            VIDEO_RECORDING_FILENAME,
            blob,
            {
              isRoundVideo: true,
              ttlSeconds,
              quick: { width: ROUND_VIDEO_RECORDING_SIZE, height: ROUND_VIDEO_RECORDING_SIZE, duration },
            },
          ))];
        }
      }

      handleSendCore(
        currentAttachments,
        confirmedStars,
        isSilent,
        scheduledAt,
        scheduleRepeatPeriod,
        shouldSkipWebPagePreview,
        shouldSkipAiRewrite,
      );
    } finally {
      unmarkRecordingPending();
    }
  });

  const handleSendWithConfirmation = useLastCallback((
    isSilent = false,
    scheduledAt?: number,
    scheduleRepeatPeriod?: number,
    shouldSkipWebPagePreview?: boolean,
    shouldSkipAiRewrite?: boolean,
  ) => {
    // Sent by hand before the handed-off transcript was, which then goes no more
    voiceTextHandOffRef.current = undefined;
    if (!checkCanSendRichContent()) {
      return;
    }

    handleActionWithPaymentConfirmation(
      handleSend, isSilent, scheduledAt, scheduleRepeatPeriod, shouldSkipWebPagePreview, shouldSkipAiRewrite,
    );
  });

  // Runs after the render that applies `aiMessageToSend`, so content flags and the paid message count match it.
  // The value signal stays out of deps, as it notifies before that render.
  useEffect(() => {
    if (!isInMessageList || !aiMessageEditorPendingResult?.shouldSend
      || richEditor.getCurrentValue() !== aiMessageToSend
      || aiMessageEditorPendingResult.chatId !== chatId
      || aiMessageEditorPendingResult.threadId !== threadId) return;

    const { isSilent, scheduledAt, scheduleRepeatPeriod } = aiMessageEditorPendingResult;
    clearAiMessageEditorPendingResult();
    if (!editingMessage && !isComposerBlocked) {
      handleSendWithConfirmation(isSilent, scheduledAt, scheduleRepeatPeriod, true);
    }
  }, [isInMessageList, aiMessageEditorPendingResult, aiMessageToSend, richEditor, chatId, threadId, editingMessage,
    isComposerBlocked, clearAiMessageEditorPendingResult, handleSendWithConfirmation]);

  useEffect(() => {
    if (!aiRewrite?.result || aiRewrite.status !== 'applying' || richEditor.getCurrentValue() === aiMessageToSend) {
      return undefined;
    }

    const { result } = aiRewrite;
    const source = getRichInputAsFormatted(richEditor.getValue());
    if (!source || !areDeepEqual(aiRewrite.source, { text: source.text, entities: source.entities })) {
      cancelAiRewriteOnSend({ chatId, threadId });
      return undefined;
    }

    const applyResult = () => {
      aiRewriteAppliedValueRef.current = updateRichMessage(buildRichMessageFromFormatted(result), true);
      setAiMessageToSend(aiRewriteAppliedValueRef.current);
    };

    const input = inputRef.current;
    if (!input || !selectPerformanceSettingsValue(getGlobal(), 'messageComposerAnimations')) {
      applyResult();
      return undefined;
    }

    let isCancelled = false;

    requestMeasure(() => {
      if (isCancelled) return;

      const reveal = createAiRewriteReveal(input);

      requestMutation(() => {
        if (isCancelled) return;

        reveal?.hold();
        aiRewriteRevealRef.current = reveal;
        applyResult();
      });
    });

    return () => {
      isCancelled = true;
    };
  }, [aiRewrite, aiMessageToSend, richEditor, chatId, threadId, cancelAiRewriteOnSend, updateRichMessage]);

  const getSendRoute = useLastCallback(() => {
    const global = getGlobal();
    const { forwardMessages } = selectTabState(global);
    const forwardMessageIds = forwardMessages.toChatId === chatId ? forwardMessages.messageIds : undefined;
    const draftReplyInfo = forwardMessageIds?.length ? undefined : selectDraft(global, chatId, threadId)?.replyInfo;

    return {
      replyInfo: selectMessageReplyInfo(global, chatId, threadId, draftReplyInfo),
      forwardFromChatId: forwardMessageIds && forwardMessages.fromChatId,
      forwardMessageIds,
    };
  });

  const stopAiRewriteReveal = useLastCallback(() => {
    const reveal = aiRewriteRevealRef.current;
    if (!reveal) return;

    aiRewriteRevealRef.current = undefined;
    requestMutation(reveal.destroy);
  });

  const sendAiRewriteResult = useLastCallback(() => {
    stopAiRewriteReveal();

    const global = getGlobal();
    if (aiRewrite?.status !== 'applying' || selectTabState(global).aiRewriteOnSend?.requestId !== aiRewrite.requestId) {
      return;
    }

    if (!selectIsForCurrentMessageList(global, chatId, threadId, messageListType)) {
      leaveAiRewrite(aiRewrite);
      return;
    }

    const {
      isSilent, scheduledAt, scheduleRepeatPeriod, source, result, route, confirmedStars,
    } = aiRewrite;
    cancelAiRewriteOnSend({ chatId, threadId });

    const currentStars = (selectPeerPaidMessagesStars(global, chatId) || 0) * messagesCount;
    if (!result || richEditor.getCurrentValue() !== aiMessageToSend || hasAttachments
      || !canRewriteTextWithAi(result.text) || (confirmedStars || 0) !== currentStars
      || !areDeepEqual(route, getSendRoute())) return;

    const shouldSkipWebPagePreview = getLinkPreviewUrl(source) !== getLinkPreviewUrl(result);
    void handleSend(isSilent, scheduledAt, scheduleRepeatPeriod, shouldSkipWebPagePreview);
  });

  useEffect(() => {
    if (aiRewrite?.status !== 'applying' || richEditor.getCurrentValue() !== aiMessageToSend) return undefined;

    const reveal = aiRewriteRevealRef.current;
    if (!reveal) {
      sendAiRewriteResult();
      return undefined;
    }

    let isCancelled = false;

    requestMeasure(() => {
      if (isCancelled) return;

      reveal.measure();

      requestMutation(() => {
        if (isCancelled) return;

        void reveal.play().then(() => {
          if (aiRewriteRevealRef.current === reveal) sendAiRewriteResult();
        });
      });
    });

    return () => {
      isCancelled = true;
    };
  }, [aiRewrite, aiMessageToSend, richEditor, sendAiRewriteResult]);

  useEffect(() => {
    if (!isAiRewriteActive) stopAiRewriteReveal();
    if (!aiRewrite) return;

    if (!areAiChatStylesEqual(aiChatStyle, aiRewrite.style) || editingMessage || hasAttachments
      || (aiRewrite.status === 'failed' && !hasInputContent)) {
      cancelAiRewriteOnSend({ chatId, threadId });
    }
  }, [isAiRewriteActive, editingMessage, hasAttachments, hasInputContent, aiChatStyle, aiRewrite, chatId, threadId,
    cancelAiRewriteOnSend, stopAiRewriteReveal]);

  useEffect(() => stopAiRewriteReveal, [stopAiRewriteReveal]);

  useEffectWithPrevDeps(([wasForCurrentMessageList]) => {
    if (wasForCurrentMessageList && !isForCurrentMessageList && ownAiRewrite) leaveAiRewrite(ownAiRewrite);
  }, [isForCurrentMessageList, ownAiRewrite, leaveAiRewrite]);

  useEffect(() => (
    isAiRewriteActive ? captureEscKeyListener(cancelOwnAiRewrite) : undefined
  ), [isAiRewriteActive, cancelOwnAiRewrite]);

  const handleOpenAiEditor = useLastCallback(() => {
    if (!isInMessageList || hasRichMediaBlocking || isAiRewriteActive) return;

    const value = richEditor.isEmpty() ? { blocks: [] } : richEditor.getValue();
    const formattedText = getRichInputAsFormatted(value);
    const shouldUseRichApi = isRichInputExpansionActive || hasRichOnlyContent;
    openAiMessageEditorModal({
      chatId,
      threadId,
      isEditing: Boolean(editingMessage),
      content: shouldUseRichApi ? { type: 'rich', richMessage: value }
        : { type: 'text', text: formattedText! },
    });
  });

  const handleTodoListCreate = useLastCallback(() => {
    if (!isCurrentUserPremium) {
      showNotification({
        message: lang('SubscribeToTelegramPremiumForCreateToDo'),
        action: {
          action: 'openPremiumModal',
          payload: { initialSection: 'todo' },
        },
        actionText: lang('PremiumMore'),
      });
      return;
    }

    const { todoItemsMax, todoTitleLengthMax, todoItemLengthMax } = getGlobal().appConfig;
    const initialCheckList = parseCheckList(richEditor.getValue(), {
      maxItemsCount: todoItemsMax,
      maxTitleLength: todoTitleLengthMax,
      maxItemLength: todoItemLengthMax,
    });

    openTodoListModal({ chatId, initialCheckList });
  });

  const handleOpenRichInput = useLastCallback(() => {
    if (!isInMessageList || isEditingMedia) {
      return;
    }

    closeSymbolMenu();
    expandRichInput();
  });

  const handleClickBotMenu = useLastCallback(() => {
    if (botMenuButton?.type !== 'webApp') {
      return;
    }

    const parsedLink = tryParseDeepLink(botMenuButton.url);

    if (parsedLink?.type === 'publicUsernameOrBotLink' && parsedLink.appName) {
      processDeepLink(botMenuButton.url);
    } else {
      callAttachBot({
        chatId, url: botMenuButton.url, threadId,
      });
    }
  });

  const handleActivateBotCommandMenu = useLastCallback(() => {
    closeSymbolMenu();
    openBotCommandMenu();
  });

  const handleMessageSchedule = useLastCallback((
    args: ScheduledMessageArgs,
    scheduledAt: number,
    scheduleRepeatPeriod: number | undefined,
    messageList: MessageList,
    effectId?: string,
  ) => {
    if (!validateEphemeralReply() || isEphemeralReply) return;

    if (args && 'queryId' in args) {
      const { id, queryId, isSilent } = args;
      sendInlineBotResult({
        id,
        chatId: messageList.chatId,
        threadId: messageList.threadId,
        queryId,
        scheduledAt,
        isSilent: isSilent || isSilentPosting,
        confirmedStars: paidMessagesStars || 0,
      });
      return;
    }

    const { isSilent, ...restArgs } = args || {};

    if (!args || Object.keys(restArgs).length === 0) {
      // The input now holds another chat's text when one opened while the calendar was shown
      if (messageList.chatId !== chatId || messageList.threadId !== threadId || messageList.type !== messageListType) {
        return;
      }
      void handleSend(Boolean(isSilent), scheduledAt, scheduleRepeatPeriod);
    } else if (args.sendCompressed !== undefined || args.sendGrouped !== undefined) {
      const { sendCompressed = false, sendGrouped = false, isInvertedMedia } = args;
      void handleSendAttachments(sendCompressed, sendGrouped, isSilent, scheduledAt, isInvertedMedia,
        scheduleRepeatPeriod);
    } else {
      sendMessageWithPrice({
        ...args,
        messageList,
        scheduledAt,
        scheduleRepeatPeriod,
        effectId,
      });
    }
  });

  useEffectWithPrevDeps(([prevContentToBeScheduled]) => {
    if (currentMessageList && contentToBeScheduled && contentToBeScheduled !== prevContentToBeScheduled) {
      requestMessageSchedule((scheduledAt, scheduleRepeatPeriod) => {
        handleMessageSchedule(contentToBeScheduled, scheduledAt, scheduleRepeatPeriod, currentMessageList, undefined);
      });
    }
  }, [contentToBeScheduled, currentMessageList, handleMessageSchedule, requestMessageSchedule]);

  useEffect(() => {
    if (requestedDraft) {
      updateRichMessage(isComposerBlocked ? undefined : buildRichMessageFromFormatted(requestedDraft), true);
      resetOpenChatWithDraft();

      requestNextMutation(() => {
        const messageInput = document.getElementById(editableInputId)!;
        focusEditableElement(messageInput, true);
      });
    }
  }, [editableInputId, isComposerBlocked, requestedDraft, resetOpenChatWithDraft, updateRichMessage]);

  useEffect(() => {
    if (requestedDraftFiles?.length) {
      setAttachingFileRequestsCount((count) => count + 1);
      void handleFileSelect(requestedDraftFiles).finally(() => setAttachingFileRequestsCount((count) => count - 1));
      resetOpenChatWithDraft();
    }
  }, [handleFileSelect, requestedDraftFiles, resetOpenChatWithDraft]);

  const applyRichInputMediaRequest = useLastCallback((request: NonNullable<TabState['requestedRichInputMedia']>) => {
    if (
      request.chatId !== chatId
      || request.threadId !== threadId
      || request.messageListType !== messageListType
    ) return;
    if (!isRichInputExpansionActive || !richEditor.editor) return;

    if (request.files) {
      handleRichMediaSelect(request.files);
      return;
    }
    if (!request.audio) return;

    const isInserted = richEditor.insertMedia(
      [{ type: 'audio', media: request.audio, caption: EMPTY_RICH_MEDIA_CAPTION }],
      richEditor.editor.state.selection.from,
    );
    if (!isInserted) {
      showNotification({ message: lang('RichMediaSkippedFiles', { count: 1 }, { pluralValue: 1 }) });
    }
  });

  useEffect(() => {
    if (!requestedRichInputMedia) return;

    resetRichInputMediaRequest();
    applyRichInputMediaRequest(requestedRichInputMedia);
  }, [applyRichInputMediaRequest, requestedRichInputMedia, resetRichInputMediaRequest]);

  useEffect(() => {
    if (requestedDraftFiles?.length) {
      updateShouldSaveAttachmentsCompression({ shouldSave: true });
      applyDefaultAttachmentsCompression();
    } else {
      updateShouldSaveAttachmentsCompression({ shouldSave: false });
    }
  }, [requestedDraftFiles, updateShouldSaveAttachmentsCompression, applyDefaultAttachmentsCompression]);

  const handleCustomEmojiSelect = useLastCallback((emoji: ApiSticker) => {
    const emojiSetId = 'id' in emoji.stickerSetInfo && emoji.stickerSetInfo.id;
    if (!emoji.isFree && !isCurrentUserPremium && !isChatWithSelf && emojiSetId !== chatEmojiSetId) {
      showCustomEmojiPremiumNotification();
      return;
    }

    insertCustomEmojiAndUpdateCursor(emoji);
  });

  const handleGifSelect = useLastCallback((gif: ApiVideo, isSilent?: boolean, isScheduleRequested?: boolean) => {
    if (!validateEphemeralReply() || (isEphemeralReply && isScheduleRequested)) return;

    if (!currentMessageList && !storyId) {
      return;
    }

    isSilent = isSilent || isSilentPosting;

    if (isInScheduledList || isScheduleRequested) {
      forceShowSymbolMenu();
      requestMessageSchedule((scheduledAt, scheduleRepeatPeriod) => {
        cancelForceShowSymbolMenu();
        handleActionWithPaymentConfirmation(
          handleMessageSchedule,
          { gif, isSilent },
          scheduledAt,
          scheduleRepeatPeriod,
          currentMessageList!,
        );
        // Another chat may have opened while the calendar was shown
        clearSentDraft({ chatId, threadId, shouldKeepText: true });
        requestMeasure(() => {
          resetComposer(true);
        });
      });
    } else {
      handleSingleMessageWithPaymentConfirmation(
        sendMessageAndResetComposer, { messageList: currentMessageList, gif, isSilent }, true,
      );
    }
  });

  const handleGifAddCaption = useLastCallback((gif: ApiVideo) => {
    handleSetAttachments([buildGifAttachment(gif)]);
    closeSymbolMenu();
  });

  const handleStickerSelect = useLastCallback((
    sticker: ApiSticker,
    isSilent?: boolean,
    isScheduleRequested?: boolean,
    shouldPreserveInput = false,
    canUpdateStickerSetsOrder?: boolean,
  ) => {
    if (!validateEphemeralReply() || (isEphemeralReply && isScheduleRequested)) return;

    if (!currentMessageList && !storyId) {
      return;
    }

    isSilent = isSilent || isSilentPosting;

    if (isInScheduledList || isScheduleRequested) {
      forceShowSymbolMenu();
      requestMessageSchedule((scheduledAt, scheduleRepeatPeriod) => {
        cancelForceShowSymbolMenu();
        handleActionWithPaymentConfirmation(
          handleMessageSchedule,
          { sticker, isSilent },
          scheduledAt,
          scheduleRepeatPeriod,
          currentMessageList!,
        );
        clearSentDraft({ chatId, threadId, shouldKeepText: shouldPreserveInput });
        // The input now holds another chat's text when one opened while the calendar was shown
        if (isInMessageList && !selectIsForCurrentMessageList(getGlobal(), chatId, threadId, messageListType)) return;
        requestMeasure(() => {
          resetComposer(shouldPreserveInput, !isInScheduledList);
        });
      });
    } else {
      handleSingleMessageWithPaymentConfirmation(
        sendMessageAndResetComposer,
        {
          messageList: currentMessageList,
          sticker,
          isSilent,
          shouldUpdateStickerSetOrder: shouldUpdateStickerSetOrder && canUpdateStickerSetsOrder,
        },
        shouldPreserveInput,
      );
    }
  });

  const handleInlineBotSelect = useLastCallback((
    inlineBotId: string,
    inlineResult: ApiBotInlineResult | ApiBotInlineMediaResult, isSilent?: boolean, isScheduleRequested?: boolean,
  ) => {
    if (!validateEphemeralReply() || isEphemeralReply) return;

    if (!currentMessageList && !storyId) {
      return;
    }

    isSilent = isSilent || isSilentPosting;

    if (isInScheduledList || isScheduleRequested) {
      requestMessageSchedule((scheduledAt, scheduleRepeatPeriod) => {
        handleActionWithPaymentConfirmation(
          handleMessageSchedule,
          {
            id: inlineResult.id,
            queryId: inlineResult.queryId,
            isSilent,
          },
          scheduledAt,
          scheduleRepeatPeriod,
          currentMessageList!,
        );
        clearSentDraft({ chatId, threadId });
        // The input now holds another chat's text when one opened while the calendar was shown
        if (!selectIsForCurrentMessageList(getGlobal(), chatId, threadId, messageListType)) return;
        requestMeasure(() => {
          resetComposer(false, !isInScheduledList);
        });
      });
    } else {
      handleSingleMessageWithPaymentConfirmation(
        sendInlineBotResultAndResetComposer,
        {
          id: inlineResult.id,
          queryId: inlineResult.queryId,
          threadId,
          chatId,
          isSilent,
        },
      );
    }

    const messageInput = document.querySelector<HTMLDivElement>(editableInputCssSelector);
    if (IS_IOS && messageInput && messageInput === document.activeElement) {
      applyIosAutoCapitalizationFix(messageInput);
    }
  });

  const handleBotCommandSelect = useLastCallback(() => {
    clearSentDraft();
    requestMeasure(() => {
      resetComposer();
    });
  });

  const getTooltipBoundary = useLastCallback(() => composerRef.current);
  const getRichEditorTooltipContext = useLastCallback(() => ({
    chatId,
    threadId,
    currentUserId,
    currentUser,
    groupChatMembers,
    topInlineBotIds: canUseInlineBots ? topInlineBotIds : undefined,
    topGuestBotIds,
    recentEmojiIds: recentEmojis,
    baseEmojiKeywords,
    emojiKeywords,
    inlineBots,
    botCommands,
    chatBotCommands,
    quickReplies: canSendQuickReplies && isCurrentUserPremium ? quickReplies : undefined,
    quickReplyMessages,
    isSavedMessages: isChatWithSelf,
    isInScheduledList,
    isCurrentUserPremium,
    canSendGifs,
  }));
  const getIsEmojiTooltipEnabled = useLastCallback(() => Boolean(
    isReady && isOnActiveTab && (isInStoryViewer || isForCurrentMessageList)
    && shouldSuggestStickers && !hasAttachments,
  ));
  const getIsCustomEmojiTooltipEnabled = useLastCallback(() => Boolean(
    isReady && isOnActiveTab && (isInStoryViewer || isForCurrentMessageList)
    && shouldSuggestCustomEmoji && !hasAttachments,
  ));
  const getIsStickerTooltipEnabled = useLastCallback(() => Boolean(
    isReady && isOnActiveTab && (isInStoryViewer || isForCurrentMessageList)
    && shouldSuggestStickers && canSendStickers && !hasAttachments,
  ));
  const getIsMentionTooltipEnabled = useLastCallback(() => Boolean(
    isInMessageList && isReady && isForCurrentMessageList && !hasAttachments,
  ));
  const getIsInlineBotTooltipEnabled = useLastCallback(() => Boolean(
    canUseInlineBots && isInMessageList && isReady && isForCurrentMessageList && !hasAttachments,
  ));
  const getIsCommandTooltipEnabled = useLastCallback(() => Boolean(
    isInMessageList
    && isReady
    && isForCurrentMessageList
    && (
      (botCommands && botCommands.length)
      || chatBotCommands?.length
      || (hasQuickReplies && canSendQuickReplies && isCurrentUserPremium)
    ),
  ));
  const getIsFormatterEnabled = useLastCallback(() => Boolean(
    isReady && isOnActiveTab && (isInStoryViewer || isForCurrentMessageList) && !hasAttachments,
  ));
  const richEditorTooltips = useMemo<RichEditorTooltipsConfig>(() => ({
    emoji: {
      isEnabled: getIsEmojiTooltipEnabled,
      addRecentEmoji,
      addRecentCustomEmoji,
    },
    customEmoji: {
      isEnabled: getIsCustomEmojiTooltipEnabled,
      addRecentCustomEmoji,
    },
    sticker: {
      isEnabled: getIsStickerTooltipEnabled,
      onSelect: handleStickerSelect,
    },
    mention: isInMessageList ? { isEnabled: getIsMentionTooltipEnabled } : undefined,
    command: isInMessageList ? {
      isEnabled: getIsCommandTooltipEnabled,
      onSelect: handleBotCommandSelect,
    } : undefined,
    inlineBot: isInMessageList ? {
      isEnabled: getIsInlineBotTooltipEnabled,
      onSelect: handleInlineBotSelect,
    } : undefined,
    formatter: {
      isEnabled: getIsFormatterEnabled,
      capabilities: 'full',
    },
    getTooltipBoundary,
    getContext: getRichEditorTooltipContext,
  }), [
    addRecentCustomEmoji, addRecentEmoji, getIsCommandTooltipEnabled, getIsCustomEmojiTooltipEnabled,
    getIsEmojiTooltipEnabled, getIsFormatterEnabled, getIsInlineBotTooltipEnabled,
    getIsMentionTooltipEnabled, getIsStickerTooltipEnabled, getRichEditorTooltipContext,
    getTooltipBoundary, handleBotCommandSelect, handleInlineBotSelect, handleStickerSelect,
    isInMessageList,
  ]);

  const handleToDoListSend = useLastCallback((todo: ApiNewMediaTodo) => {
    if (!validateEphemeralReply()) return;

    if (!currentMessageList) {
      return;
    }

    const convertedSource = todoListModal?.initialCheckList ? { chatId, threadId } : undefined;

    if (isInScheduledList) {
      closeTodoListModal();
      requestMessageSchedule((scheduledAt, scheduleRepeatPeriod) => {
        handleActionWithPaymentConfirmation(
          scheduleTodoList,
          { todo },
          scheduledAt,
          scheduleRepeatPeriod,
          currentMessageList,
          convertedSource,
        );
      });
    } else {
      handleSingleMessageWithPaymentConfirmation(
        sendTodoList,
        { messageList: currentMessageList, todo, isSilent: isSilentPosting },
        convertedSource,
      );
    }
  });

  const sendTodoList = useLastCallback((
    params: { messageList: MessageList; todo: ApiNewMediaTodo; isSilent?: boolean },
    convertedSource?: ConvertedCheckListSource,
  ) => {
    sendMessageWithPrice(params);
    closeTodoListModal();
    if (convertedSource) clearConvertedDraft(convertedSource);
  });

  const scheduleTodoList = useLastCallback((
    args: ScheduledMessageArgs,
    scheduledAt: number,
    scheduleRepeatPeriod: number | undefined,
    messageList: MessageList,
    convertedSource?: ConvertedCheckListSource,
  ) => {
    handleMessageSchedule(args, scheduledAt, scheduleRepeatPeriod, messageList);
    if (convertedSource) clearConvertedDraft(convertedSource);
  });

  const clearConvertedDraft = useLastCallback((source: ConvertedCheckListSource) => {
    clearDraft({ chatId: source.chatId, threadId: source.threadId });

    if (source.chatId !== chatId || source.threadId !== threadId) {
      return;
    }

    requestMeasure(() => {
      resetComposer();
    });
  });

  const sendSilent = useLastCallback((additionalArgs?: ScheduledMessageArgs) => {
    if (isInScheduledList) {
      requestInputSchedule((scheduledAt, scheduleRepeatPeriod) => {
        handleMessageSchedule(
          { ...additionalArgs, isSilent: true },
          scheduledAt,
          scheduleRepeatPeriod,
          currentMessageList!,
        );
      });
    } else {
      void handleSend(true);
    }
  });

  const handleSendAsMenuOpen = useLastCallback(() => {
    const messageInput = document.querySelector<HTMLDivElement>(editableInputCssSelector);

    if (!isMobile || messageInput !== document.activeElement) {
      closeBotCommandMenu();
      closeSymbolMenu();
      openSendAsMenu();
      return;
    }

    messageInput?.blur();
    setTimeout(() => {
      closeBotCommandMenu();
      closeSymbolMenu();
      openSendAsMenu();
    }, MOBILE_KEYBOARD_HIDE_DELAY_MS);
  });

  const handleToggleBotKeyboard = useLastCallback(() => {
    if (isBotKeyboardOpen) {
      hideBotKeyboard();
      return;
    }

    if (IS_TOUCH_ENV) {
      document.querySelector<HTMLDivElement>(editableInputCssSelector)?.blur();
    }
    closeSymbolMenu();
    showBotKeyboard();
  });

  useEffect(() => {
    if (!isComposerBlocked) return;

    updateRichMessage(undefined);
  }, [attachments, isComposerBlocked, updateRichMessage]);

  const handleFormattedDateInsert = useLastCallback((text: ApiFormattedText) => {
    insertFormattedTextAndUpdateCursor(text);
  });

  const removeSymbol = useLastCallback(() => {
    if (isAiRewriteActive) return;

    richEditor.deleteCharacterBeforeSelection();
  });

  const handleAllScheduledClick = useLastCallback(() => {
    openThread({
      chatId, threadId, type: 'scheduled', noForumTopicPanel: true,
    });
  });

  const handleGiftClick = useLastCallback(() => {
    openGiftModal({ forUserId: chatId });
  });

  const handleAutoDeleteClick = useLastCallback(() => {
    openAutoDeleteTimerModal({ chatId });
  });
  const handleSuggestPostClick = useLastCallback(() => {
    updateDraftSuggestedPostInfo({
      price: { currency: STARS_CURRENCY_CODE, amount: 0, nanos: 0 },
    });
  });

  const handleToggleSilentPosting = useLastCallback(() => {
    const newValue = !isSilentPosting;
    updateChatSilentPosting({ chatId, isEnabled: newValue });

    showNotification({
      localId: 'silentPosting',
      icon: newValue ? 'mute' : 'unmute',
      message: lang(`ComposerSilentPosting${newValue ? 'Enabled' : 'Disabled'}Tootlip`),
    });
  });

  useEffect(() => {
    if (isRightColumnShown && isMobile) {
      closeSymbolMenu();
    }
  }, [isRightColumnShown, closeSymbolMenu, isMobile]);

  useEffect(() => {
    if (!isReady) return undefined;

    let timeout: number | undefined;
    if (isSelectModeActive) {
      disableHover();
    } else {
      timeout = window.setTimeout(() => {
        enableHover();
      }, SELECT_MODE_TRANSITION_MS);
    }
    return () => {
      if (timeout) {
        clearTimeout(timeout);
      }
    };
  }, [isSelectModeActive, enableHover, disableHover, isReady]);

  const [shouldShowRichInputButton, setShouldShowRichInputButton] = useState(false);

  const updateShouldShowRichInputButton = useLastCallback(() => {
    if (hasAttachments) {
      setShouldShowRichInputButton(false);
      return;
    }

    requestMeasure(() => {
      const input = inputRef.current;
      if (!input || (!hasInputContent && !input.textContent)) {
        setShouldShowRichInputButton(false);
        return;
      }
      const { totalLines } = calcTextLineHeightAndCount(input, true);
      setShouldShowRichInputButton(totalLines >= MIN_COMPOSER_LINES);
    });
  });

  useEffect(() => {
    updateShouldShowRichInputButton();
  }, [hasAttachments, hasInputContent]);
  // `inputRef` switches from the `MessageInputAsync` placeholder to the editable element before the editor is ready
  useResizeObserver(inputRef, updateShouldShowRichInputButton, hasAttachments || !richEditor.isReady);

  const withBotMenuButton = isChatWithBot && botMenuButton?.type === 'webApp' && !editingMessage
    && messageListType === 'thread';
  const isBotMenuButtonOpen = withBotMenuButton && !hasInputContent && !activeRecording;

  const isComposerHasFocus = isComposerActive
    || isBotCommandMenuOpen || isBotMenuButtonOpen || isCustomSendMenuOpen;
  const isReactionSelectorOpen = isComposerHasFocus && !isReactionPickerOpen && isInStoryViewer && !isAttachMenuOpen
    && !isSymbolMenuOpen && !activeRecording && !hasInputContent;

  useEffect(() => {
    if (!isRichInputExpansionActive || editingRichMediaAttachment) {
      return undefined;
    }

    function handleDocumentMouseDown(e: MouseEvent) {
      const target = e.target as HTMLElement | undefined;
      if (!target) {
        return;
      }

      if (
        target.closest('.message-input-wrapper')
        || target.closest('.main-button')
        || target.closest('[data-text-formatter]')
        || target.closest('.Menu')
        || target.closest('.Modal')
        || target.closest('[aria-modal="true"]')
        || target.closest('.symbol-menu')
        || target.closest('.composer-tooltip')
      ) {
        return;
      }

      collapseRichInput();
    }

    const releaseEscKeyListener = captureEscKeyListener(handleRichInputEscape);
    document.addEventListener('mousedown', handleDocumentMouseDown);

    return () => {
      releaseEscKeyListener();
      document.removeEventListener('mousedown', handleDocumentMouseDown);
    };
  }, [editingRichMediaAttachment, handleRichInputEscape, isRichInputExpansionActive]);

  const slowModePlaceholder = (() => {
    if (!slowMode?.nextSendDate || slowMode.nextSendDate < getServerTime()) return undefined;

    return lang('SlowModePlaceholder', {
      timer: <TextTimer endsAt={slowMode.nextSendDate} onEnd={forceUpdate} />,
    }, { withNodes: true });
  })();

  const placeholder = useMemo(() => {
    if (activeRecording && windowWidth <= SCREEN_WIDTH_TO_HIDE_PLACEHOLDER) {
      return '';
    }

    if (!isComposerBlocked) {
      if (slowModePlaceholder) return slowModePlaceholder;
      if (replyPlaceholder && !editingMessage) return replyPlaceholder;
      if (isBotKeyboardOpen && botKeyboardPlaceholder) return botKeyboardPlaceholder;
      if (inputPlaceholder) return inputPlaceholder;
      if (paidMessagesStars) {
        return lang('ComposerPlaceholderPaidMessage', {
          amount: formatStarsAsIcon(lang, paidMessagesStars, { asFont: true, className: 'placeholder-star-icon' }),
        }, {
          withNodes: true,
        });
      }

      if (isReplying && hasSuggestedPost) {
        return lang('ComposerPlaceholderCaption');
      }

      if (stealthMode?.activeUntil && isInStoryViewer && stealthMode.activeUntil > getServerTime()) {
        return lang('StealthModeComposerPlaceholder', {
          timer: <TextTimer endsAt={stealthMode.activeUntil} onEnd={forceUpdate} />,
        }, { withNodes: true });
      }

      if (chat?.adminRights?.anonymous) {
        return lang('ComposerPlaceholderAnonymous');
      }

      if (chat?.isBotForum && !user?.canManageBotForumTopics && threadId === MAIN_THREAD_ID) {
        return lang('ComposerPlaceholderBotTopicGeneral');
      }

      if (chat?.isForum && !chat.isBotForum && chat.isForumAsMessages && threadId === MAIN_THREAD_ID) {
        return replyToTopic
          ? lang('ComposerPlaceholderTopic', { topic: replyToTopic.title })
          : lang('ComposerPlaceholderTopicGeneral');
      }
      if (isChannel) {
        return lang(isSilentPosting ? 'ComposerPlaceholderBroadcastSilent' : 'ComposerPlaceholderBroadcast');
      }
      return lang('ComposerPlaceholder');
    }

    if (isInStoryViewer) return lang('ComposerStoryPlaceholderLocked');

    return lang('ComposerPlaceholderNoText');
  }, [
    activeRecording, botKeyboardPlaceholder, chat, inputPlaceholder, isBotKeyboardOpen, isChannel, isComposerBlocked,
    isInStoryViewer, isSilentPosting, lang, replyToTopic, isReplying, threadId, windowWidth, paidMessagesStars,
    hasSuggestedPost, slowModePlaceholder, replyPlaceholder, editingMessage, stealthMode?.activeUntil,
    user?.canManageBotForumTopics,
  ]);

  useEffect(() => {
    if (isComposerHasFocus) {
      onFocus?.();
    } else {
      onBlur?.();
    }
  }, [isComposerHasFocus, onBlur, onFocus]);

  const {
    shouldRender: shouldRenderReactionSelector,
    transitionClassNames: reactionSelectorTransitonClassNames,
  } = useShowTransitionDeprecated(isReactionSelectorOpen);
  const shouldForceVoiceMode = IS_VOICE_RECORDING_SUPPORTED && !canSendRoundVideos && canSendVoices;
  const shouldForceVideoMode = IS_VIDEO_RECORDING_SUPPORTED && !canSendVoices && canSendRoundVideos;
  const isRecordingVideoMode = IS_VIDEO_RECORDING_SUPPORTED
    && (recordMode === 'video' || !IS_VOICE_RECORDING_SUPPORTED || shouldForceVideoMode)
    && !shouldForceVoiceMode;
  const areRecordingsNotAllowed = mainButtonState === MainButtonState.Record
    && (!canAttachMedia || !canSendVoiceByPrivacy
      || (isRecordingVideoMode ? !canSendRoundVideos : !canSendVoices));

  const startRecording = useLastCallback(async () => {
    markRecordingPending();
    await (isRecordingVideoMode ? startRecordingVideo() : startRecordingVoice());
    unmarkRecordingPending();
  });

  const mainButtonHandler = useLastCallback(() => {
    if (isAiRewriteActive) {
      cancelOwnAiRewrite();
      return;
    }

    switch (mainButtonState) {
      case MainButtonState.Stop:
        stopTypingDraft({ chatId, threadId, randomId: stoppableTypingDraftId! });
        break;
      case MainButtonState.Forward:
        onForward?.();
        break;
      case MainButtonState.Send:
        handleSendWithConfirmation();
        break;
      case MainButtonState.Record: {
        if (areRecordingsNotAllowed) {
          if (!canSendVoiceByPrivacy) {
            showNotification({
              message: isRecordingVideoMode
                ? {
                  key: 'VideoMessagesRestrictedByPrivacy',
                  variables: { user: chat?.title ?? '' },
                  options: { withNodes: true, withMarkdown: true },
                }
                : lang('NoVoiceMessagesAllowed', { user: chat?.title }),
            });
          } else if (isRecordingVideoMode ? !canSendRoundVideos : !canSendVoices) {
            showAllowedMessageTypesNotification({ chatId, messageListType });
          }
        } else {
          setIsViewOnceEnabled(false);
          void startRecording();
        }
        break;
      }
      case MainButtonState.Edit:
        if (hasRichOnlyContent) {
          handleSendWithConfirmation();
        } else {
          handleEditComplete();
        }
        break;
      case MainButtonState.Schedule:
        if (!checkCanSendRichContent()) {
          break;
        }
        if (activeVoiceRecording) {
          pauseRecordingVoice();
        }
        if (activeVideoRecording) {
          finishRecordingVideo();
        }
        if (!currentMessageList) {
          return;
        }
        requestInputSchedule((scheduledAt, scheduleRepeatPeriod) => {
          handleMessageSchedule({}, scheduledAt, scheduleRepeatPeriod, currentMessageList, effect?.id);
        });
        break;
      default:
        break;
    }
  });

  let mainButtonContextMenuHandler: typeof handleContextMenu | undefined;
  if (isAiRewriteActive) {
    mainButtonContextMenuHandler = stopEvent;
  } else if (mainButtonState === MainButtonState.Send && canShowCustomSendMenu) {
    mainButtonContextMenuHandler = handleContextMenu;
  } else if (mainButtonState === MainButtonState.Record) {
    mainButtonContextMenuHandler = canSwitchRecordMode ? handleRecordModeContextMenu : stopEvent;
  }

  let sendButtonAriaLabel: RegularLangKey = 'SendMessage';
  switch (mainButtonState) {
    case MainButtonState.Forward:
      sendButtonAriaLabel = 'Forward';
      break;
    case MainButtonState.Edit:
      sendButtonAriaLabel = 'EditMessageAriaLabel';
      break;
    case MainButtonState.Record:
      if (!canAttachMedia) {
        sendButtonAriaLabel = 'ConversationDefaultRestrictedMedia';
      } else {
        sendButtonAriaLabel = isRecordingVideoMode ? 'AccDescrVideoMessage' : 'AccDescrVoiceMessage';
      }
  }

  const isMobileDevice = isMobile && (IS_IOS || IS_ANDROID);
  const isSendShortcutButton = !isMobileDevice
    && (mainButtonState === MainButtonState.Send || mainButtonState === MainButtonState.Edit);
  const sendButtonLabel = useKeyboardShortcutHint(
    aiStyleTitle
      ? lang('AiAlwaysUseSendLabel', { label: lang(sendButtonAriaLabel), style: aiStyleTitle })
      : lang(sendButtonAriaLabel),
    isSendShortcutButton ? 'sendMessage' : undefined,
    isRichInputExpansionActive ? 'ctrl-enter' : undefined,
  );
  const undoLabel = useKeyboardShortcutHint(lang('Undo'), 'undo');
  const redoLabel = useKeyboardShortcutHint(lang('Redo'), 'redo');

  const mainButtonAriaLabel = isAiRewriteActive ? lang('AiAlwaysUseStopRewriting')
    : mainButtonState === MainButtonState.Stop ? lang('BotDraftStop') : sendButtonLabel;

  const fullClassName = buildClassName(
    'Composer',
    isInMessageList && 'is-chat-composer',
    isInStoryViewer && 'is-story-composer',
    isInStoryViewer && isComposerEngaged && 'is-story-composer-focused',
    !isSelectModeActive && 'shown',
    isHoverDisabled && 'hover-disabled',
    isMounted && 'mounted',
    isEmbeddedMessageOpen && 'with-embedded',
    isAiRewriteActive && 'is-ai-rewriting',
    className,
  );
  const handleToggleReaction = useLastCallback((reaction: ApiReaction) => {
    let text: string | undefined;
    let entities: ApiMessageEntity[] | undefined;

    if (reaction.type === 'emoji') {
      text = reaction.emoticon;
    }

    if (reaction.type === 'custom') {
      const sticker = selectCustomEmoji(getGlobal(), reaction.documentId);
      if (!sticker) {
        return;
      }

      if (!sticker.isFree && !isCurrentUserPremium && !isChatWithSelf) {
        showCustomEmojiPremiumNotification();
        return;
      }
      text = sticker.emoji || '';
      entities = text ? [{
        type: ApiMessageEntityTypes.CustomEmoji,
        offset: 0,
        length: text.length,
        documentId: sticker.id,
      }] : undefined;
    }

    handleActionWithPaymentConfirmation(sendMessageWithPrice, { text, entities, isReaction: true });
    closeReactionPicker();
  });

  const handleToggleEffectReaction = useLastCallback((reaction: ApiReaction) => {
    setReactionEffect({ chatId, threadId, reaction });

    closeReactionPicker();
  });

  const handleReactionPickerOpen = useLastCallback((position: IAnchorPosition) => {
    if (isMobile) {
      document.querySelector<HTMLDivElement>(editableInputCssSelector)?.blur();
    }

    openStoryReactionPicker({
      peerId: chatId,
      storyId: storyId!,
      position,
      sendAsMessage: true,
    });
  });

  const handleLikeStory = useLastCallback(() => {
    const reaction = sentStoryReaction ? undefined : HEART_REACTION;
    sendStoryReaction({
      peerId: chatId,
      storyId: storyId!,
      containerId: getStoryKey(chatId, storyId!),
      reaction,
    });
  });

  const handleSendScheduled = useLastCallback(() => {
    voiceTextHandOffRef.current = undefined;
    if (!checkCanSendRichContent()) {
      return;
    }

    requestInputSchedule((scheduledAt, scheduleRepeatPeriod) => {
      handleMessageSchedule({}, scheduledAt, scheduleRepeatPeriod, currentMessageList!, undefined);
    });
  });

  // As in the other clients, a transcript goes into the input and is sent from there once the recording is gone, so the
  // chat's AI style, the price and the schedule apply as to typed text, and a send that waits keeps the text
  const handleSendVoiceText = useLastCallback((value: ApiInputRichMessage, recording: ActiveRecording) => {
    // The closing field may still send, after the recording went as voice or was discarded
    if (recording !== getLiveVoiceRecording() || isComposerBlocked || getHasInputContent()
      || !getRichInputAsFormatted(value)?.text) return;

    cancelRecordingVoice();
    richEditor.setValue(value);
    voiceTextHandOffRef.current = { chatId, threadId, type: messageListType };
    setIsVoiceTextHandedOff(true);
  });

  useEffect(() => {
    if (!isVoiceTextHandedOff || activeVoiceRecording) return;

    const handOff = voiceTextHandOffRef.current;
    voiceTextHandOffRef.current = undefined;
    // Another chat opened meanwhile: the text stays in the draft of the one it was for
    if (handOff?.chatId !== chatId || handOff.threadId !== threadId || handOff.type !== messageListType) {
      setIsVoiceTextHandedOff(false);
      return;
    }

    // As Enter does, also while a bot's reply can be stopped
    if (isInScheduledList) {
      handleSendScheduled();
    } else {
      handleSendWithConfirmation();
    }
  }, [
    isVoiceTextHandedOff, activeVoiceRecording, chatId, threadId, messageListType, isInScheduledList,
    handleSendScheduled, handleSendWithConfirmation,
  ]);

  useEffect(() => {
    if (!hasInputContent) setIsVoiceTextHandedOff(false);
  }, [hasInputContent]);

  const handleSendSilent = useLastCallback(() => {
    if (!checkCanSendRichContent()) {
      return;
    }

    handleActionWithPaymentConfirmation(sendSilent);
  });

  const handleSendAsWritten = useLastCallback(() => {
    handleSendWithConfirmation(undefined, undefined, undefined, undefined, true);
  });

  const handleTurnOffAiStyle = useLastCallback(() => {
    setAiChatStyle({ chatId, style: undefined });
  });

  const sendWhenOnline = useLastCallback(() => {
    handleActionWithPaymentConfirmation(
      handleMessageSchedule, {}, SCHEDULED_WHEN_ONLINE, undefined, currentMessageList!, effect?.id,
    );
  });

  const handleSendWhenOnline = useLastCallback(() => {
    if (!checkCanSendRichContent()) {
      return;
    }

    sendWhenOnline();
  });

  const handleSendScheduledAttachments = useLastCallback(
    (
      sendCompressed: boolean, sendGrouped: boolean, isInvertedMedia?: true,
      scheduledAt?: number, scheduleRepeatPeriod?: number,
    ) => {
      if (scheduledAt) {
        handleActionWithPaymentConfirmation(
          handleMessageSchedule,
          { sendCompressed, sendGrouped, isInvertedMedia },
          scheduledAt,
          scheduleRepeatPeriod,
          currentMessageList!,
          undefined,
        );
      } else {
        requestInputSchedule((calendarScheduledAt, calendarRepeatPeriod) => {
          handleActionWithPaymentConfirmation(
            handleMessageSchedule,
            { sendCompressed, sendGrouped, isInvertedMedia },
            calendarScheduledAt,
            calendarRepeatPeriod,
            currentMessageList!,
            undefined,
          );
        });
      }
    },
  );

  const handleSendSilentAttachments = useLastCallback(
    (sendCompressed: boolean, sendGrouped: boolean, isInvertedMedia?: true) => {
      if (isInScheduledList) {
        handleActionWithPaymentConfirmation(sendSilent, { sendCompressed, sendGrouped, isInvertedMedia });
        return;
      }

      handleSendAttachmentsFromModal(sendCompressed, sendGrouped, isInvertedMedia, true);
    },
  );

  const handleRemoveEffect = useLastCallback(() => {
    saveEffectInDraft({ chatId, threadId, effectId: undefined });
  });

  const handleStopEffect = useLastCallback(() => {
    hideEffectInComposer({});
  });

  const onSend = useMemo(() => {
    switch (mainButtonState) {
      case MainButtonState.Edit:
        return hasRichOnlyContent ? handleSendWithConfirmation : handleEditComplete;
      case MainButtonState.Schedule:
        return handleSendScheduled;
      default:
        return handleSendWithConfirmation;
    }
  }, [mainButtonState, hasRichOnlyContent, handleEditComplete, handleSendWithConfirmation]);

  const withBotCommands = isChatWithBot && botMenuButton?.type === 'commands' && !editingMessage
    && botCommands !== false && !activeRecording;

  const effectEmoji = areEffectsSupported && effect?.emoticon;

  const canExpandRichInput = isInMessageList && !isRichInputExpansionActive && !isEditingMedia;
  const canOpenRichInput = shouldShowRichInputButton && isInMessageList && !hasAttachments && !isRichInputExpanded
    && !isComposerBlocked && !isEditingMedia;
  const canCloseRichInput = Boolean(isRichInputExpansionActive && !isComposerBlocked);
  const canToggleRichInput = canOpenRichInput || canCloseRichInput;
  const shouldShowAiButton = (isRichInputExpansionActive || (shouldShowRichInputButton && hasInputContent))
    && !isInStoryViewer && !hasAttachments && !isComposerBlocked && !activeRecording && !hasRichMediaBlocking;
  const {
    ref: voiceRecordBarRef, shouldRender: shouldRenderVoiceRecordBar,
  } = useShowTransition<HTMLDivElement>({
    isOpen: Boolean(activeRecording),
    withShouldRender: true,
  });
  const renderedRecording = useCurrentOrPrev(activeRecording);

  const isVoiceTranscriptionOpen = Boolean(isLiveVoiceTextEnabled && activeVoiceRecording);
  const {
    ref: voiceTranscriptionRef, shouldRender: shouldRenderVoiceTranscription,
  } = useShowTransition<HTMLDivElement>({
    isOpen: isVoiceTranscriptionOpen,
    withShouldRender: true,
    closeDuration: VOICE_TRANSCRIPTION_CLOSE_DURATION,
    className: false,
  });
  const renderedVoiceRecording = useCurrentOrPrev(activeVoiceRecording);
  const [hasTranscriptionLoadFailed, markTranscriptionLoadFailed] = useFlag();
  const VoiceTranscription = useModuleLoader(
    Bundles.Editor, 'VoiceTranscription', !isLiveVoiceTextEnabled, false, markTranscriptionLoadFailed,
  );
  const isWaitingForTranscription = mainButtonState === MainButtonState.Record
    && !isRecordingVideoMode && isLiveVoiceTextEnabled && !VoiceTranscription && !hasTranscriptionLoadFailed;

  const {
    ref: roundVideoRecorderRef, shouldRender: shouldRenderRoundVideoRecorder,
  } = useShowTransition<HTMLDivElement>({
    isOpen: isVideoRecordingStarting || Boolean(activeVideoRecording && previewStream),
    withShouldRender: true,
    className: false,
  });
  const renderedVideoRecording = useCurrentOrPrev(activeVideoRecording);
  const renderedPreviewStream = useCurrentOrPrev(previewStream);

  const { ref: aiRewriteLightRef, shouldRender: shouldRenderAiRewriteLight } = useShowTransition({
    isOpen: isAiRewriteActive,
    withShouldRender: true,
    className: 'slow',
  });
  const { ref: aiRewriteCometRef, shouldRender: shouldRenderAiRewriteComet } = useShowTransition({
    isOpen: isAiRewriteActive,
    withShouldRender: true,
    className: 'slow',
  });

  const isPaidSend = Boolean(paidMessagesStars && mainButtonState === MainButtonState.Send);
  const { ref: paidStarsRef, shouldRender: shouldRenderPaidStars } = useShowTransition({
    isOpen: isPaidSend,
    withShouldRender: true,
    className: 'slow',
    closeDuration: PAID_STARS_CLOSE_DURATION,
  });

  useEffect(() => {
    const starsEl = paidStarsRef.current;
    const buttonEl = mainButtonRef.current;
    if (!starsEl || !buttonEl) return;

    requestMeasure(() => {
      const width = starsEl.scrollWidth + 1;
      requestMutation(() => {
        buttonEl.style.setProperty('--paid-stars-width', `${width}px`);
      });
    });
  }, [shouldRenderPaidStars, starsForAllMessages, paidStarsRef, mainButtonRef]);

  const composer = (
    <div ref={composerRef} className={fullClassName}>
      {shouldRenderAiRewriteLight && (
        <div ref={aiRewriteLightRef} className="ai-rewrite-light" aria-hidden>
          <div className="ai-rewrite-sheen" />
          <div className="ai-rewrite-sheen" />
        </div>
      )}
      {isInMessageList && canAttachMedia && !hasRichOnlyContent && isReady && !isRichInputExpansionActive && (
        <DropArea
          isOpen={dropAreaState !== DropAreaState.None}
          withQuick={dropAreaState === DropAreaState.QuickFile || prevDropAreaState === DropAreaState.QuickFile}
          editingMessage={editingMessage}
          onHide={onDropHide!}
          onFileSelect={handleFileSelect}
        />
      )}
      {shouldRenderReactionSelector && !isNeedPremium && (
        <ReactionSelector
          topReactions={topReactions}
          allAvailableReactions={availableReactions}
          onToggleReaction={handleToggleReaction}
          isPrivate
          isReady={isReady}
          canBuyPremium={canBuyPremium}
          isCurrentUserPremium={isCurrentUserPremium}
          isInSavedMessages={isChatWithSelf}
          isInStoryViewer={isInStoryViewer}
          canPlayAnimatedEmojis={canPlayAnimatedEmojis}
          onShowMore={handleReactionPickerOpen}
          className={reactionSelectorTransitonClassNames}
        />
      )}
      <AttachmentModal
        chatId={chatId}
        threadId={threadId}
        richEditor={richEditor}
        canShowCustomSendMenu={canShowCustomSendMenu}
        attachments={attachments}
        isReady={isReady}
        shouldForceCompression={shouldForceCompression}
        shouldForceAsFile={shouldForceAsFile}
        isForCurrentMessageList={isForCurrentMessageList}
        isForMessage={isInMessageList}
        shouldSchedule={canSchedule && isInScheduledList}
        canSchedule={canSchedule}
        canSendGifs={canSendGifs}
        forceDarkTheme={isInStoryViewer}
        onSendSilent={handleSendSilentAttachments}
        onSend={handleSendAttachmentsFromModal}
        onSendScheduled={handleSendScheduledAttachments}
        onFileAppend={handleAppendFiles}
        onClear={handleAttachmentModalClear}
        onAttachmentsUpdate={handleSetAttachments}
        editingMessage={editingMessage}
        onSendWhenOnline={sendWhenOnline}
        canScheduleUntilOnline={canSchedule && canScheduleUntilOnline && !isViewOnceEnabled}
        starsForAllMessages={starsForAllMessages}
        shouldSendGrouped={shouldSendGrouped}
        onSendGroupedChange={setShouldSendGrouped}
      />
      <MediaEditor
        isOpen={Boolean(editingRichMediaAttachment)}
        source={richMediaEditorSource}
        initialEditState={editingRichMediaAttachment?.editState}
        chatId={chatId}
        onClose={handleCloseRichMediaEditor}
        onApply={handleApplyRichMediaEdit}
      />
      {isForCurrentMessageList && (
        <ToDoListModal
          modal={todoListModal}
          onClear={handleTodoListModalClear}
          onSend={handleToDoListSend}
        />
      )}
      <SendAsMenu
        isOpen={isSendAsMenuOpen}
        onClose={closeSendAsMenu}
        chatId={chatId}
        selectedSendAsId={sendAsId}
        sendAsPeerIds={sendAsPeerIds}
        isCurrentUserPremium={isCurrentUserPremium}
      />
      {isInMessageList && (
        <>
          <ComposerEmbeddedMessage
            onClear={handleEmbeddedClear}
            isForCurrentMessageList={isForCurrentMessageList}
            onIsOpenChange={setIsEmbeddedMessageOpen}
            captureEsc={captureEmbeddedMessageEsc}
            shouldForceShowEditing={Boolean(editingMessage)}
            isHidden={isRichInputExpansionActive}
            chatId={chatId}
            threadId={threadId}
            messageListType={messageListType}
          />
          {!isRichInputExpansionActive && (
            <WebPagePreview
              chatId={chatId}
              threadId={threadId}
              isDisabled={!canAttachEmbedLinks || hasAttachments || hasRichOnlyContent || !hasInputContent}
              isEditing={Boolean(editingMessage)}
            />
          )}
          {shouldRenderVoiceTranscription && renderedVoiceRecording && VoiceTranscription && (
            <VoiceTranscription
              ref={voiceTranscriptionRef}
              chatId={chatId}
              threadId={threadId}
              peer={chat}
              recording={renderedVoiceRecording}
              isPaused={isRecordingPaused}
              isClosing={!isVoiceTranscriptionOpen}
              canSendText={!isComposerBlocked}
              onSend={handleSendVoiceText}
            />
          )}
        </>
      )}
      <div
        className={buildClassName(
          'composer-wrapper',
          isRichInputExpansionActive && 'rich-input-expanded',
        )}
      >
        <div
          className={buildClassName(
            'message-input-wrapper',
            peerColorClass,
            activeRecording && 'is-voice-recording',
          )}
          style={peerColorStyle}
        >
          {isInMessageList && !isRichInputExpansionActive && (
            <>
              {withBotMenuButton && (
                <BotMenuButton
                  isOpen={isBotMenuButtonOpen}
                  text={botMenuButton.text}
                  isDisabled={Boolean(activeRecording)}
                  onClick={handleClickBotMenu}
                />
              )}
              {withBotCommands && (
                <ResponsiveHoverButton
                  className={buildClassName(
                    'bot-commands', 'composer-action-button', isBotCommandMenuOpen && 'activated',
                  )}
                  round
                  disabled={botCommands === undefined}
                  color="translucent"
                  onActivate={handleActivateBotCommandMenu}
                  ariaLabel={lang('AriaOpenBotMenu')}
                >
                  <Icon name="hamburger" />
                </ResponsiveHoverButton>
              )}
              {canShowSendAs && sendAsPeer && (
                <Button
                  round
                  color="translucent"
                  onClick={isSendAsMenuOpen ? closeSendAsMenu : handleSendAsMenuOpen}
                  ariaLabel={lang('SendMessageAsTitle')}
                  className={buildClassName(
                    'send-as-button',
                    'composer-action-button',
                    shouldAnimateSendAsButtonRef.current && 'appear-animation',
                  )}
                >
                  <Avatar
                    peer={sendAsPeer}
                    size="tiny"
                  />
                </Button>
              )}
            </>
          )}
          {!isNeedPremium && (
            <AttachMenu
              chatId={chatId}
              threadId={threadId}
              editingMessage={editingMessage}
              canEditMedia={canMediaBeReplaced}
              isRichInputExpanded={isRichInputExpansionActive}
              isButtonVisible={!activeRecording}
              canAttachMedia={canAttachMedia}
              canAttachFiles={isRichInputExpansionActive || !hasRichOnlyContent}
              canAttachPolls={canAttachPolls}
              canAttachToDoLists={canAttachToDoLists}
              canSendPhotos={canSendPhotos}
              canSendVideos={canSendVideos}
              canSendDocuments={canSendDocuments}
              canSendAudios={canSendAudios}
              canInsertDate={!isComposerBlocked}
              onFileSelect={isRichInputExpansionActive ? handleRichMediaSelect : handleFileSelect}
              onDateInsert={handleFormattedDateInsert}
              onTodoListCreate={handleTodoListCreate}
              isScheduled={isInScheduledList}
              attachBots={isInMessageList ? attachBots : undefined}
              canSendMoney={isInMessageList ? canSendMoney : undefined}
              peerType={attachMenuPeerType}
              shouldCollectDebugLogs={shouldCollectDebugLogs}
              theme={theme}
              onMenuOpen={onAttachMenuOpen}
              onMenuClose={onAttachMenuClose}
              messageListType={messageListType}
              paidMessagesStars={paidMessagesStars}
              canExpandRichInput={canExpandRichInput}
              menuPositionX={isInMessageList ? 'left' : 'right'}
              onRichInputExpand={handleOpenRichInput}
            />
          )}
          <div
            className={buildClassName(
              'rich-editor-history',
              isRichInputExpansionActive && 'rich-editor-history-open',
            )}
            aria-hidden={!isRichInputExpansionActive}
            inert={!isRichInputExpansionActive}
          >
            <Button
              round
              faded
              size="smaller"
              color="translucent"
              ariaLabel={undoLabel}
              iconName="undo"
              disabled={!canUndo}
              onClick={richEditor.undo}
            />
            <Button
              round
              faded
              size="smaller"
              color="translucent"
              ariaLabel={redoLabel}
              iconName="redo"
              disabled={!canRedo}
              onClick={richEditor.redo}
            />
          </div>
          <Button
            round
            faded
            size="smaller"
            className={buildClassName(
              'rich-editor-button',
              !canToggleRichInput && 'rich-editor-button-hidden',
            )}
            color="translucent"
            ariaLabel={lang(isRichInputExpansionActive ? 'AriaComposerCloseRichInput' : 'AriaComposerOpenRichInput')}
            iconName={isRichInputExpansionActive ? 'collapse' : 'expand'}
            tabIndex={canToggleRichInput ? 0 : -1}
            disabled={isRichInputExpansionActive && hasRichMediaBlocking}
            onClick={isRichInputExpansionActive ? collapseRichInput : handleOpenRichInput}
          />
          <Button
            round
            faded
            size="smaller"
            className={buildClassName(
              'ai-composer-button',
              (!shouldShowAiButton || isRichInputExpansionActive) && 'ai-composer-button-hidden',
            )}
            color="translucent"
            ariaLabel={lang('AiMessageEditor')}
            iconName="ai"
            tabIndex={shouldShowAiButton && !isRichInputExpansionActive ? 0 : -1}
            onClick={handleOpenAiEditor}
          />
          <MessageInput
            ref={inputRef}
            id={inputId}
            editableInputId={editableInputId}
            richEditor={richEditor}
            tooltips={richEditorTooltips}
            isStoryInput={isInStoryViewer}
            chatId={chatId}
            canSendPlainText={!isComposerBlocked}
            isRichInputExpanded={isRichInputExpansionActive}
            threadId={threadId}
            isActive={!hasAttachments}
            placeholder={placeholder}
            canAutoFocus={isReady && isForCurrentMessageList && !hasAttachments && isInMessageList}
            noFocusInterception={hasAttachments}
            shouldSuppressFocus={isMobile && isSymbolMenuOpen}
            onRichInputCollapse={collapseRichInput}
            onRichInputExpand={handleOpenRichInput}
            onOpenAiEditor={shouldShowAiButton ? handleOpenAiEditor : undefined}
            onSend={onSend}
            onSuppressedFocus={closeSymbolMenu}
            onMediaEdit={handleRichMediaEdit}
            onMediaFiles={handleRichMediaFiles}
            onFocus={markInputHasFocus}
            onBlur={unmarkInputHasFocus}
            isNeedPremium={isNeedPremium}
            messageListType={messageListType}
            isRichOnlyContent={hasRichOnlyContent}
            isReadOnly={isAiRewriteActive}
            maxLength={isCurrentUserPremium || hasRichOnlyContent ? richMessageLengthLimit : maxMessageLength}
          />
          {isInMessageList && !isRichInputExpansionActive && (
            <>
              {isInlineBotLoading && (
                <Spinner color="gray" />
              )}
              <Transition
                className="composer-action-buttons-container"
                slideClassName="composer-action-buttons"
                activeKey={Number(hasInputContent)}
                direction="inverse"
                name="slideFadeAndroid"
              >
                {!hasInputContent && (
                  <>
                    {isChannel && (
                      <Transition
                        className="composer-action-button"
                        name="reveal"
                        activeKey={Number(isSilentPosting)}
                      >
                        <Button
                          round
                          className="composer-action-button"
                          color="translucent"
                          onClick={handleToggleSilentPosting}
                          ariaLabel={lang(
                            isSilentPosting ? 'AriaComposerSilentPostingDisable' : 'AriaComposerSilentPostingEnable',
                          )}
                          iconName={isSilentPosting ? 'mute' : 'unmute'}
                        />
                      </Transition>
                    )}
                    {withScheduledButton && (
                      <Button
                        round
                        className="composer-action-button scheduled-button"
                        color="translucent"
                        onClick={handleAllScheduledClick}
                        ariaLabel={lang('AriaComposerOpenScheduled')}
                        iconName="schedule"
                      />
                    )}
                    {Boolean(autoDeletePeriod) && (
                      <Button
                        round
                        className="composer-action-button"
                        color="translucent"
                        onClick={handleAutoDeleteClick}
                        ariaLabel={lang('AutoDeleteSetInfo', { time: formatCountdown(lang, autoDeletePeriod) })}
                      >
                        <AutoDeleteOutlinedIcon period={autoDeletePeriod} />
                      </Button>
                    )}
                    {shouldShowGiftButton && (
                      <Button
                        round
                        className="composer-action-button"
                        color="translucent"
                        onClick={handleGiftClick}
                        iconName="gift"
                      />
                    )}
                    {shouldShowSuggestedPostButton && (
                      <Button
                        round
                        className="composer-action-button"
                        color="translucent"
                        onClick={handleSuggestPostClick}
                        iconName="cash-circle"
                      />
                    )}
                    {canShowBotKeyboard && (
                      <Button
                        className={buildClassName('composer-action-button', isBotKeyboardOpen && 'activated')}
                        round
                        color="translucent"
                        noFastClick
                        onClick={handleToggleBotKeyboard}
                        ariaLabel={lang(isBotKeyboardOpen ? 'AriaComposerHideBotKeyboard' : 'AriaComposerBotKeyboard')}
                      >
                        <Icon name="bot-keyboard" />
                      </Button>
                    )}
                  </>
                )}
              </Transition>
            </>
          )}
          {shouldRenderVoiceRecordBar && renderedRecording && (
            <VoiceRecordBar
              ref={voiceRecordBarRef}
              recording={renderedRecording}
              isVideo={Boolean(activeVideoRecording)}
              isPaused={activeVideoRecording ? (isVideoRecordingPaused || isRecordingFinished) : isRecordingPaused}
              canSendOneTimeMedia={canSendOneTimeMedia}
              isViewOnceEnabled={isViewOnceEnabled}
              onPause={activeVideoRecording ? pauseRecordingVideo : pauseRecordingVoice}
              onResume={activeVideoRecording ? resumeRecordingVideo : resumeRecordingVoice}
              onCancel={activeVideoRecording ? discardRecordingVideo : cancelRecordingVoice}
              onToggleViewOnce={toggleViewOnceEnabled}
              subscribeToPeaks={activeVideoRecording ? subscribeToVideoRecordingPeaks : subscribeToRecordingPeaks}
            />
          )}
          {shouldRenderRoundVideoRecorder && (
            <RoundVideoRecorder
              ref={roundVideoRecorderRef}
              previewStream={renderedPreviewStream}
              isReady={isVideoRecordingReady}
              isPaused={isVideoRecordingPaused}
              isFrozen={isRecordingFinished}
              getProgress={getProgress}
              getPlaybackEl={renderedVideoRecording?.getPlaybackEl}
            />
          )}
          {canShowSymbolMenu && (
            <SymbolMenuButton
              chatId={chatId}
              threadId={threadId}
              isMobile={isMobile}
              isReady={isReady}
              isSymbolMenuOpen={isSymbolMenuOpen}
              openSymbolMenu={openSymbolMenu}
              closeSymbolMenu={closeSymbolMenu}
              canSendStickers={canSendStickers}
              canSendGifs={canSendGifs}
              isMessageComposer={isInMessageList}
              onGifSelect={handleGifSelect}
              onGifAddCaption={hasRichOnlyContent ? undefined : handleGifAddCaption}
              onStickerSelect={handleStickerSelect}
              onCustomEmojiSelect={handleCustomEmojiSelect}
              onRemoveSymbol={removeSymbol}
              onEmojiSelect={insertTextAndUpdateCursor}
              closeBotCommandMenu={closeBotCommandMenu}
              closeSendAsMenu={closeSendAsMenu}
              onLoad={markSymbolMenuLoaded}
              isSymbolMenuForced={isSymbolMenuForced}
              keyboardSlotElement={isSymbolMenuInKeyboardSlot ? symbolMenuSlotRef.current : undefined}
              canSendPlainText={!isComposerBlocked}
              inputCssSelector={editableInputCssSelector}
              idPrefix={type}
              forceDarkTheme={isInStoryViewer}
            />
          )}
          {isInStoryViewer && !activeRecording && (
            <Button
              round
              className="composer-action-button story-reaction-button"
              color="translucent"
              onClick={handleLikeStory}
              onContextMenu={handleStoryPickerContextMenu}
              onMouseDown={handleBeforeStoryPickerContextMenu}
              ariaLabel={lang('AccDescrLike')}
              ref={storyReactionRef}
            >
              {sentStoryReaction && (
                <ReactionAnimatedEmoji
                  key={getReactionKey(sentStoryReaction)}
                  containerId={getStoryKey(chatId, storyId!)}
                  reaction={sentStoryReaction}
                  withEffectOnly={isSentStoryReactionHeart}
                />
              )}
              {(!sentStoryReaction || isSentStoryReactionHeart) && (
                <Icon
                  name={isSentStoryReactionHeart ? 'heart' : 'heart-outline'}
                  className={buildClassName(isSentStoryReactionHeart && 'story-reaction-heart')}
                />
              )}
            </Button>
          )}
          {isInMessageList && botCommands && (
            <BotCommandMenu
              isOpen={isBotCommandMenuOpen}
              chatId={chatId}
              threadId={threadId}
              botCommands={botCommands}
              onClose={closeBotCommandMenu}
            />
          )}
        </div>
      </div>
      <Button
        ref={mainButtonRef}
        testId="composer-main-button"
        round
        color={isInStoryViewer ? 'translucent' : 'secondary'}
        className={buildClassName(
          mainButtonState,
          'main-button',
          !isReady && 'not-ready',
          activeRecording && 'recording',
          isRecordingVoiceNow && 'voice-recording',
          isRecordingVideoMode && 'record-video',
          Boolean(paidMessagesStars) && 'has-paid-stars',
          isPaidSend && 'paid',
        )}
        disabled={areRecordingsNotAllowed || hasRichMediaBlocking || isWaitingForTranscription}
        allowDisabledClick={!isWaitingForTranscription}
        noFastClick
        withSparkleEffect={willRewriteOnSend
          && (mainButtonState === MainButtonState.Send || mainButtonState === MainButtonState.Schedule)}
        isSparkleEffectHidden={isAiRewriteActive}
        ariaLabel={mainButtonAriaLabel}
        onClick={mainButtonHandler}
        onContextMenu={mainButtonContextMenuHandler}
      >
        <Icon name="new-send" className="main-button-state-icon" />
        {shouldRenderAiRewriteComet && <div ref={aiRewriteCometRef} className="ai-rewrite-comet" />}
        {isInMessageList && <Icon name="stop-square" className="main-button-state-icon" />}
        <Icon
          name={isInStoryViewer ? 'microphone-outline' : 'microphone'}
          className="main-button-state-icon main-button-microphone"
        />
        {IS_VOICE_RECORDING_SUPPORTED && (
          <VoiceLevelBars
            isActive={isRecordingVoiceNow}
            className="main-button-state-icon main-button-voice-bars"
            subscribeToPeaks={subscribeToRecordingPeaks}
          />
        )}
        <Icon name="round-video" className="main-button-state-icon" />
        {onForward && <Icon name="forward" className="main-button-state-icon" />}
        {isInMessageList && <Icon name="schedule" className="main-button-state-icon" />}
        {isInMessageList && <Icon name="check" className="main-button-state-icon" />}
        {shouldRenderPaidStars && (
          <div ref={paidStarsRef} className="paidStars">
            <Icon name="star" />
            <AnimatedCounter
              ref={counterRef}
              text={lang.number(starsForAllMessages)}
            />
          </div>
        )}
      </Button>
      {effectEmoji && (
        <span className="effect-icon" onClick={handleRemoveEffect}>
          {renderText(effectEmoji)}
        </span>
      )}
      {effect && canPlayEffect && (
        <MessageEffect
          shouldPlay={shouldPlayEffect}
          effect={effect}
          onStop={handleStopEffect}
        />
      )}
      {canShowCustomSendMenu && (
        <CustomSendMenu
          isOpen={isCustomSendMenuOpen}
          canSchedule={canSchedule && isInMessageList && !isViewOnceEnabled}
          canScheduleUntilOnline={canSchedule && canScheduleUntilOnline && !isViewOnceEnabled}
          onSendSilent={!isChatWithSelf ? handleSendSilent : undefined}
          onSendSchedule={!isInScheduledList ? handleSendScheduled : undefined}
          onSendWhenOnline={handleSendWhenOnline}
          onRemoveEffect={handleRemoveEffect}
          onSendAsWritten={willRewriteOnSend ? handleSendAsWritten : undefined}
          onTurnOffAiStyle={willRewriteOnSend ? handleTurnOffAiStyle : undefined}
          aiStyleTitle={aiStyleTitle}
          onClose={handleContextMenuClose}
          onCloseAnimationEnd={handleContextMenuHide}
          isSavedMessages={isChatWithSelf}
          chatId={chatId}
          withEffects={areEffectsSupported}
          hasCurrentEffect={Boolean(effect)}
          effectReactions={effectReactions}
          allAvailableReactions={availableReactions}
          onToggleReaction={handleToggleEffectReaction}
          isCurrentUserPremium={isCurrentUserPremium}
          isInSavedMessages={isChatWithSelf}
          isInStoryViewer={isInStoryViewer}
          canPlayAnimatedEmojis={canPlayAnimatedEmojis}
        />
      )}
      {canSwitchRecordMode && (
        <RecordModeMenu
          isOpen={isRecordModeMenuOpen}
          onSelectMode={handleSelectRecordMode}
          onClose={handleRecordModeMenuClose}
          onCloseAnimationEnd={handleRecordModeMenuHide}
        />
      )}
      {calendar}
      <PaymentMessageConfirmDialog
        isOpen={paymentMessageConfirmDialogKey === paymentDialogKey && Boolean(paidMessagesStars)}
        onClose={closeConfirmModalPayForMessage}
        userName={chat ? getPeerTitle(lang, chat) : undefined}
        messagePriceInStars={paidMessagesStars || 0}
        messagesCount={messagesCount}
        shouldAutoApprove={shouldPaidMessageAutoApprove}
        setAutoApprove={setShouldPaidMessageAutoApprove}
        confirmHandler={paymentMessageConfirmDialogHandler}
      />
      <PaymentMessageConfirmDialog
        isOpen={paymentMessageConfirmDialogKey === singleMessagePaymentDialogKey && Boolean(paidMessagesStars)}
        onClose={closeSingleMessagePaymentDialog}
        userName={chat ? getPeerTitle(lang, chat) : undefined}
        messagePriceInStars={paidMessagesStars || 0}
        messagesCount={1}
        shouldAutoApprove={shouldSingleMessageAutoApprove}
        setAutoApprove={setShouldSingleMessageAutoApprove}
        confirmHandler={singleMessagePaymentDialogHandler}
      />
      <ConfirmDialog
        isOpen={isRemoveUnsupportedDialogOpen}
        title={lang('RemoveUnsupportedBlocksTitle')}
        text={lang('RemoveUnsupportedBlocksText')}
        confirmLabel={lang('RemoveUnsupportedBlocks')}
        confirmIsDestructive
        confirmHandler={handleRemoveUnsupported}
        onClose={closeRemoveUnsupportedDialog}
      />
      {isInMessageList && (
        <RemoveFormattingModal
          isOpen={isRemoveFormattingModalOpen}
          onClose={handleCloseRemoveFormattingModal}
          onCloseAnimationEnd={handleRemoveFormattingModalCloseAnimationEnd}
          onRemoveFormatting={handleRemoveFormatting}
          onSubscribeToPremium={handleSubscribeToPremium}
        />
      )}
    </div>
  );

  if (!isInMessageList) return composer;

  return (
    <>
      {composer}
      <div
        ref={symbolMenuSlotRef}
        className={buildClassName('symbol-menu-slot', isBotKeyboardOpen && 'keyboard-open')}
        inert={isBotKeyboardOpen}
      />
      <BotKeyboard
        key={`${chatId}_${threadId}`}
        chatId={chatId}
        threadId={threadId}
        messageId={botKeyboardMessageId}
        isOpen={isBotKeyboardOpen}
        isSymbolMenuOpen={isSymbolMenuInKeyboardSlot && isSymbolMenuShown}
        onClose={hideBotKeyboard}
      />
    </>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, {
    chatId, threadId, storyId, messageListType, isMobile, type,
  }): Complete<StateProps> => {
    const chat = selectChat(global, chatId);
    const chatBot = !isSystemBot(chatId) ? selectBot(global, chatId) : undefined;
    const isChatWithBot = Boolean(chatBot);
    const isChatWithSelf = selectIsChatWithSelf(global, chatId);
    const isChatWithUser = isUserId(chatId);
    const userFullInfo = isChatWithUser ? selectUserFullInfo(global, chatId) : undefined;
    const paidMessagesStars = selectPeerPaidMessagesStars(global, chatId);

    const chatFullInfo = !isChatWithUser ? selectChatFullInfo(global, chatId) : undefined;
    const replyMarkupMessage = selectNewestMessageWithReplyMarkup(global, chatId, threadId);
    const {
      shouldSuggestStickers, shouldSuggestCustomEmoji, shouldUpdateStickerSetOrder, shouldPaidMessageAutoApprove,
      lastRecordMessageMode,
    } = global.settings.byKey;
    const { shouldCollectDebugLogs, isLiveVoiceTextDisabled } = selectSharedSettings(global);
    const language = selectLanguageCode(global);
    const {
      forwardMessages: { messageIds: forwardMessageIds },
      messageMediaEditorRequest,
    } = selectTabState(global);
    const mediaEditorMessage = messageMediaEditorRequest && messageMediaEditorRequest.chatId === chatId
      ? selectChatMessage(global, chatId, messageMediaEditorRequest.messageId)
      : undefined;
    const baseEmojiKeywords = global.emojiKeywords[BASE_EMOJI_KEYWORD_LANG];
    const emojiKeywords = language !== BASE_EMOJI_KEYWORD_LANG ? global.emojiKeywords[language] : undefined;
    const keyboardMessage = replyMarkupMessage?.keyboardButtons ? replyMarkupMessage : undefined;
    const { currentUserId } = global;
    const currentUser = selectUser(global, currentUserId!)!;
    const defaultSendAsId = chatFullInfo ? chatFullInfo?.sendAsId || currentUserId : undefined;
    const sendAsId = defaultSendAsId;
    const sendAsPeer = sendAsId ? selectPeer(global, sendAsId) : undefined;
    const tabState = selectTabState(global);
    const currentMessageList = selectCurrentMessageList(global);
    const isForCurrentMessageList = selectIsForCurrentMessageList(global, chatId, threadId, messageListType);
    // The other lists of the chat keep their own input
    const requestedDraft = isForCurrentMessageList ? selectRequestedDraft(global, chatId) : undefined;
    const requestedDraftFiles = isForCurrentMessageList ? selectRequestedDraftFiles(global, chatId) : undefined;
    const user = selectUser(global, chatId);
    const canSendVoiceByPrivacy = (user && !userFullInfo?.noVoiceMessages) ?? true;
    const slowMode = chatFullInfo?.slowMode;
    const isCurrentUserPremium = selectIsCurrentUserPremium(global);

    const editingId = messageListType === 'scheduled'
      ? selectEditingScheduledId(global, chatId, threadId)
      : selectEditingId(global, chatId, threadId);
    const editingDraft = messageListType === 'scheduled'
      ? selectEditingScheduledDraft(global, chatId, threadId)
      : selectEditingDraft(global, chatId, threadId);

    const story = storyId && selectPeerStory(global, chatId, storyId);
    const sentStoryReaction = story && 'sentReaction' in story ? story.sentReaction : undefined;
    const draft = selectDraft(global, chatId, threadId);
    const draftReplyMessage = selectDraftReplyMessage(global, chatId, threadId);
    const replyToMessage = draft?.replyInfo
      ? selectChatMessage(global, chatId, draft.replyInfo.replyToMsgId)
      : undefined;
    const replyToTopic = chat?.isForum && chat.isForumAsMessages && threadId === MAIN_THREAD_ID && replyToMessage
      ? selectTopicFromMessage(global, replyToMessage)
      : undefined;
    const isInScheduledList = messageListType === 'scheduled';

    const canSendQuickReplies = isChatWithUser && !isChatWithBot && !isInScheduledList && !isChatWithSelf;

    const noWebPage = selectNoWebPage(global, chatId, threadId);
    const isSilentPosting = chat && getChatNotifySettings(
      chat,
      selectNotifyDefaults(global),
      selectNotifyException(global, chatId),
    )?.isSilentPosting;

    const areEffectsSupported = isChatWithUser && !isChatWithBot
      && !isInScheduledList && !isChatWithSelf && type !== 'story' && chatId !== SERVICE_NOTIFICATIONS_USER_ID;
    const canPlayEffect = selectPerformanceSettingsValue(global, 'stickerEffects');
    const shouldPlayEffect = tabState.shouldPlayEffectInComposer;
    const effectId = areEffectsSupported && draft?.effectId;
    const effect = effectId ? global.availableEffectById[effectId] : undefined;
    const effectReactions = global.reactions.effectReactions;

    const maxMessageLength = selectCurrentLimit(global, 'messageLength');
    const isForwarding = type !== 'story' && chatId === tabState.forwardMessages.toChatId;
    const isReplying = Boolean(draft?.replyInfo);
    const hasSuggestedPost = Boolean(draft?.suggestedPostInfo);
    const starsBalance = global.stars?.balance.amount || 0;
    const isStarsBalanceModalOpen = Boolean(tabState.starsBalanceModal);
    const isAccountFrozen = selectIsCurrentUserFrozen(global);
    const isAppConfigLoaded = global.isAppConfigLoaded;
    const insertingPeerIdMention = tabState.insertingPeerIdMention;

    const webPagePreview = selectWebPagePreview(global, chatId, threadId);

    const canManageAutoDelete = type === 'messageList' && messageListType === 'thread' && threadId === MAIN_THREAD_ID
      && selectCanManageAutoDelete(global, chatId);
    const autoDeletePeriod = canManageAutoDelete ? selectChatHistoryTtl(global, chatId) : undefined;

    return {
      availableReactions: global.reactions.availableReactions,
      topReactions: type === 'story' ? global.reactions.topReactions : undefined,
      isOnActiveTab: !tabState.isBlurred,
      recordMode: lastRecordMessageMode ?? 'voice',
      editingMessage: type !== 'story' ? selectEditingMessage(global, chatId, threadId, messageListType) : undefined,
      draft,
      chat,
      user,
      isChatWithBot,
      isChatWithSelf,
      canSendMoney: selectCanSendMoneyToUser(global, chatId),
      isForCurrentMessageList,
      canScheduleUntilOnline: selectCanScheduleUntilOnline(global, chatId),
      isChannel: chat ? isChatChannel(chat) : undefined,
      isRightColumnShown: selectIsRightColumnShown(global, isMobile),
      isSelectModeActive: selectIsInSelectMode(global),
      withScheduledButton: (
        messageListType === 'thread'
        && (userFullInfo || chatFullInfo)?.hasScheduledMessages
      ),
      autoDeletePeriod: autoDeletePeriod || undefined,
      isInScheduledList,
      botKeyboardMessageId: keyboardMessage?.id,
      botKeyboardPlaceholder: keyboardMessage?.keyboardPlaceholder,
      replyPlaceholder: type === 'messageList' ? draftReplyMessage?.keyboardPlaceholder : undefined,
      pendingForceReplyId: type === 'messageList' && messageListType === 'thread' && isForCurrentMessageList
        && replyMarkupMessage && selectIsForceReplyPending(global, threadId, replyMarkupMessage)
        ? replyMarkupMessage.id : undefined,
      hiddenBotKeyboardId: selectTabThreadParam(global, chatId, threadId, 'hiddenBotKeyboardId'),
      hasActiveMiddleSearch: Boolean(selectCurrentMiddleSearch(global)),
      isForwarding,
      isReplying,
      hasSuggestedPost,
      forwardedMessagesCount: isForwarding ? forwardMessageIds!.length : undefined,
      todoListModal: tabState.todoListModal,
      aiMessageEditorPendingResult: tabState.aiMessageEditorPendingResult,
      aiRewriteOnSend: tabState.aiRewriteOnSend,
      aiChatStyle: selectAiChatStyle(global, chatId),
      aiTones: global.aiComposeTones?.tones,
      chatFullInfo,
      topInlineBotIds: global.topPeerCategories.botsInline?.peerIds,
      topGuestBotIds: global.topPeerCategories.botsGuestChat?.peerIds,
      currentUserId,
      currentUser,
      contentToBeScheduled: tabState.contentToBeScheduled,
      shouldSuggestStickers,
      shouldSuggestCustomEmoji,
      shouldUpdateStickerSetOrder,
      recentEmojis: global.recentEmojis,
      baseEmojiKeywords: baseEmojiKeywords?.keywords,
      emojiKeywords: emojiKeywords?.keywords,
      inlineBots: tabState.inlineBots.byUsername,
      isInlineBotLoading: tabState.inlineBots.isLoading,
      botCommands: userFullInfo ? (userFullInfo.botInfo?.commands || false) : undefined,
      botMenuButton: userFullInfo?.botInfo?.menuButton,
      sendAsPeer,
      sendAsId,
      editingId,
      editingDraft,
      composerTargetRequest: selectComposerTargetRequest(global, chatId, threadId, messageListType),
      canShowReply: draft?.replyInfo?.type === 'ephemeral' || Boolean(draftReplyMessage),
      requestedDraft,
      requestedDraftFiles,
      requestedRichInputMedia: type === 'messageList' ? tabState.requestedRichInputMedia : undefined,
      attachBots: global.attachMenu.bots,
      attachMenuPeerType: selectChatType(global, chatId),
      theme: selectTheme(global),
      fileSizeLimit: selectCurrentLimit(global, 'uploadMaxFileparts') * MAX_UPLOAD_FILEPART_SIZE,
      captionLimit: selectCurrentLimit(global, 'captionLength'),
      isCurrentUserPremium,
      canSendVoiceByPrivacy,
      attachmentSettings: global.attachmentSettings,
      slowMode,
      currentMessageList,
      isReactionPickerOpen: selectIsReactionPickerOpen(global),
      canBuyPremium: !isCurrentUserPremium && !selectIsPremiumPurchaseBlocked(global),
      canPlayAnimatedEmojis: selectCanPlayAnimatedEmojis(global),
      canSendOneTimeMedia: !isChatWithSelf && isChatWithUser && !isChatWithBot && !isInScheduledList,
      shouldCollectDebugLogs,
      isLiveVoiceTextEnabled: !isLiveVoiceTextDisabled && selectIsSpeechToTextAvailable(global),
      sentStoryReaction,
      stealthMode: global.stories.stealthMode,
      replyToTopic,
      quickReplyMessages: global.quickReplies.messagesById,
      quickReplies: global.quickReplies.byId,
      canSendQuickReplies,
      noWebPage,
      webPagePreview,
      isContactRequirePremium: userFullInfo?.isContactRequirePremium,
      effect,
      effectReactions,
      areEffectsSupported,
      canPlayEffect,
      shouldPlayEffect,
      maxMessageLength,
      richMessageLengthLimit: global.appConfig.richMessageLengthLimit,
      richMessageMaxBlocks: global.appConfig.richMessageMaxBlocks,
      richMessageMaxDepth: global.appConfig.richMessageMaxDepth,
      richMessageMaxMedia: global.appConfig.richMessageMaxMedia,
      richMessageMaxTableColumns: global.appConfig.richMessageMaxTableColumns,
      paidMessagesStars,
      isPaidMessagesStarsUnknown: selectIsPeerPaidMessagesStarsUnknown(global, chatId),
      shouldPaidMessageAutoApprove,
      isSilentPosting,
      paymentMessageConfirmDialogKey: tabState.paymentMessageConfirmDialogKey,
      starsBalance,
      isStarsBalanceModalOpen,
      shouldDisplayGiftsButton: userFullInfo?.shouldDisplayGiftsButton,
      disallowedGifts: userFullInfo?.disallowedGifts,
      isAccountFrozen,
      isAppConfigLoaded,
      insertingPeerIdMention,
      isRichInputExpanded: tabState.isRichInputExpanded,
      stoppableTypingDraftId: selectStoppableTypingDraftId(global, chatId, threadId),
      mediaEditorMessage,
    };
  },
)(Composer));
