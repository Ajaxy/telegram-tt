import { useEffect } from '../lib/teact/teact';

import type { BundleModules, Bundles } from '../util/moduleLoader';

import { DEBUG } from '../config';
import {
  addHotBundleListener, addLoadListener, getModuleFromMemory, loadModule,
} from '../util/moduleLoader';
import useForceUpdate from './useForceUpdate';

const useModuleLoader = <B extends Bundles, M extends BundleModules<B>>(
  bundleName: B, moduleName: M, noLoad = false, autoUpdate = false,
) => {
  const module = getModuleFromMemory(bundleName, moduleName);
  const forceUpdate = useForceUpdate();

  useEffect(() => {
    const removeLoadListener = autoUpdate ? addLoadListener(forceUpdate) : undefined;
    if (import.meta.hot) {
      const removeHotListener = addHotBundleListener!((updatedBundleName) => {
        if (updatedBundleName === bundleName) forceUpdate();
      });
      return () => {
        removeHotListener();
        removeLoadListener?.();
      };
    }
    return removeLoadListener;
  }, [autoUpdate, bundleName, forceUpdate]);

  useEffect(() => {
    if (!noLoad && !module) {
      if (DEBUG) {
        // eslint-disable-next-line no-console
        console.log('Module load triggered', bundleName, moduleName);
      }
      loadModule(bundleName).then(forceUpdate);
    }
  }, [bundleName, forceUpdate, module, moduleName, noLoad]);

  return module;
};

export default useModuleLoader;
