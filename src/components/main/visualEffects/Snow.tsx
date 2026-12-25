import {
  memo, useLayoutEffect, useMemo, useRef, useState,
} from '../../../lib/teact/teact';
import { withGlobal } from '../../../global';

import type { ApiDimensions } from '../../../api/types';

import { selectCanAnimateInterface, selectTabState } from '../../../global/selectors';
import { selectSharedSettings } from '../../../global/selectors/sharedState';
import { buildFlakes, startSnowfall } from './helpers/snowfall';

import useAppLayout from '../../../hooks/useAppLayout';
import useLastCallback from '../../../hooks/useLastCallback';
import useResizeObserver from '../../../hooks/useResizeObserver';
import useBackgroundMode, { getIsInBackground } from '../../../hooks/window/useBackgroundMode';
import useDevicePixelRatio from '../../../hooks/window/useDevicePixelRatio';
import useIsHolidaySeason from './hooks/useIsHolidaySeason';

import styles from './Snow.module.scss';

type OwnProps = {
  isCovered?: boolean;
};

type StateProps = {
  canAnimate: boolean;
  isCelebrating: boolean;
  areHolidayEffectsDisabled?: boolean;
  shouldForceSnow?: boolean;
};

const FLAKE_COUNT = 45;
const FLAKE_COUNT_MOBILE = 25;

const Snow = ({
  isCovered, canAnimate, isCelebrating, areHolidayEffectsDisabled, shouldForceSnow,
}: OwnProps & StateProps) => {
  const canvasRef = useRef<HTMLCanvasElement>();
  const { isMobile } = useAppLayout();
  const dpr = useDevicePixelRatio();
  const isHolidaySeason = useIsHolidaySeason();
  const [isInBackground, setIsInBackground] = useState(() => getIsInBackground());
  const [size, setSize] = useState<ApiDimensions | undefined>();

  const isSnowing = canAnimate && (shouldForceSnow || (isHolidaySeason && !areHolidayEffectsDisabled));
  const isPaused = Boolean(isCovered || isInBackground || isCelebrating);

  const handleBlur = useLastCallback(() => setIsInBackground(true));
  const handleFocus = useLastCallback(() => setIsInBackground(false));
  useBackgroundMode(handleBlur, handleFocus);

  const handleResize = useLastCallback(({ contentRect: { width, height } }: ResizeObserverEntry) => {
    setSize({ width, height });
  });
  useResizeObserver(canvasRef, handleResize, !isSnowing);

  const flakes = useMemo(() => (
    isSnowing ? buildFlakes(isMobile ? FLAKE_COUNT_MOBILE : FLAKE_COUNT, dpr) : undefined
  ), [dpr, isMobile, isSnowing]);

  useLayoutEffect(() => {
    if (!flakes || !size) return undefined;

    return startSnowfall(canvasRef.current!, flakes, dpr, isPaused);
  }, [dpr, flakes, isPaused, size]);

  if (!isSnowing) return undefined;

  return (
    <canvas
      ref={canvasRef}
      className={styles.root}
      width={size && Math.round(size.width * dpr)}
      height={size && Math.round(size.height * dpr)}
      aria-hidden
    />
  );
};

export default memo(withGlobal<OwnProps>((global): Complete<StateProps> => {
  const { areHolidayEffectsDisabled, shouldForceSnow } = selectSharedSettings(global);

  return {
    canAnimate: selectCanAnimateInterface(global),
    isCelebrating: Boolean(selectTabState(global).newYearCelebration),
    areHolidayEffectsDisabled,
    shouldForceSnow,
  };
})(Snow));
