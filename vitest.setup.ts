// Global vitest bootstrap. jsdom lacks several browser APIs that module-scope
// application code evaluates at import time, so they are stubbed here once for
// every test file.
window.matchMedia = window.matchMedia || ((query: string) => ({
  matches: false,
  media: query,
  addListener() {},
  removeListener() {},
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent: () => false,
}));
