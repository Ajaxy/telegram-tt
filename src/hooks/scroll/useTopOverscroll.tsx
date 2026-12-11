import { type ElementRef, useEffect, useRef, useSignal } from '@teact';

import { requestMutation } from '../../lib/fasterdom/fasterdom';
import stopEvent from '../../util/stopEvent';
import useEffectWithPrevDeps from '../useEffectWithPrevDeps';
import useLastCallback from '../useLastCallback';

type State = 'overscroll' | 'animating' | 'normal';

type ActiveScrollContext = {
  lastDeltas: number[];
  lastAverageDelta: number;
  isStartedAtTop: boolean;
  isMouseWheel: boolean;
  isIdleAtTop: boolean;
  resetStartTopAt?: number;
  timeout: number | undefined;
};

const LAST_DELTA_COUNT = 7;
const ACTIVE_SCROLL_RESET_TIMEOUT = 100;
const NEW_INPUT_DELTA_THRESHOLD = 7;
const OVERSCROLL_CONTAINER_CLASS = 'no-overscroll';
const NO_TOUCH_CONTAINER_CLASS = 'no-touch';
const TRANSITION_DURATION = 350;
const DRAG_TRIGGER_DISTANCE = 75;
const MOUSE_WHEEL_MIN_DELTA = 40;
const PULL_RESISTANCE = 0.5;
const PULL_RELEASE_DELAY = 600;
const TOUCH_SLOP = 8;

const initialActiveScrollContext: ActiveScrollContext = {
  lastDeltas: new Array(LAST_DELTA_COUNT).fill(0),
  lastAverageDelta: 0,
  isStartedAtTop: false,
  isMouseWheel: false,
  isIdleAtTop: false,
  resetStartTopAt: undefined,
  timeout: undefined,
};

