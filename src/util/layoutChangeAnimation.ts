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

export function animateShift(element: HTMLElement, x: number, y: number, duration: number) {
  if (getIsAnimationDisabled()) return;

  element.animate([
    { transform: `translate(${x}px, ${y}px)` },
    { transform: 'none' },
  ], {
    duration,
    easing: 'ease',
    // An additive shift preserves other animations, including opening and closing the dialog
    composite: 'add',
  });
}

function getIsAnimationDisabled() {
  return !selectCanAnimateInterface(getGlobal());
}
