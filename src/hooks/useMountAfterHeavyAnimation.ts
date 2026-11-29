import { getIsHeavyAnimating, useEffect, useSignal } from '../lib/teact/teact';

import useDerivedState from './useDerivedState';

export default function useMountAfterHeavyAnimation(hasIntersected: boolean) {
  const [getNoHeavyAnimation, setNoHeavyAnimation] = useSignal(false);

  // Animation is usually started right after the mount, so we use effect to check for it on the next frame
  useEffect(() => {
    if (!getIsHeavyAnimating()) {
      setNoHeavyAnimation(true);
      return undefined;
    }

    return getIsHeavyAnimating.subscribe(() => {
      if (!getIsHeavyAnimating()) setNoHeavyAnimation(true);
    });
  }, [setNoHeavyAnimation]);

  return useDerivedState(() => (getNoHeavyAnimation() && hasIntersected), [getNoHeavyAnimation, hasIntersected]);
}
