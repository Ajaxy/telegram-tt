import { useRef } from '../lib/teact/teact';

import { useStateRef } from './useStateRef';

export default function useLastCallback<T extends AnyFunction>(callback?: T) {
  const ref = useStateRef(callback);
  const stableRef = useRef<T>();

  stableRef.current ??= ((...args: Parameters<T>) => ref.current?.(...args)) as T;

  return stableRef.current;
}
