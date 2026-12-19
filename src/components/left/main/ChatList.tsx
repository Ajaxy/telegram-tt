import {
  memo, useLayoutEffect, useMemo, useRef, useState,
} from '@teact';
import { getActions } from '../../../global';

import type { GlobalState } from '../../../global/types';
import type { FolderEditDispatch } from '../../../hooks/reducers/useFoldersReducer';
import { LeftColumnContent } from '../../../types';

import {
  ALL_FOLDER_ID,
  ARCHIVE_MINIMIZED_HEIGHT,
  ARCHIVED_FOLDER_ID,
  CHAT_HEIGHT_PX,
  CHAT_LIST_SLICE,
  SAVED_FOLDER_ID,
} from '../../../config';
import { selectCurrentMessageList } from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import { getOrderKey, getPinnedChatsCount } from '../../../util/folderManager';
import resetScroll from '../../../util/resetScroll';
import { ARCHIVE_ANIMATION_ID } from './hooks';

import useSelector from '../../../hooks/data/useSelector';
import usePeerStoriesPolling from '../../../hooks/polling/usePeerStoriesPolling';
import useTopOverscroll from '../../../hooks/scroll/useTopOverscroll';
import {
  useFolderManagerForOrderedIds, useFolderManagerForUnreadOrderedIds,
} from '../../../hooks/useFolderManager';
import useInfiniteScroll from '../../../hooks/useInfiniteScroll';
import { useIntersectionObserver } from '../../../hooks/useIntersectionObserver';
import useKeyboardShortcuts from '../../../hooks/useKeyboardShortcuts';
import useLastCallback from '../../../hooks/useLastCallback';
import usePreviousDeprecated from '../../../hooks/usePreviousDeprecated';
import useChatListViewReports from './hooks/useChatListViewReports';
import useOrderDiff from './hooks/useOrderDiff';

import InfiniteScroll from '../../ui/InfiniteScroll';
import Loading from '../../ui/Loading';
import Archive from './Archive';
import Chat from './Chat';
import EmptyFolder from './EmptyFolder';
import ChatListPanes from './panes/ChatListPanes';

type OwnProps = {
  className?: string;
  folderType: 'all' | 'archived' | 'saved' | 'folder';
  folderId?: number;
  isUnreadOnly?: boolean;
  isActive: boolean;
  canDisplayArchive?: boolean;
  archiveSettings?: GlobalState['archiveSettings'];
  isForumPanelOpen?: boolean;
  isMainList?: boolean;
  withTags?: boolean;
  isFoldersSidebarShown?: boolean;
  isStoryRibbonShown?: boolean;
  foldersDispatch?: FolderEditDispatch;
  noAbsolutePositioning?: boolean;
  noVirtualization?: boolean;
  noScrollRestore?: boolean;
  noFastList?: boolean;
  scrollContainerClosest?: string;
  onScroll?: (e: React.UIEvent<HTMLDivElement>) => void;
};

const INTERSECTION_THROTTLE = 200;

