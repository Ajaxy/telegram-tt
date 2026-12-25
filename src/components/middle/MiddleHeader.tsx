import {
  memo, useRef,
} from '../../lib/teact/teact';
import { getActions, withGlobal } from '../../global';

import type {
  ApiChat, ApiSticker, ApiTypingStatus,
} from '../../api/types';
import type { GlobalState } from '../../global/types';
import type { Signal } from '../../util/signals';
import { MAIN_THREAD_ID } from '../../api/types';
import { type MessageListType, StoryViewerOrigin, type ThreadId } from '../../types';

import {
  EDITABLE_INPUT_CSS_SELECTOR,
  MIN_SCREEN_WIDTH_FOR_STATIC_LEFT_COLUMN,
} from '../../config';
import {
  getIsSavedDialog,
} from '../../global/helpers';
import {
  selectChat,
  selectCurrentMiddleSearch,
  selectCustomEmoji,
  selectIsChatOpenedFromNewsFeed,
  selectIsChatWithSelf,
  selectIsInSelectMode,
  selectIsRightColumnShown,
  selectPeer,
  selectPinnedIds,
  selectScheduledIds,
  selectTabState,
} from '../../global/selectors';
import {
  selectThreadLocalStateParam, selectThreadMessagesCount,
} from '../../global/selectors/threads';
import { IS_TAURI } from '../../util/browser/globalEnvironment';
import { IS_MAC_OS } from '../../util/browser/windowEnvironment';
import buildClassName from '../../util/buildClassName';
import { isUserId } from '../../util/entities/ids';
import { Bundles } from '../../util/moduleLoader';

import useAppLayout from '../../hooks/useAppLayout';
import useConnectionStatus from '../../hooks/useConnectionStatus';
import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';
import useLongPress from '../../hooks/useLongPress';
import useModuleLoader from '../../hooks/useModuleLoader';
import usePreviousDeprecated from '../../hooks/usePreviousDeprecated';
import useWindowSize from '../../hooks/window/useWindowSize';

import GroupChatInfo from '../common/GroupChatInfo';
import PrivateChatInfo from '../common/PrivateChatInfo';
import UnreadCounter from '../common/UnreadCounter';
import Button from '../ui/Button';
import Transition from '../ui/Transition';
import HeaderActions from './HeaderActions';

import './MiddleHeader.scss';

const BACK_BUTTON_INACTIVE_TIME = 450;
const EMOJI_STATUS_SIZE = 22;
const SEARCH_LONGTAP_THRESHOLD = 500;

type OwnProps = {
  chatId: string;
  threadId: ThreadId;
  messageListType: MessageListType;
  isComments?: boolean;
  isMobile?: boolean;
  getCurrentPinnedIndex: Signal<number>;
  getLoadingPinnedId: Signal<number | undefined>;
  onFocusPinnedMessage: (messageId: number) => void;
};

type StateProps = {
  chat?: ApiChat;
  isSavedDialog?: boolean;
  typingStatusByPeerId?: Record<string, ApiTypingStatus>;
  isSelectModeActive?: boolean;
  isLeftColumnShown?: boolean;
  isOpenedFromNewsFeed?: boolean;
  isRightColumnShown?: boolean;
  messagesCount?: number;
  isChatWithSelf?: boolean;
  shouldSkipHistoryAnimations?: boolean;
  currentTransitionKey: number;
  connectionState?: GlobalState['connectionState'];
  isSyncing?: boolean;
  isFetchingDifference?: boolean;
  emojiStatusSticker?: ApiSticker;
  emojiStatusSlug?: string;
  isMiddleSearchActive?: boolean;
};

