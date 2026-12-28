import type { StarColor } from './renderer';

import { timingFunctions } from '../../util/animation';
import { clamp, lerp } from '../../util/math';
import { requestMutation } from '../fasterdom/fasterdom';

type Particle = {
  x: number;
  y: number;
  directionX: number;
  directionY: number;
  age: number;
  lifetime: number;
  opacity: number;
  glintIndex: number;
};

const COLORS: Record<StarColor, string[]> = {
  purple: ['#AA69EA'],
  gold: ['#FDD219', '#F9B004', '#F09903'],
};
const PARTICLE_COUNT = 50;
const GLINT_SIZES = [4, 12, 10];
const GLINT_SCALE = 2;
const SMALL_GLINT_SIZE = 6;
const GLINT_POWER = 0.3;
const SMALL_GLINT_POWER = 0.55;
const GLINT_STEPS = 56;

// Multiples of the star size
const INNER_RADIUS = 0.55;
const SPAWN_RADIUS = 1.2;
const OUTER_RADIUS = 1.45;

const FLATTENING = 0.6;
const CENTER_DENSITY = 1.7;
const OUTER_FADE_SHARE = 0.34;
const MIN_DISTANCE = 12;
const SPAWN_ATTEMPTS = 6;
const EDGE_OVERFLOW = 15;
const EDGE_FADE_X = 24;
const EDGE_FADE_Y = 12;

const SPEED = 4 / 660;
const INTRO_SPEED = 4;
const INTRO_DURATION = 1200;
const MAX_BOOST = 3.5;
const BOOST_PER_DEGREE = 0.02;
const BOOST_DECAY = 200;

const MIN_LIFETIME = 2000;
const LIFETIME_SPREAD = 3000;
const APPEAR_DURATION = 200;
const FADE_OUT_DURATION = 150;

export function createStarField(canvas: HTMLCanvasElement, starSize: number, color: StarColor) {
  const ctx = canvas.getContext('2d')!;

  let particles: Particle[] = [];
  let glints: HTMLCanvasElement[] = [];
  let width = 0;
  let height = 0;
  let pixelRatio = 0;
  let time = 0;
  let boost = 1;

  const resizeObserver = new ResizeObserver(([{ contentRect }]) => {
    width = contentRect.width;
    height = contentRect.height;
    requestMutation(resize);
  });
  resizeObserver.observe(canvas);

  function resize() {
    pixelRatio = window.devicePixelRatio;
    glints = COLORS[color].flatMap((fill) => GLINT_SIZES.map((size) => (
      drawGlint(size, fill, GLINT_SCALE * pixelRatio)
    )));
    particles = [];
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      particles.push(spawn());
    }

    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
  }

  // Speed is in degrees per second
  function draw(elapsed: number, starSpeed: number) {
    if (pixelRatio && pixelRatio !== window.devicePixelRatio) requestMutation(resize);

    move(elapsed, starSpeed);
    paint();
  }

  function move(elapsed: number, starSpeed: number) {
    time += elapsed;

    const targetBoost = Math.min(MAX_BOOST, 1 + Math.abs(starSpeed) * BOOST_PER_DEGREE);
    boost = Math.max(targetBoost, 1 + (boost - 1) * Math.exp(-elapsed / BOOST_DECAY));
    const introProgress = timingFunctions.easeOutCubic(Math.min(time / INTRO_DURATION, 1));
    const distance = SPEED * elapsed * Math.max(lerp(INTRO_SPEED, 1, introProgress), boost);

    particles.forEach((particle, i) => {
      particle.age += elapsed;
      particle.x += particle.directionX * distance;
      particle.y += particle.directionY * distance;

      if (particle.age > particle.lifetime || !getIsInside(particle.x, particle.y)) {
        particles[i] = spawn(particle);
      }
    });
  }

  function paint() {
    const innerRadius = INNER_RADIUS * starSize;
    const outerRadius = OUTER_RADIUS * starSize;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    particles.forEach(({ x, y, age, lifetime, opacity, glintIndex }) => {
      const left = width / 2 + x;
      const top = height / 2 + y;
      const flatDistance = Math.hypot(x, y / FLATTENING);
      const nearestDistance = (innerRadius * flatDistance) / (Math.hypot(x, y) || 1);
      const outerFade = clamp(
        (outerRadius - flatDistance) / ((outerRadius - nearestDistance) * OUTER_FADE_SHARE), 0, 1,
      );
      const edgeFade = Math.min(
        1, top / EDGE_FADE_Y - 1, (height - top) / EDGE_FADE_Y, left / EDGE_FADE_X, (width - left) / EDGE_FADE_X,
      );
      const ageFade = clamp((lifetime - age) / FADE_OUT_DURATION, 0, 1);
      const alpha = opacity * outerFade * edgeFade * ageFade;

      const glint = glints[glintIndex];
      const size = Math.round(glint.width * timingFunctions.easeOvershoot(Math.min(age / APPEAR_DURATION, 1)));
      if (alpha <= 0 || size <= 0) return;

      ctx.globalAlpha = alpha;
      ctx.drawImage(
        glint, Math.round(left * pixelRatio - size / 2), Math.round(top * pixelRatio - size / 2), size, size,
      );
    });
  }

  function spawn(replaced?: Particle): Particle {
    let x = 0;
    let y = 0;

    for (let i = 0; i < SPAWN_ATTEMPTS; i++) {
      const angle = Math.random() * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const minRadius = (INNER_RADIUS * starSize) / Math.hypot(cos, FLATTENING * sin);
      const maxRadius = Math.max(minRadius, Math.min(width / 2, SPAWN_RADIUS * starSize));
      const radius = lerp(minRadius, maxRadius, Math.random() ** CENTER_DENSITY);
      x = radius * cos;
      y = radius * sin * FLATTENING;

      if (getIsInside(x, y) && getIsApart(x, y, replaced)) break;
    }

    const length = Math.hypot(x, y) || 1;

    return {
      x,
      y,
      directionX: x / length,
      directionY: y / length,
      age: 0,
      lifetime: MIN_LIFETIME + Math.random() * LIFETIME_SPREAD,
      opacity: (1 + Math.random()) / 2,
      glintIndex: Math.floor(Math.random() * glints.length),
    };
  }

  function getIsInside(x: number, y: number) {
    return Math.abs(x) < width / 2 + EDGE_OVERFLOW && Math.abs(y) < height / 2 + EDGE_OVERFLOW;
  }

  function getIsApart(x: number, y: number, replaced?: Particle) {
    return particles.every((particle) => (
      particle === replaced || Math.abs(particle.x - x) >= MIN_DISTANCE || Math.abs(particle.y - y) >= MIN_DISTANCE
    ));
  }

  function destroy() {
    resizeObserver.disconnect();
  }

  return { draw, destroy };
}

// A four-pointed superellipse
function drawGlint(size: number, fill: string, scale: number) {
  const canvas = document.createElement('canvas');
  const pixelSize = Math.max(2, Math.round(size * scale));
  canvas.width = pixelSize;
  canvas.height = pixelSize;

  const ctx = canvas.getContext('2d')!;
  const radius = pixelSize / 2;
  const power = 2 / (size < SMALL_GLINT_SIZE ? SMALL_GLINT_POWER : GLINT_POWER);

  ctx.translate(radius, radius);
  for (let i = 0; i < GLINT_STEPS; i++) {
    const angle = (i / GLINT_STEPS) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    ctx.lineTo(radius * Math.sign(cos) * Math.abs(cos) ** power, radius * Math.sign(sin) * Math.abs(sin) ** power);
  }
  ctx.fillStyle = fill;
  ctx.fill();

  return canvas;
}
