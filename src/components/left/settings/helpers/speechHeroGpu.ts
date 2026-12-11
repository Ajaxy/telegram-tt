import { acquireGpuDevice } from '../../../../lib/gpu/device';

// Must match the hero's layout in `SpeechInfoHero.module.scss`: 7.5rem tall, with a 4.5rem circle
export const HERO_HEIGHT = 120;
const HERO_CIRCLE_RADIUS = 36;
const PARTICLE_COUNT = 96;

// As the hero of the Android sheet: a wave of bars runs into the microphone circle and breaks into particles, which
// sweep around it and pour into the words on the right. The circle, the microphone and the words are DOM layers on top.
const SHADER = /* wgsl */ `
struct Uniforms {
  size: vec2f,
  // Device pixels per unit
  dpr: f32,
  time: f32,
  accent: vec3f,
  day: f32,
};

@group(0) @binding(0) var<uniform> u: Uniforms;

const PI = 3.14159265;
const R = ${HERO_CIRCLE_RADIUS}.0;
const SPEED = 36.3;
const STEP = 6.0;

// A smooth speech envelope along the wave: a few slow sines, no jumps
fn envelope(x: f32) -> f32 {
  let a = 0.5 + 0.5 * sin(x * 0.021);
  let b = 0.5 + 0.5 * sin(x * 0.053 + 1.7);
  let c = 0.5 + 0.5 * sin(x * 0.113 + 0.4);
  return 0.18 + 0.82 * (a * 0.45 + b * 0.35 + c * 0.2);
}

fn coverage(distance: f32) -> f32 {
  return clamp(0.5 - distance * u.dpr, 0.0, 1.0);
}

fn smoothUnit(x: f32) -> f32 {
  return x * x * (3.0 - 2.0 * x);
}

// A slowly turning wave around the circle, breathing with the speech
fn blob(angle: f32, minRadius: f32, amplitude: f32, seed: f32) -> f32 {
  let t = u.time * 0.5;
  let shape = sin(3.0 * angle + t * 0.9 + seed) * 0.5
    + sin(5.0 * angle - t * 1.3 + seed * 2.0) * 0.3
    + sin(2.0 * angle + t * 0.6 + seed * 3.0) * 0.2;
  return minRadius + 7.2 * amplitude * (0.5 + 0.5 * shape);
}

fn barCoverage(p: vec2f, x: f32, center: vec2f, inEdge: f32, run: f32) -> f32 {
  let melt = clamp((inEdge - x) / 34.0, 0.0, 1.0);
  let height = (5.0 + 24.0 * envelope(x - run)) * (0.5 + 0.5 * melt);
  let alpha = 0.2 + 0.8 * melt;

  if (melt > 0.35) {
    let dy = max(abs(p.y - center.y) - height * 0.5, 0.0);
    return coverage(length(vec2f(p.x - x, dy)) - 1.5) * alpha;
  }

  // Near the rim a bar breaks into dots that split up and down along the circle
  let e = smoothUnit(1.0 - melt / 0.35);
  let radius = max(0.8, 1.5 * (1.0 - 0.5 * e));
  var result = 0.0;
  for (var i = 0; i < 5; i++) {
    let k = f32(i) / 2.0 - 1.0;
    let jitter = sin((x - run) * 0.37 + f32(i) * 2.1);
    let point = vec2f(
      x + e * 4.0 * (0.6 + 0.4 * abs(k)),
      center.y + k * height * 0.5 + sign(k) * e * (10.0 + 6.0 * abs(k)) + jitter * 1.5 * e,
    );
    let fade = select(1.0 - 0.6 * e, 1.0 - e, k == 0.0);
    result = max(result, coverage(length(p - point) - radius) * alpha * fade);
  }
  return result;
}

@vertex
fn vsBack(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}

@fragment
fn fsBack(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let p = position.xy / u.dpr;
  let center = u.size * 0.5;
  let run = u.time * SPEED;
  let inEdge = center.x - R - 6.0;

  var bars = 0.0;
  if (p.x < inEdge + 8.0) {
    let first = inEdge - STEP + run % STEP;
    let k = round((first - p.x) / STEP);
    for (var j = -1.0; j <= 1.0; j += 1.0) {
      let index = k + j;
      if (index >= 0.0) {
        bars = max(bars, barCoverage(p, first - index * STEP, center, inEdge, run));
      }
    }
  }

  let d = p - center;
  let distance = length(d);
  let angle = atan2(d.y, d.x);
  let amplitude = 0.25 + 0.6 * envelope(-run);
  let outer = coverage(distance - blob(angle, R + 7.0, amplitude, 0.0)) * select(0.19, 0.08, u.day > 0.5);
  let inner = coverage(distance - blob(angle, R + 1.0, amplitude, 1.7)) * select(0.28, 0.125, u.day > 0.5);
  let waves = 1.0 - (1.0 - outer) * (1.0 - inner);

  let alpha = bars + waves * (1.0 - bars);
  return vec4f(u.accent * alpha, alpha);
}

struct Particle {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
  @location(1) color: vec3f,
  @location(2) params: vec4f,
};

fn hash(x: f32) -> f32 {
  return fract(abs(sin(x) * 43758.5453));
}

@vertex
fn vsParticle(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> Particle {
  let i = f32(instance);
  let seed = hash(i * 78.233);
  let seed2 = hash(i * 12.9898 + 4.1);
  let center = u.size * 0.5;
  let run = u.time * SPEED;
  let inEdge = center.x - R - 6.0;
  let outEdge = center.x + R + 10.0;
  let baseline = center.y + 6.0;

  // Each grain its own pace, so they never move in lock-step
  let life = 2.4 + 1.6 * seed;
  let p = fract((u.time + seed2 * 7.0) / life);
  let dir = select(-1.0, 1.0, seed2 > 0.5);

  var at: vec2f;
  if (p < 0.55) {
    // Pulled in: born where the bars break, then caught by a spiral, fast and tight near the rim
    let q = p / 0.55;
    let e = q * q;
    let angle = PI + dir * (0.15 + 1.25 * e) * PI * (0.6 + 0.4 * seed);
    let radius = R + 4.0 + (34.0 + 18.0 * seed) * (1.0 - e);
    let spiral = vec2f(center.x + cos(angle) * radius, center.y - sin(angle) * radius * (0.62 + 0.2 * seed));
    let born = vec2f(inEdge - 2.0 - 10.0 * seed, center.y + dir * (2.0 + 12.0 * seed2));
    at = mix(born, spiral, smoothUnit(min(1.0, q / 0.35)));
  } else {
    // Thrown out on the right: an unwinding spiral that settles into the line of words
    let q = (p - 0.55) / 0.45;
    let e = 1.0 - (1.0 - q) * (1.0 - q);
    let angle = dir * (1.0 - e) * 0.55 * PI;
    let radius = R + 3.0 + 16.0 * e;
    let spiral = vec2f(center.x + cos(angle) * radius, center.y - sin(angle) * radius * 0.7);
    let words = vec2f(outEdge + 8.0 + 26.0 * seed, baseline - 6.0 + 4.0 * (seed2 - 0.5));
    at = mix(spiral, words, q * q);
  }

  // Calmer where they pour into the words
  let lifeAlpha = sin(PI * p) * select(1.0 - 0.5 * ((p - 0.55) / 0.45), 1.0, p < 0.55);
  let isStar = seed > 0.87;
  let size = select(0.5 + 0.6 * seed, 1.1, isStar);
  let twinkle = 0.6 + 0.4 * sin(u.time * 6.0 + i);
  let extent = select(size + 1.0, size * 3.2 + 1.0, isStar);

  let corner = vec2f(f32(vertex & 1u), f32(vertex >> 1u)) * 2.0 - 1.0;
  let local = corner * extent;
  let pixel = at + local;

  var out: Particle;
  out.position = vec4f(pixel.x / u.size.x * 2.0 - 1.0, 1.0 - pixel.y / u.size.y * 2.0, 0.0, 1.0);
  out.local = local;
  // A lighter or deeper accent per grain
  out.color = select(
    mix(u.accent, vec3f(1.0), 0.12 + 0.25 * seed2),
    mix(u.accent, vec3f(0.0), 0.15 * seed2),
    u.day > 0.5,
  );
  // The twinkle is 0 for a plain grain
  out.params = vec4f(size, lifeAlpha, 0.45 + 0.55 * seed, select(0.0, twinkle, isStar));
  return out;
}

@fragment
fn fsParticle(particle: Particle) -> @location(0) vec4f {
  let size = particle.params.x;
  let alpha = particle.params.y;
  let twinkle = particle.params.w;
  let local = particle.local;
  let distance = length(local);
  var result = coverage(distance - size) * alpha * particle.params.z * select(1.0, twinkle, twinkle > 0.0);

  if (twinkle > 0.0) {
    // Now and then a glowing star: rays, and a soft halo on a dark background
    let ray = size * 3.0 * twinkle;
    let horizontal = coverage(abs(local.y) - 0.3) * coverage(abs(local.x) - ray);
    let vertical = coverage(abs(local.x) - 0.3) * coverage(abs(local.y) - ray);
    result = max(result, max(horizontal, vertical) * alpha * twinkle);
    if (u.day < 0.5) {
      result = max(result, coverage(distance - size * 3.2) * 0.27 * alpha * twinkle);
    }
  }

  return vec4f(particle.color * result, result);
}
`;

