import type { TimingFn } from '../../util/animation';

import { timingFunctions } from '../../util/animation';
import { shuffle } from '../../util/iteratees';
import { clamp, lerp } from '../../util/math';

// Degrees, except for the lift, which is in units of the model
export type StarPose = {
  turn: number;
  tilt: number;
  lift: number;
};

type Track = {
  axis: keyof StarPose;
  values: number[];
  duration: number;
  delay?: number;
  timing: TimingFn;
};

type Animation = {
  startTime: number;
  tracks: Track[];
};

const FULL_TURN = 360;
const IDLE_DELAY = 2000;
const IDLE_MOVES = ['pull', 'spin', 'back', 'halfTurns', 'halfTurns'] as const;
const PULL_TURN = 485;
const PULL_TILT = 48;
const PULL_VARIANTS = 4;
const BACK_HOLD = 10000;
const BACK_LIFTS = [0, 2, -3, 2, -1, 2, -3, 2, -1, 0];

const RELEASE_DURATION = 600;
const TAP_DURATION = 220;
const TAP_MIN_ANGLE = 40;
const TAP_ANGLE_SPREAD = 30;
const TAP_MAX_TURN = 10;

const DRAG_TURN_SPEED = 0.5;
const DRAG_TILT_SPEED = 0.05;

const BEZIER_ITERATIONS = 13;
const BEZIER_PRECISION = 0.001;

const SHINE_INTERVAL = 4;
const SHINE_START_DELAY = 1;
const SHINE_PAUSE = 1.1;
const SHINE_DURATION = 0.9;

const easeOut = createCubicBezier(0, 0, 0.58, 1);
const easeDefault = createCubicBezier(0.25, 0.1, 0.25, 1);
const easeOutQuint = createCubicBezier(0.23, 1, 0.32, 1);
const { easeOvershoot } = timingFunctions;

