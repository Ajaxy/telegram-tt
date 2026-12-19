import { beginHeavyAnimation } from '../../../lib/teact/heavyAnimation';
import {
  memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef,
} from '../../../lib/teact/teact';
import { getActions, getGlobal, withGlobal } from '../../../global';

import type { ApiFeedPosition, ApiInterestCategory } from '../../../api/types';
import type {
  GlobalState, NewsFeedPage, NewsFeedPageItem, NewsFeedPageType,
} from '../../../global/types';
import { LoadMoreDirection } from '../../../types';

import { NEWS_FEED_DEBOUNCE_MS } from '../../../config';
import { forceMeasure, requestMeasure, requestMutation } from '../../../lib/fasterdom/fasterdom';
import { isFeedPositionGreater } from '../../../global/helpers';
import { placeNewsFeedAds } from '../../../global/helpers/feed';
import {
  selectCanAnimateInterface, selectIsNewsFeedItemShown, selectNewsFeedPage,
} from '../../../global/selectors';
import { selectSharedSettings } from '../../../global/selectors/sharedState';
import buildClassName from '../../../util/buildClassName';
import { buildSearchResultKey } from '../../../util/keys/searchResultKey';
import { MEMO_EMPTY_ARRAY } from '../../../util/memo';
import resetScroll from '../../../util/resetScroll';

import { useShallowSelector } from '../../../hooks/data/useSelector';
import useFlag from '../../../hooks/useFlag';
import useInfiniteScroll from '../../../hooks/useInfiniteScroll';
import { useIntersectionObserver } from '../../../hooks/useIntersectionObserver';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import usePreviousDeprecated from '../../../hooks/usePreviousDeprecated';
import useScrolledState from '../../../hooks/useScrolledState';
import useShowTransition from '../../../hooks/useShowTransition';
import useSyncEffect from '../../../hooks/useSyncEffect';
import useBackgroundMode from '../../../hooks/window/useBackgroundMode';
import usePullToRefresh from './hooks/usePullToRefresh';

import NothingFound from '../../common/NothingFound';
import InfiniteScroll from '../../ui/InfiniteScroll';
import NewsFeedAd from './NewsFeedAd';
import NewsFeedEmpty from './NewsFeedEmpty';
import NewsFeedPost from './NewsFeedPost';
import NewsFeedPostSkeleton from './NewsFeedPostSkeleton';
import NewsInterests from './NewsInterests';

import styles from './NewsFeed.module.scss';
import postStyles from './NewsFeedPost.module.scss';

type OwnProps = {
  page: NewsFeedPageType;
  isActive: boolean;
  searchQuery?: string;
  reselectCount?: number;
  interestCategories?: ApiInterestCategory[];
  interestIds?: number[];
  hasInterestsError?: boolean;
  withSaveButtonGap?: boolean;
  onToggleInterest?: (id: number) => void;
  onRetryInterests?: NoneToVoidFunction;
  onScroll?: NoneToVoidFunction;
  onNotInterested?: (page: NewsFeedPageType, chatId: string, messageId: number, groupMessageIds?: number[]) => void;
  onHideChannel?: (chatId: string) => void;
};

type StateProps = {
  pageState: NewsFeedPage;
  canAnimate: boolean;
  isExpanded?: boolean;
};

const INITIAL_SKELETONS_COUNT = 3;
const SKELETONS_FADE_DURATION = 100;
const APPEAR_ITEMS_LIMIT = 12;
const APPEAR_ANIMATION_DURATION = 800;
const INTERSECTION_THROTTLE = 500;
const VIEWPORT_SLICE = 20;

