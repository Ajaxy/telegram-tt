import { memo, useCallback } from '@teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiChat, ApiUser } from '../../../api/types';
import { MAIN_THREAD_ID } from '../../../api/types';
import { StoryViewerOrigin, type ThreadReadState } from '../../../types';

import { UNMUTE_TIMESTAMP } from '../../../config';
import { getIsChatMuted } from '../../../global/helpers/notifications';
import {
  selectChat,
  selectIsChatPinned,
  selectNotifyDefaults,
  selectNotifyException,
  selectTopicsInfo,
  selectUser,
} from '../../../global/selectors';
import { selectThreadReadState } from '../../../global/selectors/threads';
import { isUserId } from '../../../util/entities/ids';
import { extractCurrentThemeParams } from '../../../util/themeStyle';

import useChatContextActions from '../../../hooks/useChatContextActions';
import useFlag from '../../../hooks/useFlag';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useSelectWithEnter from '../../../hooks/useSelectWithEnter';
import useTopicsReadStates from '../main/hooks/useTopicsReadStates';

import GroupChatInfo from '../../common/GroupChatInfo';
import PrivateChatInfo from '../../common/PrivateChatInfo';
import Button from '../../ui/Button';
import ListItem from '../../ui/ListItem';
import ChatFolderModal from '../ChatFolderModal.async';
import MuteChatModal from '../MuteChatModal.async';

type OwnProps = {
  chatId: string;
  withUsername?: boolean;
  withOpenAppButton?: boolean;
  onClick: (id: string) => void;
};

type StateProps = {
  chat?: ApiChat;
  user?: ApiUser;
  listedTopicIds?: number[];
  readState?: ThreadReadState;
  isPinned?: boolean;
  isMuted?: boolean;
  canChangeFolder?: boolean;
};

const LeftSearchResultChat = ({
  chatId,
  withUsername,
  chat,
  user,
  listedTopicIds,
  readState,
  isPinned,
  isMuted,
  canChangeFolder,
  withOpenAppButton,
  onClick,
}: OwnProps & StateProps) => {
  const { requestMainWebView, updateChatMutedState, openQuickPreview } = getActions();
  const lang = useLang();

  const [isMuteModalOpen, openMuteModal, closeMuteModal] = useFlag();
  const [isChatFolderModalOpen, openChatFolderModal, closeChatFolderModal] = useFlag();
  const [shouldRenderChatFolderModal, markRenderChatFolderModal, unmarkRenderChatFolderModal] = useFlag();
  const [shouldRenderMuteModal, markRenderMuteModal, unmarkRenderMuteModal] = useFlag();

  const handleChatFolderChange = useCallback(() => {
    markRenderChatFolderModal();
    openChatFolderModal();
  }, [markRenderChatFolderModal, openChatFolderModal]);

  const handleMute = useCallback(() => {
    markRenderMuteModal();
    openMuteModal();
  }, [markRenderMuteModal, openMuteModal]);

  const handleUnmute = useLastCallback(() => {
    updateChatMutedState({ chatId, mutedUntil: UNMUTE_TIMESTAMP });
  });

  const topicsReadStates = useTopicsReadStates(chatId, listedTopicIds);

  const contextActions = useChatContextActions({
    chat,
    user,
    isPinned,
    isMuted,
    canChangeFolder,
    chatReadState: readState,
    topicsReadStates,
    handleMute,
    handleUnmute,
    handleChatFolderChange,
  }, true);

  const handleClick = useLastCallback((e: React.MouseEvent) => {
    if (e.altKey && chat && !chat.isForum) {
      e.preventDefault();
      openQuickPreview({ id: chatId });
      return;
    }
    onClick(chatId);
  });

  const handleOpenApp = useLastCallback((e: React.MouseEvent<HTMLButtonElement, MouseEvent>) => {
    e.stopPropagation();

    const theme = extractCurrentThemeParams();
    requestMainWebView({
      botId: chatId,
      peerId: chatId,
      theme,
    });
  });

  const handleFileHoverOpen = useLastCallback(() => {
    onClick(chatId);
  });

  const buttonRef = useSelectWithEnter(() => {
    onClick(chatId);
  });

  return (
    <ListItem
      className="chat-item-clickable search-result"
      testId={`search-chat-${chatId}`}
      contextActions={contextActions}
      buttonRef={buttonRef}
      withPortalForMenu
      onClick={handleClick}
      onFileHoverOpen={handleFileHoverOpen}
    >
      {isUserId(chatId) ? (
        <PrivateChatInfo
          userId={chatId}
          withUsername={withUsername}
          withStory
          avatarSize="medium"
          storyViewerOrigin={StoryViewerOrigin.SearchResult}
        />
      ) : (
        <GroupChatInfo
          chatId={chatId}
          withUsername={withUsername}
          avatarSize="medium"
          withStory
          storyViewerOrigin={StoryViewerOrigin.SearchResult}
        />
      )}
      {withOpenAppButton && user?.hasMainMiniApp && (
        <Button
          className="search-result-miniapp-button"
          pill
          fluid
          size="tiny"
          isNestedControl
          onClick={handleOpenApp}
        >
          {lang('BotChatMiniAppOpen')}
        </Button>
      )}
      {shouldRenderMuteModal && (
        <MuteChatModal
          isOpen={isMuteModalOpen}
          onClose={closeMuteModal}
          onCloseAnimationEnd={unmarkRenderMuteModal}
          chatId={chatId}
        />
      )}
      {shouldRenderChatFolderModal && (
        <ChatFolderModal
          isOpen={isChatFolderModalOpen}
          onClose={closeChatFolderModal}
          onCloseAnimationEnd={unmarkRenderChatFolderModal}
          chatId={chatId}
        />
      )}
    </ListItem>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { chatId }): Complete<StateProps> => {
    const chat = selectChat(global, chatId);
    const user = selectUser(global, chatId);
    const isPinned = selectIsChatPinned(global, chatId);
    const isMuted = chat && getIsChatMuted(chat, selectNotifyDefaults(global), selectNotifyException(global, chat.id));

    const listedTopicIds = selectTopicsInfo(global, chatId)?.listedTopicIds;

    return {
      chat,
      user,
      isPinned,
      isMuted,
      canChangeFolder: Boolean(global.chatFolders.orderedIds?.length),
      listedTopicIds,
      readState: selectThreadReadState(global, chatId, MAIN_THREAD_ID),
    };
  },
)(LeftSearchResultChat));
