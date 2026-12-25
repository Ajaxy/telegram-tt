import { requestMeasure } from '../../../../lib/fasterdom/fasterdom';
import { clamp, lerp } from '../../../../util/math';
import getRandomBetween from './getRandomBetween';

type Color = [number, number, number];
type ShellKind = 'sphere' | 'ring' | 'willow' | 'crackle';

type ShellConfig = {
  sparkCount: number;
  // Share of the show size
  radius: number;
  gravity: number;
  // Share of the speed lost per second
  drag: number;
  lifetime: number;
  trailDuration: number;
  lineWidth: number;
};

type Spark = {
  velocityX: number;
  velocityY: number;
  // From 0 to 1, sets the moments when the spark cools down and flickers
  phase: number;
};

type Shell = {
  kind: ShellKind;
  startX: number;
  x: number;
  y: number;
  burstAt: number;
  // Smaller shells look farther away
  scale: number;
  color: Color;
  sparks: Spark[];
};

type Shot = {
  kind: ShellKind;
  // Share of the screen
  x: number;
  y: number;
  burstAt: number;
  scale: number;
  isGolden?: boolean;
};

const SHELL_CONFIGS: Record<ShellKind, ShellConfig> = {
  sphere: {
    sparkCount: 160, radius: 0.36, gravity: 0.12, drag: 2.2, lifetime: 1.9, trailDuration: 0.45, lineWidth: 2.2,
  },
  ring: {
    sparkCount: 64, radius: 0.32, gravity: 0.1, drag: 2.4, lifetime: 1.7, trailDuration: 0.35, lineWidth: 2.6,
  },
  willow: {
    sparkCount: 100, radius: 0.33, gravity: 0.24, drag: 1.7, lifetime: 3, trailDuration: 0.95, lineWidth: 1.8,
  },
  crackle: {
    sparkCount: 110, radius: 0.3, gravity: 0.1, drag: 2.6, lifetime: 2, trailDuration: 0.25, lineWidth: 1.8,
  },
};
const SHELL_KINDS = Object.keys(SHELL_CONFIGS) as ShellKind[];

const WHITE: Color = [255, 255, 255];
const GOLD: Color = [255, 196, 92];
const EMBER: Color = [255, 96, 40];
const COLORS: Color[] = [
  GOLD, [255, 92, 110], [92, 200, 255], [180, 124, 255], [96, 232, 150], [255, 140, 66],
];

// One rocket, calm waves, then a golden finale.
// Bursts at the same moment make one flash; more than three flashes per second can trigger photosensitive seizures.
const SHOTS: Shot[] = [
  { kind: 'sphere', x: 0.5, y: 0.3, burstAt: 1.6, scale: 1.3, isGolden: true },
  { kind: 'ring', x: 0.2, y: 0.32, burstAt: 5.2, scale: 0.8 },
  { kind: 'sphere', x: 0.8, y: 0.25, burstAt: 6, scale: 1 },
  { kind: 'crackle', x: 0.34, y: 0.2, burstAt: 7, scale: 0.7 },
  { kind: 'sphere', x: 0.67, y: 0.34, burstAt: 7, scale: 0.7 },
  { kind: 'willow', x: 0.5, y: 0.2, burstAt: 8, scale: 1.1 },
  { kind: 'ring', x: 0.14, y: 0.36, burstAt: 9.2, scale: 0.7 },
  { kind: 'sphere', x: 0.5, y: 0.22, burstAt: 9.65, scale: 0.9 },
  { kind: 'ring', x: 0.86, y: 0.34, burstAt: 9.2, scale: 0.7 },
  { kind: 'crackle', x: 0.28, y: 0.24, burstAt: 10.5, scale: 0.9 },
  { kind: 'crackle', x: 0.73, y: 0.28, burstAt: 10.5, scale: 0.9 },
  { kind: 'willow', x: 0.15, y: 0.28, burstAt: 11.6, scale: 0.9, isGolden: true },
  { kind: 'willow', x: 0.85, y: 0.26, burstAt: 11.6, scale: 0.9, isGolden: true },
  { kind: 'sphere', x: 0.35, y: 0.2, burstAt: 12.05, scale: 0.9, isGolden: true },
  { kind: 'sphere', x: 0.66, y: 0.2, burstAt: 12.05, scale: 0.9, isGolden: true },
  { kind: 'crackle', x: 0.22, y: 0.36, burstAt: 12.5, scale: 0.7, isGolden: true },
  { kind: 'crackle', x: 0.78, y: 0.36, burstAt: 12.5, scale: 0.7, isGolden: true },
  { kind: 'willow', x: 0.5, y: 0.24, burstAt: 12.95, scale: 1.4, isGolden: true },
];
const SHOT_X_SPREAD = 0.04;
const SHOT_Y_SPREAD = 0.03;

