// Applies the collapsed Retro sidebar before the first paint, so the window skeleton and the column open at the rail
// width instead of narrowing once the app has loaded, see `src/components/retro/retroSidebar.ts`
try {
  if (localStorage.getItem('tt-retro-sidebar-collapsed') === 'true') {
    document.documentElement.classList.add('retro-sidebar-collapsed');
  }
} catch (e) {
  // Storage is unavailable, the sidebar opens expanded
}
