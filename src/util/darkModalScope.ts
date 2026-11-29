import { createSignal } from './signals';

// Counted by the dark full-screen layers; modals opened over them take the dark theme
const [getDarkModalScopeCount, setDarkModalScopeCount] = createSignal(0);

export function getIsDarkModalScope() {
  return getDarkModalScopeCount() > 0;
}

export function enterDarkModalScope() {
  setDarkModalScopeCount(getDarkModalScopeCount() + 1);

  return () => {
    setDarkModalScopeCount(Math.max(0, getDarkModalScopeCount() - 1));
  };
}
