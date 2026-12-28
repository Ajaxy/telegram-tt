import type { StarMesh } from './mesh';
import type { StarPose } from './motion';

import { convertToRadians } from '../../util/math';
import goldFragmentSource from './shaders/goldStar.frag.glsl?raw';
import purpleFragmentSource from './shaders/purpleStar.frag.glsl?raw';
import vertexSource from './shaders/star.vert.glsl?raw';

export type StarColor = 'purple' | 'gold';

export type StarAssets = {
  mesh: StarMesh;
  flecks: HTMLImageElement;
};

type StarPalette = {
  gradientStart: Vector;
  gradientEnd: Vector;
};

type PurplePalette = StarPalette & {
  background: Vector;
  sideLight: number;
  restLight: number;
  turnLight: number;
};

type Vector = [number, number, number];

const PURPLE_LIGHT_PALETTE: PurplePalette = {
  gradientStart: parseColor(0x476AD3),
  gradientEnd: parseColor(0xB740A4),
  background: parseColor(0x7562E1),
  sideLight: 2,
  restLight: 0.1,
  turnLight: 2.2,
};

const PURPLE_DARK_PALETTE: PurplePalette = {
  gradientStart: parseColor(0xE46ACE),
  gradientEnd: parseColor(0x6B93FF),
  background: parseColor(0x685AC4),
  sideLight: 1,
  restLight: 0.9,
  turnLight: 0,
};

const GOLD_PALETTE: StarPalette = {
  gradientStart: parseColor(0xFEC846),
  gradientEnd: parseColor(0xEC920A),
};

const FIELD_OF_VIEW = 53.13;
const CAMERA_DISTANCE = 100;
const CLIP_NEAR = 1;
const CLIP_FAR = 200;

const MASK_SIZE = 240;
const MASK_VIEW_BOX = 1024;
const MASK_PATH = 'M242.441,1023.967C484.761,868.195,619.565,780.153,646.854,759.84C738.268,691.796,863.983,585.092,'
  + '1024,439.728L1024,363.977C810.351,332.877,639.684,317.327,512,317.327C384.316,317.327,213.649,332.877,0,363.977'
  + 'L0,1023.967Z';

export type StarRenderer = ReturnType<typeof createStarRenderer>;

export function createStarRenderer(gl: WebGLRenderingContext, { mesh, flecks }: StarAssets, color: StarColor) {
  const parallelCompile = gl.getExtension('KHR_parallel_shader_compile');
  const program = gl.createProgram();
  attachShader(gl, program, gl.VERTEX_SHADER, vertexSource);
  attachShader(gl, program, gl.FRAGMENT_SHADER, color === 'gold' ? goldFragmentSource : purpleFragmentSource);
  gl.linkProgram(program);

  let uniforms: ReturnType<typeof setupScene> | undefined;

  // Reading a program that is still linking would block the main thread
  function getIsReady() {
    if (parallelCompile && !gl.getProgramParameter(program, parallelCompile.COMPLETION_STATUS_KHR)) return false;

    return Boolean(gl.getProgramParameter(program, gl.LINK_STATUS));
  }

  function setupScene() {
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);

    setupAttribute(gl, program, 'a_position', mesh.positions, 3);
    setupAttribute(gl, program, 'a_normal', mesh.normals, 3);
    setupAttribute(gl, program, 'a_uv', mesh.uvs, 2);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    setupTexture(gl, 0, drawMask(), gl.CLAMP_TO_EDGE);
    setupTexture(gl, 1, flecks, gl.REPEAT);
    gl.uniform1i(gl.getUniformLocation(program, 'u_mask'), 0);
    gl.uniform1i(gl.getUniformLocation(program, 'u_flecks'), 1);

    return {
      projectedWorld: gl.getUniformLocation(program, 'u_projectedWorld'),
      world: gl.getUniformLocation(program, 'u_world'),
      flecksOffset: gl.getUniformLocation(program, 'u_flecksOffset'),
      shine: gl.getUniformLocation(program, 'u_shine'),
      gradientStart: gl.getUniformLocation(program, 'u_gradientStart'),
      gradientEnd: gl.getUniformLocation(program, 'u_gradientEnd'),
      background: gl.getUniformLocation(program, 'u_background'),
      sideLight: gl.getUniformLocation(program, 'u_sideLight'),
      restLight: gl.getUniformLocation(program, 'u_restLight'),
      turnLight: gl.getUniformLocation(program, 'u_turnLight'),
    };
  }

  function draw(pose: StarPose, flecksOffset: number, shine: number, isDark?: boolean) {
    uniforms ??= setupScene();

    const world = buildWorldMatrix(pose);

    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(uniforms.world, false, world);
    gl.uniformMatrix4fv(uniforms.projectedWorld, false, projectMatrix(world));
    gl.uniform1f(uniforms.flecksOffset, flecksOffset);
    gl.uniform1f(uniforms.shine, shine);
    if (color === 'gold') {
      applyGradient(GOLD_PALETTE);
    } else {
      applyPurplePalette(isDark ? PURPLE_DARK_PALETTE : PURPLE_LIGHT_PALETTE);
    }
    gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);
  }

  function applyPurplePalette(palette: PurplePalette) {
    applyGradient(palette);
    gl.uniform3fv(uniforms!.background, palette.background);
    gl.uniform1f(uniforms!.sideLight, palette.sideLight);
    gl.uniform1f(uniforms!.restLight, palette.restLight);
    gl.uniform1f(uniforms!.turnLight, palette.turnLight);
  }

  function applyGradient({ gradientStart, gradientEnd }: StarPalette) {
    gl.uniform3fv(uniforms!.gradientStart, gradientStart);
    gl.uniform3fv(uniforms!.gradientEnd, gradientEnd);
  }

  return { getIsReady, draw };
}