const FLIGHT_DURATION = 1.1;
const FLIGHT_DRIFT = 0.06;
const FLIGHT_TRAIL_DURATION = 0.28;
const FLIGHT_LINE_WIDTH = 2.5;
const MAX_ACTIVE_SHELLS = 14;
const MOBILE_WIDTH = 600;
const MOBILE_SPARK_RATIO = 0.6;
const HEIGHT_RATIO = 0.8;

const TRAIL_SEGMENTS = 1;
// Long trails bend as they fall
const WILLOW_TRAIL_SEGMENTS = 3;
const WHITE_HOT_RATIO = 0.18;
const EMBER_START_RATIO = 0.35;
const ROCKET_HEAD_SIZE = 24;
const CRACKLE_START_RATIO = 0.4;
const CRACKLE_FREQUENCY = 34;
const CRACKLE_SIZE = 28;
const FLASH_DURATION = 0.3;
const FLASH_SIZE_RATIO = 0.7;
const AURA_SIZE_RATIO = 1.3;
const AURA_OPACITY = 0.4;
const SKY_LIGHT_DURATION = 1.4;
const SKY_LIGHT_SIZE_RATIO = 3.4;
const SKY_LIGHT_OPACITY = 0.35;
const GLOW_SPRITE_SIZE = 128;
const STREAK_SPRITE_LENGTH = 128;
const STREAK_SPRITE_WIDTH = 32;
const STREAK_CORE_WIDTH = 6;
const STREAK_BLOOM_WIDTH = 26;
const STREAK_BLOOM_OPACITY = 0.18;
// The soft glow around the core takes the rest of the sprite
const STREAK_WIDTH_RATIO = STREAK_SPRITE_WIDTH / STREAK_CORE_WIDTH;

const glowSprites = new Map<Color, HTMLCanvasElement>();
const streakSprites = new Map<Color, HTMLCanvasElement>();

// `lightCanvas` may have a low resolution, as it takes only wide soft glows that are costly to fill
export function startFireworks(canvas: HTMLCanvasElement, lightCanvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  const lightCtx = lightCanvas.getContext('2d');
  if (!ctx || !lightCtx) return undefined;

  const startedAt = performance.now();
  let pendingShots = SHOTS;
  let shells: Shell[] = [];
  let isStopped = false;

  function drawFrame() {
    if (isStopped) return;

    const now = getElapsed();
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const pixelRatio = canvas.width / width;
    const size = getShowSize(width, height);

    pendingShots = pendingShots.filter((shot) => {
      if (now < shot.burstAt - FLIGHT_DURATION) return true;

      shells.push(buildScheduledShell(shot, width, height));
      return false;
    });
    shells = shells.filter(({ kind, burstAt }) => now < burstAt + SHELL_CONFIGS[kind].lifetime);

    prepareCanvas(ctx!, pixelRatio);
    prepareCanvas(lightCtx!, lightCanvas.width / width);
    shells.forEach((shell) => {
      if (now < shell.burstAt) {
        drawRocket(ctx!, shell, now, height, pixelRatio);
      } else {
        drawLight(lightCtx!, shell, now - shell.burstAt, size);
        drawBurst(ctx!, shell, now - shell.burstAt, size, pixelRatio);
      }
    });

    requestMeasure(drawFrame);
  }

  function getElapsed() {
    return (performance.now() - startedAt) / 1000;
  }

  requestMeasure(drawFrame);

  return {
    launch: (x: number, y: number) => {
      if (shells.length >= MAX_ACTIVE_SHELLS) return;

      shells.push(buildShell({
        kind: getRandomItem(SHELL_KINDS), x, y, burstAt: getElapsed() + FLIGHT_DURATION, scale: 1,
      }, canvas.clientWidth, canvas.clientHeight));
    },
    stop: () => {
      isStopped = true;
    },
  };
}

