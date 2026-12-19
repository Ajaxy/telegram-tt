import {
  memo,
  useLayoutEffect,
  useMemo,
  useRef } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type {
  ApiAppConfig, ApiStarGift,
} from '../../../api/types';
import type { ResaleGiftsFilterOptions } from '../../../types';

import {
  areResaleGiftsSourcesEqual, getDefaultResaleGiftsSources, getVisibleResaleGiftsSources,
} from '../../../global/helpers/stars';
import {
  selectCanIncludeFragmentInResaleRequest, selectResaleGiftsRequestFilter, selectTabState,
} from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import { areSortedArraysEqual } from '../../../util/iteratees';
import { RESALE_GIFTS_LIMIT } from '../../../limits';

import useInfiniteScroll from '../../../hooks/useInfiniteScroll';
import { useIntersectionObserver } from '../../../hooks/useIntersectionObserver';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import InfiniteScroll from '../../ui/InfiniteScroll';
import Skeleton from '../../ui/placeholder/Skeleton';
import Transition from '../../ui/Transition';
import GiftItemStar from './GiftItemStar';
import ResaleGiftsNotFound from './ResaleGiftsNotFound';

import styles from './GiftModal.module.scss';

export type OwnProps = {
  onGiftClick: (gift: ApiStarGift) => void;
  onFiltersReset: NoneToVoidFunction;
};

type StateProps = {
  appConfig: ApiAppConfig;
  initialGiftId?: string;
  resellGifts?: ApiStarGift[];
  filter: ResaleGiftsFilterOptions;
  canIncludeFragment?: boolean;
  areGiftsAllLoaded?: boolean;
  isLoadFailed?: true;
  areGiftsLoading?: boolean;
  updateIteration: number;
};

const INTERSECTION_THROTTLE = 200;
const INTERSECTION_LOAD_MARGIN = 500;
const GRID_COLUMN_COUNT = 3;
const SKELETON_ROW_COUNT = 4;
const SKELETON_KEYS = Array.from({ length: SKELETON_ROW_COUNT * GRID_COLUMN_COUNT }, (_, i) => i);

