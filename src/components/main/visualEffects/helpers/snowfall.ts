import { requestMeasure } from '../../../../lib/fasterdom/fasterdom';
import { REM } from '../../../common/helpers/mediaDimensions';
import getRandomBetween from './getRandomBetween';
import { buildSnowflakeSprite } from './snowflakes';

type Flake = {
  sprite: HTMLCanvasElement;
  size: number;
  opacity: number;
  xRatio: number;
  fallProgress: number;
  fallDuration: number;
  swayPhase: number;
  swayDuration: number;
  maxSway: number;
  maxRotation: number;
};

const MIN_SIZE = 0.75 * REM;
const MAX_SIZE = 1.375 * REM;
const MIN_OPACITY = 0.5;
const MAX_OPACITY = 1;
const MIN_FALL_DURATION = 10;
const MAX_FALL_DURATION = 22;
const MIN_SWAY_DURATION = 5;
const MAX_SWAY_DURATION = 10;
const MAX_SWAY = 2 * REM;
const MAX_ROTATION = Math.PI / 2;
const MAX_FRAME_DURATION = 0.05;

export function buildFlakes(count: number, dpr: number) {
  // Random progress covers the whole chat with snow at once
  return Array.from({ length: count }, () => buildFlake(dpr, Math.random()));
}

export function startSnowfall(canvas: HTMLCanvasElement, flakes: Flake[], dpr: number, isPaused: boolean) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;

  let lastFrameAt = performance.now();
  let isStopped = false;

  function drawFrame() {
    if (isStopped) return;

    const now = performance.now();
    const diff = Math.min((now - lastFrameAt) / 1000, MAX_FRAME_DURATION);
    lastFrameAt = now;

    flakes.forEach((flake, i) => {
      flake.fallProgress += diff / flake.fallDuration;
      flake.swayPhase += (diff / flake.swayDuration) * Math.PI * 2;
      if (flake.fallProgress >= 1) flakes[i] = buildFlake(dpr, 0);
    });

    ctx!.setTransform(1, 0, 0, 1, 0, 0);
    ctx!.clearRect(0, 0, canvas.width, canvas.height);
    flakes.forEach((flake) => drawFlake(ctx!, flake, dpr));

    if (!isPaused) requestMeasure(drawFrame);
  }

  // Resizing clears the canvas, so the first frame is drawn at once, even on pause
  drawFrame();

  return () => {
    isStopped = true;
  };
}

function buildFlake(dpr: number, fallProgress: number): Flake {
  const size = getRandomBetween(MIN_SIZE, MAX_SIZE);

  return {
    sprite: buildSnowflakeSprite(size, dpr),
    size,
    opacity: getRandomBetween(MIN_OPACITY, MAX_OPACITY),
    xRatio: Math.random(),
    fallProgress,
    fallDuration: getRandomBetween(MIN_FALL_DURATION, MAX_FALL_DURATION),
    swayPhase: getRandomBetween(0, Math.PI * 2),
    swayDuration: getRandomBetween(MIN_SWAY_DURATION, MAX_SWAY_DURATION),
    maxSway: getRandomBetween(-MAX_SWAY, MAX_SWAY),
    maxRotation: getRandomBetween(-MAX_ROTATION, MAX_ROTATION),
  };
}

function drawFlake(ctx: CanvasRenderingContext2D, flake: Flake, dpr: number) {
  const {
    sprite, size, opacity, xRatio, fallProgress, swayPhase, maxSway, maxRotation,
  } = flake;
  const width = ctx.canvas.width / dpr;
  const height = ctx.canvas.height / dpr;
  const sway = Math.sin(swayPhase);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.translate(xRatio * width + sway * maxSway, fallProgress * (height + size) - size / 2);
  ctx.rotate(sway * maxRotation);
  ctx.globalAlpha = opacity;
  ctx.drawImage(sprite, -size / 2, -size / 2, size, size);
}
