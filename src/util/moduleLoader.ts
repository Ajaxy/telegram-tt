import { getIsHotComponent } from '../lib/teact/teact';

import { DEBUG } from '../config';
import { createCallbackManager } from './callbacks';

export enum Bundles {
  Auth,
  Main,
  Extra,
  Calls,
  Stars,
  Editor,
  Wallet,
  Stories,
}

interface ImportedBundles {
  [Bundles.Auth]: typeof import('../bundles/auth');
  [Bundles.Main]: typeof import('../bundles/main');
  [Bundles.Extra]: typeof import('../bundles/extra');
  [Bundles.Calls]: typeof import('../bundles/calls');
  [Bundles.Stars]: typeof import('../bundles/stars');
  [Bundles.Editor]: typeof import('../bundles/editor');
  [Bundles.Wallet]: typeof import('../bundles/wallet');
  [Bundles.Stories]: typeof import('../bundles/stories');
}

type BundlePromises = {
  [K in keyof ImportedBundles]: Promise<ImportedBundles[K]>
};

export type BundleModules<B extends keyof ImportedBundles> = keyof ImportedBundles[B];

const LOAD_PROMISES: Partial<BundlePromises> = {};
const MEMORY_CACHE: Partial<ImportedBundles> = {};

const { addCallback, runCallbacks } = createCallbackManager();
const hotBundleListeners = import.meta.hot && createCallbackManager<(bundleName: Bundles) => void>();

export async function loadBundle<B extends Bundles>(bundleName: B) {
  if (!LOAD_PROMISES[bundleName]) {
    switch (bundleName) {
      case Bundles.Auth:
        LOAD_PROMISES[Bundles.Auth] = import('../bundles/auth');
        break;
      case Bundles.Main:
        if (DEBUG) {
          // eslint-disable-next-line no-console
          console.log('>>> START LOAD MAIN BUNDLE');
        }

        LOAD_PROMISES[Bundles.Main] = import('../bundles/main').catch((err) => {
          delete LOAD_PROMISES[Bundles.Main];
          throw err;
        });
        break;
      case Bundles.Extra:
        LOAD_PROMISES[Bundles.Extra] = import('../bundles/extra');
        break;
      case Bundles.Calls:
        LOAD_PROMISES[Bundles.Calls] = import('../bundles/calls');
        break;
      case Bundles.Stars:
        LOAD_PROMISES[Bundles.Stars] = import('../bundles/stars');
        break;
      case Bundles.Editor:
        LOAD_PROMISES[Bundles.Editor] = import('../bundles/editor');
        break;
      case Bundles.Wallet:
        LOAD_PROMISES[Bundles.Wallet] = import('../bundles/wallet');
        break;
      case Bundles.Stories:
        LOAD_PROMISES[Bundles.Stories] = import('../bundles/stories');
        break;
    }
  }

  const bundle = (await LOAD_PROMISES[bundleName]) as unknown as ImportedBundles[B];

  if (!MEMORY_CACHE[bundleName]) {
    MEMORY_CACHE[bundleName] = bundle;
    runCallbacks(bundle);
  }

  return bundle;
}

export async function loadModule<B extends Bundles>(bundleName: B) {
  await loadBundle(bundleName);
}

export function getModuleFromMemory<B extends Bundles, M extends BundleModules<B>>(
  bundleName: B, moduleName: M,
): ImportedBundles[B][M] | undefined {
  const bundle = MEMORY_CACHE[bundleName] as ImportedBundles[B];

  if (!bundle) {
    return undefined;
  }

  return bundle[moduleName];
}

export const addLoadListener = addCallback;

export function updateHotBundle<B extends Bundles>(bundleName: B, bundle: ImportedBundles[B]) {
  if (!import.meta.hot) return false;
  const previous = MEMORY_CACHE[bundleName];
  if (!previous) return true;

  const previousExports: Record<string, unknown> = previous;
  const nextExports: Record<string, unknown> = bundle;
  const names = new Set([...Object.keys(previousExports), ...Object.keys(nextExports)]);
  if (Array.from(names).some((name) => {
    const oldValue = previousExports[name];
    const newValue = nextExports[name];
    return oldValue !== newValue && (
      (Object.hasOwn(previousExports, name) && !getIsHotComponent(oldValue))
      || (Object.hasOwn(nextExports, name) && !getIsHotComponent(newValue))
    );
  })) return false;

  MEMORY_CACHE[bundleName] = bundle;
  LOAD_PROMISES[bundleName] = Promise.resolve(bundle) as BundlePromises[B];
  hotBundleListeners!.runCallbacks(bundleName);
  return true;
}

export const addHotBundleListener = import.meta.hot && hotBundleListeners!.addCallback;