const GiftModalResaleScreen = ({
  appConfig,
  resellGifts,
  initialGiftId,
  filter,
  canIncludeFragment,
  areGiftsAllLoaded,
  isLoadFailed,
  areGiftsLoading,
  updateIteration,
  onGiftClick,
  onFiltersReset,
}: OwnProps & StateProps) => {
  const {
    loadResaleGifts,
    updateResaleGiftsFilter,
  } = getActions();
  const scrollerRef = useRef<HTMLDivElement>();

  const lang = useLang();
  const resellGiftsIds = useMemo(() => {
    return resellGifts?.map((g) => g.id);
  }, [resellGifts]);

  const defaultSources = getDefaultResaleGiftsSources(appConfig, canIncludeFragment);
  const visibleSources = getVisibleResaleGiftsSources(appConfig, canIncludeFragment);
  const initialGiftIds = initialGiftId ? [initialGiftId] : [];
  const hasAttributes = Boolean(filter.modelAttributes?.length
    || filter.patternAttributes?.length || filter.backdropAttributes?.length);
  const hasDefaultSources = areResaleGiftsSourcesEqual(filter, defaultSources);
  const hasChangedCollections = !areSortedArraysEqual(filter.giftIds ?? [], initialGiftIds);
  const hasFilter = hasAttributes || Boolean(filter.query) || hasChangedCollections
    || !areResaleGiftsSourcesEqual(filter, visibleSources);

  const handleLoadMoreResellGifts = useLastCallback(() => {
    loadResaleGifts();
  });

  const handleRetryClick = useLastCallback(() => {
    loadResaleGifts({ shouldRefresh: true });
  });

  const isGiftsEmpty = Boolean(!resellGifts || resellGifts.length === 0);

  const [viewportIds, onLoadMore, viewportOffset = 0] = useInfiniteScroll(
    handleLoadMoreResellGifts,
    resellGiftsIds,
    undefined,
    RESALE_GIFTS_LIMIT,
  );

  // A new first page replaces the grid, so it starts from the top instead of the old scroll position
  useLayoutEffect(() => {
    scrollerRef.current!.scrollTop = 0;
  }, [updateIteration]);

  const { observe } = useIntersectionObserver({ rootRef: scrollerRef });
  const { observe: observeForLoading } = useIntersectionObserver({
    rootRef: scrollerRef,
    throttleMs: INTERSECTION_THROTTLE,
    margin: INTERSECTION_LOAD_MARGIN,
  });

  // Clearing filters that already match the defaults selects every visible source. Otherwise the sources are unset,
  // so the request takes the defaults of the restored collections, where Fragment can be available again
  const handleResetGiftsFilter = useLastCallback(() => {
    const isDefaultReset = hasAttributes || Boolean(filter.query) || hasChangedCollections || !hasDefaultSources;
    updateResaleGiftsFilter({ filter: {
      giftIds: initialGiftIds,
      query: undefined,
      modelAttributes: [],
      backdropAttributes: [],
      patternAttributes: [],
      starsOnly: isDefaultReset ? undefined : visibleSources.starsOnly,
      tonOnly: isDefaultReset ? undefined : visibleSources.tonOnly,
      fragmentOnly: isDefaultReset ? undefined : visibleSources.fragmentOnly,
    } });
    onFiltersReset();
  });

  return (
    <div ref={scrollerRef} className={buildClassName(styles.resaleScreenRoot, 'custom-scroll')}>
      <Transition
        name="zoomFade"
        activeKey={updateIteration}
      >
        {isGiftsEmpty && areGiftsLoading && (
          <div className={styles.resaleStarGiftsContainer}>
            {SKELETON_KEYS.map((key) => (
              <Skeleton key={key} className={styles.resaleSkeleton} variant="rounded-rect" animation="wave" />
            ))}
          </div>
        )}
        {isGiftsEmpty && areGiftsAllLoaded && !areGiftsLoading && (isLoadFailed ? (
          <ResaleGiftsNotFound
            description={lang('ErrorUnexpected')}
            linkText={lang('Retry')}
            onLinkClick={handleRetryClick}
          />
        ) : (
          <ResaleGiftsNotFound
            description={lang('ResellGiftsNoFound')}
            linkText={hasFilter ? lang('ResellGiftsClearFilters') : undefined}
            onLinkClick={hasFilter ? handleResetGiftsFilter : undefined}
          />
        ))}
        <InfiniteScroll
          className={buildClassName(styles.resaleStarGiftsContainer)}
          style={`--_resale-start-column: ${viewportOffset % GRID_COLUMN_COUNT + 1}`}
          items={viewportIds}
          onLoadMore={onLoadMore}
          itemSelector=".starGiftItem"
          preloadBackwards={RESALE_GIFTS_LIMIT}
          scrollContainerClosest={`.${styles.resaleScreenRoot}`}
        >
          {viewportIds?.map((id, index) => (
            <GiftItemStar
              key={id}
              gift={resellGifts![viewportOffset + index]}
              isResale
              observeIntersection={observe}
              observeIntersectionForLoading={observeForLoading}
              onClick={onGiftClick}
            />
          ))}
        </InfiniteScroll>
      </Transition>
    </div>
  );
};

export default memo(withGlobal<OwnProps>((global): Complete<StateProps> => {
  const tabState = selectTabState(global);
  const { resaleGifts } = tabState;
  const selectedResaleGift = tabState.giftModal?.selectedResaleGift;
  const initialGiftId = selectedResaleGift && ('regularGiftId' in selectedResaleGift
    ? selectedResaleGift.regularGiftId : selectedResaleGift.id);
  const filter = selectResaleGiftsRequestFilter(global);
  const areGiftsAllLoaded = resaleGifts.isAllLoaded;
  const areGiftsLoading = resaleGifts.isLoading;
  const updateIteration = resaleGifts.updateIteration;

  return {
    appConfig: global.appConfig,
    resellGifts: resaleGifts.gifts,
    initialGiftId,
    filter,
    canIncludeFragment: selectCanIncludeFragmentInResaleRequest(global),
    areGiftsAllLoaded,
    isLoadFailed: resaleGifts.isLoadFailed,
    areGiftsLoading,
    updateIteration,
  };
})(GiftModalResaleScreen));