const MiddleHeader = ({
  chatId,
  threadId,
  messageListType,
  isMobile,
  typingStatusByPeerId,
  isSelectModeActive,
  isLeftColumnShown,
  isOpenedFromNewsFeed,
  chat,
  messagesCount,
  isComments,
  isChatWithSelf,
  shouldSkipHistoryAnimations,
  currentTransitionKey,
  connectionState,
  isSyncing,
  isFetchingDifference,
  getCurrentPinnedIndex,
  getLoadingPinnedId,
  emojiStatusSticker,
  emojiStatusSlug,
  isSavedDialog,
  isMiddleSearchActive,
  onFocusPinnedMessage,
}: OwnProps & StateProps) => {
  const {
    openThreadWithInfo,
    openChat,
    openPreviousChat,
    toggleLeftColumn,
    exitMessageSelectMode,
    openPremiumModal,
    openStickerSet,
    updateMiddleSearch,
    openUniqueGiftBySlug,
  } = getActions();

  const lang = useLang();

  const isBackButtonActiveRef = useRef(true);
  const { isTablet } = useAppLayout();

  const { width: windowWidth } = useWindowSize();

  // The header fades only under a rendered search capsule, as `MiddleSearch.async` mounts it after its bundle loads
  const isMiddleSearchLoaded = Boolean(useModuleLoader(Bundles.Extra, 'MiddleSearch', true, true));

  const isLeftColumnHideable = windowWidth <= MIN_SCREEN_WIDTH_FOR_STATIC_LEFT_COLUMN;
  const shouldShowCloseButton = isTablet && isLeftColumnShown;

  const componentRef = useRef<HTMLDivElement>();

  const handleOpenSearch = useLastCallback(() => {
    updateMiddleSearch({ chatId, threadId, update: {} });
  });

  const handleOpenChat = useLastCallback((event: React.MouseEvent | React.TouchEvent) => {
    if ((event.target as Element).closest('.title > .custom-emoji')) return;

    // Force close My Profile if clicked on Saved Messages header
    openThreadWithInfo({ chatId, threadId, isOwnProfile: false });
  });

  const {
    onMouseDown: handleLongPressMouseDown,
    onMouseUp: handleLongPressMouseUp,
    onMouseLeave: handleLongPressMouseLeave,
    onTouchStart: handleLongPressTouchStart,
    onTouchEnd: handleLongPressTouchEnd,
  } = useLongPress({
    onStart: handleOpenSearch,
    onClick: handleOpenChat,
    threshold: SEARCH_LONGTAP_THRESHOLD,
  });

  const setBackButtonActive = useLastCallback(() => {
    setTimeout(() => {
      isBackButtonActiveRef.current = true;
    }, BACK_BUTTON_INACTIVE_TIME);
  });

  const handleUserStatusClick = useLastCallback(() => {
    if (emojiStatusSlug) {
      openUniqueGiftBySlug({ slug: emojiStatusSlug });
      return;
    }
    openPremiumModal({ fromUserId: chatId });
  });

  const handleChannelStatusClick = useLastCallback(() => {
    if (emojiStatusSlug) {
      openUniqueGiftBySlug({ slug: emojiStatusSlug });
      return;
    }
    openStickerSet({
      stickerSetInfo: emojiStatusSticker!.stickerSetInfo,
    });
  });

  const navigateBack = useLastCallback(() => {
    if (!isBackButtonActiveRef.current) return;

    // Workaround for missing UI when quickly clicking the Back button
    isBackButtonActiveRef.current = false;
    if (isMobile) {
      const messageInput = document.querySelector<HTMLDivElement>(EDITABLE_INPUT_CSS_SELECTOR);
      messageInput?.blur();
    }

    if (isSelectModeActive) {
      exitMessageSelectMode();
      setBackButtonActive();
      return;
    }

    if (messageListType === 'thread' && currentTransitionKey === 0) {
      if (!isTablet || shouldShowCloseButton || isOpenedFromNewsFeed) {
        openChat({ id: undefined }, { forceOnHeavyAnimation: true });
      } else {
        toggleLeftColumn();
      }

      setBackButtonActive();

      return;
    }

    openPreviousChat();
    setBackButtonActive();
  });

  const handleBackClick = useLastCallback((e: React.MouseEvent<HTMLElement, MouseEvent>) => {
    if (
      isBackButtonActiveRef.current
      && messageListType === 'thread'
      && currentTransitionKey === 0
      && (!isTablet || shouldShowCloseButton || isOpenedFromNewsFeed)
    ) {
      e.stopPropagation(); // Stop propagation to prevent chat re-opening on tablets
    }

    navigateBack();
  });

  const prevTransitionKey = usePreviousDeprecated(currentTransitionKey);

  const cleanupExceptionKey = (
    prevTransitionKey !== undefined && prevTransitionKey < currentTransitionKey ? prevTransitionKey : undefined
  );

  const { connectionStatusText } = useConnectionStatus(
    lang, connectionState, isSyncing || isFetchingDifference, true,
  );

  function renderInfoTitle() {
    if (messagesCount === undefined) {
      return lang('Loading');
    }

    if (messageListType === 'thread') {
      if (!messagesCount) {
        return lang(isComments ? 'CommentsTitle' : 'RepliesTitle');
      }

      return lang(
        isComments ? 'Comments' : 'Replies',
        { count: messagesCount },
        { pluralValue: messagesCount },
      );
    }

    if (messageListType === 'pinned') {
      return lang('PinnedMessagesCount', { count: messagesCount }, { pluralValue: messagesCount });
    }

    if (messageListType === 'scheduled') {
      if (isChatWithSelf) {
        return lang('Reminders');
      }

      return lang('Messages', { count: messagesCount }, { pluralValue: messagesCount });
    }

    return undefined;
  }

  function renderInfo() {
    if (messageListType === 'thread') {
      if (threadId === MAIN_THREAD_ID || isSavedDialog || chat?.isForum) {
        return renderChatInfo();
      }
    }

    return (
      <>
        {renderBackButton(currentTransitionKey === 0)}
        <h3>{renderInfoTitle()}</h3>
      </>
    );
  }

  function renderChatInfo() {
    const savedMessagesStatus = isSavedDialog
      ? (messagesCount !== undefined
        ? lang('Messages', { count: messagesCount }, { pluralValue: messagesCount })
        : lang('SavedMessages'))
      : undefined;

    const realChatId = isSavedDialog ? String(threadId) : chatId;

    const displayChatId = chat?.isMonoforum ? chat.linkedMonoforumId! : realChatId;
    return (
      <>
        {(isLeftColumnHideable || currentTransitionKey > 0 || isOpenedFromNewsFeed) && renderBackButton(
          shouldShowCloseButton, !isSavedDialog && !isOpenedFromNewsFeed,
        )}
        <div
          className="chat-info-wrapper"
          data-testid="chat-header-info"
          onMouseDown={handleLongPressMouseDown}
          onMouseUp={handleLongPressMouseUp}
          onMouseLeave={handleLongPressMouseLeave}
          onTouchStart={handleLongPressTouchStart}
          onTouchEnd={handleLongPressTouchEnd}
        >
          {isUserId(displayChatId) ? (
            <PrivateChatInfo
              key={displayChatId}
              userId={displayChatId}
              threadId={!isSavedDialog ? threadId : undefined}
              typingStatusByPeerId={typingStatusByPeerId}
              status={connectionStatusText || savedMessagesStatus}
              withDots={Boolean(connectionStatusText)}
              withFullInfo={threadId === MAIN_THREAD_ID}
              withMediaViewer={threadId === MAIN_THREAD_ID}
              withStory={!isChatWithSelf}
              withUpdatingStatus
              isSavedDialog={isSavedDialog}
              storyViewerOrigin={StoryViewerOrigin.MiddleHeaderAvatar}
              emojiStatusSize={EMOJI_STATUS_SIZE}
              noRtl
              onEmojiStatusClick={handleUserStatusClick}
            />
          ) : (
            <GroupChatInfo
              key={displayChatId}
              chatId={displayChatId}
              threadId={!isSavedDialog ? threadId : undefined}
              typingStatusByPeerId={typingStatusByPeerId}
              withMonoforumStatus={chat?.isMonoforum}
              status={connectionStatusText || savedMessagesStatus}
              withDots={Boolean(connectionStatusText)}
              withMediaViewer={threadId === MAIN_THREAD_ID}
              withFullInfo={threadId === MAIN_THREAD_ID}
              withUpdatingStatus
              withStory
              isSavedDialog={isSavedDialog}
              storyViewerOrigin={StoryViewerOrigin.MiddleHeaderAvatar}
              emojiStatusSize={EMOJI_STATUS_SIZE}
              onEmojiStatusClick={handleChannelStatusClick}
              forceRoundAvatar
              noRtl
            />
          )}
        </div>
      </>
    );
  }

  function renderBackButton(asClose = false, withUnreadCounter = false) {
    return (
      <div className="back-button">
        <Button
          round
          size="smaller"
          color="translucent"
          onClick={handleBackClick}
          onFileHoverOpen={navigateBack}
          testId="chat-back"
          ariaLabel={lang(asClose ? 'Close' : 'Back')}
        >
          <div className={buildClassName('animated-close-icon', !asClose && 'state-back')} />
        </Button>
        {withUnreadCounter && <UnreadCounter />}
      </div>
    );
  }

  return (
    <div
      className={buildClassName('MiddleHeader', isMiddleSearchActive && isMiddleSearchLoaded && 'search-active')}
      ref={componentRef}
      data-tauri-drag-region={IS_TAURI && IS_MAC_OS ? true : undefined}
    >
      <Transition
        name={shouldSkipHistoryAnimations ? 'none' : 'slideFade'}
        activeKey={currentTransitionKey}
        shouldCleanup
        cleanupExceptionKey={cleanupExceptionKey}
      >
        {renderInfo()}
      </Transition>
      <div className="header-tools">
        <HeaderActions
          chatId={chatId}
          threadId={threadId}
          messageListType={messageListType}
          isMobile={isMobile}
        />
      </div>
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, {
    chatId, threadId, messageListType, isMobile,
  }): Complete<StateProps> => {
    const {
      isLeftColumnShown, shouldSkipHistoryAnimations, messageLists,
    } = selectTabState(global);
    const chat = selectChat(global, chatId);
    const peer = selectPeer(global, chatId);

    const isSavedDialog = getIsSavedDialog(chatId, threadId, global.currentUserId);

    let messagesCount: number | undefined;
    if (messageListType === 'pinned') {
      const pinnedIds = selectPinnedIds(global, chatId, threadId);
      messagesCount = pinnedIds?.length;
    } else if (messageListType === 'scheduled') {
      const scheduledIds = selectScheduledIds(global, chatId, threadId);
      messagesCount = scheduledIds?.length;
    } else if (messageListType === 'thread' && threadId !== MAIN_THREAD_ID) {
      messagesCount = selectThreadMessagesCount(global, chatId, threadId);
    }

    const typingStatusByPeerId = selectThreadLocalStateParam(global, chatId, threadId, 'typingStatusByPeerId');

    const emojiStatus = peer?.emojiStatus;
    const emojiStatusSticker = emojiStatus && selectCustomEmoji(global, emojiStatus.documentId);
    const emojiStatusSlug = emojiStatus?.type === 'collectible' ? emojiStatus.slug : undefined;

    return {
      typingStatusByPeerId,
      isLeftColumnShown,
      isOpenedFromNewsFeed: selectIsChatOpenedFromNewsFeed(global, chatId),
      isRightColumnShown: selectIsRightColumnShown(global, isMobile),
      isSelectModeActive: selectIsInSelectMode(global),
      chat,
      messagesCount,
      isChatWithSelf: selectIsChatWithSelf(global, chatId),
      shouldSkipHistoryAnimations,
      currentTransitionKey: Math.max(0, messageLists.length - 1),
      connectionState: global.connectionState,
      isSyncing: global.isSyncing,
      isFetchingDifference: global.isFetchingDifference,
      emojiStatusSticker,
      emojiStatusSlug,
      isSavedDialog,
      isMiddleSearchActive: Boolean(selectCurrentMiddleSearch(global)),
    };
  },
)(MiddleHeader));
