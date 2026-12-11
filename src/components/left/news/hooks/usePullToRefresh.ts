import type { ElementRef } from '../../../../lib/teact/teact';
import { useEffect, useRef, useState } from '../../../../lib/teact/teact';
import { addExtraClass, removeExtraClass, toggleExtraClass } from '../../../../lib/teact/teact-dom';
import { addCallback, removeCallback } from '../../../../lib/teact/teactn';

import { requestMutation } from '../../../../lib/fasterdom/fasterdom';
import { waitForTransitionEnd } from '../../../../util/cssAnimationEndListeners';
import { onTickEnd } from '../../../../util/schedulers';

import useTopOverscroll from '../../../../hooks/scroll/useTopOverscroll';
import useLastCallback from '../../../../hooks/useLastCallback';

const TRIGGER_OFFSET = 72;
const MOUSE_WHEEL_NOTCHES = 4;
const HIDE_FALLBACK_DURATION = 300;

export default function usePullToRefresh({
  containerRef,
  indicatorRef,
  isDisabled,
  animatingClassName,
  refreshingClassName,
  getIsLoading,
  onRefresh,
}: {
  containerRef: ElementRef<HTMLDivElement>;
  indicatorRef: ElementRef<HTMLDivElement>;
  isDisabled?: boolean;
  animatingClassName: string;
  refreshingClassName: string;
  getIsLoading: () => boolean;
  onRefresh: NoneToVoidFunction;
}) {
  const [finishCount, setFinishCount] = useState(0);
  const isTriggeredRef = useRef(false);
  const loadingCallbackRef = useRef<NoneToVoidFunction>();

  const setOffset = useLastCallback((offset: number, isAnimated?: boolean) => {
    const container = containerRef.current!;

    requestMutation(() => {
      toggleExtraClass(container, animatingClassName, Boolean(isAnimated));
      if (!isAnimated) {
        removeExtraClass(container, refreshingClassName);
      }

      if (!offset) {
        container.style.removeProperty('--pull-offset');
        container.style.removeProperty('--pull-progress');
        return;
      }

      container.style.setProperty('--pull-offset', `${offset}px`);
      container.style.setProperty('--pull-progress', String(offset / TRIGGER_OFFSET));
    });
  });

  // A loading feed doesn't pull, as a second refresh would only queue behind it
  const handlePull = useLastCallback((offset: number, isAnimated?: boolean) => {
    if (!isTriggeredRef.current) setOffset(getIsLoading() ? 0 : offset, isAnimated);
  });

  const finish = useLastCallback(() => {
    const loadingCallback = loadingCallbackRef.current!;
    loadingCallbackRef.current = undefined;
    onTickEnd(() => removeCallback(loadingCallback));
    setFinishCount((count) => count + 1);
  });

  // The refresh ends with its load, queued ones included, whether or not a render saw it running
  const handleOverscroll = useLastCallback(() => {
    if (isTriggeredRef.current) return;
    if (getIsLoading()) {
      setOffset(0, true);
      return;
    }
    isTriggeredRef.current = true;

    const container = containerRef.current!;
    requestMutation(() => {
      addExtraClass(container, refreshingClassName);
    });
    setOffset(TRIGGER_OFFSET, true);
    onRefresh();

    const handleGlobalChange = () => {
      if (loadingCallbackRef.current !== handleGlobalChange || getIsLoading()) return;

      finish();
    };
    loadingCallbackRef.current = handleGlobalChange;
    addCallback(handleGlobalChange);
  });

  useTopOverscroll({
    containerRef,
    isDisabled,
    pullDistance: TRIGGER_OFFSET,
    mouseWheelNotches: MOUSE_WHEEL_NOTCHES,
    onPull: handlePull,
    onOverscroll: handleOverscroll,
  });

  useEffect(() => {
    if (!finishCount) return;

    isTriggeredRef.current = false;
    setOffset(0, true);

    const container = containerRef.current!;
    waitForTransitionEnd(indicatorRef.current!, () => {
      if (isTriggeredRef.current) return;

      requestMutation(() => {
        removeExtraClass(container, refreshingClassName);
      });
    }, 'opacity', HIDE_FALLBACK_DURATION);
  }, [containerRef, finishCount, indicatorRef, refreshingClassName]);

  useEffect(() => () => {
    if (loadingCallbackRef.current) {
      removeCallback(loadingCallbackRef.current);
    }
  }, []);
}
