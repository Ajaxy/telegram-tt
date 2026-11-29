import { useEffect, useRef, useState, useUnmountCleanup } from '../lib/teact/teact';
import { getActions } from '../global';

import type { ApiWallpaper } from '../api/types';
import type { ThemeKey } from '../types';
import type { WallpaperStorageSource, WallpaperUrlHandle } from '../util/wallpaper/storage';

import { buildDefaultWallpaperSettings } from '../util/wallpaper';
import { acquireWallpaperUrl, cacheThemeWallpaper, getResolvedWallpaperUrl } from '../util/wallpaper/storage';

type ResolvedBackground = {
  slug: string;
  source?: WallpaperStorageSource;
  value: string;
  canKeepAsFallback: boolean;
};

// Wallpapers of recently left chats stay loaded, so returning to one shows it on the first frame
const RETAINED_URLS_LIMIT = 5;

export default function useCustomBackground(
  theme: ThemeKey,
  settingValue?: string,
  shouldKeepPrevious?: boolean,
  source?: WallpaperStorageSource,
  wallpaper?: ApiWallpaper,
) {
  const { setThemeSettings, syncGlobalWallpaperCache } = getActions();
  const [resolved, setResolved] = useState<ResolvedBackground>();
  const retainedHandlesRef = useRef(new Map<string, WallpaperUrlHandle>());

  useEffect(() => {
    // Colors are usable synchronously (handled below); only slugs need their cached blob loaded.
    if (!settingValue || settingValue.startsWith('#')) {
      setResolved(undefined);
      return undefined;
    }

    let isCancelled = false;
    const retainedHandles = retainedHandlesRef.current;

    let urlHandle: ReturnType<typeof acquireWallpaperUrl> | undefined;
    async function resolveBackground() {
      if (wallpaper?.document) {
        if (!await cacheThemeWallpaper(wallpaper)) throw new Error('Wallpaper unavailable');
        syncGlobalWallpaperCache({ background: wallpaper.slug });
      }
      if (isCancelled) return undefined;
      urlHandle = acquireWallpaperUrl(settingValue!, source);
      return urlHandle.promise;
    }
    resolveBackground()
      .then((url) => {
        if (isCancelled || !url) return;
        setResolved((prev) => (prev?.slug === settingValue && prev.source === source && prev.value === url
          ? prev
          : {
            slug: settingValue,
            source,
            value: url,
            canKeepAsFallback: Boolean(shouldKeepPrevious),
          }));
      })
      .catch(() => {
        if (isCancelled) return;
        if (source === 'lockScreen' || wallpaper) {
          setResolved(undefined);
          return;
        }
        // The cached blob is gone (e.g. evicted) — fully reset to the default wallpaper
        setThemeSettings({ theme, ...buildDefaultWallpaperSettings(theme) });
      });

    return () => {
      isCancelled = true;
      if (urlHandle) retainUrlHandle(retainedHandles, `${source}:${settingValue}`, urlHandle);
      // Pattern masks remain visible while the next mask resolves
      if (!shouldKeepPrevious) {
        setResolved((prev) => (prev?.slug === settingValue ? undefined : prev));
      }
    };
  }, [settingValue, shouldKeepPrevious, source, theme, wallpaper]);

  // Declared after the effect, so it runs after the effect's cleanup on unmount
  useUnmountCleanup(() => {
    retainedHandlesRef.current.forEach((handle) => handle.release());
    retainedHandlesRef.current.clear();
  });

  if (!settingValue) return undefined;
  if (settingValue.startsWith('#')) return settingValue;
  const prefetchedUrl = getResolvedWallpaperUrl(settingValue, source);
  if (prefetchedUrl) return prefetchedUrl;
  if (resolved?.slug === settingValue && resolved.source === source) return resolved.value;
  return shouldKeepPrevious && resolved && resolved.source === source && resolved.canKeepAsFallback
    ? resolved.value
    : undefined;
}

function retainUrlHandle(retained: Map<string, WallpaperUrlHandle>, key: string, handle: WallpaperUrlHandle) {
  const existing = retained.get(key);
  retained.delete(key);
  retained.set(key, existing || handle);
  if (existing) handle.release();

  if (retained.size > RETAINED_URLS_LIMIT) {
    const [oldestKey, oldestHandle] = retained.entries().next().value!;
    retained.delete(oldestKey);
    oldestHandle.release();
  }
}
