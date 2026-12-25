import { useRef } from '../lib/teact/teact';

import useForceUpdate from './useForceUpdate';
import usePreviousDeprecated from './usePreviousDeprecated';
import useSyncEffect from './useSyncEffect';

export default function usePrevDuringAnimation<T>(current: T, duration?: number): T {
  const prev = usePreviousDeprecated(current, true);
  const timeoutRef = useRef<number>();
  const forceUpdate = useForceUpdate();
  // eslint-disable-next-line no-null/no-null
  const isCurrentPresent = current !== undefined && current !== null;

  if (isCurrentPresent && timeoutRef.current) {
    // eslint-disable-next-line @eslint-react/purity
    clearTimeout(timeoutRef.current);
    timeoutRef.current = undefined;
  }

  useSyncEffect(([, , wasCurrentPresent]) => {
    // Only when `current` becomes empty, not when `duration` changes while it is empty
    if (duration && !isCurrentPresent && wasCurrentPresent && !timeoutRef.current) {
      timeoutRef.current = window.setTimeout(() => {
        timeoutRef.current = undefined;
        forceUpdate();
      }, duration);
    }
  }, [duration, forceUpdate, isCurrentPresent]);

  return (!timeoutRef.current || !duration || isCurrentPresent ? current : prev)!;
}