const ChatList = ({
  className,
  folderType,
  folderId,
  isUnreadOnly,
  isActive,
  isForumPanelOpen,
  canDisplayArchive,
  archiveSettings,
  isMainList,
  withTags,
  isFoldersSidebarShown,
  isStoryRibbonShown,
  foldersDispatch,
  noAbsolutePositioning,
  noVirtualization,
  noScrollRestore,
  noFastList,
  scrollContainerClosest,
  onScroll,
}: OwnProps) => {
  const {
    openChat,
    openNextChat,
    closeForumPanel,
    closeCommunityPanel,
    toggleStoryRibbon,
    openLeftColumnContent,
  } = getActions();
  const containerRef = useRef<HTMLDivElement>();
  const [panesHeight, setPanesHeight] = useState(0);

  const isArchived = folderType === 'archived';
  const isAllFolder = folderType === 'all';
  const isSaved = folderType === 'saved';
  const resolvedFolderId = (
    isAllFolder ? ALL_FOLDER_ID : isArchived ? ARCHIVED_FOLDER_ID : isSaved ? SAVED_FOLDER_ID : folderId!
  );

  const shouldDisplayArchive = isAllFolder && canDisplayArchive && archiveSettings;

  const folderOrderedIds = useFolderManagerForOrderedIds(resolvedFolderId);
  const unreadOrderedIds = useFolderManagerForUnreadOrderedIds(resolvedFolderId, !isUnreadOnly);
  const currentChatId = useSelector(isUnreadOnly ? selectCurrentChatId : selectNoChatId);
  // The open chat stays listed after it is read, so its row does not vanish and next chat shortcuts can move on
  const unreadWithCurrentIds = useMemo(() => {
    if (!currentChatId || !folderOrderedIds || !unreadOrderedIds) return unreadOrderedIds;

    return keepChatInUnreadIds(folderOrderedIds, unreadOrderedIds, currentChatId);
  }, [folderOrderedIds, unreadOrderedIds, currentChatId]);
  const orderedIds = isUnreadOnly ? unreadWithCurrentIds : folderOrderedIds;
  usePeerStoriesPolling(orderedIds);

  const chatsHeight = (orderedIds?.length || 0) * CHAT_HEIGHT_PX;
  const archiveHeight = shouldDisplayArchive
    ? archiveSettings?.isMinimized ? ARCHIVE_MINIMIZED_HEIGHT : CHAT_HEIGHT_PX : 0;

  useChatListViewReports({
    containerRef,
    orderedIds,
    rowsOffset: panesHeight + archiveHeight,
    // Row positions are computed from absolute offsets
    isDisabled: !isActive || isSaved || noAbsolutePositioning,
  });

  const {
    orderDiffById, shiftDiff, getAnimationType, onReorderAnimationEnd: onReorderAnimationEnd,
  } = useOrderDiff(orderedIds, panesHeight);

  const chatListSlice = noVirtualization
    ? Math.max(CHAT_LIST_SLICE, orderedIds?.length || 0)
    : CHAT_LIST_SLICE;
  // Rows of the switched list do not match the scrolled ones, so it starts from the top
  const prevIsUnreadOnly = usePreviousDeprecated(isUnreadOnly);
  const isUnreadOnlySwitched = Boolean(prevIsUnreadOnly) !== Boolean(isUnreadOnly);
  const [viewportIds, getMore] = useInfiniteScroll(
    undefined, orderedIds, undefined, chatListSlice, isUnreadOnlySwitched ? orderedIds?.[0] : undefined,
  );

  useLayoutEffect(() => {
    if (isUnreadOnlySwitched) resetScroll(containerRef.current!, 0);
  }, [isUnreadOnly, isUnreadOnlySwitched]);

  useKeyboardShortcuts(useMemo(() => (isActive && orderedIds?.length ? {
    previousChat: () => openNextChat({ targetIndexDelta: -1, orderedIds }),
    nextChat: () => openNextChat({ targetIndexDelta: 1, orderedIds }),
  } : undefined), [isActive, orderedIds]));

  useKeyboardShortcuts(useMemo(() => (isActive && !isSaved && orderedIds ? {
    openChatByNumber: (e: KeyboardEvent) => {
      const [, digit] = e.code.match(/Digit(\d)/) || [];
      const isArchiveInList = shouldDisplayArchive && archiveSettings && !archiveSettings.isMinimized;

      const shift = isArchiveInList ? -1 : 0;
      const position = Number(digit) + shift - 1;

      if (isArchiveInList && position === -1) {
        if (!isMainList) return false;

        openLeftColumnContent({ contentKey: LeftColumnContent.Archived });
        return true;
      }

      if (position > orderedIds.length - 1) return false;

      openChat({ id: orderedIds[position], shouldReplaceHistory: true });
      return true;
    },
  } : undefined), [archiveSettings, isActive, isMainList, isSaved, orderedIds, shouldDisplayArchive]));

  const { observe } = useIntersectionObserver({
    rootRef: containerRef,
    throttleMs: INTERSECTION_THROTTLE,
  });

  const handleArchivedClick = useLastCallback(() => {
    openLeftColumnContent({ contentKey: LeftColumnContent.Archived });
    closeForumPanel();
    closeCommunityPanel();
  });

  const handleShowStoryRibbon = useLastCallback(() => {
    toggleStoryRibbon({ isShown: true, isArchived });
  });

  const handleHideStoryRibbon = useLastCallback(() => {
    toggleStoryRibbon({ isShown: false, isArchived });
  });

  useTopOverscroll({
    containerRef,
    onOverscroll: handleShowStoryRibbon,
    onReset: handleHideStoryRibbon,
    isDisabled: isSaved,
    isOverscrolled: isStoryRibbonShown,
  });

  function renderChats() {
    const viewportOffset = orderedIds!.indexOf(viewportIds![0]);

    const pinnedCount = getPinnedChatsCount(resolvedFolderId) || 0;
    // The unread list skips read pinned chats, so its positions do not match the folder's
    const pinnedIds = isUnreadOnly ? new Set(folderOrderedIds?.slice(0, pinnedCount)) : undefined;

    return viewportIds!.map((id, i) => {
      const isPinned = pinnedIds ? pinnedIds.has(id) : viewportOffset + i < pinnedCount;
      const offsetTop = noAbsolutePositioning
        ? undefined
        : panesHeight + archiveHeight + (viewportOffset + i) * CHAT_HEIGHT_PX;

      return (
        <Chat
          key={id}
          teactOrderKey={isPinned ? i : getOrderKey(id, isSaved)}
          chatId={id}
          isPinned={isPinned}
          folderId={folderId}
          isSavedDialog={isSaved}
          animationType={getAnimationType(id)}
          orderDiff={orderDiffById[id]}
          shiftDiff={shiftDiff}
          onReorderAnimationEnd={onReorderAnimationEnd}
          offsetTop={offsetTop}
          observeIntersection={observe}
          withTags={withTags}
          isFoldersSidebarShown={isFoldersSidebarShown}
        />
      );
    });
  }

  const totalHeight = chatsHeight + archiveHeight + panesHeight;

  return (
    <InfiniteScroll
      className={buildClassName('chat-list custom-scroll', isForumPanelOpen && 'forum-panel-open', className)}
      ref={containerRef}
      items={viewportIds}
      itemSelector=".ListItem:not(.chat-item-archive)"
      preloadBackwards={CHAT_LIST_SLICE}
      withAbsolutePositioning={!noAbsolutePositioning}
      maxHeight={!noAbsolutePositioning ? totalHeight : undefined}
      scrollContainerClosest={scrollContainerClosest}
      noScrollRestore={noScrollRestore}
      noFastList={noFastList}
      onLoadMore={getMore}
      onScroll={onScroll}
    >
      {!isSaved && (
        <ChatListPanes
          key="panes"
          noBanners={!isAllFolder}
          unreadOnlyFolderId={isUnreadOnly ? resolvedFolderId : undefined}
          onHeightChange={setPanesHeight}
        />
      )}
      {shouldDisplayArchive && (
        <Archive
          key="archive"
          archiveSettings={archiveSettings}
          onClick={handleArchivedClick}
          animationType={getAnimationType(ARCHIVE_ANIMATION_ID)}
          offsetTop={panesHeight}
        />
      )}
      {viewportIds?.length ? (
        renderChats()
      ) : viewportIds && !viewportIds.length && !isSaved ? (
        (
          <EmptyFolder
            folderId={folderId}
            folderType={folderType}
            isUnreadOnly={isUnreadOnly}
            foldersDispatch={foldersDispatch!}
          />
        )
      ) : (
        <Loading key="loading" />
      )}
    </InfiniteScroll>
  );
};

function selectCurrentChatId(global: GlobalState) {
  return selectCurrentMessageList(global)?.chatId;
}

function selectNoChatId() {
  return undefined;
}

function keepChatInUnreadIds(folderIds: string[], unreadIds: string[], chatId: string) {
  if (unreadIds.includes(chatId) || !folderIds.includes(chatId)) return unreadIds;

  const keptIds = new Set(unreadIds).add(chatId);
  return folderIds.filter((id) => keptIds.has(id));
}

export default memo(ChatList);
