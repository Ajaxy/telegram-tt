import { getIsRefreshing, useRef, useUnmountCleanup } from '../lib/teact/teact';

import usePreviousDeprecated from './usePreviousDeprecated';

export default function useSyncEffect<const T extends readonly any[]>(
  effect: (args: T | readonly []) => NoneToVoidFunction | void,
  dependencies: T,
) {
  const prevDeps = usePreviousDeprecated<T>(dependencies);
  const cleanupRef = useRef<NoneToVoidFunction>();

  if ((import.meta.hot && getIsRefreshing()) || !prevDeps || dependencies.some((d, i) => d !== prevDeps[i])) {
    cleanupRef.current?.();
    cleanupRef.current = effect(prevDeps || []) ?? undefined;
  }

  useUnmountCleanup(() => {
    cleanupRef.current?.();
  });
}
