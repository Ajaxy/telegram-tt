import type { GpuDeviceHold } from '../../lib/gpu/device';

import { acquireGpuDevice } from '../../lib/gpu/device';
import { easeThemeSwitch, THEME_SWITCH_DURATION_MS } from '../switchTheme';

// Matches Telegram macOS's `SoftwareGradientBackground` and `BackgroundGradientView`

const SHADER = `
struct Uniforms {
  colors: array<vec4f, 4>,
  positions: array<vec4f, 4>,
  linearDirection: vec2f,
  resolution: vec2f,
  colorCount: f32,
}

@group(0) @binding(0) var<uniform> u: Uniforms;

@vertex
fn vs(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let corner = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return vec4f(corner * 2.0 - 1.0, 0.0, 1.0);
}

fn weight(position: vec2f, colorPosition: vec2f) -> f32 {
  let value = max(0.0, 0.92 - distance(position, colorPosition));
  return value * value * value;
}

@fragment
fn fs(@builtin(position) fragCoord: vec4f) -> @location(0) vec4f {
  // Native freeform rendering and the CPU fallback sample pixel indices
  var position = (fragCoord.xy - 0.5) / u.resolution;

  if (u.colorCount < 3.0) {
    let ratio = select(clamp(dot(position - 0.5, u.linearDirection) + 0.5, 0.0, 1.0), 0.0, u.colorCount < 2.0);
    return vec4f(mix(u.colors[0].rgb, u.colors[1].rgb, ratio) / 255.0, 1.0);
  }

  let centered = position - 0.5;
  let swirlFactor = 0.35 * length(centered);
  let theta = swirlFactor * swirlFactor * 0.8 * 8.0;
  let sinTheta = sin(theta);
  let cosTheta = cos(theta);
  position = clamp(vec2f(
    centered.x * cosTheta - centered.y * sinTheta,
    centered.x * sinTheta + centered.y * cosTheta,
  ) + 0.5, vec2f(0.0), vec2f(1.0));

  let dp1 = weight(position, u.positions[0].xy);
  let dp2 = weight(position, u.positions[1].xy);
  let dp3 = weight(position, u.positions[2].xy);
  let dp4 = select(0.0, weight(position, u.positions[3].xy), u.colorCount > 3.0);
  return vec4f((u.colors[0].rgb * dp1 + u.colors[1].rgb * dp2 + u.colors[2].rgb * dp3 + u.colors[3].rgb * dp4)
    / (255.0 * (dp1 + dp2 + dp3 + dp4)), 1.0);
}
`;

const KEY_POINTS = [
  [0.8, 0.9],
  [0.6, 0.8],
  [0.35, 0.75],
  [0.25, 0.4],
  [0.2, 0.1],
  [0.4, 0.2],
  [0.65, 0.25],
  [0.75, 0.6],
];

const ANIMATION_SPEED = 0.1;
const POSITION_EPSILON = 0.01;
const COLOR_POINT_COUNT = 4;
const KEY_POINT_STEP = 2;
// `Uniforms` in the shader: 4 colors and 4 positions of 16 bytes each, then 2 + 2 + 1 floats padded to 16 bytes
const UNIFORM_FLOAT_COUNT = 40;
const POSITIONS_OFFSET = 16;
const LINEAR_DIRECTION_OFFSET = 32;
const RESOLUTION_OFFSET = 34;
const COLOR_COUNT_OFFSET = 36;
const UNIFORM_VECTOR_SIZE = 4;
const STATIC_GRADIENT_SIZE = 64;
const BLEND_POWER = 3;
const BLEND_RADIUS = 0.92;
const SWIRL_FACTOR = 0.35;
const SWIRL_ANGLE_MULTIPLIER = 0.8 * 8;
const MIN_FREEFORM_COLORS = 3;
const MAX_CHANNEL = 255;
const PIXEL_CHANNEL_COUNT = 4;
const GREEN_CHANNEL_OFFSET = 1;
const BLUE_CHANNEL_OFFSET = 2;
const ALPHA_CHANNEL_OFFSET = 3;
const HEX_CHANNEL_LENGTH = 2;
const HEX_RADIX = 16;
const DEGREES_TO_RADIANS = Math.PI / 180;
const ROTATION_CENTER = 0.5;
const FULL_ROTATION = 360;

export type GradientRenderer = {
  update: (colors: string[], shouldSnap?: boolean, rotation?: number, aspectRatio?: number) => void;
  advancePosition: () => void;
  destroy: () => void;
};

const ACTIVE_RENDERERS = new Set<GradientRenderer>();

// Advances every active gradient by one step, e.g. when the user sends a message
export function scrollGradientBackground() {
  ACTIVE_RENDERERS.forEach((renderer) => renderer.advancePosition());
}