function attachShader(gl: WebGLRenderingContext, program: WebGLProgram, type: GLenum, source: string) {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  gl.attachShader(program, shader);
}

function setupAttribute(
  gl: WebGLRenderingContext, program: WebGLProgram, name: string, data: Float32Array<ArrayBuffer>, size: number,
) {
  const location = gl.getAttribLocation(program, name);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
}

function setupTexture(gl: WebGLRenderingContext, unit: number, source: TexImageSource, wrap: GLenum) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
}

// Marks the parts of the star that reflect the light
function drawMask() {
  const canvas = document.createElement('canvas');
  canvas.width = MASK_SIZE;
  canvas.height = MASK_SIZE;

  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'black';
  ctx.fillRect(0, 0, MASK_SIZE, MASK_SIZE);
  ctx.scale(MASK_SIZE / MASK_VIEW_BOX, MASK_SIZE / MASK_VIEW_BOX);
  ctx.fillStyle = 'white';
  ctx.fill(new Path2D(MASK_PATH));

  return canvas;
}

function buildWorldMatrix({ turn, tilt, lift }: StarPose) {
  const tiltCos = Math.cos(convertToRadians(-tilt));
  const tiltSin = Math.sin(convertToRadians(-tilt));
  const turnCos = Math.cos(convertToRadians(-turn));
  const turnSin = Math.sin(convertToRadians(-turn));

  return new Float32Array([
    turnCos, tiltSin * turnSin, -tiltCos * turnSin, 0,
    0, tiltCos, tiltSin, 0,
    turnSin, -tiltSin * turnCos, tiltCos * turnCos, 0,
    0, lift, 0, 1,
  ]);
}

// Looks at the star from the front with a square viewport
function projectMatrix(world: Float32Array) {
  const focalLength = 1 / Math.tan(convertToRadians(FIELD_OF_VIEW) / 2);
  const depthScale = (CLIP_NEAR + CLIP_FAR) / (CLIP_NEAR - CLIP_FAR);
  const depthShift = (2 * CLIP_NEAR * CLIP_FAR) / (CLIP_NEAR - CLIP_FAR) - depthScale * CAMERA_DISTANCE;
  const result = new Float32Array(16);

  for (let i = 0; i < result.length; i += 4) {
    const w = world[i + 3];
    result[i] = focalLength * world[i];
    result[i + 1] = focalLength * world[i + 1];
    result[i + 2] = depthScale * world[i + 2] + depthShift * w;
    result[i + 3] = CAMERA_DISTANCE * w - world[i + 2];
  }

  return result;
}

function parseColor(color: number): Vector {
  return [(color >> 16) / 255, ((color >> 8) & 0xFF) / 255, (color & 0xFF) / 255];
}
