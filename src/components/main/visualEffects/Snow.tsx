import {
  memo, useLayoutEffect, useRef, useState,
} from '../../../lib/teact/teact';
import { withGlobal } from '../../../global';

import type { ApiDimensions } from '../../../api/types';
import type { SnowfallMessage } from './helpers/snowfall.worker';

import { selectCanAnimateInterface, selectTabState } from '../../../global/selectors';
import { selectSharedSettings } from '../../../global/selectors/sharedState';
import { REM } from '../../common/helpers/mediaDimensions';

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
const MAX_PIXEL_RATIO = 1.5;

const Snow = ({
  isCovered, canAnimate, isCelebrating, areHolidayEffectsDisabled, shouldForceSnow,
}: OwnProps & StateProps) => {
  const canvasRef = useRef<HTMLCanvasElement>();
  const workerRef = useRef<Worker>();
  const { isMobile } = useAppLayout();
  const dpr = Math.min(useDevicePixelRatio(), MAX_PIXEL_RATIO);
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

  useLayoutEffect(() => {
    if (!isSnowing) return undefined;

    const worker = new Worker(new URL('./helpers/snowfall.worker.ts', import.meta.url), { type: 'module' });
    const canvas = canvasRef.current!.transferControlToOffscreen();
    worker.postMessage({ type: 'init', canvas } satisfies SnowfallMessage, [canvas]);
    workerRef.current = worker;

    return () => {
      worker.terminate();
      workerRef.current = undefined;
    };
  }, [isSnowing]);

  useLayoutEffect(() => {
    if (!isSnowing || !size) return;

    workerRef.current!.postMessage({
      type: 'update',
      options: {
        ...size, dpr, rem: REM, count: isMobile ? FLAKE_COUNT_MOBILE : FLAKE_COUNT, isPaused,
      },
    } satisfies SnowfallMessage);
  }, [dpr, isMobile, isPaused, isSnowing, size]);

  if (!isSnowing) return undefined;

  return (
    // The browser mirrors the offscreen canvas size into the attributes of this element
    <canvas ref={canvasRef} className={styles.root} aria-hidden data-stricterdom-ignore />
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
