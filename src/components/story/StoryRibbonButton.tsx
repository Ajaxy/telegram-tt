import { memo, useEffect, useRef } from '../../lib/teact/teact';
import { getActions } from '../../global';

import type { ApiPeer } from '../../api/types';
import type { StoryUpload } from '../../types';
import { StoryViewerOrigin } from '../../types';

import { getPeerTitle } from '../../global/helpers/peers';
import { selectCanPostOwnStories } from '../../global/selectors';
import buildClassName from '../../util/buildClassName';
import { formatMediaDuration } from '../../util/dates/duration';
import { isUserId } from '../../util/entities/ids';
import { getServerTime } from '../../util/serverTime';
import { openStoryMediaPicker } from '../../util/storyPosting';
import { preventMessageInputBlurWithBubbling } from '../middle/helpers/preventMessageInputBlur';

import useSelector from '../../hooks/data/useSelector';
import useContextMenuHandlers from '../../hooks/useContextMenuHandlers';
import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';
import useShowTransition from '../../hooks/useShowTransition';
import useStoryFileDrop from './hooks/useStoryFileDrop';
import useStoryPreloader from './hooks/useStoryPreloader';

import Avatar from '../common/Avatar';
import Icon from '../common/icons/Icon';
import Menu from '../ui/Menu';
import MenuItem from '../ui/MenuItem';

import styles from './StoryRibbon.module.scss';

interface OwnProps {
  peer: ApiPeer;
  isArchived?: boolean;
  stealthModeActiveUntil?: number;
  upload?: StoryUpload;
}

const STEALTH_MODE_NOTIFICATION_DURATION = 1000;

