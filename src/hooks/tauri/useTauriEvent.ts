import type { Event } from '@tauri-apps/api/event';
import { useEffect } from '../../lib/teact/teact';

import { IS_TAURI } from '../../util/browser/globalEnvironment';
import useLastCallback from '../useLastCallback';

export default function useTauriEvent<T>(name: string, callback: (event: Event<T>) => void) {
  const handleEvent = useLastCallback(callback);

  return useEffect(() => {
    if (!IS_TAURI) {
      return undefined;
    }

    let removeListener: VoidFunction | undefined;

    const setUpListener = async () => {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      // A global `listen` would also receive events emitted to other windows
      removeListener = await getCurrentWindow().listen<T>(name, handleEvent);
    };

    setUpListener().catch((error) => {
      // eslint-disable-next-line no-console
      console.error(`Could not set up window event listener. ${error}`);
    });

    return () => {
      removeListener?.();
    };
  }, [name, handleEvent]);
}
