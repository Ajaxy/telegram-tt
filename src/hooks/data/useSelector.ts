import { useRef } from '../../lib/teact/teact';
import { addCallback } from '../../lib/teact/teactn';
import { getGlobal } from '../../global';

import type { GlobalState } from '../../global/types';

import { DEBUG } from '../../config';
import areShallowEqual from '../../util/areShallowEqual';
import { createSignal, type Signal, type SignalSetter } from '../../util/signals';
import useDerivedState from '../useDerivedState';
import useSyncEffect from '../useSyncEffect';

type Selector<T> = (global: GlobalState) => T;
type EqualityFn<T> = (oldValue: T, newValue: T) => boolean;

interface State<T> {
  // The latest selector result. An equal one replaces it without notifying clients.
  value: T;
  equalityFn?: EqualityFn<T>;
  signal: Signal<T>;
  setSignal: SignalSetter<T>;
  clientsCount: number;
}

// Selectors take no own arguments, so each one runs and compares once per global change, whatever the number of clients
const bySelector = new Map<Selector<unknown>, State<unknown>>();

let currentGlobal = getGlobal();
addCallback((global: GlobalState) => {
  currentGlobal = global;

  for (const [selector, state] of bySelector) {
    const value = selector(global);
    if (value === state.value) continue;

    const isEqual = state.equalityFn?.(state.value, value);
    state.value = value;
    if (!isEqual) {
      state.setSignal(value);
    }
  }
});

function useSharedSignal<T>(selector: Selector<T>, equalityFn?: EqualityFn<T>) {
  let state = bySelector.get(selector) as State<T> | undefined;
  if (!state) {
    const value = selector(currentGlobal);
    const [signal, setSignal] = createSignal(value);
    state = {
      value, equalityFn, signal, setSignal, clientsCount: 0,
    };
    bySelector.set(selector, state as State<unknown>);
  } else if (DEBUG && state.equalityFn !== equalityFn) {
    throw new Error('[useSelector] One selector is used with different equality functions');
  }

  const currentState = state;
  useSyncEffect(() => {
    currentState.clientsCount++;

    return () => {
      currentState.clientsCount--;
      if (!currentState.clientsCount) {
        bySelector.delete(selector);
      }
    };
  }, [selector, currentState]);

  return state.signal;
}

/**
 * @param selector - A stable or memoized selector function.
 */
export function useSelectorSignal<T>(selector: Selector<T>) {
  return useSharedSignal(selector);
}

/**
 * @param selector - A stable or memoized selector function.
 */
export function useShallowSelectorSignal<T extends AnyLiteral | undefined>(selector: Selector<T>) {
  return useSharedSignal(selector, areShallowEqual);
}

/**
 * @param selector - A stable or memoized selector function.
 */
function useSelector<T>(selector: Selector<T>) {
  const signal = useSelectorSignal(selector);
  return useDerivedState(signal, [signal, selector]);
}

/**
 * @param selector - A stable or memoized selector function.
 */
export function useShallowSelector<T extends AnyLiteral | undefined>(selector: Selector<T>) {
  const signal = useShallowSelectorSignal(selector);
  const value = useDerivedState(signal, [signal, selector]);

  // A new selector starts with its own value, so keep the previous one if they are equal
  const valueRef = useRef(value);
  if (value !== valueRef.current && !areShallowEqual(valueRef.current, value)) {
    valueRef.current = value;
  }

  return valueRef.current;
}

export default useSelector;
