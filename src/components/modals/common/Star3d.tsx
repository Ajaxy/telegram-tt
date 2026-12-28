import { memo, useLayoutEffect, useRef } from '@teact';

import type { StarColor } from '../../../lib/star3d/renderer';

import { selectShouldLoopStickers, selectTheme } from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import { REM } from '../../common/helpers/mediaDimensions';

import useSelector from '../../../hooks/data/useSelector';
import useFlag from '../../../hooks/useFlag';
import useIsDarkModal from '../../../hooks/useIsDarkModal';
import { useStateRef } from '../../../hooks/useStateRef';
import useDevicePixelRatio from '../../../hooks/window/useDevicePixelRatio';

import styles from './Star3d.module.scss';

import GoldPreview from '../../../assets/models/star3d/gold.webp';
import PurpleDarkPreview from '../../../assets/models/star3d/purpleDark.webp';
import PurpleLightPreview from '../../../assets/models/star3d/purpleLight.webp';

type OwnProps = {
  color: StarColor;
  className?: string;
  onUnavailable: NoneToVoidFunction;
};

const STAR_SIZE = 8.5 * REM;
// The turning star needs room around it
const CANVAS_SIZE = 1.5 * STAR_SIZE;
const GLOW_DURATION = 560;
const WEBGL_ATTRIBUTES: WebGLContextAttributes = {
  powerPreference: 'low-power',
  failIfMajorPerformanceCaveat: true,
};

const Star3d = ({ color, className, onUnavailable }: OwnProps) => {
  const rootRef = useRef<HTMLDivElement>();
  const fieldRef = useRef<HTMLCanvasElement>();
  const glowRef = useRef<HTMLDivElement>();
  const canvasRef = useRef<HTMLCanvasElement>();

  const shouldAnimate = useSelector(selectShouldLoopStickers);
  const theme = useSelector(selectTheme);
  const isDarkModal = useIsDarkModal(true);
  const isDark = isDarkModal || theme === 'dark';
  const isDarkRef = useStateRef(isDark);
  const pixelRatio = useDevicePixelRatio();
  const [isReady, markReady, unmarkReady] = useFlag();

  useLayoutEffect(() => {
    if (!shouldAnimate) return undefined;

    const canvas = canvasRef.current!;
    const gl = canvas.getContext('webgl', WEBGL_ATTRIBUTES);
    if (!gl) {
      onUnavailable();
      return undefined;
    }

    let teardown: NoneToVoidFunction | undefined;
    let isCancelled = false;

    import('../../../lib/star3d').then(({ setupStar3d }) => {
      if (isCancelled) return;

      teardown = setupStar3d({
        gl,
        canvas,
        fieldCanvas: fieldRef.current!,
        hoverElement: rootRef.current!,
        color,
        starSize: STAR_SIZE,
        getIsDark: () => isDarkRef.current,
        onReady: markReady,
        onLost: unmarkReady,
        onTap: () => pulseGlow(glowRef.current!),
      });
    }, onUnavailable);

    return () => {
      isCancelled = true;
      teardown?.();
      // Browsers keep only a few contexts alive, and an abandoned one waits for garbage collection
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      unmarkReady();
    };
  }, [shouldAnimate, color, isDarkRef, onUnavailable]);

  const canvasSize = Math.round(CANVAS_SIZE * pixelRatio);

  return (
    <div ref={rootRef} className={buildClassName(styles.root, className)} aria-hidden="true">
      {shouldAnimate && <canvas ref={fieldRef} className={styles.field} />}
      <div
        ref={glowRef}
        className={buildClassName(
          styles.glow,
          isDark && styles.glowDark,
          color === 'gold' && styles.glowGold,
        )}
      />
      <img
        src={color === 'gold' ? GoldPreview : isDark ? PurpleDarkPreview : PurpleLightPreview}
        alt=""
        draggable={false}
        className={buildClassName(styles.star, styles.preview, isReady && styles.previewHidden)}
      />
      {shouldAnimate && (
        <canvas
          ref={canvasRef}
          width={canvasSize}
          height={canvasSize}
          className={buildClassName(styles.star, styles.canvas, isReady && styles.canvasReady)}
        />
      )}
    </div>
  );
};

function pulseGlow(glow: HTMLElement) {
  glow.animate([
    { opacity: getComputedStyle(glow).opacity, easing: 'cubic-bezier(0.25, 1, 0.5, 1)' },
    { opacity: 1, offset: 0.25, easing: 'cubic-bezier(0.45, 0, 0.55, 1)' },
    { opacity: 0 },
  ], { duration: GLOW_DURATION });
}

export default memo(Star3d);
