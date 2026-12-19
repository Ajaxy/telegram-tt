import { clamp, getSmoothStep } from '../../../../util/math';

// `settle` overshoots by about 6% and `coast` by about 9%
const EASE_EXPONENT = 2.2;
const SETTLE_DECAY = 5.6;
const SETTLE_SWING = 6.2;
const COAST_DECAY = 4.2;
const COAST_SWING = 5.6;
const PULSE_DECAY = 0.3;
const LINEAR_EASING_STEPS = 28;
const MS_PER_SECOND = 1000;
// An older browser throws on an unknown easing in `animate()`, so it gets a plain curve instead
const IS_LINEAR_EASING_SUPPORTED = Boolean(window.CSS?.supports('animation-timing-function', 'linear(0, 1)'));
export const FRAME_DURATION = 1000 / 60;

export const EASE_EASING = buildLinearEasing(ease);
export const SETTLE_EASING = buildLinearEasing(settle);

export function ease(t: number) {
  return 1 - (1 - clamp(t, 0, 1)) ** EASE_EXPONENT;
}

export function settle(t: number) {
  return getSpringProgress(t, SETTLE_DECAY, SETTLE_SWING);
}

export function coast(t: number) {
  return getSpringProgress(t, COAST_DECAY, COAST_SWING);
}

export function pulse(t: number) {
  return Math.sin(Math.PI * t) * (1 - PULSE_DECAY * t);
}

// A wave of `frequency` hertz at `time` milliseconds that fades `e` times every `decay` milliseconds
export function getDampedWave(time: number, frequency: number, decay: number) {
  return Math.sin((2 * Math.PI * frequency * time) / MS_PER_SECOND) * Math.exp(-time / decay);
}

// A spring at `time` milliseconds that overshoots 1 and settles, fading `e` times every `1 / damping` seconds as it
// swings at `frequency` radians per second
export function getSpring(time: number, damping: number, frequency: number) {
  if (time <= 0) return 0;

  const seconds = time / MS_PER_SECOND;

  return 1 - Math.exp(-damping * seconds)
    * (Math.cos(frequency * seconds) + (damping / frequency) * Math.sin(frequency * seconds));
}

// For curves too sharp for the steps of `linear()` easing
export function sampleFrames(duration: number, getFrame: (time: number, progress: number) => Keyframe): Keyframe[] {
  const count = Math.ceil(duration / FRAME_DURATION);

  return Array.from({ length: count + 1 }, (_, i) => getFrame((i / count) * duration, i / count));
}

function buildLinearEasing(curve: (t: number) => number) {
  if (!IS_LINEAR_EASING_SUPPORTED) return 'ease-out';

  const points = Array.from({ length: LINEAR_EASING_STEPS + 1 }, (_, i) => curve(i / LINEAR_EASING_STEPS).toFixed(4));

  return `linear(${points.join(', ')})`;
}

function getSpringProgress(t: number, decay: number, swing: number) {
  return getSpring(getSmoothStep(t) * MS_PER_SECOND, decay, swing);
}
