import type { ElementRef } from '../../../../lib/teact/teact';
import { useEffect, useRef } from '../../../../lib/teact/teact';

import { forceMutation } from '../../../../lib/fasterdom/stricterdom';
import { getOpenModalCount } from '../../../../util/openModals';

import useLastCallback from '../../../../hooks/useLastCallback';

const MAX_FOCUS_GRABS = 3;
const GRAB_COUNT_RESET_DELAY = 1000;
const RECHECK_DELAY = 50;

// Browsers let a page focus itself once the user has pressed inside it, even while its frame is `inert` or not displayed.
// The keys typed into the client would then go to that page.
export default function useFrameFocusGuard(
  frameRef: ElementRef<HTMLIFrameElement>, isInForeground: boolean, onLimitExceeded: NoneToVoidFunction,
) {
  const lastFocusedRef = useRef<HTMLElement>();
  const grabCountRef = useRef(0);
  const lastGrabAtRef = useRef(0);

  const getMisplacedFrame = useLastCallback(() => {
    const frame = frameRef.current;
    if (!frame || document.activeElement !== frame) return undefined;

    return !isInForeground || checkIfCovered(frame) ? frame : undefined;
  });

  const returnFocus = useLastCallback(() => {
    const frame = getMisplacedFrame();
    if (!frame) return;

    const now = performance.now();
    if (now - lastGrabAtRef.current > GRAB_COUNT_RESET_DELAY) grabCountRef.current = 0;
    lastGrabAtRef.current = now;
    grabCountRef.current++;
    // A page that grabs the focus in a loop still receives some keys in between
    if (grabCountRef.current > MAX_FOCUS_GRABS) {
      // The page would keep receiving keys until a scheduled mutation runs
      forceMutation(() => frame.remove(), frame.parentElement!);
      onLimitExceeded();
    } else {
      blurFrame(frame);
      // Firefox may not report a grab that follows right after another one
      setTimeout(returnFocus, RECHECK_DELAY);
    }

    lastFocusedRef.current?.focus();
  });

  useEffect(() => {
    const releaseFocus = () => {
      const frame = getMisplacedFrame();
      if (frame) blurFrame(frame);
    };

    releaseFocus();
    return getOpenModalCount.subscribe(releaseFocus);
  }, [getMisplacedFrame, isInForeground]);

  useEffect(() => {
    // Focus can not be moved until the browser finishes the current change
    const scheduleReturn = () => setTimeout(returnFocus);

    const handleFocusIn = (e: FocusEvent) => {
      if (e.target === frameRef.current) {
        scheduleReturn();
      } else {
        lastFocusedRef.current = e.target as HTMLElement;
      }
    };

    window.addEventListener('blur', scheduleReturn);
    document.addEventListener('focusin', handleFocusIn);

    return () => {
      window.removeEventListener('blur', scheduleReturn);
      document.removeEventListener('focusin', handleFocusIn);
    };
  }, [frameRef, returnFocus]);
}

function checkIfCovered(frame: HTMLIFrameElement) {
  // The media viewer dialog is not counted as an open modal
  if (document.querySelector('dialog:modal')) return true;

  const modalsBelow = Array.from(document.querySelectorAll('.Modal.open:not(dialog)'))
    .filter((modal) => checkIfModalBelowFrame(modal, frame));

  // The browser window is counted too
  return getOpenModalCount() > modalsBelow.length + 1;
}

// Modals of the same priority as the browser window lie below it when opened earlier
export function checkIfModalBelowFrame(modal: Element, frame: HTMLIFrameElement) {
  return modal.classList.contains('low-priority') && !modal.contains(frame)
    && Boolean(modal.compareDocumentPosition(frame) & Node.DOCUMENT_POSITION_FOLLOWING);
}

function blurFrame(frame: HTMLIFrameElement) {
  frame.blur();
  // Safari keeps sending keys to the blurred frame until its parent window is focused
  window.focus();
}
