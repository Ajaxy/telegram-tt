import { beginHeavyAnimation, onFullyIdle } from '../../../lib/teact/heavyAnimation';
import {
  memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions, getGlobal, withGlobal } from '../../../global';

import type { ApiFeedPosition, ApiInterestCategory } from '../../../api/types';
import type {
  GlobalState, NewsFeedDismissal, NewsFeedPage, NewsFeedPageItem, NewsFeedPageType,
} from '../../../global/types';
import { LoadMoreDirection } from '../../../types';

import { NEWS_FEED_DEBOUNCE_MS } from '../../../config';
import {
  forceMeasure, requestForcedReflow, requestMeasure, requestMutation,
} from '../../../lib/fasterdom/fasterdom';
import { isFeedPositionGreater } from '../../../global/helpers';
import {
  buildFeedPositionFromMessage, getIsNewsFeedPageExpired, placeNewsFeedAds,
} from '../../../global/helpers/feed';
import {
  selectAreAdsEnabled, selectCanAnimateInterface, selectIsNewsFeedItemShown, selectNewsFeedMessage, selectNewsFeedPage,
  selectTabState,
} from '../../../global/selectors';
import { selectSharedSettings } from '../../../global/selectors/sharedState';
import { IS_TOUCH_ENV } from '../../../util/browser/windowEnvironment';
import buildClassName from '../../../util/buildClassName';
import { buildSearchResultKey, parseSearchResultKey, type SearchResultKey } from '../../../util/keys/searchResultKey';
import { MEMO_EMPTY_ARRAY } from '../../../util/memo';
import resetScroll from '../../../util/resetScroll';

import useSelector, { useShallowSelector } from '../../../hooks/data/useSelector';
import useEffectWithPrevDeps from '../../../hooks/useEffectWithPrevDeps';
import useFlag from '../../../hooks/useFlag';
import useInfiniteScroll from '../../../hooks/useInfiniteScroll';
import { useIntersectionObserver } from '../../../hooks/useIntersectionObserver';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import usePreviousDeprecated from '../../../hooks/usePreviousDeprecated';
import useResizeObserver from '../../../hooks/useResizeObserver';
import useScrolledState from '../../../hooks/useScrolledState';
import useShowTransition from '../../../hooks/useShowTransition';
import useSyncEffect from '../../../hooks/useSyncEffect';
import useThrottledCallback from '../../../hooks/useThrottledCallback';
import useBackgroundMode, { isBackgroundModeActive } from '../../../hooks/window/useBackgroundMode';
import useNewsFeedDismissals from './hooks/useNewsFeedDismissals';
import useNewsFeedPeek, {
  getIsAdPeekKey, type NewsFeedPeekKey, PEEK_AD_KEY_PREFIX,
} from './hooks/useNewsFeedPeek';
import usePullToRefresh from './hooks/usePullToRefresh';

import Icon from '../../common/icons/Icon';
import NothingFound from '../../common/NothingFound';
import Button from '../../ui/Button';
import InfiniteScroll from '../../ui/InfiniteScroll';
import Portal from '../../ui/Portal';
import NewsDismissedPost from './NewsDismissedPost';
import NewsFeedAd from './NewsFeedAd';
import NewsFeedEmpty from './NewsFeedEmpty';
import NewsFeedPost from './NewsFeedPost';
import NewsFeedPostSkeleton from './NewsFeedPostSkeleton';
import NewsInterests from './NewsInterests';
import NewsTranslationPrompt from './NewsTranslationPrompt';

import styles from './NewsFeed.module.scss';
import postStyles from './NewsFeedPost.module.scss';

type OwnProps = {
  page: NewsFeedPageType;
  isActive: boolean;
  // The page is the chosen tab of the open feed, also while a chat or media covers it
  isSelected?: boolean;
  searchQuery?: string;
  reselectCount?: number;
  interestCategories?: ApiInterestCategory[];
  interestIds?: number[];
  hasInterestsError?: boolean;
  withSaveButtonGap?: boolean;
  onToggleInterest?: (id: number) => void;
  onRetryInterests?: NoneToVoidFunction;
  onScroll?: NoneToVoidFunction;
  onNotInterested?: (chatId: string, messageId: number, groupMessageIds?: number[]) => void;
  onHideChannel?: (chatId: string) => void;
  onHidePosts?: (selector: string, onHide: NoneToVoidFunction) => void;
};

type StateProps = {
  pageState: NewsFeedPage;
  canAnimate: boolean;
  areAdsEnabled: boolean;
  isExpanded?: boolean;
  dismissals?: Record<SearchResultKey, NewsFeedDismissal>;
};

