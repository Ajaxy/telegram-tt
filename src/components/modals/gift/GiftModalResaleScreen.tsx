import {
  memo,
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
  selectCanIncludeFragmentResaleGifts, selectResaleGiftsRequestFilter, selectTabState,
} from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import { RESALE_GIFTS_LIMIT } from '../../../limits';

import useInfiniteScroll from '../../../hooks/useInfiniteScroll';
import { useIntersectionObserver } from '../../../hooks/useIntersectionObserver';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import InfiniteScroll from '../../ui/InfiniteScroll';
import Transition from '../../ui/Transition';
import GiftItemStar from './GiftItemStar';
import ResaleGiftsNotFound from './ResaleGiftsNotFound';

import styles from './GiftModal.module.scss';

export type OwnProps = {
  onGiftClick: (gift: ApiStarGift) => void;
};

type StateProps = {
  appConfig: ApiAppConfig;
  gift?: ApiStarGift;
  resellGifts?: ApiStarGift[];
  filter: ResaleGiftsFilterOptions;
  canIncludeFragment?: boolean;
  areGiftsAllLoaded?: boolean;
  areGiftsLoading?: boolean;
  updateIteration: number;
};

const INTERSECTION_THROTTLE = 200;
const INTERSECTION_LOAD_MARGIN = 500;
const GRID_COLUMN_COUNT = 3;

const GiftModalResaleScreen = ({
  appConfig,
  resellGifts,
  gift,
  filter,
  canIncludeFragment,
  areGiftsAllLoaded,
  areGiftsLoading,
  updateIteration,
  onGiftClick,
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
  const hasAttributes = Boolean(filter.modelAttributes?.length
    || filter.patternAttributes?.length || filter.backdropAttributes?.length);
  const hasDefaultSources = areResaleGiftsSourcesEqual(filter, defaultSources);
  const hasFilter = hasAttributes || !areResaleGiftsSourcesEqual(filter, visibleSources);

  const handleLoadMoreResellGifts = useLastCallback(() => {
    if (gift) {
      const giftId = 'regularGiftId' in gift
        ? gift.regularGiftId
        : gift.id;
      loadResaleGifts({ giftId });
    }
  });

  const isGiftsEmpty = Boolean(!resellGifts || resellGifts.length === 0);

  const [viewportIds, onLoadMore, viewportOffset = 0] = useInfiniteScroll(
    handleLoadMoreResellGifts,
    resellGiftsIds,
    !gift,
    RESALE_GIFTS_LIMIT,
  );

  const { observe } = useIntersectionObserver({ rootRef: scrollerRef });
  const { observe: observeForLoading } = useIntersectionObserver({
    rootRef: scrollerRef,
    throttleMs: INTERSECTION_THROTTLE,
    margin: INTERSECTION_LOAD_MARGIN,
  });

  // Clearing filters that already match the defaults selects every visible source
  const handleResetGiftsFilter = useLastCallback(() => {
    updateResaleGiftsFilter({ filter: {
      modelAttributes: [],
      backdropAttributes: [],
      patternAttributes: [],
      ...(!hasAttributes && hasDefaultSources ? visibleSources : defaultSources),
    } });
  });

  return (
    <div ref={scrollerRef} className={buildClassName(styles.resaleScreenRoot, 'custom-scroll')}>
      <Transition
        name="zoomFade"
        activeKey={updateIteration}
      >
        {isGiftsEmpty && areGiftsAllLoaded && !areGiftsLoading && (
          <ResaleGiftsNotFound
            description={lang('ResellGiftsNoFound')}
            linkText={hasFilter ? lang('ResellGiftsClearFilters') : undefined}
            onLinkClick={hasFilter ? handleResetGiftsFilter : undefined}
          />
        )}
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
  const {
    starGifts,
  } = global;

  const { resaleGifts } = selectTabState(global);
  const gift = resaleGifts?.giftId ? starGifts?.byId[resaleGifts.giftId] : undefined;
  const filter = selectResaleGiftsRequestFilter(global);
  const areGiftsAllLoaded = resaleGifts.isAllLoaded;
  const areGiftsLoading = resaleGifts.isLoading;
  const updateIteration = resaleGifts.updateIteration;

  return {
    appConfig: global.appConfig,
    resellGifts: resaleGifts.gifts,
    gift,
    filter,
    canIncludeFragment: selectCanIncludeFragmentResaleGifts(global),
    areGiftsAllLoaded,
    areGiftsLoading,
    updateIteration,
  };
})(GiftModalResaleScreen));
