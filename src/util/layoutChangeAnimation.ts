import { getGlobal } from '../global';

import { selectCanAnimateInterface } from '../global/selectors';

// The `::before` background keeps native corners while a separate clip reveals the unscaled contents
export function animateHeightReveal(
  element: HTMLElement, content: HTMLElement, fromHeight: number, toHeight: number, duration: number,
) {
  if (getIsAnimationDisabled()) return;

  const timing = { duration, easing: 'ease' };
  element.animate([
    { height: `${fromHeight}px` },
    { height: `${toHeight}px` },
  ], { ...timing, pseudoElement: '::before' });
  content.animate([
    { clipPath: `inset(0 0 ${toHeight - fromHeight}px)` },
    { clipPath: 'inset(0)' },
  ], timing);
}

// The element clips its contents while it changes to its new height
export function animateHeight(
  element: HTMLElement, fromHeight: number, toHeight: number, duration: number, easing = 'ease',
) {
  if (fromHeight === toHeight || getIsAnimationDisabled()) return;

  element.animate([
    { height: `${fromHeight}px`, overflow: 'hidden' },
    { height: `${toHeight}px`, overflow: 'hidden' },
  ], { duration, easing });
}

// The element has already moved to its new position, and it starts `x` and `y` pixels away from it
export function animateShift(element: HTMLElement, x: number, y: number, duration: number, easing = 'ease') {
  if (getIsAnimationDisabled()) return;

  element.animate([
    { transform: `translate(${x}px, ${y}px)` },
    { transform: 'none' },
  ], {
    duration,
    easing,
    // An additive shift preserves other animations, including opening and closing the dialog
    composite: 'add',
    // Chrome may start a composited animation a frame after the one it was made in, so the element holds its old
    // position until then
    fill: 'backwards',
  });
}

function getIsAnimationDisabled() {
  return !selectCanAnimateInterface(getGlobal());
}
