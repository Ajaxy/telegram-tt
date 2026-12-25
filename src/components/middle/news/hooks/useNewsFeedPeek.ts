import type { ElementRef } from '../../../../lib/teact/teact';
import { useEffect, useRef, useState } from '../../../../lib/teact/teact';
import { getGlobal } from '../../../../global';

import { ANIMATION_LEVEL_MAX } from '../../../../config';
import { requestForcedReflow, requestMeasure, requestMutation } from '../../../../lib/fasterdom/fasterdom';
import { selectCanAnimateInterface } from '../../../../global/selectors';
import { selectSharedSettings } from '../../../../global/selectors/sharedState';
import { IS_TOUCH_ENV } from '../../../../util/browser/windowEnvironment';
import { type SearchResultKey } from '../../../../util/keys/searchResultKey';
import { getIsFullMediaShown } from '../helpers/getIsFullMediaShown';

import useFlag from '../../../../hooks/useFlag';
import useLastCallback from '../../../../hooks/useLastCallback';
import useLayoutEffectWithPrevDeps from '../../../../hooks/useLayoutEffectWithPrevDeps';
import { useStateRef } from '../../../../hooks/useStateRef';

type AdPeekKey = `${typeof PEEK_AD_KEY_PREFIX}${string}`;
export type NewsFeedPeekKey = SearchResultKey | AdPeekKey;
type Peek = { key: NewsFeedPeekKey; isTappable?: boolean; isClosing?: boolean };
type Switch = { fromHeight: number; leaving: HTMLElement };

// A slow click opens the post instead of flashing the peek
const HOLD_DELAY = 300;
const MOVE_TOLERANCE = 6;
const MEDIA_WAIT = 300;
const SCALE = 0.08;
const ARRIVE_DURATION = 240;
const REDUCED_ARRIVE_DURATION = 180;
const AWAY_DURATION = 120;
const SWITCH_DURATION = 260;
const SWITCH_OUT_DURATION = 90;
const SWITCH_IN_SCALE = 0.97;
const ARRIVE_EASING = 'cubic-bezier(0.2, 0, 0, 1)';
const AWAY_EASING = 'ease-in';
const TARGET_SELECTOR = '[data-news-key]:not([data-news-dismissed]), [data-feed-ad-id]';

export const PEEK_AD_KEY_PREFIX = 'ad_';

