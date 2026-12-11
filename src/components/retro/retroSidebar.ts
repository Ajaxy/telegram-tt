import { requestMutation } from '../../lib/fasterdom/fasterdom';
import { createSignal } from '../../util/signals';

// Collapsed Retro sidebar (`.pen` › Telegram Retro — Desktop · Collapsed Sidebar): the chat lists shrink to a rail
// of avatars. Kept per device, as it is a window layout choice. Mirrored on `html` for the layout rules, where
// `public/retroLayout.js` sets it before the first paint.

const STORAGE_KEY = 'tt-retro-sidebar-collapsed';
const ROOT_CLASS = 'retro-sidebar-collapsed';

function readIsCollapsed() {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

const [getIsRetroSidebarCollapsed, setIsRetroSidebarCollapsed] = createSignal(readIsCollapsed());

export { getIsRetroSidebarCollapsed };

export function toggleRetroSidebar() {
  const isCollapsed = !getIsRetroSidebarCollapsed();

  setIsRetroSidebarCollapsed(isCollapsed);

  requestMutation(() => {
    document.documentElement.classList.toggle(ROOT_CLASS, isCollapsed);
  });

  try {
    localStorage.setItem(STORAGE_KEY, String(isCollapsed));
  } catch {
    // Private mode: the choice lasts for the session
  }
}
