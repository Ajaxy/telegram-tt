import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

interface TLottieTestExports extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  tlottie_alloc: (length: number) => number;
  tlottie_free: (pointer: number, length: number) => void;
  tlottie_new_with_options: (
    pointer: number,
    length: number,
    fitzModifier: number,
    replacementsPointer: number,
    replacementsLength: number,
  ) => number;
  tlottie_drop: (handle: number) => void;
  tlottie_frame_count: (handle: number) => number;
  tlottie_render: (handle: number, frame: number, width: number, height: number, antialias: number) => number;
}

const TLOTTIE_DIR = resolve(process.cwd(), 'src/lib/tlottie');
const VARIANTS = [
  {
    name: 'tlottie.wasm',
    sha256: 'df3f0efceacc8193da2cd424d8d1cf82d88d1fc4a3bcf70b52778b17e7e5eed8',
  },
  {
    name: 'tlottie-no-simd.wasm',
    sha256: '4d7efb8c4a9b051c64e1cd0919e93137b314cd83eef73e7c790149e38c8127d2',
  },
] as const;

const GOLDEN_FRAME_SHA256 = 'cefc5c9d0f0bbefec60b856458dd3fdab66c5e03ebceb2057c9d77c2a57e0dec';
const GOLDEN_ANIMATION = JSON.stringify({
  v: '5.7.4',
  fr: 30,
  ip: 0,
  op: 1,
  w: 32,
  h: 32,
  nm: 'red-square',
  ddd: 0,
  assets: [],
  layers: [{
    ddd: 0,
    ind: 1,
    ty: 4,
    nm: 'square',
    sr: 1,
    ks: {
      o: { a: 0, k: 100 },
      r: { a: 0, k: 0 },
      p: { a: 0, k: [16, 16, 0] },
      a: { a: 0, k: [0, 0, 0] },
      s: { a: 0, k: [100, 100, 100] },
    },
    ao: 0,
    shapes: [{
      ty: 'gr',
      it: [
        { ty: 'rc', d: 1, s: { a: 0, k: [16, 16] }, p: { a: 0, k: [0, 0] }, r: { a: 0, k: 0 }, nm: 'rect' },
        { ty: 'fl', c: { a: 0, k: [1, 0, 0, 1] }, o: { a: 0, k: 100 }, r: 1, bm: 0, nm: 'fill' },
        {
          ty: 'tr',
          p: { a: 0, k: [0, 0] },
          a: { a: 0, k: [0, 0] },
          s: { a: 0, k: [100, 100] },
          r: { a: 0, k: 0 },
          o: { a: 0, k: 100 },
        },
      ],
      nm: 'group',
    }],
    ip: 0,
    op: 1,
    st: 0,
    bm: 0,
  }],
});

const variantBytes = new Map(VARIANTS.map((variant) => [
  variant.name,
  new Uint8Array(readFileSync(resolve(TLOTTIE_DIR, variant.name))),
]));

describe('tlottie vendored wasm', () => {
  for (const variant of VARIANTS) {
    it(`${variant.name} matches pinned sha256 with zero imports and stripped debug sections`, () => {
      const bytes = variantBytes.get(variant.name)!;
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(variant.sha256);

      const module = new WebAssembly.Module(bytes);
      expect(WebAssembly.Module.imports(module)).toEqual([]);
      expect(WebAssembly.Module.customSections(module, 'name')).toHaveLength(0);
      expect(WebAssembly.Module.customSections(module, '.debug_info')).toHaveLength(0);
    });
  }

  it('rejects invalid JSON and renders identical RGBA output for SIMD and no-SIMD', () => {
    const encoder = new TextEncoder();
    const frameHashes: string[] = [];

    for (const variant of VARIANTS) {
      const module = new WebAssembly.Module(variantBytes.get(variant.name)!);
      const api = new WebAssembly.Instance(module, {}).exports as TLottieTestExports;

      const badBytes = encoder.encode('{not-json');
      const badPtr = api.tlottie_alloc(badBytes.length);
      expect(badPtr).not.toBe(0);
      new Uint8Array(api.memory.buffer, badPtr, badBytes.length).set(badBytes);
      expect(api.tlottie_new_with_options(badPtr, badBytes.length, 0, 0, 0)).toBe(0);
      api.tlottie_free(badPtr, badBytes.length);

      const goodBytes = encoder.encode(GOLDEN_ANIMATION);
      const goodPtr = api.tlottie_alloc(goodBytes.length);
      expect(goodPtr).not.toBe(0);
      new Uint8Array(api.memory.buffer, goodPtr, goodBytes.length).set(goodBytes);
      const handle = api.tlottie_new_with_options(goodPtr, goodBytes.length, 0, 0, 0);
      api.tlottie_free(goodPtr, goodBytes.length);
      expect(handle).not.toBe(0);

      try {
        expect(api.tlottie_frame_count(handle)).toBe(1);
        const pxPtr = api.tlottie_render(handle, 0, 32, 32, 1);
        expect(pxPtr).not.toBe(0);
        const pixels = new Uint8Array(api.memory.buffer, pxPtr, 32 * 32 * 4).slice();
        expect(Array.from(pixels.slice((16 * 32 + 16) * 4, (16 * 32 + 16) * 4 + 4))).toEqual([255, 0, 0, 255]);
        expect(Array.from(pixels.slice(0, 4))).toEqual([0, 0, 0, 0]);
        frameHashes.push(createHash('sha256').update(pixels).digest('hex'));
      } finally {
        api.tlottie_drop(handle);
      }
    }

    expect(frameHashes[0]).toBe(GOLDEN_FRAME_SHA256);
    expect(frameHashes[1]).toBe(GOLDEN_FRAME_SHA256);
  });
});
