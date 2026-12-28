import getRandomBetween from './getRandomBetween';
import { drawSnowflakeSprite, getSnowflakeSpriteSize } from './snowflakes';

type SnowfallOptions = {
  width: number;
  height: number;
  dpr: number;
  rem: number;
  count: number;
  isPaused: boolean;
};

export type SnowfallMessage = {
  type: 'init';
  canvas: OffscreenCanvas;
} | {
  type: 'update';
  options: SnowfallOptions;
};

type Flake = {
  spriteX: number;
  spriteY: number;
  spriteSize: number;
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

// In rem
const MIN_SIZE = 0.75;
const MAX_SIZE = 1.375;
const MAX_SWAY = 2;

const MIN_OPACITY = 0.5;
const MAX_OPACITY = 1;
const MIN_FALL_DURATION = 10;
const MAX_FALL_DURATION = 22;
const MIN_SWAY_DURATION = 5;
const MAX_SWAY_DURATION = 10;
const MAX_ROTATION = Math.PI / 2;
const MAX_FRAME_DURATION = 0.05;

let ctx: OffscreenCanvasRenderingContext2D;
// All sprites share a canvas, so the browser draws the flakes of a frame in one batch
let atlasCtx: OffscreenCanvasRenderingContext2D;
let atlasColumns = 0;
let atlasCellSize = 0;
let options: SnowfallOptions;
let flakes: Flake[] = [];
let flakesDpr = 0;
let lastFrameAt = 0;
let isFrameScheduled = false;

onmessage = ({ data }: MessageEvent<SnowfallMessage>) => {
  if (data.type === 'init') {
    ctx = data.canvas.getContext('2d')!;
    return;
  }

  options = data.options;

  const { canvas } = ctx;
  const { width, height, dpr, count } = options;
  if (flakes.length !== count || flakesDpr !== dpr) buildFlakes();

  const pixelWidth = Math.round(width * dpr);
  const pixelHeight = Math.round(height * dpr);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }

  // Resizing clears the canvas, so a frame is drawn at once, even on pause
  drawFlakes();
  scheduleFrame();
};

function buildFlakes() {
  const { dpr, rem, count } = options;

  atlasColumns = Math.ceil(Math.sqrt(count));
  atlasCellSize = getSnowflakeSpriteSize(MAX_SIZE * rem, dpr);
  atlasCtx = new OffscreenCanvas(
    atlasColumns * atlasCellSize, Math.ceil(count / atlasColumns) * atlasCellSize,
  ).getContext('2d')!;
  // Random progress covers the whole chat with snow at once
  flakes = Array.from({ length: count }, (_, i) => buildFlake(i, Math.random()));
  flakesDpr = dpr;
}

function buildFlake(index: number, fallProgress: number): Flake {
  const { dpr, rem } = options;
  const size = getRandomBetween(MIN_SIZE, MAX_SIZE) * rem;
  const spriteX = (index % atlasColumns) * atlasCellSize;
  const spriteY = Math.floor(index / atlasColumns) * atlasCellSize;

  atlasCtx.clearRect(spriteX, spriteY, atlasCellSize, atlasCellSize);
  drawSnowflakeSprite(atlasCtx, spriteX, spriteY, size, dpr);

  return {
    spriteX,
    spriteY,
    spriteSize: getSnowflakeSpriteSize(size, dpr),
    size,
    opacity: getRandomBetween(MIN_OPACITY, MAX_OPACITY),
    xRatio: Math.random(),
    fallProgress,
    fallDuration: getRandomBetween(MIN_FALL_DURATION, MAX_FALL_DURATION),
    swayPhase: getRandomBetween(0, Math.PI * 2),
    swayDuration: getRandomBetween(MIN_SWAY_DURATION, MAX_SWAY_DURATION),
    maxSway: getRandomBetween(-MAX_SWAY, MAX_SWAY) * rem,
    maxRotation: getRandomBetween(-MAX_ROTATION, MAX_ROTATION),
  };
}

function scheduleFrame() {
  if (isFrameScheduled || options.isPaused) return;

  isFrameScheduled = true;
  requestAnimationFrame(tick);
}

function tick(now: number) {
  isFrameScheduled = false;
  if (options.isPaused) return;

  moveFlakes(Math.min((now - lastFrameAt) / 1000, MAX_FRAME_DURATION));
  lastFrameAt = now;
  drawFlakes();
  scheduleFrame();
}

function moveFlakes(diff: number) {
  flakes.forEach((flake, i) => {
    flake.fallProgress += diff / flake.fallDuration;
    flake.swayPhase += (diff / flake.swayDuration) * Math.PI * 2;
    if (flake.fallProgress >= 1) flakes[i] = buildFlake(i, 0);
  });
}

function drawFlakes() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  flakes.forEach(drawFlake);
}

function drawFlake(flake: Flake) {
  const { width, height, dpr } = options;
  const {
    spriteX, spriteY, spriteSize, size, opacity, xRatio, fallProgress, swayPhase, maxSway, maxRotation,
  } = flake;
  const sway = Math.sin(swayPhase);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.translate(xRatio * width + sway * maxSway, fallProgress * (height + size) - size / 2);
  ctx.rotate(sway * maxRotation);
  ctx.globalAlpha = opacity;
  ctx.drawImage(atlasCtx.canvas, spriteX, spriteY, spriteSize, spriteSize, -size / 2, -size / 2, size, size);
}