function buildScheduledShell(shot: Shot, width: number, height: number) {
  return buildShell({
    ...shot,
    x: (shot.x + getRandomBetween(-SHOT_X_SPREAD, SHOT_X_SPREAD)) * width,
    y: (shot.y + getRandomBetween(-SHOT_Y_SPREAD, SHOT_Y_SPREAD)) * height,
  }, width, height);
}

function buildShell({
  kind, x, y, burstAt, scale, isGolden,
}: Shot, width: number, height: number): Shell {
  return {
    kind,
    startX: x + getRandomBetween(-FLIGHT_DRIFT, FLIGHT_DRIFT) * width,
    x,
    y,
    burstAt,
    scale,
    color: isGolden || kind === 'willow' ? GOLD : getRandomItem(COLORS),
    sparks: buildSparks(kind, scale * getShowSize(width, height), width < MOBILE_WIDTH ? MOBILE_SPARK_RATIO : 1),
  };
}

function buildSparks(kind: ShellKind, size: number, countRatio: number): Spark[] {
  const { sparkCount, radius, drag } = SHELL_CONFIGS[kind];
  const count = Math.round(sparkCount * countRatio);
  const speed = radius * size * drag;
  const ringTilt = getRandomBetween(0, Math.PI);
  const ringSquash = getRandomBetween(0.35, 0.9);

  return Array.from({ length: count }, (_, i) => {
    const phase = Math.random();

    if (kind === 'ring') {
      const angle = (i / count) * Math.PI * 2;
      const ringX = Math.cos(angle) * speed;
      const ringY = Math.sin(angle) * speed * ringSquash;

      return {
        velocityX: ringX * Math.cos(ringTilt) - ringY * Math.sin(ringTilt),
        velocityY: ringX * Math.sin(ringTilt) + ringY * Math.cos(ringTilt),
        phase,
      };
    }

    // An even spread over a sphere seen from the front
    const direction = getRandomBetween(0, Math.PI * 2);
    const depth = getRandomBetween(-1, 1);
    const sparkSpeed = speed * Math.sqrt(1 - depth ** 2) * getRandomBetween(0.85, 1);

    return { velocityX: Math.cos(direction) * sparkSpeed, velocityY: Math.sin(direction) * sparkSpeed, phase };
  });
}

function prepareCanvas(ctx: CanvasRenderingContext2D, pixelRatio: number) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.scale(pixelRatio, pixelRatio);
  ctx.globalCompositeOperation = 'lighter';
}

function drawRocket(ctx: CanvasRenderingContext2D, shell: Shell, now: number, height: number, pixelRatio: number) {
  const age = now - (shell.burstAt - FLIGHT_DURATION);
  const head = getRocketPosition(shell, age, height);
  const tail = getRocketPosition(shell, age - FLIGHT_TRAIL_DURATION, height);

  ctx.globalAlpha = Math.min(shell.scale, 1);
  drawStreak(ctx, GOLD, tail.x, tail.y, head.x, head.y, FLIGHT_LINE_WIDTH * shell.scale, pixelRatio);
  resetTransform(ctx, pixelRatio);
  drawGlow(ctx, GOLD, head.x, head.y, ROCKET_HEAD_SIZE * shell.scale, 1);
}

function getRocketPosition({ startX, x, y }: Shell, age: number, height: number) {
  const progress = clamp(age / FLIGHT_DURATION, 0, 1);

  return {
    x: lerp(startX, x, progress),
    y: lerp(height, y, 1 - (1 - progress) ** 2),
  };
}