type GpuResources = {
  hold: GpuDeviceHold;
  context: GPUCanvasContext;
  pipeline: GPURenderPipeline;
  buffer: GPUBuffer;
  bindGroup: GPUBindGroup;
};

function setupGpu(canvas: HTMLCanvasElement, hold: GpuDeviceHold): GpuResources | undefined {
  const context = canvas.getContext('webgpu');
  if (!context) return undefined;

  const { device, format } = hold;
  context.configure({ device, format, alphaMode: 'opaque' });

  const module = device.createShaderModule({ code: SHADER });
  const pipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'vs' },
    fragment: { module, entryPoint: 'fs', targets: [{ format }] },
  });
  const buffer = device.createBuffer({
    size: UNIFORM_FLOAT_COUNT * Float32Array.BYTES_PER_ELEMENT,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer } }],
  });

  return {
    hold, context, pipeline, buffer, bindGroup,
  };
}

export function createGradientRenderer(
  canvas: HTMLCanvasElement, colors: string[], rotation?: number,
  options?: {
    noPositionAnimation?: boolean;
    aspectRatio?: number;
    colorMorphDurationMs?: number;
    colorMorphEasing?: (t: number) => number;
    onRender?: NoneToVoidFunction;
  },
): GradientRenderer | undefined {
  const outputContext = canvas.getContext('2d');
  if (!outputContext) return undefined;

  // Keep drawable pixels separate from the GPU context so a reset cannot blank the wallpaper or bubble source
  const gpuCanvas = document.createElement('canvas');
  gpuCanvas.width = canvas.width;
  gpuCanvas.height = canvas.height;

  // The device starts asynchronously, so the CPU draws the same gradient until then and without WebGPU
  let resources: GpuResources | undefined;
  let isDestroyed = false;
  const uniforms = new Float32Array(UNIFORM_FLOAT_COUNT);

  let colorVectors = buildColorVectors(colors);
  let targetColorVectors = colorVectors;
  let initialColorVectors = colorVectors;
  let colorMorphStartedAt: number | undefined;
  let linearDirection = buildLinearDirection(rotation, options?.aspectRatio);

  let keyShift = 0;
  const currentPositions = Array.from(
    { length: COLOR_POINT_COUNT },
    (_value, index) => [...KEY_POINTS[index * KEY_POINT_STEP]],
  );
  let targetPositions = pickTargetPositions();

  // A single frame loop renders overlapping color and position animations once per frame
  let animationFrame: number | undefined;

  function pickTargetPositions() {
    const positions = buildTargetPositions(keyShift);
    keyShift = (keyShift + 1) % KEY_POINTS.length;
    return positions;
  }

  function buildTargetPositions(shift: number) {
    return Array.from(
      { length: COLOR_POINT_COUNT },
      (_value, index) => KEY_POINTS[(shift + index * KEY_POINT_STEP) % KEY_POINTS.length],
    );
  }

  function render() {
    if (!resources) {
      drawGradient(outputContext!, colorVectors, currentPositions, linearDirection);
      options?.onRender?.();
      return;
    }
    const {
      hold: { device }, context, pipeline, buffer, bindGroup,
    } = resources;

    colorVectors.forEach((color, index) => uniforms.set(color, index * UNIFORM_VECTOR_SIZE));
    currentPositions.forEach((position, index) => {
      uniforms.set(position, POSITIONS_OFFSET + index * UNIFORM_VECTOR_SIZE);
    });
    uniforms.set(linearDirection, LINEAR_DIRECTION_OFFSET);
    uniforms.set([gpuCanvas.width, gpuCanvas.height], RESOLUTION_OFFSET);
    uniforms[COLOR_COUNT_OFFSET] = colorVectors.length;
    device.queue.writeBuffer(buffer, 0, uniforms);

    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [{
        view: context.getCurrentTexture().createView(),
        loadOp: 'clear',
        storeOp: 'store',
      }],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.draw(3);
    pass.end();
    device.queue.submit([encoder.finish()]);
    // The current texture stays readable until the task ends
    outputContext!.drawImage(gpuCanvas, 0, 0);
    options?.onRender?.();
  }

  // Eases the color stops and reports whether the morph is active
  function stepColors() {
    if (colorMorphStartedAt === undefined) return false;
    const duration = options?.colorMorphDurationMs ?? THEME_SWITCH_DURATION_MS;
    const progress = Math.min((performance.now() - colorMorphStartedAt) / duration, 1);
    if (progress === 1) {
      colorVectors = targetColorVectors;
      colorMorphStartedAt = undefined;
      return false;
    }
    const ratio = (options?.colorMorphEasing ?? easeThemeSwitch)(progress);
    colorVectors = initialColorVectors.map((color, colorIndex) => color.map((channel, channelIndex) => (
      channel + (targetColorVectors[colorIndex][channelIndex] - channel) * ratio
    )));
    return true;
  }

  // Eases the color points and reports whether they are still moving
  function stepPositions() {
    let isMoving = false;
    for (let index = 0; index < currentPositions.length; index++) {
      const current = currentPositions[index];
      const target = targetPositions[index];
      // Both axes must reach the target before the animation stops
      if (Math.abs(current[0] - target[0]) > POSITION_EPSILON
        || Math.abs(current[1] - target[1]) > POSITION_EPSILON) {
        isMoving = true;
      }
      current[0] = current[0] * (1 - ANIMATION_SPEED) + target[0] * ANIMATION_SPEED;
      current[1] = current[1] * (1 - ANIMATION_SPEED) + target[1] * ANIMATION_SPEED;
    }

    return isMoving;
  }

  function animate() {
    // Both steps run every frame before a single draw covers their changes
    const isBusy = [stepColors(), stepPositions()].includes(true);

    render();

    animationFrame = isBusy ? requestAnimationFrame(animate) : undefined;
  }

  function ensureAnimating() {
    if (animationFrame === undefined) {
      animationFrame = requestAnimationFrame(animate);
    }
  }

  function cancelAnimations() {
    if (animationFrame !== undefined) {
      cancelAnimationFrame(animationFrame);
      animationFrame = undefined;
    }
  }

  function releaseGpu() {
    if (!resources) return;
    resources.buffer.destroy();
    resources.context.unconfigure();
    resources.hold.release();
    resources = undefined;
  }

  async function startGpu() {
    const hold = await acquireGpuDevice();
    if (!hold) return;
    if (isDestroyed) {
      hold.release();
      return;
    }

    resources = setupGpu(gpuCanvas, hold);
    if (!resources) {
      hold.release();
      return;
    }

    void hold.device.lost.then((info) => {
      if (resources?.hold !== hold) return;
      releaseGpu();
      cancelAnimations();
      colorVectors = targetColorVectors;
      colorMorphStartedAt = undefined;
      render();
      if (info.reason !== 'destroyed') void startGpu();
    });
    render();
  }

  canvas.addEventListener('contextrestored', render);

  render();
  void startGpu();

  const renderer: GradientRenderer = {
    update(newColors: string[], shouldSnap?: boolean, newRotation?: number, aspectRatio?: number) {
      targetColorVectors = buildColorVectors(newColors);
      linearDirection = buildLinearDirection(newRotation, aspectRatio);
      // Snap without morphing when entering masked mode: there the gradient shows through the
      // pattern doodles, so easing bright light colors down to dark ones flashes the doodles.
      // A running loop settles on its own next frame (colors are already at target).
      if (shouldSnap || !resources || targetColorVectors.length !== colorVectors.length) {
        colorVectors = targetColorVectors.map((color) => [...color]);
        colorMorphStartedAt = undefined;
        render();
        return;
      }
      initialColorVectors = colorVectors;
      colorMorphStartedAt = performance.now();
      ensureAnimating();
    },
    advancePosition() {
      if (options?.noPositionAnimation || !resources || colorVectors.length < MIN_FREEFORM_COLORS) return;
      targetPositions = pickTargetPositions();
      ensureAnimating();
    },
    destroy() {
      ACTIVE_RENDERERS.delete(renderer);
      isDestroyed = true;
      canvas.removeEventListener('contextrestored', render);
      cancelAnimations();
      releaseGpu();
    },
  };

  ACTIVE_RENDERERS.add(renderer);

  return renderer;
}

