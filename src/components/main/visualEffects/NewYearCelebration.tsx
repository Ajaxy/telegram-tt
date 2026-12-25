import {
  memo, useEffect, useMemo, useRef,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiStickerSet } from '../../../api/types';

import buildStyle from '../../../util/buildStyle';
import captureEscKeyListener from '../../../util/captureEscKeyListener';
import getNumberStickers from '../../common/helpers/getNumberStickers';
import { startFireworks } from './helpers/fireworks';

import useCurrentOrPrev from '../../../hooks/useCurrentOrPrev';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useShowTransition from '../../../hooks/useShowTransition';
import useDevicePixelRatio from '../../../hooks/window/useDevicePixelRatio';
import useWindowSize from '../../../hooks/window/useWindowSize';

import StickerView from '../../common/StickerView';
import Button from '../../ui/Button';

import styles from './NewYearCelebration.module.scss';

type OwnProps = {
  year?: number;
};

type StateProps = {
  birthdayNumbers?: ApiStickerSet;
};

const CELEBRATION_DURATION = 15000;
const CLOSE_DURATION = 1000;
// The first confetti greets the risen balloons, the second answers the last shell of `SHOTS`
const CONFETTI_DELAYS = [4300, 13700];
const BALLOON_SIZE = 176;
const BALLOON_MAX_WIDTH_RATIO = 0.22;
// The balloons rise in the light of the first shell
const BALLOON_DELAY = 1.7;
const BALLOON_STAGGER = 0.18;
// Denser frames cost fill rate without a visible difference in moving sparks
const MAX_PIXEL_RATIO = 1.5;
const LIGHT_PIXEL_RATIO = 0.125;

const NewYearCelebration = ({ year, birthdayNumbers }: OwnProps & StateProps) => {
  const { closeNewYear, requestConfetti } = getActions();

  const lang = useLang();

  const canvasRef = useRef<HTMLCanvasElement>();
  const lightCanvasRef = useRef<HTMLCanvasElement>();
  const fireworksRef = useRef<ReturnType<typeof startFireworks>>();
  const { width, height } = useWindowSize();
  const pixelRatio = Math.min(useDevicePixelRatio(), MAX_PIXEL_RATIO);

  const isOpen = Boolean(year);
  const renderingYear = useCurrentOrPrev(year, true);
  const { ref, shouldRender } = useShowTransition({
    isOpen,
    className: false,
    closeDuration: CLOSE_DURATION,
    withShouldRender: true,
  });

  const balloonSize = Math.round(Math.min(BALLOON_SIZE, width * BALLOON_MAX_WIDTH_RATIO));
  const balloonStickers = useMemo(() => (
    renderingYear ? getNumberStickers(birthdayNumbers, renderingYear) : undefined
  ), [birthdayNumbers, renderingYear]);

  const handleClose = useLastCallback(() => closeNewYear());

  const handleLaunch = useLastCallback((e: React.MouseEvent) => {
    fireworksRef.current?.launch(e.clientX, e.clientY);
  });

  useEffect(() => {
    if (!isOpen) return undefined;

    const timeouts = CONFETTI_DELAYS.map((delay) => (
      window.setTimeout(() => requestConfetti({ withStars: true }), delay)
    ));
    timeouts.push(window.setTimeout(handleClose, CELEBRATION_DURATION));
    const releaseEscKeyListener = captureEscKeyListener(handleClose);

    return () => {
      timeouts.forEach((timeout) => clearTimeout(timeout));
      releaseEscKeyListener();
    };
  }, [handleClose, isOpen]);

  useEffect(() => {
    if (!shouldRender) return undefined;

    const fireworks = startFireworks(canvasRef.current!, lightCanvasRef.current!);
    fireworksRef.current = fireworks;

    return () => {
      fireworks?.stop();
      fireworksRef.current = undefined;
    };
  }, [shouldRender]);

  if (!shouldRender) return undefined;

  return (
    <div ref={ref} className={styles.root} style={`--balloons-delay: ${BALLOON_DELAY}s`}>
      <canvas
        ref={lightCanvasRef}
        className={styles.canvas}
        width={Math.ceil(width * LIGHT_PIXEL_RATIO)}
        height={Math.ceil(height * LIGHT_PIXEL_RATIO)}
        aria-hidden
      />
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        width={width * pixelRatio}
        height={height * pixelRatio}
        onClick={handleLaunch}
        aria-hidden
      />
      <div className={styles.balloons} dir="ltr" aria-hidden>
        {balloonStickers?.map((sticker, i) => (
          <div
            className={styles.balloon}
            style={buildStyle(
              `width: ${balloonSize}px`,
              `height: ${balloonSize}px`,
              `--balloon-delay: ${BALLOON_DELAY + i * BALLOON_STAGGER}s`,
            )}
          >
            <StickerView
              containerRef={ref}
              sticker={sticker}
              size={balloonSize}
              shouldLoop
              forceAlways
            />
          </div>
        ))}
      </div>
      <Button
        className={styles.close}
        round
        size="smaller"
        color="translucent-white"
        iconName="close"
        ariaLabel={lang('Close')}
        onClick={handleClose}
      />
    </div>
  );
};

export default memo(withGlobal<OwnProps>((global): Complete<StateProps> => ({
  birthdayNumbers: global.birthdayNumbers,
}))(NewYearCelebration));