const NewsFeedList = ({
  page,
  isActive,
  searchQuery,
  reselectCount,
  interestCategories,
  interestIds = MEMO_EMPTY_ARRAY,
  hasInterestsError,
  withSaveButtonGap,
  pageState,
  canAnimate,
  isExpanded,
  onToggleInterest,
  onRetryInterests,
  onScroll,
  onNotInterested,
  onHideChannel,
}: OwnProps & StateProps) => {
  const { loadNewsFeed, refreshNewsFeed, markNewsFeedRead } = getActions();
  const lang = useLang();
  const containerRef = useRef<HTMLDivElement>();
  const pullIndicatorRef = useRef<HTMLDivElement>();
  const {
    items: allItems, groupKeysByKey, isLoading, isLoaded, isRefreshing, isEndReached, hasError, isRefreshFailed,
    isOutdated, refreshCount, ads,
  } = pageState;
  const visibleItemsSelector = useCallback((global: GlobalState) => (
    allItems.filter((item) => selectIsNewsFeedItemShown(global, item))
  ), [allItems]);
  const items = useShallowSelector(visibleItemsSelector);
  const isSearch = page === 'search';
  const isEmpty = !items.length;
  const { isAtBeginning, handleScroll: handleScrolledState } = useScrolledState();

  // Posts loaded before the mount or already shown don't animate, while a refresh animates its posts anew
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

  const handleLoadMore = useLastCallback(({ offsetId }: { offsetId?: string | number }) => {
    // The window also runs out at the top of the list, where nothing newer can be loaded
    if (offsetId !== items.at(-1) || !isLoaded || isEndReached) return false;

    loadNewsFeed({ page });
    return true;
  });

  const [isJumpingToTop, markJumpingToTop, unmarkJumpingToTop] = useFlag();
  const prevRefreshCount = usePreviousDeprecated(refreshCount);
  const isRefreshed = prevRefreshCount !== undefined && prevRefreshCount !== refreshCount;
  const [viewportItems = MEMO_EMPTY_ARRAY, getMore, viewportOffset = 0] = useInfiniteScroll(
    handleLoadMore, items, undefined, VIEWPORT_SLICE, isRefreshed || isJumpingToTop ? items[0] : undefined,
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

    // An outdated feed reloads once shown again, so the posts are not replaced under the reader
    const canRevalidate = canRevalidateRef.current;
    canRevalidateRef.current = false;
    if (!isLoaded || (isOutdated && canRevalidate)) {
      loadNewsFeed({ page, isRefresh: (isLoaded && isOutdated) || undefined });
    }
  }, [isActive, isLoaded, isLoading, isOutdated, isSearch, page]);

  useEffect(() => {
    if (!isEmpty && canAnimate && !isMountedWithItems) {
      beginHeavyAnimation(APPEAR_ANIMATION_DURATION);
    }
  }, [canAnimate, isEmpty, isMountedWithItems, refreshCount]);

  const modeAnchorRef = useRef<{ element: Element; ratio: number; centerY: number }>();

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

    const container = containerRef.current!;
    const scrollTop = forceMeasure(() => {
      const { top, height } = anchor.element.getBoundingClientRect();
      return container.scrollTop + top + anchor.ratio * height - anchor.centerY;
    });
    container.scrollTop = scrollTop;
  }, [isExpanded]);

  useLayoutEffect(() => {
    if (refreshCount) {
      containerRef.current!.scrollTop = 0;
    }
  }, [refreshCount]);

  // Short cards can fit a tall viewport, leaving no scroll to show the rest
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !isLoaded || !viewportItems.length || (isViewportAtEnd && isEndReached)) return;

    requestMeasure(() => {
      if (container.scrollHeight > container.clientHeight) return;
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

  const {
    observe: observeIntersectionForReading,
    freeze: freezeForReading,
    unfreeze: unfreezeForReading,
  } = useIntersectionObserver({
    rootRef: containerRef,
    debounceMs: NEWS_FEED_DEBOUNCE_MS,
    isDisabled: page !== 'added',
  }, handleIntersections);

  useBackgroundMode(freezeForReading, unfreezeForReading);

  useEffect(() => {
    if (isActive) return undefined;

    freezeForReading();
    return unfreezeForReading;
  }, [isActive, freezeForReading, unfreezeForReading]);

  const { observe: observeIntersectionForMedia } = useIntersectionObserver({
    rootRef: containerRef,
    throttleMs: INTERSECTION_THROTTLE,
  });

  const handleScroll = useLastCallback((e: React.UIEvent<HTMLDivElement>) => {
    handleScrolledState(e);
    onScroll?.();
  });

  const posts = useMemo(() => items.filter((item) => item !== 'interests'), [items]);
  const adByPostIndex = useMemo(() => (
    ads && page !== 'search' ? placeNewsFeedAds(posts, ads) : undefined
  ), [ads, page, posts]);

  // An ad shown with its post enters one step after it, one loaded later fades in on its own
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
        isActive={isActive}
        isSeen={ads?.anchorByRandomId?.[ad.randomId]?.key === posts[postIndex]}
        containerRef={containerRef}
        appearIndex={appearIndex}
        withFadeIn={isAppearing && appearIndex === undefined}
        observeIntersectionForMedia={observeIntersectionForMedia}
      />
    );
  }

  const isCaughtUp = isLoaded && (!isLoading || isRefreshing) && (isEmpty || (isEndReached && !isSearch));
  const isWaitingForItems = isEmpty && (!isLoaded || (isLoading && !isRefreshing));

  const { ref: skeletonsRef, shouldRender: shouldRenderSkeletons } = useShowTransition({
    isOpen: isWaitingForItems,
    withShouldRender: true,
    noMountTransition: true,
    closeDuration: SKELETONS_FADE_DURATION,
    className: false,
  });

  function renderFooter() {
    if (isWaitingForItems || !isViewportAtEnd) return undefined;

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
      onScroll={isSearch ? handleScroll : undefined}
    >
      {!isEmpty && (
        <div key={refreshCount} className={styles.posts} teactFastList>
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

            return [
              <NewsFeedPost
                key={item}
                page={page}
                isActive={isActive}
                containerRef={containerRef}
                messageKey={item}
                groupKeys={groupKeysByKey?.[item]}
                searchQuery={isSearch ? searchQuery : undefined}
                appearIndex={appearIndex}
                withFadeIn={withFadeIn}
                observeIntersectionForReading={page === 'added' ? observeIntersectionForReading : undefined}
                observeIntersectionForMedia={observeIntersectionForMedia}
                onNotInterested={onNotInterested}
                onHideChannel={onHideChannel}
              />,
              renderAd(postIndex, appearIndex),
            ].filter(Boolean);
          })}
          {isLoading && !isRefreshing && isViewportAtEnd && <NewsFeedPostSkeleton key="loadMoreSkeleton" />}
        </div>
      )}
      {renderFooter()}
      {shouldRenderSkeletons && (
        <div ref={skeletonsRef} className={styles.initialSkeletons}>
          {Array.from({ length: INITIAL_SKELETONS_COUNT }, (_, index) => <NewsFeedPostSkeleton key={index} />)}
        </div>
      )}
    </InfiniteScroll>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { page }): Complete<StateProps> => ({
    pageState: selectNewsFeedPage(global, page),
    canAnimate: selectCanAnimateInterface(global),
    isExpanded: selectSharedSettings(global).isNewsFeedExpanded,
  }),
)(NewsFeedList));

// The point of the post at the viewport's centre stays there, unless the list rests at its top
function getCenterAnchor(container: HTMLElement) {
  if (container.scrollTop <= 0) return undefined;

  const { top, height } = container.getBoundingClientRect();
  const centerY = top + height / 2;
  const posts = container.querySelector(`.${styles.posts}`)?.children;
  const element = posts && Array.from(posts).find((post) => post.getBoundingClientRect().bottom >= centerY);
  if (!element) return undefined;

  const rect = element.getBoundingClientRect();
  const ratio = rect.height ? Math.min(Math.max((centerY - rect.top) / rect.height, 0), 1) : 0;
  return { element, ratio, centerY };
}
