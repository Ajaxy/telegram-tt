import { memo, useEffect, useMemo, useRef, useState } from '../../../lib/teact/teact';
import { getActions, getGlobal, withGlobal } from '../../../global';

import type { ApiInterestCategory } from '../../../api/types';
import type { NewsFeedPageType } from '../../../global/types';
import type { AnimationLevel } from '../../../types';
import type { TabWithProperties } from '../../ui/TabList';

import { NEWS_FEED_DEBOUNCE_MS } from '../../../config';
import { requestMeasure, requestMutation } from '../../../lib/fasterdom/fasterdom';
import {
  selectNewsFeedPage,
  selectStickerSet,
  selectTabState,
} from '../../../global/selectors';
import { selectSharedSettings } from '../../../global/selectors/sharedState';
import { VTT_NEWS_COLLAPSE, VTT_NEWS_EXPAND, VTT_NEWS_HIDE_POST } from '../../../util/animations/viewTransitionTypes';
import { IS_TOUCH_ENV } from '../../../util/browser/windowEnvironment';
import buildClassName from '../../../util/buildClassName';
import captureEscKeyListener from '../../../util/captureEscKeyListener';
import { captureEvents, SwipeDirection } from '../../../util/captureEvents';
import { MEMO_EMPTY_ARRAY } from '../../../util/memo';
import { resolveTransitionName } from '../../../util/resolveTransitionName';
import composeDisplayModeTransition, { measureMediaParts } from './helpers/composeDisplayModeTransition';

import { useViewTransition } from '../../../hooks/animations/useViewTransition';
import useDebouncedCallback from '../../../hooks/useDebouncedCallback';
import useFlag from '../../../hooks/useFlag';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Button from '../../ui/Button';
import DropdownMenu from '../../ui/DropdownMenu';
import MenuItem from '../../ui/MenuItem';
import SearchInput from '../../ui/SearchInput';
import TabList from '../../ui/TabList';
import Transition from '../../ui/Transition';
import { NEWS_EMPTY_STICKER_SET_INFO } from './NewsFeedEmpty';
import NewsFeedList from './NewsFeedList';
import NewsSaveInterestsButton from './NewsSaveInterestsButton';
import NewsSettings from './NewsSettings';

import styles from './NewsFeed.module.scss';

export type OwnProps = {
  isActive: boolean;
  onReset: NoneToVoidFunction;
};

type StateProps = {
  searchQuery: string;
  isSearchLoading?: boolean;
  interestCategories?: ApiInterestCategory[];
  selectedInterestIds?: number[];
  hasInterestsError?: boolean;
  isSavingInterests?: boolean;
  isAddedOpen?: boolean;
  isSettingsLoaded: boolean;
  animationLevel: AnimationLevel;
  shouldSkipHistoryAnimations?: boolean;
  isExpanded?: boolean;
};

const PAGES = ['forYou', 'added'] as const;
const FEED_SCREEN = 0;
const SETTINGS_SCREEN = 1;
// Only posts on screen before or after the switch get view transition names, see `NewsFeedPost.module.scss`
const IN_VIEW_ATTRIBUTE = 'data-in-view';
const COMPACT_POST_MIN_HEIGHT = 90;