const INITIAL_SKELETONS_COUNT = 3;
const INITIAL_COMPACT_SKELETONS_COUNT = 12;
const SKELETONS_FADE_DURATION = 100;
const APPEAR_ITEMS_LIMIT = 12;
const APPEAR_ANIMATION_DURATION = 800;
const INTERSECTION_THROTTLE = 500;
const SEEN_THROTTLE = 200;
const VIEWPORT_SLICE = 20;
// Three loads in a row that show no post stop the automatic loading
const IDLE_LOADS_MAX = 3;
// Matches the sensitive area of `InfiniteScroll`, within which the end of the list asks for more
const LOAD_MORE_REACH = 800;

const NewsFeedList = ({
  page,
  isActive,
  isSelected,
  searchQuery,
  reselectCount,
  interestCategories,
  interestIds = MEMO_EMPTY_ARRAY,
  hasInterestsError,
  withSaveButtonGap,
  pageState,
  canAnimate,
  areAdsEnabled,
  isExpanded,
  dismissals,
  onToggleInterest,
  onRetryInterests,
  onScroll,
  onNotInterested,
  onHideChannel,
  onHidePosts,
}: OwnProps & StateProps) => {
  const {
    loadNewsFeed, refreshNewsFeed, markNewsFeedRead, markNewsFeedSeen, setNewsFeedForYouShown, openNewsFeedPost,
  } = getActions();
  const lang = useLang();
  const containerRef = useRef<HTMLDivElement>();
  const pullIndicatorRef = useRef<HTMLDivElement>();
  const {
    items: loadedItems, groupKeysByKey, isLoading, isLoaded, isRefreshing, isEndReached, hasError, isRefreshFailed,
    isOutdated, refreshCount, ads: loadedAds, readMaxPosition,
  } = pageState;

  const ads = areAdsEnabled ? loadedAds : undefined;

  const [isBackground, markBackground, unmarkBackground] = useFlag(isBackgroundModeActive());
  const isShown = isActive && !isBackground;
  // A feed left for too long is reset a tick after it is shown again, so its posts are not rendered until then
  const isExpired = isShown && getIsNewsFeedPageExpired(pageState);
  const allItems = isExpired ? MEMO_EMPTY_ARRAY : loadedItems;

  // The cleanup tells of a list that unmounts while shown, as it does when closed without animations
  useEffect(() => {
    if (page !== 'forYou') return undefined;

    setNewsFeedForYouShown({ isShown });
    return isShown ? () => setNewsFeedForYouShown({ isShown: false }) : undefined;
  }, [isShown, page]);
  const visibleItemsSelector = useCallback((global: GlobalState) => (
    allItems.filter((item) => selectIsNewsFeedItemShown(global, item))
  ), [allItems]);
  const items = useShallowSelector(visibleItemsSelector);
  const isSearch = page === 'search';
  const isEmpty = !items.length;
  const { isAtBeginning, handleScroll: handleScrolledState } = useScrolledState();

  const fadedKeys = useNewsFeedDismissals({
    containerRef, dismissals, isSelected: Boolean(isSelected), canAnimate, onHidePosts,
  });

  const seenItemsRef = useRef<{ refreshCount: number; items: Set<NewsFeedPageItem>; adIds: Set<string> }>();
  if (seenItemsRef.current?.refreshCount !== refreshCount) {
    const isMount = !seenItemsRef.current;
    seenItemsRef.current = {
      refreshCount,
      items: new Set(isMount ? items : undefined),
      adIds: new Set(isMount ? ads?.messages.map(({ randomId }) => randomId) : undefined),
    };
  }
  const { items: seenItems, adIds: seenAdIds } = seenItemsRef.current;
  const isMountedWithItems = Boolean(seenItems.size);

  const posts = useMemo(() => (
    items.filter((item): item is SearchResultKey => item !== 'interests')
  ), [items]);
  const adByPostIndex = useMemo(() => (
    ads && page !== 'search' ? placeNewsFeedAds(posts, ads) : undefined
  ), [ads, page, posts]);

  const [idleLoadCount, setIdleLoadCount] = useState(0);
  const isIdle = idleLoadCount >= IDLE_LOADS_MAX;
  const loadStartCountRef = useRef<number>();

  const requestNextPage = useLastCallback(() => {
    loadNewsFeed({ page });
  });

  // A load that shows nothing new leaves the rows as they were, so no scroll asks for the next one
  const requestNextPageIfEndInView = useLastCallback(() => {
    if (isEndReached || hasError || !isActive) return;

    requestMeasure(() => {
      const container = containerRef.current;
      // A list without layout has no end in view, and an empty one has only skeletons, which may be taller
      if (!container?.clientHeight) return;

      if (!posts.length || container.scrollHeight - container.scrollTop - container.clientHeight <= LOAD_MORE_REACH) {
        requestNextPage();
      }
    });
  });

  const handleLoadMore = useLastCallback(({ offsetId }: { offsetId?: string | number }) => {
    // The window also runs out at the top of the list, where nothing newer can be loaded
    if (offsetId !== items.at(-1) || !isLoaded || isEndReached || isIdle) return false;

    requestNextPage();
    return true;
  });

  const handleLoadFinished = useLastCallback(() => {
    const startCount = loadStartCountRef.current;
    if (startCount === undefined) return;

    loadStartCountRef.current = undefined;
    const hasGrown = posts.length > startCount;
    const nextIdleLoadCount = hasGrown ? 0 : idleLoadCount + 1;
    setIdleLoadCount(nextIdleLoadCount);
    if (!hasGrown && nextIdleLoadCount < IDLE_LOADS_MAX) requestNextPageIfEndInView();
  });

  useEffectWithPrevDeps(([prevIsLoading]) => {
    if (!prevIsLoading && isLoading) {
      loadStartCountRef.current = isRefreshing ? 0 : posts.length;
      if (isRefreshing) setIdleLoadCount(0);
    }
    if (!prevIsLoading || isLoading) return;

    // A new search query resets the page, which is not a load that brought nothing
    if (!isLoaded) {
      loadStartCountRef.current = undefined;
      return;
    }
    handleLoadFinished();
  }, [isLoading, isRefreshing, isLoaded, posts, handleLoadFinished]);

  // A tab chosen again starts counting anew, while a chat or media over it keeps the count
  const isReselectedRef = useRef(false);
  useEffect(() => {
    if (isSelected === false) isReselectedRef.current = true;
  }, [isSelected]);

  useEffectWithPrevDeps(([prevIsActive]) => {
    if (!isActive || prevIsActive === undefined || prevIsActive) return;

    const isReselected = isReselectedRef.current;
    isReselectedRef.current = false;
    if (isReselected) setIdleLoadCount(0);
    if (isLoaded && !isLoading && (isReselected || !isIdle)) requestNextPageIfEndInView();
  }, [isActive, isLoaded, isLoading, isIdle, requestNextPageIfEndInView]);

  const handleShowMore = useLastCallback(() => {
    setIdleLoadCount(0);
    requestNextPage();
  });

  const [isJumpingToTop, markJumpingToTop, unmarkJumpingToTop] = useFlag();
  const prevRefreshCount = usePreviousDeprecated(refreshCount);
  const isRefreshed = prevRefreshCount !== undefined && prevRefreshCount !== refreshCount;
  const [viewportItems = MEMO_EMPTY_ARRAY, getMore, viewportOffset = 0] = useInfiniteScroll(
    handleLoadMore,
    items,
    undefined,
    VIEWPORT_SLICE,
    isRefreshed || isJumpingToTop ? items[0] : undefined,
  );
  const isViewportAtEnd = viewportItems.at(-1) === items.at(-1);

  const prevViewportOffset = usePreviousDeprecated(viewportOffset);

  const canRevalidateRef = useRef(true);

  useEffect(() => {
    if (!isActive) {
      canRevalidateRef.current = true;
      return;
    }
    if (isLoading || isSearch) return;

    // An outdated Added reloads once shown again, so the posts are not replaced under the reader,
    // while For You waits for the reader to ask for new posts
    const canRevalidate = canRevalidateRef.current;
    canRevalidateRef.current = false;
    if (!isLoaded) {
      requestNextPage();
    } else if (isOutdated && canRevalidate && page === 'added') {
      loadNewsFeed({ page, isRefresh: true });
    }
  }, [isActive, isLoaded, isLoading, isOutdated, isSearch, page]);

  useEffect(() => {
    if (!isEmpty && canAnimate && !isMountedWithItems) {
      beginHeavyAnimation(APPEAR_ANIMATION_DURATION);
    }
  }, [canAnimate, isEmpty, isMountedWithItems, refreshCount]);

  const [firstVisibleKey, setFirstVisibleKey] = useState<SearchResultKey>();
  const modeAnchorRef = useRef<CenterAnchor>();

  const recordFirstVisibleKey = useLastCallback(() => {
    const container = containerRef.current;
    if (container) setFirstVisibleKey(getFirstVisibleKey(container));
  });
  const scheduleFirstVisibleKey = useThrottledCallback(recordFirstVisibleKey, [recordFirstVisibleKey], requestMeasure);

  useSyncEffect((prevDeps) => {
    const container = containerRef.current;
    // The mode is unset until the first switch, so only the first run is the mount
    if (!prevDeps.length || !container) return;

    forceMeasure(() => {
      modeAnchorRef.current = getCenterAnchor(container);
    });
  }, [isExpanded]);

  useLayoutEffect(() => {
    const anchor = modeAnchorRef.current;
    if (!anchor) return;
    modeAnchorRef.current = undefined;

    // `content-visibility: auto` skips expanded posts until the frame renders and sizes them by a guess, so the anchor
    // and the visible posts above it are laid out for the measure; skipping returns once rendered sizes are remembered,
    // after the switch's animation, as it relays out the list
    const laidOutPosts = [...anchor.postsAbove, anchor.element];
    laidOutPosts.forEach((post) => post.style.setProperty('content-visibility', 'visible'));

    // The new layout is measured in the frame that renders it, before the view transition takes its new state
    const container = containerRef.current!;
    requestForcedReflow(() => {
      const scrollTop = getAnchorScrollTop(container, anchor);
      return () => {
        container.scrollTop = scrollTop;
        onFullyIdle(() => requestMutation(() => {
          laidOutPosts.forEach((post) => post.style.removeProperty('content-visibility'));
        }));
      };
    });
  }, [isExpanded]);

  useLayoutEffect(() => {
    if (refreshCount) {
      containerRef.current!.scrollTop = 0;
    }
  }, [refreshCount]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !isLoaded || !viewportItems.length || (isViewportAtEnd && isEndReached)) return;

    requestMeasure(() => {
      // A list without layout, as in a hidden tab, fits nothing
      if (!container.clientHeight || container.scrollHeight > container.clientHeight) return;
      getMore?.({ direction: LoadMoreDirection.Backwards, noScroll: true, isGrowing: true });
    });
  }, [items, viewportItems, isExpanded, isLoaded, isEndReached, isViewportAtEnd, getMore]);

  const handleRefresh = useLastCallback(() => {
    refreshNewsFeed({ page });
  });

  const handleRetryLoadMore = useLastCallback(() => {
    loadNewsFeed({ page });
  });

  const getIsLoading = useLastCallback(() => {
    const { isLoading: isPageLoading, shouldRefreshAfterLoad } = selectNewsFeedPage(getGlobal(), page);
    return Boolean(isPageLoading || shouldRefreshAfterLoad);
  });

  usePullToRefresh({
    containerRef,
    indicatorRef: pullIndicatorRef,
    // Only the logical start of the feed pulls, not the top of a window further down
    isDisabled: isSearch || !isLoaded || viewportOffset > 0,
    animatingClassName: styles.listPullAnimating,
    refreshingClassName: styles.listPullRefreshing,
    getIsLoading,
    onRefresh: handleRefresh,
  });

  const handleReselect = useLastCallback(() => {
    // Posts above the window are unmounted, so the way back to the top is a jump
    if (viewportOffset) {
      markJumpingToTop();
      return;
    }

    const container = containerRef.current!;
    requestMeasure(() => {
      if (container.scrollTop === 0) {
        handleRefresh();
        return;
      }

      requestMutation(() => {
        container.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  });

  useEffect(() => {
    if (reselectCount) handleReselect();
  }, [reselectCount, handleReselect]);

  const unreadAboveSelector = useCallback((global: GlobalState) => {
    if (page !== 'added' || !readMaxPosition || !firstVisibleKey) return 0;

    const firstVisibleIndex = posts.indexOf(firstVisibleKey);
    return posts.slice(0, Math.max(firstVisibleIndex, 0)).filter((key) => {
      const message = selectNewsFeedMessage(global, key);
      return message && isFeedPositionGreater(buildFeedPositionFromMessage(message), readMaxPosition);
    }).length;
  }, [firstVisibleKey, page, posts, readMaxPosition]);
  const unreadAboveCount = useSelector(unreadAboveSelector);

  // An outdated Added reloads as soon as it is shown again, so it does not offer the button for that moment
  const isReloadingOnShowRef = useRef(false);
  useSyncEffect(([prevIsActive]) => {
    if (page !== 'added' || !isOutdated) {
      isReloadingOnShowRef.current = false;
    } else if (isActive && !prevIsActive) {
      isReloadingOnShowRef.current = true;
    }
  }, [isActive, isOutdated, page]);

  // An outdated feed shown at its top has nothing newer above, only on the server
  const isNewPostsShown = isLoaded && !isExpired && !isReloadingOnShowRef.current
    && (Boolean(isOutdated) || (!isAtBeginning && Boolean(unreadAboveCount)));

  const handleNewPosts = useLastCallback(() => {
    if (isOutdated) loadNewsFeed({ page, isRefresh: true });

    if (viewportOffset) {
      markJumpingToTop();
      return;
    }

    requestMutation(() => {
      containerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  useLayoutEffect(() => {
    if (!isJumpingToTop) return;

    resetScroll(containerRef.current!, 0);
    unmarkJumpingToTop();
  }, [isJumpingToTop, unmarkJumpingToTop]);

  const handleIntersections = useLastCallback((entries: IntersectionObserverEntry[]) => {
    const global = getGlobal();
    let maxPosition: ApiFeedPosition | undefined;
    entries.forEach(({ isIntersecting, target }) => {
      // Debounced entries can outlive their row, as a removed or revoked post is no longer read
      if (!isIntersecting || !target.isConnected) return;

      const { feedDate, feedChatId, feedMessageId } = (target as HTMLElement).dataset;
      if (!feedDate || !feedChatId || !feedMessageId) return;
      if (!selectIsNewsFeedItemShown(global, buildSearchResultKey(feedChatId, Number(feedMessageId)))) return;

      const position = { date: Number(feedDate), chatId: feedChatId, messageId: Number(feedMessageId) };
      if (isFeedPositionGreater(position, maxPosition)) {
        maxPosition = position;
      }
    });

    if (maxPosition) {
      markNewsFeedRead({ position: maxPosition });
    }
  });

  // The list runs under the header, so a post under its opaque part is not read
  const [readingMargin, setReadingMargin] = useState<string>();
  useResizeObserver(containerRef, () => {
    setReadingMargin(`-${getHeaderSolidHeight(containerRef.current!)}px 0px 0px 0px`);
  }, page !== 'added');

  const {
    observe: observeIntersectionForReading,
    freeze: freezeForReading,
    unfreeze: unfreezeForReading,
  } = useIntersectionObserver({
    rootRef: containerRef,
    margin: readingMargin,
    debounceMs: NEWS_FEED_DEBOUNCE_MS,
    isDisabled: page !== 'added',
  }, handleIntersections);

  const handleSeenIntersections = useLastCallback((entries: IntersectionObserverEntry[]) => {
    const keys = entries.filter(({ isIntersecting, target }) => isIntersecting && target.isConnected)
      .flatMap(({ target }) => {
        const key = (target as HTMLElement).dataset.newsKey as SearchResultKey;
        return groupKeysByKey?.[key] || [key];
      });
    if (keys.length) markNewsFeedSeen({ keys });
  });

  // Not frozen in the background, as a list scrolled in an unfocused window is still seen
  const {
    observe: observeIntersectionForSeen,
    freeze: freezeForSeen,
    unfreeze: unfreezeForSeen,
  } = useIntersectionObserver({
    rootRef: containerRef,
    throttleMs: SEEN_THROTTLE,
    isDisabled: page !== 'forYou',
  }, handleSeenIntersections);

  // A page suspended right after the blur renders only once it resumes, so the leave is also told here
  const handleBackgroundStart = useLastCallback(() => {
    freezeForReading();
    markBackground();
    if (page === 'forYou' && isActive) setNewsFeedForYouShown({ isShown: false });
  });

  const handleBackgroundEnd = useLastCallback(() => {
    unfreezeForReading();
    unmarkBackground();
    if (page === 'forYou' && isActive) setNewsFeedForYouShown({ isShown: true });
  });

  useBackgroundMode(handleBackgroundStart, handleBackgroundEnd);

  useEffect(() => {
    if (isActive) return undefined;

    freezeForReading();
    freezeForSeen();
    return () => {
      unfreezeForReading();
      unfreezeForSeen();
    };
  }, [isActive, freezeForReading, unfreezeForReading, freezeForSeen, unfreezeForSeen]);

  const { observe: observeIntersectionForMedia } = useIntersectionObserver({
    rootRef: containerRef,
    throttleMs: INTERSECTION_THROTTLE,
  });

  const peekLayerRef = useRef<HTMLDivElement>();
  const peekCardRef = useRef<HTMLDivElement>();
  const peekLeavingRef = useRef<HTMLDivElement>();
  const { observe: observeIntersectionForPeekMedia } = useIntersectionObserver({ rootRef: peekCardRef });
  const peekableKeys = useMemo(() => new Set<NewsFeedPeekKey>([
    ...posts.filter((post) => !dismissals?.[post]),
    ...Array.from(adByPostIndex?.values() || [], ({ randomId }) => `${PEEK_AD_KEY_PREFIX}${randomId}` as const),
  ]), [adByPostIndex, dismissals, posts]);

  const handleOpenPeek = useLastCallback((key: SearchResultKey) => {
    const [chatId, messageId] = parseSearchResultKey(key);
    openNewsFeedPost({
      page,
      chatId,
      messageId,
      groupMessageIds: groupKeysByKey?.[key]?.map((groupKey) => parseSearchResultKey(groupKey)[1]),
    });
  });

  const {
    peek, isPeekReady, isPeekOverflowing, handleContextMenuToggle,
  } = useNewsFeedPeek({
    containerRef,
    layerRef: peekLayerRef,
    cardRef: peekCardRef,
    leavingRef: peekLeavingRef,
    isEnabled: !isExpanded && isActive,
    peekableKeys,
    onOpen: handleOpenPeek,
  });
  // Only the peek counts as read while it is shown
  const isPeekShown = Boolean(peek && isPeekReady && !peek.isClosing);
  const areCardsActive = isActive && !isPeekShown;

  useEffect(() => {
    if (!isPeekShown) return undefined;

    freezeForReading();
    return unfreezeForReading;
  }, [isPeekShown, freezeForReading, unfreezeForReading]);

  const handleKeyDown = useLastCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;

    const postElements = Array.from(
      containerRef.current!.querySelectorAll<HTMLElement>('[data-feed-message-id]:not([inert])'),
    );
    const index = postElements.findIndex((post) => post.contains(document.activeElement));
    if (index === -1) return;

    const next = postElements[index + (e.key === 'ArrowDown' ? 1 : -1)];
    const target = next && (next.tabIndex >= 0 ? next : next.querySelector<HTMLElement>('[tabindex="0"]'));
    if (!target) return;

    e.preventDefault();
    requestMutation(() => {
      target.focus({ preventScroll: true });
      next.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
  });

  const handleScroll = useLastCallback((e: React.UIEvent<HTMLDivElement>) => {
    handleScrolledState(e);
    scheduleFirstVisibleKey();
    onScroll?.();
  });

  function renderAd(postIndex: number, postAppearIndex?: number) {
    const ad = adByPostIndex?.get(postIndex);
    if (!ad || page === 'search') return undefined;

    const isAppearing = canAnimate && !seenAdIds.has(ad.randomId);
    seenAdIds.add(ad.randomId);
    const appearIndex = isAppearing && postAppearIndex !== undefined ? postAppearIndex + 1 : undefined;

    return (
      <NewsFeedAd
        key={`ad_${ad.randomId}`}
        page={page}
        ad={ad}
        anchor={{ key: posts[postIndex], keyAbove: posts[postIndex - 1] }}
        isActive={areCardsActive && !isBackground}
        isSeen={ads?.anchorByRandomId?.[ad.randomId]?.key === posts[postIndex]}
        containerRef={containerRef}
        appearIndex={appearIndex}
        withFadeIn={isAppearing && appearIndex === undefined}
        observeIntersectionForMedia={observeIntersectionForMedia}
      />
    );
  }

  const isCaughtUp = isLoaded && (!isLoading || isRefreshing) && (isEmpty || (isEndReached && !isSearch));
  // An empty page keeps loading until the end, an error or the idle limit, so it waits instead of looking empty
  const isWaitingForItems = isEmpty && (
    isExpired || !isLoaded || (isLoading && !isRefreshing) || (!isEndReached && !hasError && !isIdle)
  );

  const { ref: skeletonsRef, shouldRender: shouldRenderSkeletons } = useShowTransition({
    isOpen: isWaitingForItems,
    withShouldRender: true,
    noMountTransition: true,
    closeDuration: SKELETONS_FADE_DURATION,
    className: false,
  });

  function renderPeekContent(key: NewsFeedPeekKey) {
    if (!getIsAdPeekKey(key)) {
      return (
        <NewsFeedPost
          key={key}
          page={page}
          isPeek
          isActive={isActive && isPeekShown}
          containerRef={peekCardRef}
          observeIntersectionForMedia={observeIntersectionForPeekMedia}
          messageKey={key}
          groupKeys={groupKeysByKey?.[key]}
          searchQuery={isSearch ? searchQuery : undefined}
        />
      );
    }

    const randomId = key.slice(PEEK_AD_KEY_PREFIX.length);
    const [postIndex, ad] = Array.from(adByPostIndex || []).find(([, { randomId: id }]) => id === randomId) || [];
    if (!ad || postIndex === undefined || page === 'search') return undefined;

    return (
      <NewsFeedAd
        key={key}
        page={page}
        ad={ad}
        anchor={{ key: posts[postIndex], keyAbove: posts[postIndex - 1] }}
        isPeek
        isActive={false}
        containerRef={peekCardRef}
        observeIntersectionForMedia={observeIntersectionForPeekMedia}
      />
    );
  }

  function renderPeek() {
    if (!peek) return undefined;

    // The tabs' slide traps `z-index`, so the layer moves to the island root to cover the header
    return (
      <Portal containerSelector={`.${styles.root}`}>
        <div
          ref={peekLayerRef}
          className={buildClassName(styles.peekLayer, !isPeekReady && styles.peekLayerPending)}
          inert
        >
          <div
            ref={peekCardRef}
            className={buildClassName(styles.peekCard, isPeekOverflowing && styles.peekCardOverflow)}
          >
            {renderPeekContent(peek.key)}
            <div ref={peekLeavingRef} className={styles.peekLeaving} />
          </div>
        </div>
      </Portal>
    );
  }

  function renderFooter() {
    if (isWaitingForItems || !isViewportAtEnd) return undefined;

    if (isIdle && !isEndReached && !hasError) {
      return (
        <div className={styles.showMoreFeed}>
          <Button
            className={styles.showMoreButton}
            size="smaller"
            isText
            noForcedUpperCase
            noFastClick
            onClick={handleShowMore}
          >
            {lang('ShowMore')}
          </Button>
        </div>
      );
    }

    if (isSearch && isEmpty && isLoaded && !hasError) {
      return (
        <NothingFound
          text={lang('ChatListSearchNoResults')}
          description={lang('ChatListSearchNoResultsDescription')}
          withSticker
        />
      );
    }

    if (hasError || isCaughtUp) {
      return (
        <NewsFeedEmpty
          variant={refreshCount}
          isFullHeight={isEmpty}
          isError={hasError}
          observeIntersection={observeIntersectionForMedia}
          onClick={hasError && !isEmpty && !isRefreshFailed ? handleRetryLoadMore : handleRefresh}
        />
      );
    }

    return undefined;
  }

  return (
    <div className={styles.page} dir={lang.isRtl ? 'rtl' : undefined}>
      {isNewPostsShown && (
        <button
          type="button"
          className={buildClassName(styles.newPosts, canAnimate && styles.newPostsAnimated)}
          onClick={handleNewPosts}
        >
          <Icon name="arrow-down" className={styles.newPostsIcon} />
          {unreadAboveCount
            ? lang('NewsNewPostsCount', { count: unreadAboveCount }, { pluralValue: unreadAboveCount })
            : lang('NewsNewPosts')}
        </button>
      )}
      <InfiniteScroll
        ref={containerRef}
        className={buildClassName(
          styles.list,
          'custom-scroll',
          isSearch && styles.listWithNotch,
          isSearch && !isAtBeginning && styles.listScrolled,
          withSaveButtonGap && styles.listWithSaveButton,
        )}
        items={viewportItems}
        cacheBuster={refreshCount}
        itemSelector={`.${postStyles.post}`}
        noFastList
        // Rows loaded above a window that sits at the top keep the reader's place, only the feed's own top shows them
        noScrollRestoreOnTop={!viewportOffset && !prevViewportOffset}
        beforeChildren={!isSearch && (
          <div ref={pullIndicatorRef} className={styles.pullIndicator}>
            <svg className={styles.pullIcon} viewBox="0 0 40 40">
              <g className={styles.pullSpinner}>
                <circle className={styles.pullArc} cx="20" cy="20" r="8.625" pathLength="100" />
                <g className={styles.pullArrowRotator}>
                  <path className={styles.pullArrow} d="M23.625 20h10l-5 5z" />
                </g>
              </g>
            </svg>
          </div>
        )}
        onLoadMore={getMore}
        onScroll={handleScroll}
        onKeyDown={handleKeyDown}
      >
        {!isEmpty && (
          <div
            key={refreshCount}
            className={buildClassName(styles.posts, !isExpanded && styles.postsCompact)}
            teactFastList
          >
            {page === 'forYou' && !viewportOffset && (
              <NewsTranslationPrompt key="translationPrompt" postKeys={posts} />
            )}
            {viewportItems.flatMap((item, viewportIndex) => {
              const index = viewportOffset + viewportIndex;
              const isAppearing = canAnimate && !seenItems.has(item);
              seenItems.add(item);
              const appearIndex = isAppearing && index < APPEAR_ITEMS_LIMIT ? index : undefined;
              const withFadeIn = isAppearing && index >= APPEAR_ITEMS_LIMIT;

              if (item === 'interests') {
                return (
                  <NewsInterests
                    key="interests"
                    categories={interestCategories}
                    selectedIds={interestIds}
                    hasError={hasInterestsError}
                    appearIndex={appearIndex}
                    withFadeIn={withFadeIn}
                    observeIntersection={observeIntersectionForMedia}
                    onToggle={onToggleInterest!}
                    onRetry={onRetryInterests!}
                  />
                );
              }

              const postIndex = posts.indexOf(item);
              const dismissal = dismissals?.[item];

              return [
                dismissal ? (
                  <NewsDismissedPost
                    key={`dismissed-${item}`}
                    messageKey={item}
                    dismissal={dismissal}
                    isExpanded={isExpanded}
                  />
                ) : (
                  <NewsFeedPost
                    key={item}
                    page={page}
                    isActive={areCardsActive && !fadedKeys?.has(item)}
                    isFaded={fadedKeys?.has(item)}
                    containerRef={containerRef}
                    messageKey={item}
                    groupKeys={groupKeysByKey?.[item]}
                    searchQuery={isSearch ? searchQuery : undefined}
                    appearIndex={appearIndex}
                    withFadeIn={withFadeIn}
                    observeIntersectionForReading={
                      page === 'added' ? observeIntersectionForReading
                        : page === 'forYou' ? observeIntersectionForSeen : undefined
                    }
                    observeIntersectionForMedia={observeIntersectionForMedia}
                    onNotInterested={onNotInterested}
                    onHideChannel={onHideChannel}
                    onContextMenuToggle={!isExpanded && IS_TOUCH_ENV ? handleContextMenuToggle : undefined}
                  />
                ),
                renderAd(postIndex, appearIndex),
              ].filter(Boolean);
            })}
            {isLoading && !isRefreshing && isViewportAtEnd && <NewsFeedPostSkeleton key="loadMoreSkeleton" />}
          </div>
        )}
        {renderFooter()}
        {shouldRenderSkeletons && (
          <div ref={skeletonsRef} className={styles.initialSkeletons}>
            <div className={buildClassName(styles.skeletonsColumn, !isExpanded && styles.postsCompact)}>
              {Array.from(
                { length: isExpanded ? INITIAL_SKELETONS_COUNT : INITIAL_COMPACT_SKELETONS_COUNT },
                (_, index) => <NewsFeedPostSkeleton key={index} />,
              )}
            </div>
          </div>
        )}
      </InfiniteScroll>
      {renderPeek()}
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { page }): Complete<StateProps> => ({
    pageState: selectNewsFeedPage(global, page),
    canAnimate: selectCanAnimateInterface(global),
    areAdsEnabled: selectAreAdsEnabled(global),
    isExpanded: selectSharedSettings(global).isNewsFeedExpanded,
    dismissals: page === 'forYou' ? selectTabState(global).newsFeed.dismissals : undefined,
  }),
)(NewsFeedList));

type CenterAnchor = { element: HTMLElement; ratio: number; postsAbove: HTMLElement[] };

function getFirstVisibleKey(container: HTMLElement) {
  const top = container.getBoundingClientRect().top + getHeaderSolidHeight(container);
  const posts = container.querySelector(`.${styles.posts}`)?.querySelectorAll<HTMLElement>(':scope > [data-news-key]');
  const first = posts && Array.from(posts).find((post) => post.getBoundingClientRect().bottom > top);
  return first?.dataset.newsKey as SearchResultKey | undefined;
}

function getHeaderSolidHeight(container: HTMLElement) {
  const remSize = parseFloat(getComputedStyle(container.ownerDocument.documentElement).fontSize);
  return parseFloat(getComputedStyle(container).getPropertyValue('--news-header-solid')) * remSize;
}

function getCenterAnchor(container: HTMLElement): CenterAnchor | undefined {
  if (container.scrollTop <= 0) return undefined;

  const { top, height } = container.getBoundingClientRect();
  const centerY = top + height / 2;
  // Ads and interests may change places between the views, so the post nearest to the centre is kept
  const posts = Array.from(
    container.querySelector(`.${styles.posts}`)?.querySelectorAll<HTMLElement>(':scope > [data-feed-message-id]') || [],
  );
  const nextIndex = posts.findIndex((post) => post.getBoundingClientRect().bottom >= centerY);
  const next = nextIndex === -1 ? undefined : posts[nextIndex];
  const previous = nextIndex === -1 ? posts.at(-1) : posts[nextIndex - 1];
  const nextTop = next?.getBoundingClientRect().top;
  const isNextNearer = nextTop !== undefined
    && (!previous || nextTop - centerY < centerY - previous.getBoundingClientRect().bottom);
  const element = isNextNearer ? next : previous;
  if (!element) return undefined;

  const rect = element.getBoundingClientRect();
  const ratio = rect.height ? Math.min(Math.max((centerY - rect.top) / rect.height, 0), 1) : 0;
  const postsAbove = posts.slice(0, posts.indexOf(element)).filter((post) => post.getBoundingClientRect().bottom > top);
  return { element, ratio, postsAbove };
}

function getAnchorScrollTop(container: HTMLElement, anchor: CenterAnchor) {
  const { top, height } = container.getBoundingClientRect();
  const rect = anchor.element.getBoundingClientRect();
  return container.scrollTop + rect.top + anchor.ratio * rect.height - (top + height / 2);
}