// Ported from telegram.org, including the jumps between the segments of the `back` move. All times are in milliseconds
// of the star clock.
export function createStarMotion() {
  const pose: StarPose = { turn: 0, tilt: 0, lift: 0 };

  let animation: Animation | undefined;
  let idleTime: number | undefined = IDLE_DELAY;
  let idleMoves = shuffle(IDLE_MOVES);

  function update(time: number) {
    if (animation && advance(animation, time)) {
      animation = undefined;
      pose.turn %= FULL_TURN;
      idleTime ??= time + IDLE_DELAY;
    }

    if (!animation && idleTime !== undefined && time >= idleTime) {
      startIdleMove(time);
    }
  }

  function advance({ startTime, tracks }: Animation, time: number) {
    let isEnded = true;

    tracks.forEach(({ axis, values, duration, delay = 0, timing }) => {
      const elapsed = time - startTime - delay;
      if (elapsed < duration) isEnded = false;
      if (elapsed < 0) return;

      const segmentCount = values.length - 1;
      const position = timing(Math.min(elapsed / duration, 1)) * segmentCount;
      const segment = clamp(Math.floor(position), 0, segmentCount - 1);
      pose[axis] = lerp(values[segment], values[segment + 1], position - segment);
    });

    return isEnded;
  }

  function play(startTime: number, tracks: Track[]) {
    idleTime = undefined;
    animation = { startTime, tracks };
  }

  function startIdleMove(time: number) {
    const move = idleMoves.pop()!;
    if (!idleMoves.length) idleMoves = shuffle(IDLE_MOVES);

    const { turn, tilt } = pose;

    switch (move) {
      case 'pull': {
        const variant = Math.floor(Math.random() * PULL_VARIANTS);
        if (!variant) {
          play(time, [
            { axis: 'tilt', values: [tilt, PULL_TILT], duration: 2300, timing: easeOutQuint },
            { axis: 'tilt', values: [PULL_TILT, 0], duration: 500, delay: 2300, timing: easeOvershoot },
          ]);
          break;
        }

        const pulledTurn = variant === 1 ? -PULL_TURN : PULL_TURN;
        play(time, [
          { axis: 'turn', values: [turn, pulledTurn], duration: 3000, timing: easeOutQuint },
          { axis: 'turn', values: [pulledTurn, 0], duration: 1000, delay: 3000, timing: easeOvershoot },
        ]);
        break;
      }

      case 'spin':
        play(time, [{ axis: 'turn', values: [turn, FULL_TURN], duration: 8000, timing: easeDefault }]);
        break;

      case 'back':
        play(time, [
          { axis: 'turn', values: [turn, 184], duration: 600, timing: easeOut },
          { axis: 'tilt', values: [tilt, 50], duration: 600, timing: easeOut },
          { axis: 'lift', values: BACK_LIFTS, duration: BACK_HOLD, timing: timingFunctions.linear },
          { axis: 'turn', values: [180, 0], duration: 800, delay: BACK_HOLD, timing: easeOvershoot },
          { axis: 'tilt', values: [60, 0], duration: 800, delay: BACK_HOLD, timing: easeOvershoot },
        ]);
        break;

      case 'halfTurns':
        play(time, [
          { axis: 'turn', values: [turn, 180], duration: 600, timing: easeDefault },
          { axis: 'turn', values: [180, FULL_TURN], duration: 600, delay: 2000, timing: easeDefault },
        ]);
        break;
    }
  }

  function press() {
    animation = undefined;
    idleTime = undefined;
  }

  // Distances are in device pixels
  function drag(distanceX: number, distanceY: number) {
    pose.turn -= distanceX * DRAG_TURN_SPEED;
    pose.tilt -= distanceY * DRAG_TILT_SPEED;
  }

  function release(time: number) {
    animation = {
      startTime: time,
      tracks: (['turn', 'tilt', 'lift'] as const).map((axis) => ({
        axis, values: [pose[axis], 0], duration: RELEASE_DURATION, timing: easeOvershoot,
      })),
    };
    idleTime = time + IDLE_DELAY;
  }

  // Coordinates are relative to the center, from -1 to 1
  function tap(time: number, x: number, y: number) {
    if (Math.abs(pose.turn) > TAP_MAX_TURN) {
      release(time);
      return;
    }

    const { turn, tilt, lift } = pose;
    const pushedTurn = -x * getTapAngle();
    const pushedTilt = -y * getTapAngle();

    play(time, [
      { axis: 'turn', values: [turn, pushedTurn], duration: TAP_DURATION, timing: easeOutQuint },
      { axis: 'tilt', values: [tilt, pushedTilt], duration: TAP_DURATION, timing: easeOutQuint },
      { axis: 'turn', values: [pushedTurn, 0], duration: RELEASE_DURATION, delay: TAP_DURATION, timing: easeOvershoot },
      { axis: 'tilt', values: [pushedTilt, 0], duration: RELEASE_DURATION, delay: TAP_DURATION, timing: easeOvershoot },
      { axis: 'lift', values: [lift, 0], duration: RELEASE_DURATION, timing: easeOvershoot },
    ]);
  }

  return {
    pose, update, press, drag, release, tap,
  };
}

// The sum of both texture coordinates along the middle of the light band
export function getShinePosition(seconds: number) {
  const cycleTime = Math.max(0, seconds - SHINE_START_DELAY) % SHINE_INTERVAL;
  const progress = clamp((cycleTime - SHINE_PAUSE) / SHINE_DURATION, 0, 1);

  return 2 * (1.6 * easeOut(progress) - 0.13);
}

function getTapAngle() {
  return TAP_MIN_ANGLE + Math.random() * TAP_ANGLE_SPREAD;
}

function createCubicBezier(x1: number, y1: number, x2: number, y2: number): TimingFn {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  return (progress) => {
    let t = progress;

    for (let i = 0; i < BEZIER_ITERATIONS; i++) {
      const error = t * (cx + t * (bx + t * ax)) - progress;
      if (Math.abs(error) < BEZIER_PRECISION) break;

      t -= error / (cx + t * (2 * bx + 3 * ax * t));
    }

    return t * (cy + t * (by + t * ay));
  };
}
