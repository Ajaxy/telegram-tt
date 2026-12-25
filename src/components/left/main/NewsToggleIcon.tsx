import { memo, useRef } from '../../../lib/teact/teact';

import type { GlobalState } from '../../../global/types';

import { ANIMATION_LEVEL_MAX } from '../../../config';
import { selectSharedSettings } from '../../../global/selectors/sharedState';
import buildClassName from '../../../util/buildClassName';

import useSelector from '../../../hooks/data/useSelector';
import useEffectWithPrevDeps from '../../../hooks/useEffectWithPrevDeps';
import useUniqueId from '../../../hooks/useUniqueId';

import styles from './NewsToggleIcon.module.scss';

type OwnProps = {
  isActive?: boolean;
};

const STROKES = [
  'M5.83 3.58H13.5a3 3 0 0 1 3 3v11.5a2.33 2.33 0 0 0 2.33 2.33H6.08a3.25 3.25 0 0 1-3.25-3.25V6.58a3 3 0 0 1 3-3Z',
  'M16.5 8.5h2.67a2 2 0 0 1 2 2v7.58a2.33 2.33 0 0 1-4.67 0',
  'M6.42 13.5h6.5M6.42 16.25h4.25',
];
const FILLED = 'M5.83 2.75h6.67a3.25 3.25 0 0 1 3.25 3.25v12.08a.75.75 0 0 0 1.5 0V7.67h1.92a2.83 2.83 0 0 1 '
  + '2.83 2.83v7.58a3.17 3.17 0 0 1-3.17 3.17H6.08A4.08 4.08 0 0 1 2 17.17V6.58a3.83 3.83 0 0 1 3.83-3.83Z';
const FILLED_LINES = 'M5.63 13.5h6.5M5.63 16.25h4.25';
const PAGE_SCROLL = 18.5;
const SCROLL_DURATION = 420;
const SCROLL_DELAY = 20;
const SCROLL_EASING = 'cubic-bezier(0.4, 0, 0.2, 1)';
const SQUASH_DURATION = 520;
const SQUASH_EASING = 'cubic-bezier(0.45, 0, 0.3, 1)';

const NewsToggleIcon = ({ isActive }: OwnProps) => {
  const filledRef = useRef<SVGSVGElement>();
  const scrollRef = useRef<SVGGElement>();
  const maskId = useUniqueId();
  const isFullyAnimated = useSelector(selectIsFullyAnimated);

  useEffectWithPrevDeps(([prevIsActive]) => {
    if (!isActive || prevIsActive !== false || !isFullyAnimated) return;

    const filled = filledRef.current!;
    const scroll = scrollRef.current!;
    [filled, scroll].forEach((element) => element.getAnimations().forEach((animation) => animation.cancel()));

    scroll.animate([
      { transform: 'translateY(0)' },
      { transform: `translateY(${-PAGE_SCROLL}px)` },
    ], { duration: SCROLL_DURATION, delay: SCROLL_DELAY, easing: SCROLL_EASING });
    filled.animate([
      { transform: 'scaleY(1)', easing: SQUASH_EASING },
      { transform: 'scaleY(0.92)', offset: 0.3, easing: SQUASH_EASING },
      { transform: 'scaleY(1.03)', offset: 0.62, easing: SQUASH_EASING },
      { transform: 'scaleY(1)' },
    ], { duration: SQUASH_DURATION });
  }, [isActive, isFullyAnimated]);

  function renderPageCut(offset?: number) {
    return (
      <g transform={offset ? `translate(0 ${offset})` : undefined}>
        <rect x="5.63" y="6.75" width="6.5" height="3.5" rx="1" fill="#000" />
        <path d={FILLED_LINES} stroke="#000" stroke-width="1.66" stroke-linecap="round" />
      </g>
    );
  }

  return (
    <span className={buildClassName(styles.root, isActive && styles.active)}>
      <svg className={styles.outline} viewBox="0 0 24 24" aria-hidden="true">
        <g fill="none" stroke="currentColor" stroke-width="1.66" stroke-linecap="round" stroke-linejoin="round">
          {STROKES.map((d) => <path key={d} d={d} />)}
        </g>
        <rect x="6.42" y="6.75" width="6.5" height="3.5" rx="1" fill="currentColor" />
      </svg>
      <svg ref={filledRef} className={styles.filled} viewBox="0 0 24 24" aria-hidden="true">
        <defs>
          <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="-24" width="24" height="72">
            <rect y="-24" width="24" height="72" fill="#fff" />
            <g ref={scrollRef}>
              {renderPageCut()}
              {renderPageCut(PAGE_SCROLL)}
            </g>
          </mask>
        </defs>
        <path d={FILLED} fill="currentColor" mask={`url(#${maskId})`} />
      </svg>
    </span>
  );
};

function selectIsFullyAnimated(global: GlobalState) {
  return selectSharedSettings(global).animationLevel === ANIMATION_LEVEL_MAX;
}

export default memo(NewsToggleIcon);
