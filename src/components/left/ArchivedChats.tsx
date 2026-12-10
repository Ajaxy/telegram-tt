import { memo, useEffect, useRef } from '../../lib/teact/teact';
import { getActions } from '../../global';

import type { GlobalState } from '../../global/types';
import type { FolderEditDispatch } from '../../hooks/reducers/useFoldersReducer';

import { ANIMATION_END_DELAY } from '../../config';
import buildClassName from '../../util/buildClassName';
import { getIsRetroSidebarCollapsed } from '../retro/retroSidebar';
import { ANIMATION_DURATION } from '../story/helpers/ribbonAnimation';

import useAppLayout from '../../hooks/useAppLayout';
import useDerivedState from '../../hooks/useDerivedState';
import useForumPanelRender from '../../hooks/useForumPanelRender';
import useHistoryBack from '../../hooks/useHistoryBack';
import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';
import useScrolledState from '../../hooks/useScrolledState';
import useShowTransitionDeprecated from '../../hooks/useShowTransitionDeprecated';
import useLeftHeaderButtonRtlForumTransition from './main/hooks/useLeftHeaderButtonRtlForumTransition';

import RetroRailTooltip from '../retro/RetroRailTooltip';
import StoryRibbon from '../story/StoryRibbon';
import StoryToggler from '../story/StoryToggler';
import Button from '../ui/Button';
import DropdownMenu from '../ui/DropdownMenu';
import MenuItem from '../ui/MenuItem';
import ChatList from './main/ChatList';
import ForumPanel from './main/forum/ForumPanel';

import './ArchivedChats.scss';

export type OwnProps = {
  isActive: boolean;
  isForumPanelOpen?: boolean;
  archiveSettings: GlobalState['archiveSettings'];
  isStoryRibbonShown?: boolean;
  onReset: () => void;
  onTopicSearch: NoneToVoidFunction;
  foldersDispatch: FolderEditDispatch;
};

const ArchivedChats = ({
  isActive,
  isForumPanelOpen,
  archiveSettings,
  isStoryRibbonShown,
  onReset,
  onTopicSearch,
  foldersDispatch,
}: OwnProps) => {
  const { updateArchiveSettings } = getActions();
  const containerRef = useRef<HTMLDivElement>();
  const lang = useLang();
  const { isAtBeginning, handleScroll, updateScrollState } = useScrolledState();
  const isScrolled = !isAtBeginning;

  useHistoryBack({
    isActive,
    onBack: onReset,
  });

  const handleDisplayArchiveInChats = useLastCallback(() => {
    updateArchiveSettings({ isHidden: false });
  });

  const {
    shouldDisableDropdownMenuTransitionRef,
    handleDropdownMenuTransitionEnd,
  } = useLeftHeaderButtonRtlForumTransition(isForumPanelOpen);

  const {
    shouldRender: shouldRenderTitle,
    transitionClassNames: titleClassNames,
  } = useShowTransitionDeprecated(!isForumPanelOpen, undefined, undefined, false);

  const {
    shouldRenderForumPanel, handleForumPanelAnimationEnd,
    handleForumPanelAnimationStart, isAnimationStarted,
  } = useForumPanelRender(isForumPanelOpen);
  const isForumPanelVisible = isForumPanelOpen && isAnimationStarted;

  const {
    shouldRender: shouldRenderStoryRibbon,
    transitionClassNames: storyRibbonClassNames,
    isClosing: isStoryRibbonClosing,
  } = useShowTransitionDeprecated(
    isStoryRibbonShown, undefined, undefined, '', false, ANIMATION_DURATION + ANIMATION_END_DELAY,
  );

  useEffect(() => {
    if (!isActive) return;

    const chatList = containerRef.current?.querySelector<HTMLElement>('.chat-list') ?? undefined;
    updateScrollState(chatList);
  }, [isActive, shouldRenderStoryRibbon, updateScrollState]);

  // With the Retro sidebar collapsed, the archive is an avatar rail too
  const { isDesktop } = useAppLayout();
  const isRetroRail = useDerivedState(getIsRetroSidebarCollapsed) && isDesktop;

  return (
    <div ref={containerRef} className={buildClassName('ArchivedChats', isRetroRail && 'retro-rail')}>
      <div
        className={buildClassName(
          'left-header',
          !shouldRenderStoryRibbon && isScrolled && 'left-header-shadow',
        )}
      >
        {lang.isRtl && <div className="DropdownMenuFiller" />}
        <Button
          round
          size="smaller"
          color="translucent"
          onClick={onReset}
          onFileHoverOpen={onReset}
          ariaLabel={lang('AriaBackToChatList')}
          className={buildClassName(
            lang.isRtl && 'rtl',
            isForumPanelVisible && lang.isRtl && 'right-aligned',
            shouldDisableDropdownMenuTransitionRef.current && lang.isRtl && 'disable-transition',
          )}
          onTransitionEnd={handleDropdownMenuTransitionEnd}
          iconName="arrow-left"
        />
        {shouldRenderTitle && <h3 className={titleClassNames}>{lang('ArchivedChats')}</h3>}
        <div className="story-toggler-wrapper">
          <StoryToggler canShow isArchived />
        </div>
        {archiveSettings.isHidden && (
          <DropdownMenu
            className="archived-chats-more-menu"
            positionX="right"
            onTransitionEnd={lang.isRtl ? handleDropdownMenuTransitionEnd : undefined}
          >
            <MenuItem icon="archive-from-main" onClick={handleDisplayArchiveInChats}>
              {lang('ContextArchiveToList')}
            </MenuItem>
          </DropdownMenu>
        )}
      </div>
      <div
        className={buildClassName(
          'chat-list-wrapper',
          shouldRenderStoryRibbon && 'with-story-ribbon',
          storyRibbonClassNames,
        )}
      >
        {shouldRenderStoryRibbon && (
          <StoryRibbon
            isArchived
            className={buildClassName(isScrolled && 'left-header-shadow')}
            isClosing={isStoryRibbonClosing}
          />
        )}
        <ChatList
          folderType="archived"
          isActive={isActive}
          isForumPanelOpen={isForumPanelVisible}
          isMainList
          foldersDispatch={foldersDispatch}
          archiveSettings={archiveSettings}
          isStoryRibbonShown={isStoryRibbonShown}
          onScroll={handleScroll}
        />
      </div>
      {isRetroRail && <RetroRailTooltip containerRef={containerRef} />}
      {shouldRenderForumPanel && (
        <ForumPanel
          isOpen={isForumPanelOpen}
          onTopicSearch={onTopicSearch}
          onOpenAnimationStart={handleForumPanelAnimationStart}
          onCloseAnimationEnd={handleForumPanelAnimationEnd}
        />
      )}
    </div>
  );
};

export default memo(ArchivedChats);