function StoryRibbonButton({
  peer, isArchived, stealthModeActiveUntil, upload,
}: OwnProps) {
  const {
    openChat,
    openChatWithInfo,
    openStoryViewer,
    toggleStoriesHidden,
    openStealthModal,
    showNotification,
    retryStoryUpload,
    removeStoryUpload,
    openStoryDrafts,
    checkCanPostStory,
  } = getActions();

  const lang = useLang();
  const ref = useRef<HTMLDivElement>();

  const isSelf = 'isSelf' in peer && peer.isSelf;
  const isChannel = !isUserId(peer.id);
  const isUploadFailed = upload?.state === 'failed';
  const canPostStories = useSelector(selectCanPostOwnStories);
  const canAddStory = isSelf && canPostStories;

  useEffect(() => {
    if (canAddStory) checkCanPostStory({ peerId: peer.id });
  }, [canAddStory, peer.id]);

  const { ref: addStoryRef, shouldRender: shouldRenderAddStory } = useShowTransition({
    isOpen: canAddStory && !upload,
    noMountTransition: true,
    className: false,
    withShouldRender: true,
  });

  useStoryPreloader(peer.id);
  const {
    isDragOver, handleDragOver, handleDragLeave, handleDrop,
  } = useStoryFileDrop(peer.id);

  const {
    isContextMenuOpen, contextMenuAnchor,
    handleBeforeContextMenu, handleContextMenu,
    handleContextMenuClose, handleContextMenuHide,
  } = useContextMenuHandlers(ref);

  const getTriggerElement = useLastCallback(() => ref.current);
  const getRootElement = useLastCallback(() => document.body);
  const getMenuElement = useLastCallback(() => ref.current!.querySelector('.story-peer-context-menu .bubble'));
  const getLayout = useLastCallback(() => ({ withPortal: true, isDense: true }));

  const handleClick = useLastCallback(() => {
    if (isContextMenuOpen) return;

    if (!peer.hasStories) {
      if (canAddStory && !upload) openStoryMediaPicker(peer.id);
      return;
    }

    openStoryViewer({ peerId: peer.id, origin: StoryViewerOrigin.StoryRibbon });
  });

  const handleMouseDown = useLastCallback((e: React.MouseEvent<HTMLElement>) => {
    preventMessageInputBlurWithBubbling(e);
    handleBeforeContextMenu(e);
  });

  const handleSavedStories = useLastCallback(() => {
    openChatWithInfo({ id: peer.id, shouldReplaceHistory: true, isOwnProfile: true, profileTab: 'stories' });
  });

  const handleArchivedStories = useLastCallback(() => {
    openChatWithInfo({ id: peer.id, shouldReplaceHistory: true, isOwnProfile: true, profileTab: 'storiesArchive' });
  });

  const handleOpenChat = useLastCallback(() => {
    openChat({ id: peer.id, shouldReplaceHistory: true });
  });

  const handleOpenProfile = useLastCallback(() => {
    openChatWithInfo({ id: peer.id, shouldReplaceHistory: true });
  });

  const handleArchivePeer = useLastCallback(() => {
    toggleStoriesHidden({ peerId: peer.id, isHidden: !isArchived });
  });

  const handleAddStory = useLastCallback(() => {
    openStoryMediaPicker(peer.id);
  });

  const handleAddStoryClick = useLastCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    openStoryMediaPicker(peer.id);
  });

  const handleAddStoryKeyDown = useLastCallback((e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;

    e.preventDefault();
    e.stopPropagation();
    openStoryMediaPicker(peer.id);
  });

  const handleOpenContextMenu = useLastCallback((e: React.MouseEvent) => {
    handleContextMenu(e);
    // The answer is ready by the time a file is chosen from the menu
    if (canAddStory) checkCanPostStory({ peerId: peer.id });
  });

  const handleOpenDrafts = useLastCallback(() => {
    openStoryDrafts();
  });

  const handleRetryUpload = useLastCallback(() => {
    retryStoryUpload({ id: upload!.id });
  });

  const handleRemoveUpload = useLastCallback(() => {
    removeStoryUpload({ id: upload!.id });
  });

  const handleOpenStealth = useLastCallback(() => {
    const diff = stealthModeActiveUntil ? stealthModeActiveUntil - getServerTime() : 0;
    if (diff > 0) {
      showNotification({
        title: { key: 'StealthModeOnTitle' },
        message: {
          key: 'StealthModeOnHint',
          variables: { time: formatMediaDuration(diff) },
          options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
        },
        duration: STEALTH_MODE_NOTIFICATION_DURATION,
      });
      openStoryViewer({ peerId: peer.id, origin: StoryViewerOrigin.StoryRibbon });
      return;
    }

    openStealthModal({ targetPeerId: peer.id });
  });

  return (
    <div
      ref={ref}
      role="button"
      data-peer-id={peer.id}
      tabIndex={0}
      className={styles.peer}
      onMouseDown={handleMouseDown}
      onClick={handleClick}
      onContextMenu={handleOpenContextMenu}
      data-dropzone={isDragOver || undefined}
      onDragOver={canAddStory ? handleDragOver : undefined}
      onDragLeave={canAddStory ? handleDragLeave : undefined}
      onDrop={canAddStory ? handleDrop : undefined}
    >
      <div className={styles.avatarContainer}>
        <Avatar
          peer={peer}
          className={!peer.hasStories && !upload ? styles.avatarWithoutStory : undefined}
          withStory
          storyUploadProgress={upload?.progress}
          isStoryUploadFailed={isUploadFailed}
          storyViewerOrigin={StoryViewerOrigin.StoryRibbon}
          storyViewerMode="full"
        />
        {shouldRenderAddStory && (
          <div
            ref={addStoryRef}
            role="button"
            tabIndex={0}
            aria-label={lang('StoryAdd')}
            className={buildClassName(styles.addStory, isDragOver && styles.addStoryDragOver)}
            onClick={handleAddStoryClick}
            onKeyDown={handleAddStoryKeyDown}
          >
            <Icon name="add" />
          </div>
        )}
      </div>
      <div className={buildClassName(styles.name, peer.hasUnreadStories && styles.name_hasUnreadStory)}>
        {isSelf ? lang('StoryRibbonMyStory') : getPeerTitle(lang, peer)}
      </div>
      {contextMenuAnchor !== undefined && (
        <Menu
          isOpen={isContextMenuOpen}
          anchor={contextMenuAnchor}
          getTriggerElement={getTriggerElement}
          getRootElement={getRootElement}
          getMenuElement={getMenuElement}
          getLayout={getLayout}
          className={buildClassName('story-peer-context-menu', styles.contextMenu)}
          autoClose
          withPortal
          onClose={handleContextMenuClose}
          onCloseAnimationEnd={handleContextMenuHide}
        >
          {isUploadFailed && (
            <MenuItem onClick={handleRetryUpload} icon="reload">
              {lang('StoryUploadRetry')}
            </MenuItem>
          )}
          {isSelf ? (
            <>
              {canPostStories && (
                <>
                  <MenuItem onClick={handleAddStory} icon="add-story">
                    {lang('StoryPost')}
                  </MenuItem>
                  <MenuItem onClick={handleOpenDrafts} icon="story-drafts">
                    {lang('StoryDrafts')}
                  </MenuItem>
                </>
              )}
              <MenuItem onClick={handleSavedStories} icon="story-saved">
                {lang('StoryMenuSavedStories')}
              </MenuItem>
              <MenuItem onClick={handleArchivedStories} icon="archive">
                {lang('StoryMenuArchivedStories')}
              </MenuItem>
            </>
          ) : (
            <>
              {!isChannel && (
                <MenuItem onClick={handleOpenChat} icon="message">
                  {lang('StoryMenuSendMessage')}
                </MenuItem>
              )}
              {isChannel ? (
                <MenuItem onClick={handleOpenProfile} icon="channel">
                  {lang('StoryMenuViewChannel')}
                </MenuItem>
              ) : (
                <MenuItem onClick={handleOpenProfile} icon="user">
                  {lang('StoryMenuViewProfile')}
                </MenuItem>
              )}
              {!isChannel && (
                <MenuItem onClick={handleOpenStealth} icon="eye-crossed-outline">
                  {lang('StoryMenuOpenStealth')}
                </MenuItem>
              )}
              <MenuItem
                onClick={handleArchivePeer}
                icon={isArchived ? 'unarchive' : 'archive'}
              >
                {lang(isArchived ? 'StoryMenuUnarchivePeer' : 'StoryMenuArchivePeer')}
              </MenuItem>
            </>
          )}
          {upload && (
            <MenuItem onClick={handleRemoveUpload} icon="delete" destructive>
              {lang('BoxRemove')}
            </MenuItem>
          )}
        </Menu>
      )}
    </div>
  );
}

export default memo(StoryRibbonButton);