export default function useTopOverscroll({
  containerRef,
  isOverscrolled,
  isDisabled,
  pullDistance,
  mouseWheelNotches = 1,
  onPull,
  onOverscroll,
  onReset,
}: {
  containerRef: ElementRef<HTMLDivElement>;
  isOverscrolled?: boolean;
  // Overscroll triggers once a pull covers this distance, reporting the progress to `onPull` until then
  pullDistance?: number;
  mouseWheelNotches?: number;
  onPull?: (distance: number, isAnimated?: boolean) => void;
  onOverscroll?: AnyToVoidFunction;
  onReset?: AnyToVoidFunction;
  isDisabled?: boolean;
},
) {
  const [getState, setState] = useSignal<State>('normal');
  const activeScrollRef = useRef<ActiveScrollContext>({ ...initialActiveScrollContext });
  const transitionTimeoutRef = useRef<number | undefined>();
  const touchStartYRef = useRef<number | undefined>();
  const touchStartXRef = useRef<number | undefined>();
  const isTouchVerticalRef = useRef<boolean | undefined>();
  const pullRef = useRef<{ distance: number; releaseTimeout?: number; lockedUntil?: number }>({ distance: 0 });

  const triggerOverscroll = useLastCallback(() => {
    clearTimeout(transitionTimeoutRef.current);
    setState('overscroll');
    onOverscroll?.();
  });

  const triggerReset = useLastCallback(() => {
    setState('animating');
    transitionTimeoutRef.current = window.setTimeout(() => {
      setState('normal');
    }, TRANSITION_DURATION);
    onReset?.();
  });

  const setPull = useLastCallback((distance: number, isAnimated?: boolean) => {
    const pull = pullRef.current;
    clearTimeout(pull.releaseTimeout);
    // A pull fires once and stays in the normal state, as the caller tracks what it started
    if (distance >= pullDistance!) {
      pull.distance = 0;
      onOverscroll?.();
      return true;
    }

    distance = Math.max(0, distance);
    if (distance === pull.distance) return false;

    pull.distance = distance;
    onPull?.(distance, isAnimated);
    return false;
  });

  const releasePull = useLastCallback(() => {
    setPull(0, true);
  });

  const scheduleResetActiveScroll = useLastCallback((timeout: number) => {
    clearTimeout(activeScrollRef.current.timeout);
    activeScrollRef.current.timeout = window.setTimeout(() => {
      activeScrollRef.current = { ...initialActiveScrollContext };
    }, timeout);
  });

  const handleWheel = useLastCallback((e: WheelEvent) => {
    const container = containerRef.current;
    if (!container || e.defaultPrevented) {
      return;
    }

    const { deltaY } = e;
    const { scrollTop } = container;
    const state = getState();

    const activeScroll = activeScrollRef.current;
    const lastAverageDelta = activeScroll.lastAverageDelta;

    // Touchpads ramp up from small deltas, while a wheel notch starts a burst with a large or line-based delta
    if (activeScroll.lastDeltas.at(-1) === 0) {
      activeScroll.isMouseWheel = e.deltaMode !== WheelEvent.DOM_DELTA_PIXEL
        || Math.abs(deltaY) >= MOUSE_WHEEL_MIN_DELTA;
      activeScroll.isIdleAtTop = scrollTop === 0;
    }

    const isStarting = activeScroll.lastDeltas.at(-1) === 0
      || (activeScroll.resetStartTopAt && Date.now() >= activeScroll.resetStartTopAt);
    if (scrollTop === 0 && isStarting) {
      activeScroll.isStartedAtTop = true;
      activeScroll.resetStartTopAt = undefined;
    }

    const lastDeltas = activeScrollRef.current.lastDeltas.slice(); // Copy
    lastDeltas.push(deltaY);
    if (lastDeltas.length > LAST_DELTA_COUNT) {
      lastDeltas.shift();
    }
    activeScrollRef.current.lastDeltas = lastDeltas;
    const currentAverageDelta = lastDeltas.reduce((a, b) => a + b, 0) / lastDeltas.length;
    activeScrollRef.current.lastAverageDelta = currentAverageDelta;

    const isNewInput = Math.abs(currentAverageDelta) - Math.abs(lastAverageDelta) > NEW_INPUT_DELTA_THRESHOLD;

    scheduleResetActiveScroll(ACTIVE_SCROLL_RESET_TIMEOUT);

    if (pullDistance && state === 'normal') {
      // Zoom and sideways scrolling don't pull
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(deltaY)) return;
      // The rest of a gesture that refreshed doesn't pull, timed by events as a busy main thread delays them
      if (e.timeStamp < (pullRef.current.lockedUntil ?? 0)) {
        pullRef.current.lockedUntil = e.timeStamp + PULL_RELEASE_DELAY;
        return;
      }

      const { distance } = pullRef.current;
      // Momentum that reaches the top doesn't pull, unless new input joins it
      const canStartPull = deltaY < 0 && scrollTop === 0
        && (activeScroll.isIdleAtTop || (activeScroll.isStartedAtTop && isNewInput));
      if (!distance && !canStartPull) return;

      // Scrolling down collapses the pull, so the listener can stay passive
      if (deltaY >= 0) {
        releasePull();
        return;
      }

      const { isMouseWheel } = activeScroll;
      const step = isMouseWheel ? pullDistance / mouseWheelNotches : -deltaY * PULL_RESISTANCE;
      if (setPull(distance + step, isMouseWheel)) pullRef.current.lockedUntil = e.timeStamp + PULL_RELEASE_DELAY;
      if (pullRef.current.distance) {
        pullRef.current.releaseTimeout = window.setTimeout(releasePull, PULL_RELEASE_DELAY);
      }
      return;
    }

    // If we're at the top and scrolling up
    if (scrollTop === 0 && deltaY < 0 && state !== 'overscroll') {
      if (!activeScroll.resetStartTopAt) {
        // Schedule delta reset, so we would respond to new input with `isStartedAtTop` flag set
        activeScroll.resetStartTopAt = Date.now() + ACTIVE_SCROLL_RESET_TIMEOUT;
      }

      // Only trigger overscroll on new input, ignore momentum events
      if (isNewInput && activeScroll.isStartedAtTop) {
        triggerOverscroll();
      }
      return;
    }

    // Ignore scroll events during collapse animation
    if (state === 'animating' && deltaY > 0) {
      stopEvent(e);
      return;
    }

    // If we're overscrolled, any down wheel event should reset
    if (state === 'overscroll' && deltaY > 0) {
      triggerReset();
      stopEvent(e);
      return;
    }
  });

  const handleTouchStart = useLastCallback((e: TouchEvent) => {
    const container = containerRef.current;
    if (!container || e.touches.length !== 1) return;

    const { scrollTop } = container;
    const state = getState();

    // Register touch start position when at top or in overscroll state
    if (scrollTop === 0 || state === 'overscroll') {
      touchStartYRef.current = e.touches[0].clientY;
      touchStartXRef.current = e.touches[0].clientX;
      isTouchVerticalRef.current = undefined;
    }
  });

  const handleTouchMove = useLastCallback((e: TouchEvent) => {
    const container = containerRef.current;
    const startY = touchStartYRef.current;
    if (!container || startY === undefined || e.touches.length !== 1) return;

    const { scrollTop } = container;
    const state = getState();
    const currentY = e.touches[0].clientY;
    const deltaY = currentY - startY;

    if (state === 'animating') {
      return;
    }

    if (pullDistance && state === 'normal') {
      // The axis is settled once past the slop, and a sideways swipe belongs to the tabs, not to the pull
      const deltaX = e.touches[0].clientX - touchStartXRef.current!;
      if (isTouchVerticalRef.current === undefined) {
        if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) <= TOUCH_SLOP) return;
        isTouchVerticalRef.current = Math.abs(deltaY) > Math.abs(deltaX);
      }
      if (!isTouchVerticalRef.current) {
        touchStartYRef.current = undefined;
        releasePull();
        return;
      }

      if (setPull(scrollTop === 0 ? deltaY * PULL_RESISTANCE : 0)) touchStartYRef.current = undefined;
      return;
    }

    // If we're at the top and dragging down by more than trigger distance
    if (scrollTop === 0 && deltaY > DRAG_TRIGGER_DISTANCE && state !== 'overscroll') {
      triggerOverscroll();
      touchStartYRef.current = undefined; // Reset to prevent multiple triggers
      return;
    }

    // If we're overscrolled and dragging up by more than trigger distance, reset
    if (state === 'overscroll' && deltaY < -DRAG_TRIGGER_DISTANCE) {
      triggerReset();
      touchStartYRef.current = undefined; // Reset to prevent multiple triggers
      return;
    }
  });

  const handleTouchEnd = useLastCallback(() => {
    touchStartYRef.current = undefined;
    if (pullDistance) releasePull();
  });

  useEffect(() => {
    const container = containerRef.current;
    if (isDisabled || !container) return;
    requestMutation(() => {
      container.classList.add(OVERSCROLL_CONTAINER_CLASS);
    });

    return () => {
      requestMutation(() => {
        container.classList.remove(OVERSCROLL_CONTAINER_CLASS);
      });
    };
  }, [containerRef, isDisabled]);

  useEffect(() => {
    const container = containerRef.current;
    if (isDisabled || !container) return;
    requestMutation(() => {
      container.classList.toggle(NO_TOUCH_CONTAINER_CLASS, getState() !== 'normal');
    });

    return () => {
      requestMutation(() => {
        container.classList.remove(NO_TOUCH_CONTAINER_CLASS);
      });
    };
  }, [containerRef, isDisabled, getState]);

  useEffectWithPrevDeps(([prevIsOverscrolled]) => {
    if (prevIsOverscrolled === isOverscrolled) return;
    if (!isOverscrolled && getState() === 'animating') {
      return; // We're animating towards this state
    }

    setState(isOverscrolled ? 'overscroll' : 'normal');
  }, [isOverscrolled, getState, setState]);

  useEffect(() => {
    const container = containerRef.current;
    const pull = pullRef.current;
    if (isDisabled || !container) {
      return undefined;
    }

    container.addEventListener('wheel', handleWheel, { passive: getState() === 'normal' });
    container.addEventListener('touchstart', handleTouchStart, { passive: true });
    container.addEventListener('touchmove', handleTouchMove, { passive: true });
    container.addEventListener('touchend', handleTouchEnd, { passive: true });
    container.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      container.removeEventListener('wheel', handleWheel);
      container.removeEventListener('touchstart', handleTouchStart);
      container.removeEventListener('touchmove', handleTouchMove);
      container.removeEventListener('touchend', handleTouchEnd);
      container.removeEventListener('touchcancel', handleTouchEnd);

      const activeScroll = activeScrollRef.current;
      if (activeScroll?.timeout) clearTimeout(activeScroll.timeout);
      clearTimeout(pull.releaseTimeout);
    };
  }, [containerRef, handleWheel, handleTouchStart, handleTouchMove, handleTouchEnd, getState, isDisabled]);
}