export default function useNewsFeedPeek({
  containerRef,
  layerRef,
  cardRef,
  leavingRef,
  isEnabled,
  peekableKeys,
  onOpen,
}: {
  containerRef: ElementRef<HTMLDivElement>;
  layerRef: ElementRef<HTMLDivElement>;
  cardRef: ElementRef<HTMLDivElement>;
  leavingRef: ElementRef<HTMLDivElement>;
  isEnabled: boolean;
  peekableKeys: Set<NewsFeedPeekKey>;
  onOpen: (key: SearchResultKey) => void;
}) {
  const [peek, setPeek] = useState<Peek>();
  const [isReady, markReady, unmarkReady] = useFlag();
  const [isOverflowing, setIsOverflowing] = useState(false);
  const peekRef = useStateRef(peek);
  const isReadyRef = useStateRef(isReady);
  const switchRef = useRef<Switch>();
  const heightAnimationRef = useRef<Animation>();
  const closingRef = useRef<Animation[]>();

  const showPeek = useLastCallback((key: NewsFeedPeekKey, isTappable?: boolean) => {
    const current = peekRef.current;
    if (current?.key === key && !current.isClosing) return;

    closingRef.current?.forEach((animation) => animation.cancel());
    closingRef.current = undefined;

    const card = cardRef.current;
    const isSwitching = Boolean(current && !current.isClosing && isReadyRef.current && card);
    if (isSwitching && getCanAnimate()) {
      switchRef.current = {
        fromHeight: card!.offsetHeight,
        leaving: card!.firstElementChild!.cloneNode(true) as HTMLElement,
      };
    }

    setPeek({ key, isTappable });
    if (!isSwitching) unmarkReady();
  });

  const hidePeek = useLastCallback(() => {
    const current = peekRef.current;
    if (!current || current.isClosing) return;

    if (!isReadyRef.current || !getCanAnimate()) {
      setPeek(undefined);
      return;
    }

    setPeek({ ...current, isClosing: true });
  });

  const handleContextMenuToggle = useLastCallback((key: SearchResultKey, isOpen: boolean) => {
    if (isOpen) {
      showPeek(key, true);
    } else if (peekRef.current?.key === key) {
      hidePeek();
    }
  });

  const peekKey = peek?.key;

  useEffect(() => {
    if (!isEnabled) {
      setPeek(undefined);
    } else if (peekKey && !peekableKeys.has(peekKey)) {
      hidePeek();
    }
  }, [isEnabled, peekKey, peekableKeys, hidePeek]);

  const isShownPeek = Boolean(peekKey && !peek?.isClosing);
  useEffect(() => {
    const win = containerRef.current?.ownerDocument.defaultView;
    if (!isShownPeek || !win) return undefined;

    win.addEventListener('blur', hidePeek);
    return () => win.removeEventListener('blur', hidePeek);
  }, [isShownPeek, containerRef, hidePeek]);

  useEffect(() => {
    if (!peekKey || isReady) return undefined;

    const startedAt = performance.now();
    let isCancelled = false;
    const check = () => requestMeasure(() => {
      if (isCancelled) return;

      const card = cardRef.current;
      const isLoaded = !card || Array.from(card.querySelectorAll('.media-inner')).every(getIsFullMediaShown);
      // A measure asked for from a measure runs in the next frame
      if (!isLoaded && performance.now() - startedAt < MEDIA_WAIT) {
        check();
        return;
      }

      setIsOverflowing(Boolean(card && card.scrollHeight > card.clientHeight));
      markReady();
    });
    check();

    return () => {
      isCancelled = true;
    };
  }, [peekKey, isReady, cardRef]);

  useLayoutEffectWithPrevDeps(([prevPeekKey, prevIsReady]) => {
    const layer = layerRef.current;
    const card = cardRef.current;
    if (!peekKey || !isReady || !layer || !card) return;

    const switching = switchRef.current;
    switchRef.current = undefined;

    if (!prevIsReady) {
      if (!getCanAnimate()) return;

      const timing = { duration: getArriveDuration(), easing: ARRIVE_EASING };
      layer.animate([{ opacity: 0 }, { opacity: 1 }], timing);
      card.animate([{ opacity: 0, transform: getScale(SCALE) }, { opacity: 1, transform: 'none' }], timing);
      return;
    }

    if (peekKey === prevPeekKey) return;

    if (!switching) {
      requestMeasure(() => setIsOverflowing(card.scrollHeight > card.clientHeight));
      return;
    }

    // A switch still running would hold the card at its height and add its leaving post to the overflow
    heightAnimationRef.current?.cancel();
    leavingRef.current?.replaceChildren();

    // The new post's height is known only after this render, and the switch starts in its frame
    requestForcedReflow(() => {
      const toHeight = card.offsetHeight;
      const isCardOverflowing = card.scrollHeight > card.clientHeight;

      return () => {
        setIsOverflowing(isCardOverflowing);
        heightAnimationRef.current = card.animate(
          [{ height: `${switching.fromHeight}px` }, { height: `${toHeight}px` }],
          { duration: SWITCH_DURATION, easing: ARRIVE_EASING },
        );

        const { leaving } = switching;
        leavingRef.current?.append(leaving);
        leaving.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: SWITCH_OUT_DURATION, easing: AWAY_EASING, fill: 'forwards',
        }).finished.then(() => leaving.remove(), () => leaving.remove());

        card.firstElementChild?.animate([
          { opacity: 0, transform: getScale(1 - SWITCH_IN_SCALE) },
          { opacity: 1, transform: 'none' },
        ], {
          duration: SWITCH_DURATION - SWITCH_OUT_DURATION,
          delay: SWITCH_OUT_DURATION,
          easing: ARRIVE_EASING,
          fill: 'backwards',
        });
      };
    });
  }, [peekKey, isReady, layerRef, cardRef, leavingRef]);

  useLayoutEffectWithPrevDeps(([prevPeek]) => {
    const layer = layerRef.current;
    const card = cardRef.current;
    if (!peek?.isClosing || prevPeek === peek || !layer || !card) return;

    const timing = { duration: AWAY_DURATION, easing: AWAY_EASING, fill: 'forwards' as const };
    const away = card.animate([
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: getScale(SCALE / 2) },
    ], timing);
    closingRef.current = [layer.animate([{ opacity: 1 }, { opacity: 0 }], timing), away];

    away.finished.then(() => {
      if (peekRef.current === peek) setPeek(undefined);
    }, () => undefined);
  }, [peek, layerRef, cardRef, peekRef]);

  useEffect(() => {
    const container = containerRef.current;
    if (!isEnabled || IS_TOUCH_ENV || !container) return undefined;

    const doc = container.ownerDocument;
    const win = doc.defaultView!;
    let release: NoneToVoidFunction | undefined;

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const element = target.closest<HTMLElement>(TARGET_SELECTOR);
      if (e.button !== 0 || e.buttons > 1 || !element || !container.contains(element)
        || target.closest('[data-nested-control]')) {
        return;
      }

      const key = getPeekKey(element);
      const { clientX: startX, clientY: startY } = e;
      let isShown = false;

      const timeout = win.setTimeout(() => {
        isShown = true;
        requestMutation(() => doc.body.classList.add('no-selection'));
        win.getSelection()?.removeAllRanges();
        showPeek(key);
      }, HOLD_DELAY);

      const handleMove = (moveEvent: MouseEvent) => {
        if (!isShown) {
          if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) > MOVE_TOLERANCE) release?.();
          return;
        }

        const over = (moveEvent.target as HTMLElement).closest?.<HTMLElement>(TARGET_SELECTOR);
        if (over && container.contains(over)) showPeek(getPeekKey(over));
      };

      // Firefox drags images natively, which takes the pointer away from the peek
      const handleDragStart = (dragEvent: DragEvent) => {
        if (isShown) {
          dragEvent.preventDefault();
        } else {
          release?.();
        }
      };

      release = () => {
        win.clearTimeout(timeout);
        doc.removeEventListener('mousemove', handleMove);
        doc.removeEventListener('mouseup', release!, true);
        doc.removeEventListener('dragstart', handleDragStart, true);
        win.removeEventListener('blur', release!);
        release = undefined;
        if (!isShown) return;

        // The click that ends the hold must not open the card under the pointer
        swallowNextClick(doc);
        requestMutation(() => doc.body.classList.remove('no-selection'));
        hidePeek();
      };

      doc.addEventListener('mousemove', handleMove);
      doc.addEventListener('mouseup', release, true);
      doc.addEventListener('dragstart', handleDragStart, true);
      win.addEventListener('blur', release);
    };

    container.addEventListener('mousedown', handleMouseDown);

    return () => {
      container.removeEventListener('mousedown', handleMouseDown);
      release?.();
    };
  }, [containerRef, isEnabled, showPeek, hidePeek]);

  // The card's menu lies over the peek with its backdrop, so a press on the peek is found by its place
  const isTapWaited = Boolean(peek?.isTappable && !peek.isClosing && isReady);
  useEffect(() => {
    const card = cardRef.current;
    if (!isTapWaited || !card) return undefined;

    const doc = card.ownerDocument;
    const handleMouseDown = (e: MouseEvent) => {
      const rect = card.getBoundingClientRect();
      const isInside = e.clientX >= rect.left && e.clientX < rect.right
        && e.clientY >= rect.top && e.clientY < rect.bottom;
      const key = peekRef.current?.key;
      // The menu's own items may lie over the peek
      const isInMenu = (e.target as HTMLElement).closest('.Menu > .bubble');
      if (e.button || !isInside || isInMenu || !key || getIsAdPeekKey(key)) return;

      swallowNextClick(doc);
      onOpen(key);
    };

    doc.addEventListener('mousedown', handleMouseDown, true);

    return () => {
      doc.removeEventListener('mousedown', handleMouseDown, true);
    };
  }, [isTapWaited, cardRef, peekRef, onOpen]);

  return {
    peek, isPeekReady: isReady, isPeekOverflowing: isOverflowing, handleContextMenuToggle,
  };
}

