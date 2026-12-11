import { memo } from '@teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiChat, ApiTypingStatus, ApiUpdateConnectionStateType } from '../../../api/types';
import type { ThreadId } from '../../../types';
import { MAIN_THREAD_ID } from '../../../api/types';

import { getIsSavedDialog } from '../../../global/helpers';
import { selectChat } from '../../../global/selectors';
import {
  selectThreadLocalStateParam,
  selectThreadMessagesCount,
  selectThreadReadState,
} from '../../../global/selectors/threads';
import { isUserId } from '../../../util/entities/ids';

import useConnectionStatus from '../../../hooks/useConnectionStatus';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import GroupChatInfo from '../../common/GroupChatInfo';
import PrivateChatInfo from '../../common/PrivateChatInfo';
import RetroButton from '../../retro/RetroButton';
import RetroIcon from '../../retro/RetroIcon';

import styles from './QuickPreviewModalHeader.module.scss';

type OwnProps = {
  chatId: string;
  threadId?: ThreadId;
  onClose: VoidFunction;
};

type StateProps = {
  chat?: ApiChat;
  connectionState?: ApiUpdateConnectionStateType;
  isSyncing?: boolean;
  isFetchingDifference?: boolean;
  typingStatusByPeerId?: Record<string, ApiTypingStatus>;
  isSavedDialog?: boolean;
  messagesCount?: number;
  unreadCount?: number;
  hasUnreadMark?: boolean;
};

const EMOJI_STATUS_SIZE = 18;

const QuickPreviewModalHeader = ({
  chatId,
  threadId,
  chat,
  connectionState,
  isSyncing,
  isFetchingDifference,
  typingStatusByPeerId,
  isSavedDialog,
  messagesCount,
  unreadCount,
  hasUnreadMark,
  onClose,
}: OwnProps & StateProps) => {
  const lang = useLang();
  const { markChatMessagesRead, markTopicRead } = getActions();
  const {
    connectionStatusText,
  } = useConnectionStatus(lang, connectionState, isSyncing || isFetchingDifference, true);

  const handleMarkAsRead = useLastCallback(() => {
    if (chat?.isForum && threadId !== undefined && threadId !== MAIN_THREAD_ID) {
      markTopicRead({ chatId, topicId: Number(threadId) });
      return;
    }

    markChatMessagesRead({ id: chatId });
  });

  const savedMessagesStatus = isSavedDialog
    ? (messagesCount !== undefined
      ? lang('Messages', { count: messagesCount }, { pluralValue: messagesCount }) : lang('SavedMessages'))
    : undefined;
  const realChatId = isSavedDialog && threadId ? String(threadId) : chatId;
  const displayChatId = chat?.isMonoforum ? chat.linkedMonoforumId! : realChatId;

  return (
    <div className={styles.root}>
      <div className={styles.titleBar}>
        <span className={styles.appIcon}>
          <RetroIcon name="send" size={9} />
        </span>
        <div className={styles.title}>{lang('QuickPreview')}</div>
        <RetroButton variant="window" icon="x" title={lang('Close')} onClick={onClose} />
      </div>
      <div className={styles.chatHeader}>
        <div className={styles.chatInfoOverride}>
          {isUserId(displayChatId) ? (
            <PrivateChatInfo
              key={displayChatId}
              userId={displayChatId}
              typingStatusByPeerId={typingStatusByPeerId}
              status={connectionStatusText || savedMessagesStatus}
              withDots={Boolean(connectionStatusText)}
              withFullInfo={false}
              withMediaViewer={false}
              withStory={false}
              withUpdatingStatus
              isSavedDialog={isSavedDialog}
              emojiStatusSize={EMOJI_STATUS_SIZE}
              noRtl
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
              withMediaViewer={false}
              withFullInfo={false}
              withUpdatingStatus
              withStory={false}
              isSavedDialog={isSavedDialog}
              emojiStatusSize={EMOJI_STATUS_SIZE}
              noRtl
            />
          )}
        </div>
        {Boolean(unreadCount) && <span className={styles.unreadBadge}>{unreadCount}</span>}
        {Boolean(unreadCount || hasUnreadMark) && (
          <RetroButton size="small" icon="check-check" onClick={handleMarkAsRead}>
            {lang('ChatListContextMarkAsRead')}
          </RetroButton>
        )}
      </div>
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { chatId, threadId }): Complete<StateProps> => {
    const chat = selectChat(global, chatId);
    const typingStatusByPeerId = selectThreadLocalStateParam(
      global,
      chatId,
      threadId || MAIN_THREAD_ID,
      'typingStatusByPeerId',
    );
    const isSavedDialog = getIsSavedDialog(chatId, threadId || MAIN_THREAD_ID, global.currentUserId);
    const messagesCount = isSavedDialog && threadId
      ? selectThreadMessagesCount(global, chatId, threadId)
      : undefined;
    const readState = selectThreadReadState(global, chatId, threadId || MAIN_THREAD_ID);
    const unreadCount = readState?.unreadCount;

    return {
      chat,
      connectionState: global.connectionState,
      isSyncing: global.isSyncing,
      isFetchingDifference: global.isFetchingDifference,
      typingStatusByPeerId,
      isSavedDialog,
      messagesCount,
      unreadCount,
      hasUnreadMark: readState?.hasUnreadMark,
    };
  },
)(QuickPreviewModalHeader));
