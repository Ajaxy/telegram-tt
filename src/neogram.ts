const THEME_STORAGE_KEY = 'neogram.theme';
const SESSION_STORAGE_KEY = 'neogram.session';

export type NeoGramTheme = 'neon' | 'dark' | 'light';

const THEME_META_COLORS: Record<NeoGramTheme, string> = {
  neon: '#100b1f',
  dark: '#151515',
  light: '#f5f5f7',
};

export function getSavedTheme(): NeoGramTheme {
  try {
    const theme = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (theme === 'dark' || theme === 'light' || theme === 'neon') return theme;
  } catch (err) {
    // Keep the default theme if storage is unavailable.
  }
  return 'neon';
}

export function applyTheme(theme: NeoGramTheme) {
  document.documentElement.dataset.neogramTheme = theme;
  document.documentElement.style.colorScheme = theme === 'light' ? 'light' : 'dark';
  document.documentElement.style.backgroundColor = THEME_META_COLORS[theme];
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', THEME_META_COLORS[theme]);
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch (err) {
    // Theme changes still apply for the current page when storage is unavailable.
  }
}

export function getStoredNeoGramSession() {
  try {
    return window.localStorage.getItem(SESSION_STORAGE_KEY) || undefined;
  } catch (err) {
    return undefined;
  }
}

export function saveNeoGramSession(token: string) {
  window.localStorage.setItem(SESSION_STORAGE_KEY, token);
}

export function clearNeoGramSession() {
  window.localStorage.removeItem(SESSION_STORAGE_KEY);
}
