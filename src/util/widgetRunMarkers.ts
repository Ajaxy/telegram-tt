import { MILLISECONDS_IN_DAY } from './dates/dateMath';
import generateUniqueId from './generateUniqueId';

// A widget that hangs or crashes the page never reports it, and a reload reopens the chat and runs it again. While a
// widget runs, its marker stays in localStorage, which survives a hung or crashed page; a page that ends normally or
// goes to the background takes its markers out, so a marker an earlier page left means it stopped with the widget running
const KEY_PREFIX = 'tt-widget-running:';
// Markers of widgets nobody started again, or whose messages are gone, are dropped after this
const MAX_AGE = 7 * MILLISECONDS_IN_DAY;

const pageId = generateUniqueId();
const runCounts = new Map<string, number>();
let isListening = false;

removeExpiredMarkers();

export function wasWidgetRunningOnHang(key: string) {
  if (runCounts.has(key)) return false;
  try {
    return Boolean(localStorage.getItem(KEY_PREFIX + key));
  } catch {
    return false;
  }
}

// Marks the widget as running until the returned release is called
export function markWidgetRunning(key: string) {
  listenToPageLifecycle();
  const count = runCounts.get(key) || 0;
  runCounts.set(key, count + 1);
  if (!count && !document.hidden) writeMarker(key);

  let isReleased = false;
  return () => {
    if (isReleased) return;
    isReleased = true;
    const left = runCounts.get(key)! - 1;
    if (left) {
      runCounts.set(key, left);
      return;
    }
    runCounts.delete(key);
    removeMarker(key);
  };
}

function writeMarker(key: string) {
  try {
    localStorage.setItem(KEY_PREFIX + key, `${pageId}:${Date.now()}`);
  } catch {
    // Without storage a hang is not remembered
  }
}

// Another tab running the same widget wrote the marker last: it is that tab's to take out
function removeMarker(key: string) {
  try {
    if (localStorage.getItem(KEY_PREFIX + key)?.startsWith(`${pageId}:`)) localStorage.removeItem(KEY_PREFIX + key);
  } catch {
    // Nothing was written
  }
}

function removeExpiredMarkers() {
  try {
    const now = Date.now();
    Object.keys(localStorage).forEach((storageKey) => {
      if (!storageKey.startsWith(KEY_PREFIX)) return;
      const writtenAt = Number(localStorage.getItem(storageKey)?.split(':')[1]);
      if (!(now - writtenAt < MAX_AGE)) localStorage.removeItem(storageKey);
    });
  } catch {
    // Without storage there is nothing to drop
  }
}

function listenToPageLifecycle() {
  if (isListening) return;
  isListening = true;
  // A background page can be discarded without `pagehide`
  const sync = () => {
    runCounts.forEach((_, key) => (document.hidden ? removeMarker(key) : writeMarker(key)));
  };
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('pageshow', sync);
  window.addEventListener('pagehide', () => runCounts.forEach((_, key) => removeMarker(key)));
}
