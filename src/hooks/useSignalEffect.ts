import { getIsRefreshing, useRef, useUnmountCleanup } from '../lib/teact/teact';

import { requestMeasure } from '../lib/fasterdom/fasterdom';
import { cleanupEffect, isSignal } from '../util/signals';

/**
 * @param noDeferredRun - Skips the run queued after (re)subscribing, for callers that already run the effect
 * synchronously and read only `dependencies` and the signals among them
 */
export function useSignalEffect(effect: NoneToVoidFunction, dependencies: readonly any[], noDeferredRun?: boolean) {
  // This runs before all effects
  const prevDepsRef = useRef<readonly unknown[]>();
  const subscribedEffectRef = useRef<NoneToVoidFunction>();

  const prevDeps = prevDepsRef.current;
  const hasChanged = (import.meta.hot && getIsRefreshing()) || !prevDeps
    || dependencies.length !== prevDeps.length
    || dependencies.some((dep, i) => dep !== prevDeps[i]);

  if (hasChanged) {
    if (subscribedEffectRef.current) {
      cleanupEffect(subscribedEffectRef.current);
    }

    subscribedEffectRef.current = effect;
    prevDepsRef.current = dependencies;

    dependencies.forEach((dependency) => {
      if (isSignal(dependency)) {
        dependency.subscribe(effect);
      }
    });

    if (!noDeferredRun) {
      const currentEffect = effect;
      requestMeasure(() => {
        if (subscribedEffectRef.current !== currentEffect) return;
        currentEffect();
      });
    }
  }

  useUnmountCleanup(() => {
    if (subscribedEffectRef.current) {
      cleanupEffect(subscribedEffectRef.current);
    }
  });
}