function drawLight(ctx: CanvasRenderingContext2D, shell: Shell, age: number, size: number) {
  const {
    kind, x, y, scale, color,
  } = shell;

  drawFading(age, SKY_LIGHT_DURATION, (strength) => {
    drawGlow(ctx, color, x, y, size * SKY_LIGHT_SIZE_RATIO * scale, SKY_LIGHT_OPACITY * strength);
  });
  drawFading(age, SHELL_CONFIGS[kind].lifetime, (strength) => {
    drawGlow(ctx, color, x, y, size * AURA_SIZE_RATIO * scale, AURA_OPACITY * strength);
  });
  drawFading(age, FLASH_DURATION, (strength) => {
    drawGlow(ctx, WHITE, x, y, size * FLASH_SIZE_RATIO * scale, strength);
  });
}

function drawBurst(ctx: CanvasRenderingContext2D, shell: Shell, age: number, size: number, pixelRatio: number) {
  const {
    kind, scale, color, sparks,
  } = shell;
  const progress = age / SHELL_CONFIGS[kind].lifetime;
  const opacity = (1 - progress ** 2) * Math.min(scale, 1);
  const isCrackling = kind === 'crackle' && progress > CRACKLE_START_RATIO;

  if (isCrackling) {
    drawCrackle(ctx, shell, age, size, opacity, pixelRatio);
    return;
  }

  const heat = clamp(1 - progress / WHITE_HOT_RATIO, 0, 1);
  drawTrails(ctx, shell, sparks, WHITE, age, size, opacity * heat, pixelRatio);

  if (kind !== 'willow' || progress < EMBER_START_RATIO) {
    drawTrails(ctx, shell, sparks, color, age, size, opacity * (1 - heat), pixelRatio);
    return;
  }

  // The sparks cool down one by one
  const coolingPhase = (progress - EMBER_START_RATIO) / (1 - EMBER_START_RATIO);
  const hotSparks = sparks.filter(({ phase }) => phase > coolingPhase);
  const coolSparks = sparks.filter(({ phase }) => phase <= coolingPhase);
  drawTrails(ctx, shell, hotSparks, color, age, size, opacity, pixelRatio);
  drawTrails(ctx, shell, coolSparks, EMBER, age, size, opacity, pixelRatio);
}

function drawTrails(
  ctx: CanvasRenderingContext2D, shell: Shell, sparks: Spark[], color: Color, age: number, size: number,
  opacity: number, pixelRatio: number,
) {
  if (!opacity) return;

  const {
    kind, x, y, scale,
  } = shell;
  const {
    trailDuration, lineWidth, drag, gravity,
  } = SHELL_CONFIGS[kind];
  const segmentCount = kind === 'willow' ? WILLOW_TRAIL_SEGMENTS : TRAIL_SEGMENTS;

  for (let i = 0; i < segmentCount; i++) {
    const headAge = age - (i / segmentCount) * trailDuration;
    if (headAge <= 0) break;

    const head = getTravel(headAge, drag, gravity * size);
    const tail = getTravel(Math.max(headAge - trailDuration / segmentCount, 0), drag, gravity * size);

    ctx.globalAlpha = opacity * (1 - i / segmentCount);
    sparks.forEach(({ velocityX, velocityY }) => {
      drawStreak(
        ctx, color,
        x + velocityX * tail.reach, y + velocityY * tail.reach + tail.fall,
        x + velocityX * head.reach, y + velocityY * head.reach + head.fall,
        lineWidth * scale, pixelRatio,
      );
    });
  }

  resetTransform(ctx, pixelRatio);
}

function drawCrackle(
  ctx: CanvasRenderingContext2D, shell: Shell, age: number, size: number, opacity: number, pixelRatio: number,
) {
  const {
    kind, x, y, scale, color, sparks,
  } = shell;
  const { drag, gravity } = SHELL_CONFIGS[kind];
  const { reach, fall } = getTravel(age, drag, gravity * size);

  drawTrails(ctx, shell, sparks, color, age, size, opacity, pixelRatio);
  sparks.forEach(({ velocityX, velocityY, phase }) => {
    if (Math.sin(age * CRACKLE_FREQUENCY + phase * Math.PI * 2) < 0.5) return;

    drawGlow(ctx, WHITE, x + velocityX * reach, y + velocityY * reach + fall, CRACKLE_SIZE * scale, opacity);
  });
}

