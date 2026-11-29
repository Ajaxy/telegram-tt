import type { ElementRef } from '../lib/teact/teact';
import { useEffect } from '../lib/teact/teact';
import { toggleExtraClass } from '../lib/teact/teact-dom';

import { requestMutation } from '../lib/fasterdom/fasterdom';
import useWindow from './useWindow';

// Toggles the class from the observer callback, so heavy and blocking animations do not delay it
export default function useOffscreenClass(
  elementRef: ElementRef<HTMLElement>,
  className: string,
  isDisabled?: boolean,
  observedRef = elementRef,
) {
  const renderingWindow = useWindow();

  useEffect(() => {
    const observed = observedRef.current;
    if (isDisabled || !observed) return undefined;

    const observer = new observed.ownerDocument.defaultView!.IntersectionObserver((entries) => {
      // Entries queued since the last delivery come oldest first
      const { isIntersecting } = entries[entries.length - 1];

      requestMutation(() => {
        const element = elementRef.current;
        if (element) toggleExtraClass(element, className, !isIntersecting);
      });
    });
    observer.observe(observed);

    return () => observer.disconnect();
    // A `Portal` moving the element into Picture-in-Picture changes the window, so the observer is recreated there
  }, [className, elementRef, isDisabled, observedRef, renderingWindow]);
}