const NewsFeed = ({
  isActive,
  searchQuery,
  isSearchLoading,
  interestCategories,
  selectedInterestIds = MEMO_EMPTY_ARRAY,
  hasInterestsError,
  isSavingInterests,
  isAddedOpen,
  isSettingsLoaded,
  animationLevel,
  shouldSkipHistoryAnimations,
  isExpanded,
  onReset,
}: OwnProps & StateProps) => {
  const {
    loadNewsFeed, refreshNewsFeed, setNewsFeedSearchQuery, loadNewsInterestCategories, saveNewsInterests, loadStickers,
    setSharedSettingOption, rateNewsFeedPost, loadNewsFeedSettings, setNewsFeedSelectedTab, setNewsFeedExpanded,
    toggleNewsChannelHidden,
  } = getActions();
  const lang = useLang();

  const bodyRef = useRef<HTMLDivElement>();
  const pagesRef = useRef<HTMLDivElement>();
  const searchInputRef = useRef<HTMLInputElement>();
  // The feeds wait for the saved tab, so that the other one is not loaded in vain
  const [activeTab, setActiveTab] = useState(isAddedOpen ? 1 : 0);
  const [isTabResolved, setIsTabResolved] = useState(isSettingsLoaded);
  const [isSettingsOpen, openSettings, closeSettings] = useFlag();
  const [reselectCounts, setReselectCounts] = useState([0, 0]);
  const [isSearchOpen, openSearch, closeSearch] = useFlag();
  const [interestDraft, setInterestDraft] = useState<number[] | undefined>();

  const isSearchShown = isSearchOpen && Boolean(searchQuery.trim());
  const interestIds = interestDraft ?? selectedInterestIds;
  const isInterestDraftChanged = interestDraft !== undefined && (
    interestDraft.length !== selectedInterestIds.length
    || interestDraft.some((id) => !selectedInterestIds.includes(id))
  );
  const isSaveButtonShown = isInterestDraftChanged || Boolean(isSavingInterests);

  // Saved interests, also from elsewhere, replace the draft, while a reload of the same ones keeps it
  const selectedInterestsKey = [...selectedInterestIds].sort().join();
  useEffect(() => {
    setInterestDraft(undefined);
  }, [selectedInterestsKey]);

  useEffect(() => {
    loadNewsFeedSettings();
    loadNewsInterestCategories();

    if (!selectStickerSet(getGlobal(), NEWS_EMPTY_STICKER_SET_INFO)?.stickers) {
      loadStickers({ stickerSetInfo: NEWS_EMPTY_STICKER_SET_INFO });
    }
  }, []);

  useEffect(() => {
    if (isTabResolved || !isSettingsLoaded) return;

    setActiveTab(isAddedOpen ? 1 : 0);
    setIsTabResolved(true);
  }, [isAddedOpen, isSettingsLoaded, isTabResolved]);

  // Only a choice of the user is saved, not loading or searching
  const switchTab = useLastCallback((index: number) => {
    setActiveTab(index);
    // A choice made before the settings load is kept over the saved tab
    setIsTabResolved(true);
    setNewsFeedSelectedTab({ isAdded: PAGES[index] === 'added' });
  });

  const handleCloseSearch = useLastCallback(() => {
    setNewsFeedSearchQuery({ query: '' });
    closeSearch();
  });

  useHistoryBack({
    isActive,
    onBack: onReset,
  });

  useHistoryBack({
    isActive: isActive && isSearchOpen,
    onBack: handleCloseSearch,
  });

  useEffect(() => (isSearchOpen ? captureEscKeyListener(handleCloseSearch) : undefined), [isSearchOpen]);

  useEffect(() => {
    if (!IS_TOUCH_ENV) return undefined;

    return captureEvents(bodyRef.current!, {
      selectorToPreventScroll: `.${styles.list}`,
      onSwipe: (e, direction) => {
        if (isSearchOpen) {
          if (direction !== SwipeDirection.Right) return false;

          handleCloseSearch();
          return true;
        }

        if (direction === SwipeDirection.Left && activeTab < PAGES.length - 1) {
          switchTab(activeTab + 1);
          return true;
        }

        if (direction === SwipeDirection.Right && activeTab > 0) {
          switchTab(activeTab - 1);
          return true;
        }

        return false;
      },
    });
  }, [activeTab, isSearchOpen]);

  const tabs = useMemo<TabWithProperties[]>(() => [
    { title: lang('NewsForYou') },
    { title: lang('NewsAdded') },
  ], [lang]);

  const handleSwitchTab = useLastCallback((index: number) => {
    if (index !== activeTab) {
      switchTab(index);
      return;
    }

    setReselectCounts((counts) => counts.map((count, i) => (i === index ? count + 1 : count)));
  });

  const loadSearchDebounced = useDebouncedCallback(() => {
    loadNewsFeed({ page: 'search', isRefresh: true });
  }, [loadNewsFeed], NEWS_FEED_DEBOUNCE_MS, true);

  const handleSearchChange = useLastCallback((query: string) => {
    setNewsFeedSearchQuery({ query });
    if (query.trim()) {
      loadSearchDebounced();
    }
  });

  const handleClearSearch = useLastCallback(() => {
    setNewsFeedSearchQuery({ query: '' });
  });

  const handleSearchScroll = useLastCallback(() => {
    searchInputRef.current?.blur();
  });

  const handleToggleInterest = useLastCallback((id: number) => {
    setInterestDraft(
      interestIds.includes(id) ? interestIds.filter((currentId) => currentId !== id) : [...interestIds, id],
    );
  });

  const handleRetryInterests = useLastCallback(() => {
    loadNewsInterestCategories();
  });

  const handleRefresh = useLastCallback(() => {
    if (!isTabResolved) return;
    refreshNewsFeed({ page: PAGES[activeTab], isReload: true });
  });

  const { transitionState, startViewTransition } = useViewTransition(pagesRef);
  const isTransitionActive = transitionState !== 'idle' && transitionState !== 'skipped';
  const isSwitchingModeRef = useRef(false);

  const handleToggleExpanded = useLastCallback(() => {
    // Another switch would change the layout under the running transition
    if (isSwitchingModeRef.current || isTransitionActive) return;
    isSwitchingModeRef.current = true;

    const pages = pagesRef.current!;
    requestMeasure(() => {
      const postsInView = getPostsInView(pages);
      const postsAhead = isExpanded ? getCompactPostsInView(pages, postsInView) : [];
      requestMutation(() => {
        isSwitchingModeRef.current = false;
        markPostsInView(pages, postsInView, postsAhead);
        const posts = [...postsInView, ...postsAhead];
        let oldParts = {};
        startViewTransition(isExpanded ? VTT_NEWS_COLLAPSE : VTT_NEWS_EXPAND, () => {
          // Parts are named once the old state is captured, while it is still on screen; posts ahead show the new one
          oldParts = measureMediaParts(postsInView);
          setSharedSettingOption({ isNewsFeedExpanded: !isExpanded }, { forceOnHeavyAnimation: true });
          setNewsFeedExpanded({ isExpanded: !isExpanded });
        }, undefined, (transition) => composeDisplayModeTransition(
          transition, pages, oldParts, measureMediaParts(posts),
        ));
      });
    });
  });

  const pendingHidesRef = useRef<{ selector: string; hide: NoneToVoidFunction }[]>([]);
  const isHidingRef = useRef(false);

  const runNextHide = useLastCallback(() => {
    const next = pendingHidesRef.current.shift();
    if (next) hidePosts(next.selector, next.hide);
  });

  // The posts matching the selector fade out while the posts after them close the gap
  const hidePosts = useLastCallback((selector: string, onHide: NoneToVoidFunction) => {
    // Mid-transition, `startViewTransition` runs the hide at once, which shifts the posts under the running one.
    // Hides also go one at a time, as a second transition started before the first renders would replace it
    if (isTransitionActive || isHidingRef.current) {
      pendingHidesRef.current.push({ selector, hide: onHide });
      return;
    }
    isHidingRef.current = true;

    const pages = pagesRef.current!;
    let isHidden = false;
    // The transition must not wait for the request
    const hide = () => {
      isHidden = true;
      onHide();
    };

    requestMeasure(() => {
      const list = pages.querySelector('.Transition_slide-active') || pages;
      const posts = Array.from(list.querySelectorAll<HTMLElement>(selector));
      // Posts that move up into the gap travel too
      const hiddenHeight = posts.reduce((height, post) => height + post.offsetHeight, 0);
      const postsInView = posts.length ? getPostsInView(pages, hiddenHeight) : [];
      requestMutation(() => {
        if (!postsInView.length) {
          hide();
        } else {
          markPostsInView(pages, postsInView);
          posts.forEach((post) => post.setAttribute(IN_VIEW_ATTRIBUTE, 'hidden'));
          startViewTransition(VTT_NEWS_HIDE_POST, hide, undefined, (transition) => (
            composeDisplayModeTransition(transition, pages, {}, {})
          ));
        }

        // Without a transition the hide has run already, otherwise its end releases the next one
        if (isHidden) {
          isHidingRef.current = false;
          runNextHide();
        }
      });
    });
  });

  const handleNotInterested = useLastCallback((
    page: NewsFeedPageType, chatId: string, messageId: number, groupMessageIds?: number[],
  ) => {
    // A group's post holds its last id, so each of the group's ids is tried
    const selector = (groupMessageIds || [messageId]).map((id) => (
      `[data-feed-chat-id="${chatId}"][data-feed-message-id="${id}"]`
    )).join(', ');

    hidePosts(selector, () => rateNewsFeedPost({
      chatId, messageId, isLike: false, groupMessageIds,
    }));
  });

  const handleHideChannel = useLastCallback((chatId: string) => {
    hidePosts(`[data-feed-chat-id="${chatId}"][data-feed-message-id]`, () => (
      toggleNewsChannelHidden({ chatId, isHidden: true })
    ));
  });

  useEffect(() => {
    if (isTransitionActive) return;

    isHidingRef.current = false;
    runNextHide();
  }, [isTransitionActive, runNextHide]);

  const handleSaveInterests = useLastCallback(() => {
    saveNewsInterests({ categoryIds: interestDraft! });
  });

  function renderPage(isScreenActive: boolean, isPageActive: boolean, currentKey: number) {
    const page = PAGES[currentKey];
    const isForYou = page === 'forYou';

    return (
      <NewsFeedList
        page={page}
        isActive={isActive && isScreenActive && isPageActive && !isSearchShown && isTabResolved}
        reselectCount={reselectCounts[currentKey]}
        interestCategories={isForYou ? interestCategories : undefined}
        interestIds={isForYou ? interestIds : undefined}
        hasInterestsError={isForYou ? hasInterestsError : undefined}
        withSaveButtonGap={isForYou && isSaveButtonShown}
        onToggleInterest={isForYou ? handleToggleInterest : undefined}
        onRetryInterests={isForYou ? handleRetryInterests : undefined}
        onNotInterested={handleNotInterested}
        onHideChannel={handleHideChannel}
      />
    );
  }

  function renderScreen(isScreenActive: boolean, isFrom: boolean, currentKey: number) {
    if (currentKey === SETTINGS_SCREEN) {
      return <NewsSettings isActive={isActive && isScreenActive} onClose={closeSettings} />;
    }

    // The feed keeps its last render under the settings, so only this flag is current there
    return renderFeed(isScreenActive);
  }

  function renderFeed(isScreenActive: boolean) {
    return (
      <div className={styles.root}>
        <div className="left-header">
          <Button
            round
            size="smaller"
            color="translucent"
            iconName="arrow-left"
            ariaLabel={lang('AriaBackToChatList')}
            onClick={isSearchOpen ? handleCloseSearch : onReset}
          />
          <Transition
            className={styles.headerTransition}
            name="slideFade"
            activeKey={isSearchOpen ? 1 : 0}
            shouldCleanup
          >
            {isSearchOpen ? (
              <div className={styles.headerContent}>
                <SearchInput
                  ref={searchInputRef}
                  className={styles.searchInput}
                  value={searchQuery}
                  isLoading={isSearchLoading}
                  autoFocusSearch
                  onChange={handleSearchChange}
                  onReset={handleClearSearch}
                />
              </div>
            ) : (
              <div className={styles.headerContent}>
                <h3>{lang('NewsTitle')}</h3>
                <Button
                  round
                  size="smaller"
                  color="translucent"
                  iconName={isExpanded ? 'collapse' : 'expand'}
                  ariaLabel={lang(isExpanded ? 'NewsDisplayCompact' : 'NewsDisplayExpanded')}
                  onClick={handleToggleExpanded}
                />
                <DropdownMenu positionX="right">
                  <MenuItem icon="search" onClick={openSearch}>{lang('Search')}</MenuItem>
                  <MenuItem icon="reload-arrows" onClick={handleRefresh}>{lang('NewsRefresh')}</MenuItem>
                  <MenuItem icon="settings" onClick={openSettings}>{lang('Settings')}</MenuItem>
                </DropdownMenu>
              </div>
            )}
          </Transition>
        </div>
        <div
          ref={bodyRef}
          className={buildClassName(styles.body, (isSearchOpen || activeTab > 0) && 'no-swipe-back')}
        >
          <div className={styles.tabs} inert={isSearchShown}>
            <TabList
              className={styles.tabList}
              tabs={tabs}
              activeTab={activeTab}
              stretched
              withFadeMask
              onSwitchTab={handleSwitchTab}
            />
          </div>
          <div ref={pagesRef} className={styles.pages} inert={isSearchShown}>
            <Transition
              className={styles.transition}
              name={resolveTransitionName('slideOptimized', animationLevel, shouldSkipHistoryAnimations, lang.isRtl)}
              activeKey={activeTab}
              renderCount={PAGES.length}
            >
              {(isPageActive: boolean, isFrom: boolean, currentKey: number) => (
                renderPage(isScreenActive, isPageActive, currentKey)
              )}
            </Transition>
          </div>
          {isSearchShown && (
            <div className={styles.searchResults}>
              <NewsFeedList
                page="search"
                isActive={isActive}
                searchQuery={searchQuery}
                onScroll={handleSearchScroll}
              />
            </div>
          )}
          <NewsSaveInterestsButton
            isShown={isSaveButtonShown && activeTab === 0 && !isSearchShown}
            count={interestIds.length}
            isLoading={isSavingInterests}
            onClick={handleSaveInterests}
          />
        </div>
      </div>
    );
  }

  return (
    <Transition
      className={styles.transition}
      name={resolveTransitionName('layers', animationLevel, shouldSkipHistoryAnimations)}
      activeKey={isSettingsOpen ? SETTINGS_SCREEN : FEED_SCREEN}
      renderCount={2}
      shouldCleanup
      cleanupExceptionKey={FEED_SCREEN}
    >
      {renderScreen}
    </Transition>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const interests = global.newsFeed;
    const { animationLevel, isNewsFeedExpanded } = selectSharedSettings(global);
    const { shouldSkipHistoryAnimations } = selectTabState(global);

    return {
      searchQuery: selectNewsFeedPage(global, 'search').query,
      isSearchLoading: selectNewsFeedPage(global, 'search').isLoading,
      interestCategories: interests?.interestCategories,
      selectedInterestIds: interests?.selectedInterestIds,
      hasInterestsError: interests?.hasCategoriesError,
      isSavingInterests: interests?.isSavingInterests,
      isAddedOpen: interests?.settings?.isAddedOpen,
      isSettingsLoaded: Boolean(interests?.settings || interests?.hasSettingsError),
      animationLevel,
      shouldSkipHistoryAnimations,
      isExpanded: isNewsFeedExpanded,
    };
  },
)(NewsFeed));