// Leaves the context turned along the streak
function drawStreak(
  ctx: CanvasRenderingContext2D, color: Color, fromX: number, fromY: number, toX: number, toY: number,
  lineWidth: number, pixelRatio: number,
) {
  const width = lineWidth * STREAK_WIDTH_RATIO;
  const distance = Math.hypot(toX - fromX, toY - fromY);
  const cos = distance ? (toX - fromX) / distance : 1;
  const sin = distance ? (toY - fromY) / distance : 0;
  const length = distance + width;

  ctx.setTransform(
    cos * pixelRatio, sin * pixelRatio, -sin * pixelRatio, cos * pixelRatio, toX * pixelRatio, toY * pixelRatio,
  );
  ctx.drawImage(getStreakSprite(color), width / 2 - length, -width / 2, length, width);
}

function resetTransform(ctx: CanvasRenderingContext2D, pixelRatio: number) {
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
}

// `reach` is multiplied by the spark velocity, `fall` is common for all sparks
function getTravel(age: number, drag: number, gravity: number) {
  const reach = (1 - Math.exp(-drag * age)) / drag;
  return { reach, fall: (gravity * (age - reach)) / drag };
}

function drawFading(age: number, duration: number, draw: (strength: number) => void) {
  if (age < duration) draw((1 - age / duration) ** 2);
}

function drawGlow(ctx: CanvasRenderingContext2D, color: Color, x: number, y: number, size: number, opacity: number) {
  ctx.globalAlpha = opacity;
  ctx.drawImage(getGlowSprite(color), x - size / 2, y - size / 2, size, size);
}

function getGlowSprite(color: Color) {
  return getSprite(glowSprites, color, GLOW_SPRITE_SIZE, GLOW_SPRITE_SIZE, (ctx) => {
    const center = GLOW_SPRITE_SIZE / 2;
    const gradient = ctx.createRadialGradient(center, center, 0, center, center, center);
    gradient.addColorStop(0, buildColor(color));
    gradient.addColorStop(0.25, buildColor(color, 0.45));
    gradient.addColorStop(0.6, buildColor(color, 0.1));
    gradient.addColorStop(1, buildColor(color, 0));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, GLOW_SPRITE_SIZE, GLOW_SPRITE_SIZE);
  });
}

function getStreakSprite(color: Color) {
  return getSprite(streakSprites, color, STREAK_SPRITE_LENGTH, STREAK_SPRITE_WIDTH, (ctx) => {
    const middle = STREAK_SPRITE_WIDTH / 2;
    const headX = STREAK_SPRITE_LENGTH - middle;
    const gradient = ctx.createLinearGradient(middle, 0, headX, 0);
    gradient.addColorStop(0, buildColor(color, 0));
    gradient.addColorStop(1, buildColor(color));
    ctx.strokeStyle = gradient;
    ctx.lineCap = 'round';

    ctx.beginPath();
    ctx.moveTo(middle, middle);
    ctx.lineTo(headX, middle);

    ctx.globalAlpha = STREAK_BLOOM_OPACITY;
    ctx.lineWidth = STREAK_BLOOM_WIDTH;
    ctx.stroke();
    ctx.lineWidth = STREAK_BLOOM_WIDTH / 2;
    ctx.stroke();

    ctx.globalAlpha = 1;
    ctx.lineWidth = STREAK_CORE_WIDTH;
    ctx.stroke();
  });
}

function getSprite(
  sprites: Map<Color, HTMLCanvasElement>, color: Color, width: number, height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
) {
  const cachedSprite = sprites.get(color);
  if (cachedSprite) return cachedSprite;

  const sprite = document.createElement('canvas');
  sprite.width = width;
  sprite.height = height;

  const ctx = sprite.getContext('2d');
  if (ctx) draw(ctx);

  sprites.set(color, sprite);
  return sprite;
}

function getShowSize(width: number, height: number) {
  return Math.min(width, height * HEIGHT_RATIO);
}

function buildColor([red, green, blue]: Color, opacity = 1) {
  return `rgba(${Math.round(red)}, ${Math.round(green)}, ${Math.round(blue)}, ${opacity})`;
}

function getRandomItem<T>(items: T[]) {
  return items[Math.floor(Math.random() * items.length)];
}
