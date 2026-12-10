import { memo, useEffect, useRef } from '@teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiChatFolder, ApiChatlistExportedInvite } from '../../../api/types';
import type { GlobalState } from '../../../global/types';
import type { FolderEditDispatch } from '../../../hooks/reducers/useFoldersReducer';

import { ALL_FOLDER_ID } from '../../../config';
import { selectTabState } from '../../../global/selectors';
import { selectCurrentLimit } from '../../../global/selectors/limits';

import useFolderTabs from '../../../hooks/useFolderTabs';
import { useIntersectionObserver } from '../../../hooks/useIntersectionObserver';
import useLastCallback from '../../../hooks/useLastCallback';
import useScrolledState from '../../../hooks/useScrolledState';

import RetroChatListPanel from '../../retro/RetroChatListPanel';
import ChatList from './ChatList';

type OwnProps = {
  foldersDispatch: FolderEditDispatch;
  isForumPanelOpen?: boolean;
  isFoldersSidebarShown?: boolean;
};

type StateProps = {
  chatFoldersById: Record<number, ApiChatFolder>;
  folderInvitesById: Record<number, ApiChatlistExportedInvite[]>;
  orderedFolderIds?: number[];
  activeChatFolder: number;
  unreadOnlyFolderIds?: number[];
  maxFolders: number;
  maxChatLists: number;
  maxFolderInvites: number;
  archiveSettings: GlobalState['archiveSettings'];
  isStoryRibbonShown?: boolean;
};

// The Retro sidebar shows every chat in one flat list, so the folder selection stays on All Chats
const ChatFolders = ({
  foldersDispatch,
  chatFoldersById,
  orderedFolderIds,
  activeChatFolder,
  unreadOnlyFolderIds,
  isForumPanelOpen,
  maxFolders,
  maxChatLists,
  folderInvitesById,
  maxFolderInvites,
  archiveSettings,
  isStoryRibbonShown,
  isFoldersSidebarShown,
}: OwnProps & StateProps) => {
  const {
    loadChatFolders,
    setActiveChatFolder,
  } = getActions();

  const ref = useRef<HTMLDivElement>();

  const { handleScroll } = useScrolledState();

  useEffect(() => {
    loadChatFolders();
  }, []);

  const { observe: observeIntersectionForPlaying } = useIntersectionObserver({ rootRef: ref });

  const openFolder = useLastCallback((index: number) => {
    if (activeChatFolder === index) return;

    setActiveChatFolder({ activeChatFolder: index }, { forceOnHeavyAnimation: true });
  });

  const { displayedFolders } = useFolderTabs({
    sidebarMode: false,
    noEmoticons: true,
    orderedFolderIds,
    chatFoldersById,
    maxFolders,
    maxChatLists,
    folderInvitesById,
    maxFolderInvites,
    unreadOnlyFolderIds,
    observeIntersectionForPlaying,
    onOpenFolder: openFolder,
  });

  // Folder selection is shared with the rest of the app, so it is moved back from a folder picked earlier
  const allChatsFolderIndex = displayedFolders?.findIndex((folder) => folder.id === ALL_FOLDER_ID) ?? -1;
  useEffect(() => {
    if (allChatsFolderIndex >= 0 && activeChatFolder !== allChatsFolderIndex) {
      setActiveChatFolder({ activeChatFolder: allChatsFolderIndex });
    }
  }, [activeChatFolder, allChatsFolderIndex, setActiveChatFolder]);

  const isUnreadOnly = unreadOnlyFolderIds?.includes(ALL_FOLDER_ID);

  return (
    <div ref={ref} className="ChatFolders">
      <RetroChatListPanel isUnreadOnly={isUnreadOnly}>
        <ChatList
          folderType="all"
          isUnreadOnly={isUnreadOnly}
          isActive
          isForumPanelOpen={isForumPanelOpen}
          foldersDispatch={foldersDispatch}
          isMainList
          canDisplayArchive={false}
          archiveSettings={archiveSettings}
          isFoldersSidebarShown={isFoldersSidebarShown}
          isStoryRibbonShown={isStoryRibbonShown}
          withTags
          onScroll={handleScroll}
        />
      </RetroChatListPanel>
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const {
      chatFolders: {
        byId: chatFoldersById,
        orderedIds: orderedFolderIds,
        invites: folderInvitesById,
      },
      archiveSettings,
    } = global;
    const { activeChatFolder, unreadOnlyFolderIds } = selectTabState(global);
    const { storyViewer: { isRibbonShown: isStoryRibbonShown } } = selectTabState(global);

    return {
      chatFoldersById,
      folderInvitesById,
      orderedFolderIds,
      activeChatFolder,
      unreadOnlyFolderIds,
      maxFolders: selectCurrentLimit(global, 'dialogFilters'),
      maxFolderInvites: selectCurrentLimit(global, 'chatlistInvites'),
      maxChatLists: selectCurrentLimit(global, 'chatlistJoined'),
      archiveSettings,
      isStoryRibbonShown,
    };
  },
)(ChatFolders));
