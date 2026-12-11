import type { ElementRef } from '../../../lib/teact/teact';
import { useLayoutEffect, useRef } from '../../../lib/teact/teact';

import { SETTLE_EASING } from './helpers/motion';

import { useStateRef } from '../../../hooks/useStateRef';
import useSyncEffect from '../../../hooks/useSyncEffect';

const SWAP_OPTIONS: KeyframeAnimationOptions = { duration: 320, easing: SETTLE_EASING };
const SWAP_IN_FRAMES: Keyframe[] = [
  { opacity: 0, translate: '0 0.375rem' },
  { opacity: 1, translate: '0 0' },
];
const SWAP_OUT_FRAMES: Keyframe[] = [
  { opacity: 1, translate: '0 0' },
  { opacity: 0, translate: '0 -0.375rem' },
];
const COPY_ANIMATION_DELAY = '-3600s';

// The lines change their wording with `state`: each new wording fades in from slightly below, while a copy of the old
// one fades out above it. The copy is taken out of the flow right before its line, so it stays where the line starts,
// and the parent of a line needs `position: relative` for the copy to wrap at the width of the line. A `state` of
// `undefined` stands for lines that are not shown, so lines that appear do so in their wording rather than swap into
// it. An inline line needs `display: inline-block`, as a plain inline box takes no transform.
export default function useLineSwap(
  state: string | boolean | undefined, lineRefs: ElementRef<HTMLElement>[], noAnimation?: boolean,
) {
  const lineRefsRef = useStateRef(lineRefs);
  const oldLinesRef = useRef<(Node | undefined)[]>();

  // Runs while the DOM still shows the old wording
  useSyncEffect(([prevState]) => {
    if (noAnimation || prevState === undefined || state === undefined || prevState === state) return;

    oldLinesRef.current = lineRefsRef.current.map(({ current }) => current?.cloneNode(true));
  }, [state, noAnimation, lineRefsRef]);

  useLayoutEffect(() => {
    const oldLines = oldLinesRef.current;
    oldLinesRef.current = undefined;

    oldLines?.forEach((oldLine, i) => {
      const line = lineRefsRef.current[i].current;
      if (!(oldLine instanceof HTMLElement) || !line) return;

      oldLine.setAttribute('aria-hidden', 'true');
      Object.assign(oldLine.style, { position: 'absolute', pointerEvents: 'none' });
      // CSS animations restart in a copy, so they start long ago and show the end the line showed
      [oldLine, ...oldLine.querySelectorAll<HTMLElement>('*')].forEach(({ style }) => {
        style.animationDelay = COPY_ANIMATION_DELAY;
      });
      line.before(oldLine);
      line.animate(SWAP_IN_FRAMES, SWAP_OPTIONS);
      oldLine.animate(SWAP_OUT_FRAMES, SWAP_OPTIONS).onfinish = () => oldLine.remove();
    });
  }, [state, lineRefsRef]);
}