// Draws the animated renderer's resting gradient onto a plain 2D preview canvas
export function renderStaticGradient(
  canvas: HTMLCanvasElement, colors: string[], rotation?: number, aspectRatio?: number,
) {
  canvas.width = STATIC_GRADIENT_SIZE;
  canvas.height = STATIC_GRADIENT_SIZE;

  const context = canvas.getContext('2d');
  if (!context) return;

  drawStaticGradient(context, colors, rotation, aspectRatio);
}

function drawStaticGradient(
  context: CanvasRenderingContext2D, colors: string[], rotation?: number, aspectRatio?: number,
) {
  const colorVectors = buildColorVectors(colors);
  const linearDirection = buildLinearDirection(rotation, aspectRatio);
  const positions = Array.from(
    { length: COLOR_POINT_COUNT },
    (_value, index) => KEY_POINTS[index * KEY_POINT_STEP],
  );
  drawGradient(context, colorVectors, positions, linearDirection);
}

function drawGradient(
  context: CanvasRenderingContext2D, colorVectors: number[][], positions: number[][], linearDirection: number[],
) {
  const { width, height } = context.canvas;
  const image = context.createImageData(width, height);
  const { data } = image;

  for (let rowIndex = 0; rowIndex < height; rowIndex++) {
    for (let columnIndex = 0; columnIndex < width; columnIndex++) {
      const xRatio = columnIndex / width;
      const yRatio = rowIndex / height;

      const [red, green, blue] = blendGradientColors(colorVectors, positions, xRatio, yRatio, linearDirection);

      const offset = (rowIndex * width + columnIndex) * PIXEL_CHANNEL_COUNT;
      data[offset] = red;
      data[offset + GREEN_CHANNEL_OFFSET] = green;
      data[offset + BLUE_CHANNEL_OFFSET] = blue;
      data[offset + ALPHA_CHANNEL_OFFSET] = MAX_CHANNEL;
    }
  }

  context.putImageData(image, 0, 0);
}

