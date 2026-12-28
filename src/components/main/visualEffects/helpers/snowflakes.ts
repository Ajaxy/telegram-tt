import getRandomBetween from './getRandomBetween';

type Branch = {
  distance: number;
  length: number;
};

type SnowflakeShape = {
  branches: Branch[];
  branchAngle: number;
  coreRadius?: number;
  tipLength?: number;
  lineWidth: number;
};

const ARM_COUNT = 6;
const ARM_LENGTH = 11;
const ARM_ANGLE = (Math.PI * 2) / ARM_COUNT;
const VIEW_SIZE = 24;
const LINE_WIDTH = 1.5;
// CSS pixels; thinner lines fall apart as the flake turns
const MIN_LINE_WIDTH = 1.2;
// CSS pixels; the core and the tips of a smaller flake would merge into blots
const MIN_DETAILED_SIZE = 16;
// A turned sprite stays smooth only with spare resolution
const SPRITE_SCALE = 2;

const MIN_BRANCH_ANGLE = Math.PI * 0.27;
const MAX_BRANCH_ANGLE = Math.PI * 0.38;
// Keeps branches of neighboring arms from touching
const MAX_BRANCH_LENGTH_RATIO = 0.65;
// Shares of the line width
const MIN_BRANCH_LENGTH_RATIO = 1.7;
const BRANCH_GAP_RATIO = 2.4;
const BRANCHES_START = 3;
const BRANCHES_END = 10.8;
const BRANCH_SHIFT_RATIO = 0.1;

const CORE_CHANCE = 0.4;
const MIN_CORE_RADIUS = 3.5;
const MAX_CORE_RADIUS = 5;
const TIP_CHANCE = 0.35;
const MIN_TIP_LENGTH = 3;
const MAX_TIP_LENGTH = 4.5;
const TIP_WIDTH_RATIO = 0.45;

export function getSnowflakeSpriteSize(size: number, dpr: number) {
  return Math.ceil(size * dpr * SPRITE_SCALE);
}

export function drawSnowflakeSprite(
  ctx: OffscreenCanvasRenderingContext2D, x: number, y: number, size: number, dpr: number,
) {
  const spriteSize = getSnowflakeSpriteSize(size, dpr);

  ctx.save();
  // Round line caps of a small flake reach past its sprite, into the neighbors in a shared canvas
  ctx.beginPath();
  ctx.rect(x, y, spriteSize, spriteSize);
  ctx.clip();
  ctx.translate(x, y);
  drawSnowflake(ctx, buildSnowflakeShape(size), spriteSize);
  ctx.restore();
}

function buildSnowflakeShape(size: number): SnowflakeShape {
  const lineWidth = Math.max(LINE_WIDTH, (MIN_LINE_WIDTH / size) * VIEW_SIZE);
  const isDetailed = size >= MIN_DETAILED_SIZE;
  const hasCore = isDetailed && Math.random() < CORE_CHANCE;
  const hasTips = isDetailed && Math.random() < TIP_CHANCE;
  const coreRadius = hasCore ? getRandomBetween(MIN_CORE_RADIUS, MAX_CORE_RADIUS) : undefined;
  const tipLength = hasTips ? getRandomBetween(MIN_TIP_LENGTH, MAX_TIP_LENGTH) : undefined;

  return {
    branches: buildBranches(
      coreRadius ? coreRadius + lineWidth : BRANCHES_START,
      tipLength ? ARM_LENGTH - tipLength : BRANCHES_END,
      lineWidth,
    ),
    branchAngle: getRandomBetween(MIN_BRANCH_ANGLE, MAX_BRANCH_ANGLE),
    coreRadius,
    tipLength,
    lineWidth,
  };
}

function buildBranches(start: number, end: number, lineWidth: number): Branch[] {
  const maxCount = Math.floor((end - start) / (lineWidth * BRANCH_GAP_RATIO));
  const count = Math.ceil(Math.random() * maxCount);
  const slotLength = (end - start) / count;

  return Array.from({ length: count }, (_, i) => {
    const shift = getRandomBetween(-BRANCH_SHIFT_RATIO, BRANCH_SHIFT_RATIO);
    const distance = start + slotLength * (i + 0.5 + shift);
    const maxLength = Math.min(distance * MAX_BRANCH_LENGTH_RATIO, ARM_LENGTH + 1 - distance);

    return { distance, length: getRandomBetween(Math.min(lineWidth * MIN_BRANCH_LENGTH_RATIO, maxLength), maxLength) };
  });
}

function drawSnowflake(ctx: OffscreenCanvasRenderingContext2D, shape: SnowflakeShape, size: number) {
  const {
    branches, branchAngle, coreRadius, tipLength, lineWidth,
  } = shape;

  ctx.scale(size / VIEW_SIZE, size / VIEW_SIZE);
  ctx.translate(VIEW_SIZE / 2, VIEW_SIZE / 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  for (let i = 0; i < ARM_COUNT; i++) {
    const tipStart = ARM_LENGTH - (tipLength || 0);
    ctx.moveTo(0, 0);
    ctx.lineTo(tipStart, 0);

    if (tipLength) {
      const tipMiddle = tipStart + tipLength / 2;
      const tipOffset = tipLength * TIP_WIDTH_RATIO;
      ctx.lineTo(tipMiddle, tipOffset);
      ctx.lineTo(ARM_LENGTH, 0);
      ctx.lineTo(tipMiddle, -tipOffset);
      ctx.lineTo(tipStart, 0);
    }

    branches.forEach(({ distance, length }) => {
      const endX = distance + Math.cos(branchAngle) * length;
      const endY = Math.sin(branchAngle) * length;
      ctx.moveTo(endX, -endY);
      ctx.lineTo(distance, 0);
      ctx.lineTo(endX, endY);
    });

    if (coreRadius) {
      ctx.moveTo(coreRadius, 0);
      ctx.lineTo(Math.cos(ARM_ANGLE) * coreRadius, Math.sin(ARM_ANGLE) * coreRadius);
    }

    ctx.rotate(ARM_ANGLE);
  }
  ctx.stroke();
}
