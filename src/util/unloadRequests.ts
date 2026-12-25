type UnloadRequest = { url: string; data: Uint8Array };
type Entry = { controller?: AbortController; builtAt?: number; timeout?: number };

// The server accepts a message for 300 seconds after its `msg_id` time, so the scheduled one is replaced well before
const REFRESH_INTERVAL = 60000;
// A margin for the delay of throttled timers and the drift of the clock
const MAX_REQUEST_AGE = 240000;

const entries = new Map<string, Entry>();
let isPageGone = false;

export const IS_FETCH_LATER_SUPPORTED = typeof window.fetchLater === 'function';

// The browser sends the request once the page is gone, also when it is killed or evicted from the bfcache
export function startUnloadRequest(key: string, build: () => Promise<UnloadRequest | undefined>) {
  if (!IS_FETCH_LATER_SUPPORTED || isPageGone || entries.has(key)) return;

  const entry: Entry = {};
  entries.set(key, entry);

  const refresh = async () => {
    // The `msg_id` time is set during the build, so a build that stalls ages the request
    const startedAt = Date.now();
    const request = await build().catch(() => undefined);
    if (entries.get(key) !== entry) return;

    if (request) {
      const controller = new AbortController();
      try {
        window.fetchLater!(request.url, {
          method: 'POST', body: request.data as BufferSource, signal: controller.signal,
        });
        entry.controller?.abort();
        entry.controller = controller;
        entry.builtAt = startedAt;
      } catch {
        // An insecure URL or a used up quota; the previous request may still be valid
      }
    }

    entry.timeout = window.setTimeout(refresh, REFRESH_INTERVAL);
  };

  void refresh();
}

export function stopUnloadRequest(key: string) {
  if (isPageGone) return;

  const entry = entries.get(key);
  if (!entry) return;

  entries.delete(key);
  window.clearTimeout(entry.timeout);
  entry.controller?.abort();
}

// Ending the calls on page hide must not cancel the requests that end them on the server
export function keepUnloadRequests() {
  isPageGone = true;
}

// A request that the server would reject leaves the call to the regular cleanup
export function willSendOnUnload(key: string) {
  const builtAt = entries.get(key)?.builtAt;
  return isPageGone && builtAt !== undefined && Date.now() - builtAt < MAX_REQUEST_AGE;
}
