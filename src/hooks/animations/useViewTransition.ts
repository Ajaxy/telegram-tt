import type { ElementRef } from '../../lib/teact/teact';
import {
  beginHeavyAnimation,
  useEffect,
  useRef,
  useState,
} from '../../lib/teact/teact';
import { getGlobal } from '../../global';

import type { AnimationLevel } from '../../types';
import type { VTTypes } from '../../util/animations/viewTransitionTypes';

import { ANIMATION_LEVEL_MED, VT_CLASS_NAME, VT_TYPE_CLASS_PREFIX } from '../../config';
import { requestMutation, requestNextMutation } from '../../lib/fasterdom/fasterdom';
import { selectSharedSettings } from '../../global/selectors/sharedState';
import {
  IS_SCOPED_VIEW_TRANSITION_SUPPORTED, IS_VIEW_TRANSITION_SUPPORTED,
} from '../../util/browser/windowEnvironment';
import Deferred from '../../util/Deferred';
import useLastCallback from '../useLastCallback';

type TransitionFunction = () => Promise<void> | void;
type ReadyCallback = (transition: ViewTransition) => void;

type TransitionState = 'idle' | 'capturing-old' | 'capturing-new' | 'animating' | 'skipped';
interface ViewTransitionController {
  transitionState: TransitionState;
  startViewTransition: (
    types: VTTypes,
    domUpdateCallback?: TransitionFunction,
    minimumAnimationLevel?: AnimationLevel,
    onReady?: ReadyCallback,
  ) => PromiseLike<void> | void;
}

type ViewTransitionParameters = {
  domUpdateCallback?: TransitionFunction;
  onReady?: ReadyCallback;
  types?: VTTypes;
  scope?: HTMLElement;
};

const SKIP_TIMEOUT = 1000;

let hasActiveTransition = false;
export function hasActiveViewTransition(): boolean {
  return hasActiveTransition;
}

// With `scopeRef`, the transition runs on that element: it captures only its subtree, and other transitions can run
export function useViewTransition(scopeRef?: ElementRef<HTMLElement>): ViewTransitionController {
  const parametersRef = useRef<ViewTransitionParameters>();
  const [transitionState, setTransitionState] = useState<TransitionState>('idle');

  useEffect(() => {
    if (transitionState !== 'capturing-old') return;
    const {
      domUpdateCallback, onReady, types, scope,
    } = parametersRef.current || {};
    const classTarget = scope || document.documentElement;

    const onHeavyAnimationEnd = beginHeavyAnimation();
    const update = async () => {
      setTransitionState('capturing-new');
      if (domUpdateCallback) {
        await domUpdateCallback();
      }
      const deferred = new Deferred<void>();
      requestNextMutation(() => {
        deferred.resolve();
      });
      return deferred.promise;
    };
    const transition = scope ? scope.startViewTransition!(update) : document.startViewTransition(update);

    types?.getTypes().forEach((type) => {
      transition.types?.add(type);
    });

    transition.finished.then(() => {
      onHeavyAnimationEnd();
      setTransitionState('idle');
      requestMutation(() => {
        cleanUp(classTarget, types);
      });

      if (!scope) hasActiveTransition = false;
    });

    let isReady = false;

    transition.ready.then(() => {
      isReady = true;
      onReady?.(transition);
      setTransitionState('animating');
    }).catch((e: unknown) => {
      // eslint-disable-next-line no-console
      console.error('View transition error', e, types?.getTypes());
      setTransitionState('skipped');
      requestMutation(() => {
        cleanUp(classTarget, types);
      });

      if (!scope) hasActiveTransition = false;
    });

    setTimeout(() => {
      if (!isReady) { // Skip transition if it's not prepared in time
        transition.skipTransition();
      }
    }, SKIP_TIMEOUT);
  }, [transitionState]);

  const startViewTransition = useLastCallback((
    types: VTTypes,
    updateCallback?: TransitionFunction,
    minimumAnimationLevel: AnimationLevel = ANIMATION_LEVEL_MED,
    onReady?: ReadyCallback,
  ): PromiseLike<void> | void => {
    const global = getGlobal();
    const { animationLevel } = selectSharedSettings(global);
    const scope = scopeRef?.current;
    const isSupported = scopeRef ? IS_SCOPED_VIEW_TRANSITION_SUPPORTED && scope : IS_VIEW_TRANSITION_SUPPORTED;
    // Fallback: simply run the callback immediately if view transitions aren't supported.
    if (!isSupported || animationLevel < minimumAnimationLevel) {
      updateCallback?.();
      return;
    }

    if (scope ? transitionState !== 'idle' && transitionState !== 'skipped' : hasActiveTransition) {
      // eslint-disable-next-line no-console
      console.warn('VT skipped because another transition is already active', types.getTypes());
      updateCallback?.();
      return;
    }

    parametersRef.current = {
      domUpdateCallback: updateCallback,
      onReady,
      types,
      scope,
    };
    setTransitionState('capturing-old');
    const classTarget = scope || document.documentElement;
    requestMutation(() => {
      classTarget.classList.add(VT_CLASS_NAME);
      types.getTypes().forEach((type) => {
        classTarget.classList.add(`${VT_TYPE_CLASS_PREFIX}${type}`);
      });
    });

    if (!scope) hasActiveTransition = true;
  });

  return {
    transitionState,
    startViewTransition,
  };
}

function cleanUp(classTarget: HTMLElement, types?: VTTypes) {
  types?.getTypes().forEach((type) => {
    classTarget.classList.remove(`${VT_TYPE_CLASS_PREFIX}${type}`);
  });
  classTarget.classList.remove(VT_CLASS_NAME);
}
