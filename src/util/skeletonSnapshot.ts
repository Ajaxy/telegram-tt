// The islands as a stylesheet, measured from the rendered ones and saved as a CSS snapshot, so a page load paints
// them on the static elements in `index.html` before any script runs. `UiLoader` then covers them with its skeleton.
// The island widths follow the viewport, so the snapshot applies only at the window width it was measured at.
import type { ThemeKey } from '../types';

import { SKELETON_SNAPSHOT_PATH } from '../config';
import { requestMeasure } from '../lib/fasterdom/fasterdom';
import { saveCssSnapshot } from './cssSnapshot';

// Above the wallpaper snapshot layers on `body`
const ISLAND_Z_INDEX = 2;
const HOST_SELECTOR = 'html.initial';
// Set by `initialChat.js` when the URL opens a chat
const WITH_CHAT_HOST_SELECTOR = `${HOST_SELECTOR}.with-initial-chat`;
// The window width is rounded, while media queries compare its exact value
const WIDTH_TOLERANCE = 0.5;

export function saveSkeletonSnapshot(systemTheme?: ThemeKey) {
  requestMeasure(() => {
    const css = buildSkeletonCss(systemTheme);
    if (!css) return;

    // The rules are short enough to be their own key
    void saveCssSnapshot(SKELETON_SNAPSHOT_PATH, css, () => css).catch(() => undefined);
  });
}

function buildSkeletonCss(systemTheme?: ThemeKey) {
  const { innerWidth: width, innerHeight: height } = window;
  const leftColumn = document.getElementById('LeftColumn');
  const leftColumnRect = leftColumn?.getBoundingClientRect();
  // Narrow layouts slide the left column out of view
  if (!leftColumnRect || !getIsInView(leftColumnRect, width)) return undefined;

  const rules = [buildIslandRule(`${HOST_SELECTOR} .initial-left-column`, leftColumnRect, height, {
    ...buildSurfaceStyles(leftColumn!),
    // The column glass takes the surface color of the shown screen, while page loads open the chat list. The column
    // cards keep its glass on every screen.
    'background-color': getComputedStyle(leftColumn!).getPropertyValue('--color-island'),
  })];

  const foldersSidebar = document.getElementById('FoldersSidebar');
  const foldersSidebarRect = foldersSidebar?.getBoundingClientRect();
  if (foldersSidebarRect && getIsInView(foldersSidebarRect, width)) {
    rules.push(buildIslandRule(
      `${HOST_SELECTOR} .initial-folders-sidebar`, foldersSidebarRect, height, buildSurfaceStyles(foldersSidebar!),
    ));
  }

  const rightColumn = document.getElementById('RightColumn');
  const rightColumnRect = rightColumn?.getBoundingClientRect();
  // The closed right column slides out of view
  if (rightColumnRect && getIsInView(rightColumnRect, width)) {
    rules.push(buildIslandRule(
      `${WITH_CHAT_HOST_SELECTOR} .initial-right-column`, rightColumnRect, height, buildSurfaceStyles(rightColumn!),
    ));
  }

  const conditions = [
    `(min-width: ${width - WIDTH_TOLERANCE}px)`,
    `(max-width: ${width + WIDTH_TOLERANCE}px)`,
    systemTheme && `(prefers-color-scheme: ${systemTheme})`,
  ].filter(Boolean);

  return `@media ${conditions.join(' and ')} { ${rules.join(' ')} }`;
}

function getIsInView(rect: DOMRect, viewportWidth: number) {
  return rect.left >= 0 && rect.right <= viewportWidth;
}

// Glass islands paint their tint, rim and blur on `::before`, under an outer shadow on the island itself
function buildSurfaceStyles(element: HTMLElement) {
  const style = getComputedStyle(element);
  const glassStyle = getComputedStyle(element, '::before');

  return {
    'background-color': glassStyle.backgroundColor,
    'box-shadow': [glassStyle.boxShadow, style.boxShadow].filter((value) => value !== 'none').join(', '),
    'border-radius': style.borderRadius,
    'corner-shape': style.getPropertyValue('corner-shape'),
    ...buildBackdropFilterStyles(glassStyle),
  };
}

// Runtime CSS skips Autoprefixer, while Safari before 18 reads and applies only the prefixed property
function buildBackdropFilterStyles(style: CSSStyleDeclaration) {
  const backdropFilter = style.getPropertyValue('backdrop-filter') || style.getPropertyValue('-webkit-backdrop-filter');

  return {
    'backdrop-filter': backdropFilter,
    '-webkit-backdrop-filter': backdropFilter,
  };
}

function buildIslandRule(selector: string, rect: DOMRect, viewportHeight: number, styles: Record<string, string>) {
  const declarations = [
    'position: fixed',
    `z-index: ${ISLAND_Z_INDEX}`,
    `top: ${rect.top}px`,
    `bottom: ${viewportHeight - rect.bottom}px`,
    `left: ${rect.left}px`,
    `width: ${rect.width}px`,
    ...Object.entries(styles)
      .filter(([, value]) => value && value !== 'none')
      .map(([property, value]) => `${property}: ${value}`),
  ];

  return `${selector} { ${declarations.join('; ')}; }`;
}
