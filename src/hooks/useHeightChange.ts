import type { ElementRef } from '../lib/teact/teact';
import { useEffect, useRef } from '../lib/teact/teact';

import useResizeObserver from './useResizeObserver';

export default function useHeightChange(
  ref: ElementRef<HTMLElement>,
  onChange: (prevHeight: number, nextHeight: number) => void,
  isDisabled?: boolean,
) {
  const previousSizeRef = useRef<ResizeObserverSize>();

  useEffect(() => {
    previousSizeRef.current = undefined;
  }, [ref, isDisabled]);

  useResizeObserver(ref, ({ borderBoxSize: [size] }) => {
    const previousSize = previousSizeRef.current;
    previousSizeRef.current = size;

    // A width change comes from the viewport or a hidden slide, rather than from the content
    if (previousSize && size.inlineSize === previousSize.inlineSize && size.blockSize !== previousSize.blockSize) {
      onChange(previousSize.blockSize, size.blockSize);
    }
  }, isDisabled);
}