const BLEND: GPUBlendState = {
  color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
};

export type SpeechHeroRenderer = {
  // The canvas size is measured by the caller, as this only writes
  draw: (time: number, width: number, height: number) => void;
  destroy: NoneToVoidFunction;
};

// Undefined without WebGPU, so the hero stays with its DOM layers only
export async function createSpeechHeroRenderer(
  canvas: HTMLCanvasElement, accent: [number, number, number], isDay: boolean, onLost: NoneToVoidFunction,
): Promise<SpeechHeroRenderer | undefined> {
  const gpu = await acquireGpuDevice();
  if (!gpu) return undefined;

  const context = canvas.getContext('webgpu');
  if (!context) {
    gpu.release();
    return undefined;
  }

  const { device, format } = gpu;
  context.configure({ device, format, alphaMode: 'premultiplied' });

  let isDestroyed = false;
  void device.lost.then(() => {
    if (!isDestroyed) onLost();
  });

  const module = device.createShaderModule({ code: SHADER });
  const createPipeline = (vertex: string, fragment: string, topology: GPUPrimitiveTopology) => (
    device.createRenderPipeline({
      layout: 'auto',
      vertex: { module, entryPoint: vertex },
      fragment: { module, entryPoint: fragment, targets: [{ format, blend: BLEND }] },
      primitive: { topology },
    })
  );
  const backPipeline = createPipeline('vsBack', 'fsBack', 'triangle-list');
  const particlePipeline = createPipeline('vsParticle', 'fsParticle', 'triangle-strip');

  const data = new Float32Array(8);
  const buffer = device.createBuffer({
    size: data.byteLength,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const createBindGroup = (pipeline: GPURenderPipeline) => device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer } }],
  });
  const backBindGroup = createBindGroup(backPipeline);
  const particleBindGroup = createBindGroup(particlePipeline);

  return {
    draw(time, width, height) {
      if (!width || !height) return;

      const pixelWidth = Math.round(width * window.devicePixelRatio);
      const pixelHeight = Math.round(height * window.devicePixelRatio);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }

      // The shader draws in units of a hero `HERO_HEIGHT` tall, so it follows the rem-sized layout
      const scale = pixelHeight / HERO_HEIGHT;
      data.set([pixelWidth / scale, HERO_HEIGHT, scale, time, ...accent, isDay ? 1 : 0]);
      device.queue.writeBuffer(buffer, 0, data);

      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view: context.getCurrentTexture().createView(),
          clearValue: [0, 0, 0, 0],
          loadOp: 'clear',
          storeOp: 'store',
        }],
      });
      pass.setPipeline(backPipeline);
      pass.setBindGroup(0, backBindGroup);
      pass.draw(3);
      pass.setPipeline(particlePipeline);
      pass.setBindGroup(0, particleBindGroup);
      pass.draw(4, PARTICLE_COUNT);
      pass.end();
      device.queue.submit([encoder.finish()]);
    },
    destroy() {
      isDestroyed = true;
      buffer.destroy();
      context.unconfigure();
      gpu.release();
    },
  };
}