export function getIsAdPeekKey(key: NewsFeedPeekKey): key is AdPeekKey {
  return key.startsWith(PEEK_AD_KEY_PREFIX);
}

function getPeekKey(element: HTMLElement): NewsFeedPeekKey {
  const { feedAdId, newsKey } = element.dataset;
  return feedAdId ? `${PEEK_AD_KEY_PREFIX}${feedAdId}` : newsKey as SearchResultKey;
}

function swallowNextClick(doc: Document) {
  const handleClick = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    detach();
  };
  const detach = () => {
    doc.removeEventListener('click', handleClick, true);
    doc.removeEventListener('mousedown', detach, true);
    doc.removeEventListener('keydown', detach, true);
  };

  doc.addEventListener('click', handleClick, true);
  doc.addEventListener('mousedown', detach, true);
  doc.addEventListener('keydown', detach, true);
}

function getCanAnimate() {
  return selectCanAnimateInterface(getGlobal());
}

function getIsFullMotion() {
  return selectSharedSettings(getGlobal()).animationLevel === ANIMATION_LEVEL_MAX;
}

function getArriveDuration() {
  return getIsFullMotion() ? ARRIVE_DURATION : REDUCED_ARRIVE_DURATION;
}

function getScale(by: number) {
  return getIsFullMotion() ? `scale(${1 - by})` : 'none';
}
