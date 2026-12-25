import { memo, useEffect, useMemo, useRef, useState } from '../../../lib/teact/teact';
import { getActions, getGlobal, withGlobal } from '../../../global';

import type { ApiInterestCategory } from '../../../api/types';
import type { AnimationLevel } from '../../../types';
import type { TabWithProperties } from '../../ui/TabList';

import { NEWS_FEED_DEBOUNCE_MS } from '../../../config';
import { requestMeasure, requestMutation } from '../../../lib/fasterdom/fasterdom';
import {
  selectNewsFeedPage,
  selectSavingNewsInterestIds,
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
import NewsModeIcon from './NewsModeIcon';
import NewsRefreshButton from './NewsRefreshButton';
import NewsSaveInterestsButton from './NewsSaveInterestsButton';

import styles from './NewsFeed.module.scss';

export type OwnProps = {
  isOpen: boolean;
  isActive: boolean;
  isPhone?: boolean;
  paneClassName?: string;
  onClose: NoneToVoidFunction;
};

type StateProps = {
  searchQuery: string;
  isSearchLoading?: boolean;
  interestCategories?: ApiInterestCategory[];
  selectedInterestIds?: number[];
  hasInterestsError?: boolean;
  isSavingInterests?: boolean;
  isAddedOpen?: boolean;
  isSavedTabKnown: boolean;
  isForYouRefreshing?: boolean;
  isAddedRefreshing?: boolean;
  animationLevel: AnimationLevel;
  shouldSkipHistoryAnimations?: boolean;
  isExpanded?: boolean;
};

const PAGES = ['forYou', 'added'] as const;
// Only posts on screen before or after the switch get view transition names, see `NewsFeedPost.module.scss`
const IN_VIEW_ATTRIBUTE = 'data-in-view';
const COMPACT_POST_MIN_HEIGHT = 90;
const PINCH_STEP = 40;
const PINCH_RESET_DELAY = 300;
const SAFARI_PINCH_SCALE_STEP = 0.2;

type SafariGestureEvent = Event & { scale: number };

const NewsFeed = ({
  isOpen,
  isActive,
  isPhone,
  paneClassName,
  searchQuery,
  isSearchLoading,
  interestCategories,
  selectedInterestIds = MEMO_EMPTY_ARRAY,
  hasInterestsError,
  isSavingInterests,
  isAddedOpen,
  isSavedTabKnown,
  isForYouRefreshing,
  isAddedRefreshing,
  animationLevel,
  shouldSkipHistoryAnimations,
  isExpanded,
  onClose,
}: OwnProps & StateProps) => {
  const {
    loadNewsFeed, refreshNewsFeed, setNewsFeedSearchQuery, loadNewsInterestCategories, saveNewsInterests, loadStickers,
    setSharedSettingOption, loadNewsFeedSettings, setNewsFeedSelectedTab, setNewsFeedExpanded,
    toggleNewsChannelHidden, openNewsFeedSettings, markNewsFeedAllRead, dismissNewsFeedPost,
  } = getActions();
  const lang = useLang();

  const bodyRef = useRef<HTMLDivElement>();
  const pagesRef = useRef<HTMLDivElement>();
  const searchResultsRef = useRef<HTMLDivElement>();
  const searchInputRef = useRef<HTMLInputElement>();
  // The feeds wait for the saved tab, so that the other one is not loaded in vain
  const [activeTab, setActiveTab] = useState(isAddedOpen ? 1 : 0);
  const [isTabResolved, setIsTabResolved] = useState(isSavedTabKnown);
  const [reselectCounts, setReselectCounts] = useState([0, 0]);
  const [interestDraft, setInterestDraft] = useState<number[] | undefined>();

  const isSearchShown = Boolean(searchQuery.trim());
  const interestIds = interestDraft ?? selectedInterestIds;
  const isInterestDraftChanged = interestDraft !== undefined && (
    interestDraft.length !== selectedInterestIds.length
    || interestDraft.some((id) => !selectedInterestIds.includes(id))
  );

  // Saved interests, also from elsewhere, replace the draft, while a reload of the same ones keeps it
  const selectedInterestsKey = [...selectedInterestIds].sort().join();
  useEffect(() => {
    setInterestDraft(undefined);
  }, [selectedInterestsKey]);

  useEffect(() => {
    loadNewsFeedSettings({ shouldApplyView: true });
    loadNewsInterestCategories();

    if (!selectStickerSet(getGlobal(), NEWS_EMPTY_STICKER_SET_INFO)?.stickers) {
      loadStickers({ stickerSetInfo: NEWS_EMPTY_STICKER_SET_INFO });
    }
  }, []);

  useEffect(() => {
    if (isTabResolved || !isSavedTabKnown) return;

    setActiveTab(isAddedOpen ? 1 : 0);
    setIsTabResolved(true);
  }, [isAddedOpen, isSavedTabKnown, isTabResolved]);

  // Only a choice of the user is saved, not loading or searching
  const switchTab = useLastCallback((index: number) => {
    setActiveTab(index);
    // A choice made before the settings load is kept over the saved tab
    setIsTabResolved(true);
    setNewsFeedSelectedTab({ isAdded: PAGES[index] === 'added' });
  });

  const handleCloseSearch = useLastCallback(() => {
    setNewsFeedSearchQuery({ query: '' });
    searchInputRef.current?.blur();
  });

  useHistoryBack({
    isActive: isOpen && isSearchShown,
    onBack: handleCloseSearch,
  });

  // Captured after the island's listener and kept with the query under a chat or the media viewer, as its history
  // record is, so Esc and Back close it first and the layers opened above it keep their order
  useEffect(() => (
    isOpen && isSearchShown ? captureEscKeyListener(handleCloseSearch) : undefined
  ), [isOpen, isSearchShown, handleCloseSearch]);

  useEffect(() => {
    if (!IS_TOUCH_ENV) return undefined;

    // Tabs follow the reading direction, so in RTL the next one comes from the left
    const nextDirection = lang.isRtl ? SwipeDirection.Right : SwipeDirection.Left;
    const backDirection = lang.isRtl ? SwipeDirection.Left : SwipeDirection.Right;

    return captureEvents(bodyRef.current!, {
      selectorToPreventScroll: `.${styles.list}`,
      onSwipe: (e, direction) => {
        if (isSearchShown) {
          if (direction !== backDirection) return false;

          handleCloseSearch();
          return true;
        }

        if (direction === nextDirection && activeTab < PAGES.length - 1) {
          switchTab(activeTab + 1);
          return true;
        }

        if (direction === backDirection && activeTab > 0) {
          switchTab(activeTab - 1);
          return true;
        }

        return false;
      },
    });
  }, [activeTab, isSearchShown, lang.isRtl]);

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

  const handleSearchScroll = useLastCallback(() => {
    searchInputRef.current?.blur();
  });

  const handleToggleInterest = useLastCallback((id: number) => {
    setInterestDraft((draft) => {
      const ids = draft ?? selectedInterestIds;
      return ids.includes(id) ? ids.filter((currentId) => currentId !== id) : [...ids, id];
    });
  });

  const handleRetryInterests = useLastCallback(() => {
    loadNewsInterestCategories();
  });

  // On a tablet a click in the middle column closes the left one, which this click opens
  const handleOpenSettings = useLastCallback((e: React.SyntheticEvent) => {
    e.stopPropagation();
    openNewsFeedSettings();
  });

  const handleRefresh = useLastCallback(() => {
    if (isSearchShown) {
      if (!isSearchLoading) loadNewsFeed({ page: 'search', isRefresh: true });
      return;
    }

    if (!isTabResolved) return;
    refreshNewsFeed({ page: PAGES[activeTab], isReload: true });
  });

  const canMarkAllRead = PAGES[activeTab] === 'added' && !isSearchShown;

  const handleMarkAllRead = useLastCallback(() => {
    markNewsFeedAllRead();
  });

  const { transitionState, startViewTransition } = useViewTransition(bodyRef);
  const isTransitionActive = transitionState !== 'idle' && transitionState !== 'skipped';
  const isSwitchingModeRef = useRef(false);

  const handleToggleExpanded = useLastCallback(() => {
    // Another switch would change the layout under the running transition
    if (isSwitchingModeRef.current || isTransitionActive) return;
    isSwitchingModeRef.current = true;

    const body = bodyRef.current!;
    const list = isSearchShown ? searchResultsRef.current! : pagesRef.current!;
    requestMeasure(() => {
      const postsInView = getPostsInView(list);
      const postsAhead = isExpanded ? getCompactPostsInView(list, postsInView) : [];
      requestMutation(() => {
        isSwitchingModeRef.current = false;
        markPostsInView(body, postsInView);
        const posts = [...postsInView, ...postsAhead];
        let oldParts = {};
        startViewTransition(isExpanded ? VTT_NEWS_COLLAPSE : VTT_NEWS_EXPAND, () => {
          // Parts are named once the old state is captured, while it is still on screen, and posts ahead join only
          // the new state, so they appear whether or not their offscreen layout was rendered
          oldParts = measureMediaParts(postsInView);
          postsAhead.forEach((post) => post.setAttribute(IN_VIEW_ATTRIBUTE, 'ahead'));
          setSharedSettingOption({ isNewsFeedExpanded: !isExpanded }, { forceOnHeavyAnimation: true });
          setNewsFeedExpanded({ isExpanded: !isExpanded });
        }, undefined, (transition) => composeDisplayModeTransition(
          transition, body, oldParts, measureMediaParts(posts),
        ));
      });
    });
  });

  const handlePinch = useLastCallback((shouldExpand: boolean) => {
    if (shouldExpand !== Boolean(isExpanded)) handleToggleExpanded();
  });

  // A trackpad pinch arrives as a wheel event with `ctrlKey` while the Ctrl key is up; with the key held, the browser
  // zooms the page as usual
  useEffect(() => {
    const body = bodyRef.current;
    if (!isOpen || !body) return undefined;

    let isControlDown = false;
    let pinchDelta = 0;
    let resetTimeout: number | undefined;
    let isGestureHandled = false;

    const handleKey = (e: KeyboardEvent) => {
      isControlDown = e.ctrlKey;
    };
    const handleBlur = () => {
      isControlDown = false;
    };
    const handleWheel = (e: WheelEvent) => {
      if (!e.ctrlKey || isControlDown) return;

      e.preventDefault();
      window.clearTimeout(resetTimeout);
      resetTimeout = window.setTimeout(() => {
        pinchDelta = 0;
      }, PINCH_RESET_DELAY);

      pinchDelta += e.deltaY;
      if (Math.abs(pinchDelta) < PINCH_STEP) return;

      handlePinch(pinchDelta < 0);
      pinchDelta = 0;
    };
    const handleGestureStart = (e: Event) => {
      e.preventDefault();
      isGestureHandled = false;
    };
    const handleGestureChange = (e: Event) => {
      e.preventDefault();
      const { scale } = e as SafariGestureEvent;
      if (isGestureHandled || Math.abs(scale - 1) < SAFARI_PINCH_SCALE_STEP) return;

      isGestureHandled = true;
      handlePinch(scale > 1);
    };

    window.addEventListener('keydown', handleKey, true);
    window.addEventListener('keyup', handleKey, true);
    window.addEventListener('blur', handleBlur);
    body.addEventListener('wheel', handleWheel, { passive: false });
    body.addEventListener('gesturestart', handleGestureStart);
    body.addEventListener('gesturechange', handleGestureChange);

    return () => {
      window.clearTimeout(resetTimeout);
      window.removeEventListener('keydown', handleKey, true);
      window.removeEventListener('keyup', handleKey, true);
      window.removeEventListener('blur', handleBlur);
      body.removeEventListener('wheel', handleWheel);
      body.removeEventListener('gesturestart', handleGestureStart);
      body.removeEventListener('gesturechange', handleGestureChange);
    };
  }, [isOpen, handlePinch]);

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
          markPostsInView(bodyRef.current!, postsInView);
          posts.forEach((post) => post.setAttribute(IN_VIEW_ATTRIBUTE, 'hidden'));
          startViewTransition(VTT_NEWS_HIDE_POST, hide, undefined, (transition) => (
            composeDisplayModeTransition(transition, bodyRef.current!, {}, {})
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

  const handleNotInterested = useLastCallback((chatId: string, messageId: number, groupMessageIds?: number[]) => {
    dismissNewsFeedPost({ chatId, messageId, groupMessageIds });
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

  const MenuTrigger = useMemo(() => ({ onTrigger, isOpen: isMenuOpen }: {
    onTrigger: NoneToVoidFunction;
    isOpen?: boolean;
  }) => (
    <Button
      round
      size="smaller"
      color="translucent"
      noFastClick
      className={isMenuOpen ? 'active' : undefined}
      iconName="more"
      ariaLabel={lang('AccDescrMoreOptions')}
      onClick={onTrigger}
    />
  ), [lang]);

  const handleSaveInterests = useLastCallback(() => {
    if (!isInterestDraftChanged) return;

    saveNewsInterests({ categoryIds: interestDraft });
  });

  function renderPage(isPageActive: boolean, currentKey: number) {
    const page = PAGES[currentKey];
    const isForYou = page === 'forYou';

    return (
      <NewsFeedList
        page={page}
        isActive={isActive && isPageActive && !isSearchShown && isTabResolved}
        isSelected={isOpen && isPageActive}
        reselectCount={reselectCounts[currentKey]}
        interestCategories={isForYou ? interestCategories : undefined}
        interestIds={isForYou ? interestIds : undefined}
        hasInterestsError={isForYou ? hasInterestsError : undefined}
        withSaveButtonGap={isForYou && isInterestDraftChanged}
        onToggleInterest={isForYou ? handleToggleInterest : undefined}
        onRetryInterests={isForYou ? handleRetryInterests : undefined}
        onNotInterested={isForYou ? handleNotInterested : undefined}
        onHideChannel={handleHideChannel}
        onHidePosts={isForYou ? hidePosts : undefined}
      />
    );
  }

  // The fast click acts on mousedown, which Enter and Space do not give, so the feed's buttons act on click
  function renderSettingsButton() {
    return (
      <Button
        round
        size="smaller"
        color="translucent"
        noFastClick
        ripple={!isPhone}
        iconName="settings"
        ariaLabel={lang('NewsSettings')}
        onClick={handleOpenSettings}
      />
    );
  }

  function renderTabs() {
    return (
      <div className={styles.tabs} inert={isSearchShown}>
        <TabList
          className={styles.tabList}
          tabs={tabs}
          activeTab={activeTab}
          withKeyboardNavigation
          onSwitchTab={handleSwitchTab}
        />
      </div>
    );
  }

  function renderSearch() {
    return (
      // The field sets its own direction, and the refresh button over it follows
      <div className={styles.search} dir={lang.isRtl ? 'rtl' : undefined}>
        <SearchInput
          ref={searchInputRef}
          className={styles.searchInput}
          value={searchQuery}
          isLoading={isSearchLoading}
          placeholder={lang('NewsSearchPlaceholder')}
          onChange={handleSearchChange}
          onReset={handleCloseSearch}
        />
        <NewsRefreshButton
          isRefreshing={isSearchShown ? isSearchLoading : activeTab === 0 ? isForYouRefreshing : isAddedRefreshing}
          onClick={handleRefresh}
        />
      </div>
    );
  }

  function renderMarkAllReadButton() {
    return (
      <div
        className={buildClassName(styles.markAllRead, canMarkAllRead && styles.markAllReadShown)}
        inert={!canMarkAllRead}
      >
        <Button
          round
          size="smaller"
          color="translucent"
          noFastClick
          ripple={!isPhone}
          iconName="readchats"
          ariaLabel={lang('NewsMarkAllRead')}
          onClick={handleMarkAllRead}
        />
      </div>
    );
  }

  function renderTools() {
    return (
      <div
        className={buildClassName(
          styles.tools, canMarkAllRead && styles.toolsWithMarkAllRead, isSearchShown && styles.toolsYielding,
        )}
      >
        {renderMarkAllReadButton()}
        {renderSettingsButton()}
        {renderModeButton()}
      </div>
    );
  }

  // A narrow header shows the tools as a menu
  function renderToolsMenu() {
    return (
      <DropdownMenu className={styles.toolsMenu} positionX="right" trigger={MenuTrigger}>
        {canMarkAllRead && (
          <MenuItem icon="readchats" onClick={handleMarkAllRead}>{lang('NewsMarkAllRead')}</MenuItem>
        )}
        <MenuItem icon="settings" onClick={handleOpenSettings}>{lang('NewsSettings')}</MenuItem>
        <MenuItem icon={isExpanded ? 'collapse' : 'expand'} onClick={handleToggleExpanded}>
          {lang(isExpanded ? 'NewsDisplayCompact' : 'NewsDisplayExpanded')}
        </MenuItem>
      </DropdownMenu>
    );
  }

  function renderModeButton() {
    return (
      <Button
        round
        size="smaller"
        color="translucent"
        noFastClick
        ripple={!isPhone}
        className={styles.modeButton}
        ariaLabel={lang(isExpanded ? 'NewsDisplayCompact' : 'NewsDisplayExpanded')}
        onClick={handleToggleExpanded}
      >
        <NewsModeIcon isCollapse={Boolean(isExpanded)} />
      </Button>
    );
  }

  function renderCloseButton() {
    return (
      <Button
        round
        size="smaller"
        color="translucent"
        noFastClick
        ripple={!isPhone}
        className={styles.closeButton}
        iconName={isPhone ? 'arrow-left' : 'close'}
        ariaLabel={lang(isPhone ? 'Back' : 'Close')}
        onClick={isPhone && isSearchShown ? handleCloseSearch : onClose}
      />
    );
  }

  return (
    <div className={buildClassName(styles.root, isPhone && styles.rootPhone)}>
      <div className={buildClassName(styles.header, isPhone && styles.headerPhone, paneClassName)}>
        {isPhone ? (
          <>
            {renderCloseButton()}
            {renderSearch()}
            {renderTools()}
            {renderTabs()}
          </>
        ) : (
          <>
            <div className={styles.lead}>
              {renderTabs()}
            </div>
            {renderSearch()}
            <div className={styles.actions}>
              {renderTools()}
              {renderToolsMenu()}
              {renderCloseButton()}
            </div>
          </>
        )}
      </div>
      <div
        ref={bodyRef}
        className={buildClassName(styles.body, paneClassName)}
      >
        <div
          ref={pagesRef}
          className={buildClassName(styles.pages, isSearchShown && styles.pagesHidden)}
          inert={isSearchShown}
        >
          <Transition
            className={styles.transition}
            name={resolveTransitionName('slideOptimized', animationLevel, shouldSkipHistoryAnimations, lang.isRtl)}
            activeKey={activeTab}
            renderCount={PAGES.length}
          >
            {(isPageActive: boolean, isFrom: boolean, currentKey: number) => renderPage(isPageActive, currentKey)}
          </Transition>
        </div>
        {isSearchShown && (
          <div ref={searchResultsRef} className={styles.searchResults}>
            <NewsFeedList
              page="search"
              isActive={isActive}
              searchQuery={searchQuery}
              onScroll={handleSearchScroll}
            />
          </div>
        )}
        <NewsSaveInterestsButton
          isShown={isInterestDraftChanged && activeTab === 0 && !isSearchShown}
          count={interestIds.length}
          isLoading={isSavingInterests}
          onClick={handleSaveInterests}
        />
      </div>
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const interests = global.newsFeed;
    const { animationLevel, isNewsFeedExpanded } = selectSharedSettings(global);
    const { isNewsFeedAddedOpen } = global.settings.byKey;
    const { shouldSkipHistoryAnimations } = selectTabState(global);

    return {
      searchQuery: selectNewsFeedPage(global, 'search').query,
      isSearchLoading: selectNewsFeedPage(global, 'search').isLoading,
      interestCategories: interests?.interestCategories,
      selectedInterestIds: interests?.selectedInterestIds,
      hasInterestsError: interests?.hasCategoriesError,
      isSavingInterests: Boolean(selectSavingNewsInterestIds(global)),
      isAddedOpen: interests?.settings ? interests.settings.isAddedOpen : isNewsFeedAddedOpen,
      isSavedTabKnown: Boolean(interests?.settings || interests?.hasSettingsError || isNewsFeedAddedOpen !== undefined),
      isForYouRefreshing: selectNewsFeedPage(global, 'forYou').isRefreshing,
      isAddedRefreshing: selectNewsFeedPage(global, 'added').isRefreshing,
      animationLevel,
      shouldSkipHistoryAnimations,
      isExpanded: isNewsFeedExpanded,
    };
  },
)(NewsFeed));

function getPostsInView(pages: HTMLElement, extraBottom = 0) {
  const { top, bottom } = pages.getBoundingClientRect();
  return Array.from(pages.querySelectorAll('[data-news-key], [data-feed-ad-id]')).filter((post) => {
    const rect = post.getBoundingClientRect();
    return rect.height && rect.bottom > top && rect.top < bottom + extraBottom;
  });
}

function markPostsInView(scope: HTMLElement, postsInView: Element[]) {
  scope.querySelectorAll(`[${IN_VIEW_ATTRIBUTE}]`).forEach((post) => post.removeAttribute(IN_VIEW_ATTRIBUTE));
  postsInView.forEach((post) => post.setAttribute(IN_VIEW_ATTRIBUTE, ''));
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