function getPostsInView(pages: HTMLElement, extraBottom = 0) {
  const { top, bottom } = pages.getBoundingClientRect();
  return Array.from(pages.querySelectorAll('[data-feed-message-id], [data-feed-ad-id]')).filter((post) => {
    const rect = post.getBoundingClientRect();
    return rect.height && rect.bottom > top && rect.top < bottom + extraBottom;
  });
}

function markPostsInView(pages: HTMLElement, postsInView: Element[], postsAhead: Element[] = []) {
  pages.querySelectorAll(`[${IN_VIEW_ATTRIBUTE}]`).forEach((post) => post.removeAttribute(IN_VIEW_ATTRIBUTE));
  postsInView.forEach((post) => post.setAttribute(IN_VIEW_ATTRIBUTE, ''));
  postsAhead.forEach((post) => post.setAttribute(IN_VIEW_ATTRIBUTE, 'ahead'));
}

// As `getCenterAnchor` in `NewsFeedList` keeps the center post centered, compact rows fill the viewport around it
function getCompactPostsInView(pages: HTMLElement, postsInView: Element[]) {
  if (!postsInView.length) return [];

  const { top, height } = pages.getBoundingClientRect();
  const posts = Array.from(postsInView[0].parentElement!.children);
  const centerY = top + height / 2;
  const centerIndex = Math.max(posts.findIndex((post) => post.getBoundingClientRect().bottom >= centerY), 0);
  const count = Math.ceil(height / COMPACT_POST_MIN_HEIGHT) + 1;
  const start = Math.max(centerIndex - Math.floor(count / 2), 0);
  return posts.slice(start, start + count).filter((post) => !postsInView.includes(post));
}
