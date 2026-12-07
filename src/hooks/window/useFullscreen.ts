import type { ElementRef } from '../../lib/teact/teact';
import { useEffect, useLayoutEffect, useState } from '../../lib/teact/teact';

import { IS_TAURI } from '../../util/browser/globalEnvironment';
import { IS_IOS } from '../../util/browser/windowEnvironment';

type ReturnType = [boolean, () => void, () => void] | [false];
type CallbackType = (isPlayed: boolean) => void;

const IS_FULLSCREEN_SUPPORTED = 'fullscreenElement' in document;

export default function useFullscreen<T extends HTMLElement>(elRef: ElementRef<T>, exitCallback?: CallbackType,
  enterCallback?: CallbackType): ReturnType {
  const [isFullscreen, setIsFullscreen] = useState(checkIfFullscreen);

  const setFullscreen = () => {
    if (!elRef.current || !(IS_FULLSCREEN_SUPPORTED || IS_IOS) || isFullscreen) {
      return;
    }
    setIsFullscreen(true);
    // The browser refuses without a recent user gesture
    safeRequestFullscreen(elRef.current)?.catch(() => setIsFullscreen(false));
  };

  const exitFullscreen = () => {
    if (!elRef.current) {
      return;
    }
    safeExitFullscreen();
    setIsFullscreen(false);
  };

  useLayoutEffect(() => {
    const element = elRef.current;
    const listener = () => {
      const isEnabled = checkIfFullscreen();
      setIsFullscreen(isEnabled);
      if (isEnabled) {
        enterCallback?.(false);
      } else {
        exitCallback?.(false);
      }
      // In Firefox fullscreen video controls are not visible by default, so we force them manually
      if (element instanceof HTMLVideoElement) element.controls = isEnabled;
    };

    const listenerEnter = () => {
      setIsFullscreen(true);
      if (enterCallback) enterCallback(true);
    };

    const listenerExit = () => {
      setIsFullscreen(false);
      if (exitCallback) exitCallback(false);
    };

    document.addEventListener('fullscreenchange', listener, false);

    if (element) {
      element.addEventListener('webkitbeginfullscreen', listenerEnter, false);
      element.addEventListener('webkitendfullscreen', listenerExit, false);
    }

    return () => {
      document.removeEventListener('fullscreenchange', listener, false);
      if (element) {
        element.removeEventListener('webkitbeginfullscreen', listenerEnter, false);
        element.removeEventListener('webkitendfullscreen', listenerExit, false);
      }
    };
    // eslint-disable-next-line
  }, []);

  if (!IS_FULLSCREEN_SUPPORTED && !IS_IOS) {
    return [false];
  }

  return [isFullscreen, setFullscreen, exitFullscreen];
}

export const useFullscreenStatus = () => {
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const listener = () => {
      setIsFullscreen(checkIfFullscreen());
    };

    let removeTauriListener: VoidFunction | undefined;
    const setupTauriListener = async () => {
      const tauriWindow = await window.tauri?.getCurrentWindow();
      removeTauriListener = await tauriWindow.onResized(() => {
        tauriWindow.isFullscreen().then(setIsFullscreen);
      });
    };

    if (IS_TAURI) {
      window.tauri?.getCurrentWindow().then((tauriWindow) => {
        tauriWindow.isFullscreen().then(setIsFullscreen);
      });
      setupTauriListener();
    }

    document.addEventListener('fullscreenchange', listener, false);

    return () => {
      removeTauriListener?.();

      document.removeEventListener('fullscreenchange', listener, false);
    };
  }, []);

  return isFullscreen;
};

export function checkIfFullscreen() {
  return Boolean(document.fullscreenElement);
}

export function safeRequestFullscreen(element: HTMLElement): Promise<void> | undefined {
  // iPhone Safari has no element Fullscreen API, only native fullscreen for video
  if (!element.requestFullscreen) {
    element.webkitEnterFullscreen?.();
    return undefined;
  }
  return element.requestFullscreen();
}

export function safeExitFullscreen() {
  document.exitFullscreen?.();
}