export function buildGradientEdgeColors(colors: string[], rotation?: number) {
  const colorVectors = buildColorVectors(colors);
  const linearDirection = buildLinearDirection(rotation);
  const positions = Array.from({ length: COLOR_POINT_COUNT }, (_value, index) => KEY_POINTS[index * KEY_POINT_STEP]);
  // Safari extends solid colors; the edge centers approximate the resting gradient without reading pixels
  const edges = [0, 1].map((y) => {
    const channels = blendGradientColors(colorVectors, positions, ROTATION_CENTER, y, linearDirection);
    return `#${channels.map((channel) => Math.round(channel).toString(HEX_RADIX)
      .padStart(HEX_CHANNEL_LENGTH, '0')).join('')}`;
  });
  return { top: edges[0], bottom: edges[1] };
}

function blendGradientColors(
  colorVectors: number[][], positions: number[][], x: number, y: number, linearDirection: number[],
) {
  if (colorVectors.length < MIN_FREEFORM_COLORS) {
    const first = colorVectors[0];
    const last = colorVectors[colorVectors.length - 1];
    const ratio = Math.max(0, Math.min(1,
      (x - ROTATION_CENTER) * linearDirection[0] + (y - ROTATION_CENTER) * linearDirection[1] + ROTATION_CENTER));
    return first.map((channel, index) => channel + (last[index] - channel) * ratio);
  }

  const centeredX = x - ROTATION_CENTER;
  const centeredY = y - ROTATION_CENTER;
  const swirlFactor = SWIRL_FACTOR * Math.hypot(centeredX, centeredY);
  const theta = swirlFactor * swirlFactor * SWIRL_ANGLE_MULTIPLIER;
  const sin = Math.sin(theta);
  const cos = Math.cos(theta);
  const pixelX = Math.max(0, Math.min(1, ROTATION_CENTER + centeredX * cos - centeredY * sin));
  const pixelY = Math.max(0, Math.min(1, ROTATION_CENTER + centeredX * sin + centeredY * cos));
  const weights = colorVectors.map((_color, index) => (
    Math.max(0, BLEND_RADIUS - Math.hypot(pixelX - positions[index][0], pixelY - positions[index][1])) ** BLEND_POWER
  ));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const channels = [0, 0, 0];
  for (let index = 0; index < colorVectors.length; index++) {
    const weight = weights[index] / totalWeight;
    channels[0] += colorVectors[index][0] * weight;
    channels[GREEN_CHANNEL_OFFSET] += colorVectors[index][GREEN_CHANNEL_OFFSET] * weight;
    channels[BLUE_CHANNEL_OFFSET] += colorVectors[index][BLUE_CHANNEL_OFFSET] * weight;
  }
  return channels;
}

function buildColorVectors(colors: string[]) {
  return colors.length ? colors.slice(0, COLOR_POINT_COUNT).map(buildColorVector) : [[0, 0, 0]];
}

function buildColorVector(color: string): number[] {
  const value = color.startsWith('#') ? color.slice(1) : color;
  const greenOffset = HEX_CHANNEL_LENGTH;
  const blueOffset = HEX_CHANNEL_LENGTH * BLUE_CHANNEL_OFFSET;
  const alphaOffset = HEX_CHANNEL_LENGTH * ALPHA_CHANNEL_OFFSET;
  const red = parseInt(value.slice(0, greenOffset), HEX_RADIX);
  const green = parseInt(value.slice(greenOffset, blueOffset), HEX_RADIX);
  const blue = parseInt(value.slice(blueOffset, alphaOffset), HEX_RADIX);
  return [red, green, blue];
}

function buildLinearDirection(rotation = 0, aspectRatio = 1) {
  const normalizedRotation = ((rotation % FULL_ROTATION) + FULL_ROTATION) % FULL_ROTATION;
  const angle = normalizedRotation * DEGREES_TO_RADIANS;
  // Native rotation keeps the gradient's length equal to the wallpaper height
  return [-Math.sin(angle) * aspectRatio, Math.cos(angle)];
}
