import { memo, useEffect, useRef } from '../../../lib/teact/teact';
import { getGlobal } from '../../../global';

import { requestMeasure, requestMutation } from '../../../lib/fasterdom/fasterdom';
import { selectCanAnimateInterface } from '../../../global/selectors';
import { getPropertyHexColor } from '../../../util/themeStyle';
import { createSpeechHeroRenderer, HERO_HEIGHT, type SpeechHeroRenderer } from './helpers/speechHeroGpu';

import useLang from '../../../hooks/useLang';

import Icon from '../../common/icons/Icon';

import styles from './SpeechInfoHero.module.scss';

const WORDS_SPEED = 55; // Units of the hero per second
const STILL_TIME = 1.5; // The frame shown without animations

// The voice turning into text over the microphone, as on top of the Android and iOS sheets. Without WebGPU, only the
// circle and the words are left.
const SpeechInfoHero = () => {
  const lang = useLang();
  const rootRef = useRef<HTMLDivElement>();
  const canvasRef = useRef<HTMLCanvasElement>();
  const wordsRef = useRef<HTMLDivElement>();

  useEffect(() => {
    const root = rootRef.current!;
    const canvas = canvasRef.current!;
    const words = wordsRef.current!;

    const hex = getPropertyHexColor(getComputedStyle(root), '--color-primary') || '#3390ec';
    const accent = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
    const isDay = document.documentElement.classList.contains('theme-light');
    const canAnimate = selectCanAnimateInterface(getGlobal());
    const start = performance.now();

    let renderer: SpeechHeroRenderer | undefined;
    let isActive = true;
    let wordsWidth = 0;

    // One frame per update pass: a measure, then its writes, then the next frame's measure
    const draw = () => {
      if (!isActive) return;

      const time = canAnimate ? (performance.now() - start) / 1000 : STILL_TIME;
      wordsWidth ||= (words.firstElementChild as HTMLElement).offsetWidth;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;

      requestMutation(() => {
        if (!isActive) return;

        // The words come out of the circle to the right, two copies in a row
        if (wordsWidth) {
          const scale = height / HERO_HEIGHT;
          words.style.transform = `translateX(${((time * WORDS_SPEED * scale) % wordsWidth) - wordsWidth}px)`;
        }

        renderer?.draw(time, width, height);
        if (canAnimate) requestMeasure(draw);
      });
    };

    void createSpeechHeroRenderer(canvas, accent, isDay, () => {
      renderer?.destroy();
      renderer = undefined;
    }).then((created) => {
      if (!isActive) {
        created?.destroy();
        return;
      }

      renderer = created;
      if (!canAnimate) requestMeasure(draw);
    });

    requestMeasure(draw);

    return () => {
      isActive = false;
      renderer?.destroy();
    };
  }, []);

  const text = `${lang('SpeechInfoSample')} · `;

  return (
    <div ref={rootRef} className={styles.root} aria-hidden>
      <canvas ref={canvasRef} className={styles.canvas} />
      <div className={styles.words}>
        <div ref={wordsRef} className={styles.track}>
          <span>{text}</span>
          <span>{text}</span>
        </div>
      </div>
      <div className={styles.circle}>
        <Icon name="microphone" />
      </div>
    </div>
  );
};

export default memo(SpeechInfoHero);
