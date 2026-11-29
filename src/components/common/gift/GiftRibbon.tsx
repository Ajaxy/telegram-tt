import { memo, useEffect, useRef } from '../../../lib/teact/teact';
import { withGlobal } from '../../../global';

import type { ThemeKey } from '../../../types';

import { requestMeasure, requestMutation } from '../../../lib/fasterdom/fasterdom';
import { selectTheme } from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import buildStyle from '../../../util/buildStyle';

import useUniqueId from '../../../hooks/useUniqueId';

import styles from './GiftRibbon.module.scss';

const COLORS = {
  red: [['#FF5B54', '#ED1C26'], ['#653633', '#532224']],
  blue: [['#6ED2FF', '#34A4FC'], ['#344F5A', '#152E42']],
  purple: [['#E367D7', '#757BF6'], ['#E367D7', '#757BF6']],
  green: [['#52D553', '#4BB121'], ['#52D553', '#4BB121']],
  orange: [['#D48F23', '#BE7E15'], ['#D48F23', '#BE7E15']],
} as const;
type ColorKey = keyof typeof COLORS;

const COLOR_KEYS = new Set(Object.keys(COLORS) as ColorKey[]);
type GradientColor = readonly [string, string];

const DEFAULT_SIZE = 56;
const TEXT_OFFSET_RATIO = 6 / DEFAULT_SIZE;
// 40 of the 48 dp of the Android ribbon
const MAX_TEXT_WIDTH_RATIO = 48 / DEFAULT_SIZE;
const SCALE_PROPERTY = '--ribbon-scale';

// A text is measured once, and every ribbon with the same text, size and font reuses the result
const scaleByKey = new Map<string, number>();

type OwnProps = {
  color: ColorKey | GradientColor | (string & {});
  text: string;
  size?: number;
  className?: string;
  textClassName?: string;
  // Shrinks a long text to the band, as in the Android app
  shouldFitText?: boolean;
};

type StateProps = {
  theme: ThemeKey;
};

const GiftRibbon = ({
  text, color, size = DEFAULT_SIZE, className, textClassName, shouldFitText, theme,
}: OwnProps & StateProps) => {
  const textRef = useRef<HTMLDivElement>();
  const randomId = useUniqueId();
  const validSvgRandomId = `svg-${randomId}`; // ID must start with a letter

  const colorKey = COLOR_KEYS.has(color as ColorKey) ? color as ColorKey : undefined;

  const isDarkTheme = theme === 'dark';

  const gradientColor: GradientColor | undefined
    = Array.isArray(color)
      ? color as GradientColor
      : colorKey
        ? COLORS[colorKey][isDarkTheme ? 1 : 0]
        : undefined;

  const solidColor = typeof color === 'string' ? color : undefined;
  const startColor = gradientColor ? gradientColor[0] : solidColor;
  const endColor = gradientColor ? gradientColor[1] : solidColor;

  const textOffset = Math.round(size * TEXT_OFFSET_RATIO);
  const fitKey = shouldFitText ? `${size}:${textClassName ?? ''}:${text}` : undefined;
  const scale = fitKey ? scaleByKey.get(fitKey) : undefined;

  useEffect(() => {
    if (!fitKey || scale !== undefined) return;

    requestMeasure(() => {
      const element = textRef.current;
      if (!element) return;

      const measured = Math.min(1, (size * MAX_TEXT_WIDTH_RATIO) / element.offsetWidth);
      scaleByKey.set(fitKey, measured);

      requestMutation(() => {
        element.style.setProperty(SCALE_PROPERTY, String(measured));
      });
    });
  }, [fitKey, scale, size]);

  return (
    <div className={buildClassName(styles.root, className)} style={`width: ${size}px; height: ${size}px`}>
      <svg className={styles.ribbon} width={size} height={size} viewBox="0 0 56 56" fill="none" aria-hidden="true">
        <path d="M52.4851 26.4853L29.5145 3.51472C27.2641 1.26428 24.2119 0 21.0293 0H2.82824C1.04643 0 0.154103 2.15429 1.41403 3.41422L52.5856 54.5858C53.8455 55.8457 55.9998 54.9534 55.9998 53.1716V34.9706C55.9998 31.788 54.7355 28.7357 52.4851 26.4853Z" fill={`url(#${validSvgRandomId})`} />
        <defs>
          <linearGradient id={validSvgRandomId} x1="27.9998" y1="1" x2="27.9998" y2="55" gradientUnits="userSpaceOnUse">
            <stop style={`stop-color: ${startColor}`} />
            <stop offset="1" style={`stop-color: ${endColor}`} />
          </linearGradient>
        </defs>
      </svg>
      <div
        ref={textRef}
        className={buildClassName(styles.text, textClassName)}
        style={buildStyle(
          `transform: translate(-50%, -50%) translate(${textOffset}px, ${-textOffset}px) rotate(45deg)`
          + ` scale(var(${SCALE_PROPERTY}, 1))`,
          scale !== undefined && `${SCALE_PROPERTY}: ${scale}`,
        )}
      >
        {text}
      </div>
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    return {
      theme: selectTheme(global),
    };
  },
)(GiftRibbon));
