import { clamp } from '../../util/math';
import { getOpenModalCount } from '../../util/openModals';
import { getIsHeavyAnimating, onFullyIdle } from '../teact/teact';
import { createStarField } from './field';
import { createStarMotion, getShinePosition } from './motion';
import { createStarRenderer, type StarColor, type StarRenderer } from './renderer';

import { getIsInBackground } from '../../hooks/window/useBackgroundMode';

import { loadStarAssets } from './assets';

type StarOptions = {
  gl: WebGLRenderingContext;
  canvas: HTMLCanvasElement;
  fieldCanvas: HTMLCanvasElement;
  // The star leans towards the pointer over this element
  hoverElement: HTMLElement;
  color: StarColor;
  starSize: number;
  getIsDark: () => boolean;
  onReady: NoneToVoidFunction;
  onLost: NoneToVoidFunction;
  onTap: NoneToVoidFunction;
};

// Longer than a frame on 120 Hz screens and shorter than a frame on 100 Hz screens
const MIN_FRAME_INTERVAL = 9.5;
const MAX_FRAME_TIME = 100;
const FULL_TURN = 360;

const FLECKS_SPEED = 0.03;

const HOVER_TURN = 14;
const HOVER_TILT = 10;
const HOVER_INERTIA = 200;

const TOUCH_SLOP = 8;
const MAX_TAP_DURATION = 400;
const SPIN_TRACKING_DURATION = 1500;

export function setupStar3d(options: StarOptions) {
  let isDestroyed = false;
  let stop: NoneToVoidFunction | undefined;

  // Parsing the mesh and compiling the shaders right away would delay the first frames of the modal
  onFullyIdle(() => {
    if (isDestroyed) return;

    stop = startRendering(options);
  });

  return () => {
    isDestroyed = true;
    stop?.();
  };
}

function startRendering({
  gl, canvas, fieldCanvas, hoverElement, color, starSize, getIsDark, onReady, onLost, onTap,
}: StarOptions) {
  // The modals open at start are the star's own; anything on top of them covers it
  const baseModalCount = getOpenModalCount();
  const field = createStarField(fieldCanvas, starSize, color);
  const motion = createStarMotion();
  const lean = { x: 0, y: 0 };
  const targetLean = { x: 0, y: 0 };

  let renderer: StarRenderer | undefined;
  let isDestroyed = false;
  let isReady = false;
  let isVisible = false;
  let frameId: number | undefined;
  let lastFrameTime = 0;
  // Milliseconds since the star is shown, without the pauses
  let time = 0;

  let pressEvent: PointerEvent | undefined;
  let isDragging = false;
  let lastX = 0;
  let lastY = 0;
  let lastTurn = 0;
  let spinTrackingEndTime = 0;

  loadStarAssets().then((assets) => {
    if (!assets || isDestroyed) return;

    renderer = createStarRenderer(gl, assets, color);
  });

  function render(now: number) {
    frameId = requestAnimationFrame(render);

    const elapsed = Math.min(now - lastFrameTime, MAX_FRAME_TIME);
    if (elapsed < MIN_FRAME_INTERVAL) return;
    lastFrameTime = now;

    field.draw(elapsed, isReady ? drawStar(elapsed) : 0);

    if (!isReady && renderer?.getIsReady()) {
      isReady = true;
      drawStar(0);
      onReady();
    }
  }

  // Returns how fast the user spins the star, in degrees per second
  function drawStar(elapsed: number) {
    time += elapsed;
    motion.update(time);

    const leanProgress = 1 - Math.exp(-elapsed / HOVER_INERTIA);
    lean.x += (targetLean.x - lean.x) * leanProgress;
    lean.y += (targetLean.y - lean.y) * leanProgress;

    const { turn, tilt, lift } = motion.pose;
    const seconds = time / 1000;
    renderer!.draw({
      turn: turn - lean.x * HOVER_TURN,
      tilt: tilt - lean.y * HOVER_TILT,
      lift,
    }, (seconds * FLECKS_SPEED) % 1, getShinePosition(seconds), getIsDark());

    const turned = getShortestTurn(turn - lastTurn);
    lastTurn = turn;
    if (!elapsed || (!pressEvent && time > spinTrackingEndTime)) return 0;

    return (turned * 1000) / elapsed;
  }

  function handlePointerDown(e: PointerEvent) {
    if (e.button !== 0 || pressEvent) return;

    pressEvent = e;
    isDragging = false;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    motion.press();
  }

  function handlePointerMove(e: PointerEvent) {
    if (e.pointerId !== pressEvent?.pointerId) return;

    // On macOS, Ctrl+click opens a context menu that takes the button release, so `pointerup` never arrives
    if (!e.buttons) {
      handlePointerUp(e);
      return;
    }

    isDragging ||= Math.hypot(e.clientX - pressEvent.clientX, e.clientY - pressEvent.clientY) > TOUCH_SLOP;
    if (!isDragging) return;

    motion.drag((e.clientX - lastX) * window.devicePixelRatio, (e.clientY - lastY) * window.devicePixelRatio);
    lastX = e.clientX;
    lastY = e.clientY;
  }

  function handlePointerUp(e: PointerEvent) {
    if (e.pointerId !== pressEvent?.pointerId) return;

    const isTap = e.type === 'pointerup' && !isDragging && e.timeStamp - pressEvent.timeStamp < MAX_TAP_DURATION;
    pressEvent = undefined;
    spinTrackingEndTime = time + SPIN_TRACKING_DURATION;
    resetLean();
    motion.release(time);

    if (isTap) {
      const { x, y } = getPositionFromCenter(canvas, e);
      motion.tap(time, x, y);
      onTap();
    }
  }

  function handleHover(e: PointerEvent) {
    const { x, y } = getPositionFromCenter(hoverElement, e);
    targetLean.x = clamp(x, -1, 1);
    targetLean.y = clamp(y, -1, 1);
  }

  function handleHoverEnd() {
    if (!pressEvent) resetLean();
  }

  function resetLean() {
    targetLean.x = 0;
    targetLean.y = 0;
  }

  function handleContextLost() {
    renderer = undefined;
    isReady = false;
    onLost();
  }

  function updatePlayback() {
    const shouldPlay = isVisible && !getIsInBackground() && !getIsHeavyAnimating()
      && getOpenModalCount() <= baseModalCount;

    if (shouldPlay && frameId === undefined) {
      lastFrameTime = performance.now();
      frameId = requestAnimationFrame(render);
    } else if (!shouldPlay) {
      pause();
    }
  }

  function pause() {
    if (frameId === undefined) return;

    cancelAnimationFrame(frameId);
    frameId = undefined;
  }

  const unsubscribeFromBackground = getIsInBackground.subscribe(updatePlayback);
  const unsubscribeFromHeavyAnimation = getIsHeavyAnimating.subscribe(updatePlayback);
  const unsubscribeFromModals = getOpenModalCount.subscribe(updatePlayback);
  const visibilityObserver = new IntersectionObserver(([entry]) => {
    isVisible = entry.isIntersecting;
    updatePlayback();
  });
  visibilityObserver.observe(fieldCanvas);

  canvas.addEventListener('pointerdown', handlePointerDown);
  canvas.addEventListener('pointermove', handlePointerMove);
  canvas.addEventListener('pointerup', handlePointerUp);
  canvas.addEventListener('pointercancel', handlePointerUp);
  canvas.addEventListener('webglcontextlost', handleContextLost);
  hoverElement.addEventListener('pointermove', handleHover);
  hoverElement.addEventListener('pointerleave', handleHoverEnd);

  return () => {
    isDestroyed = true;
    pause();
    unsubscribeFromBackground();
    unsubscribeFromHeavyAnimation();
    unsubscribeFromModals();
    visibilityObserver.disconnect();
    canvas.removeEventListener('pointerdown', handlePointerDown);
    canvas.removeEventListener('pointermove', handlePointerMove);
    canvas.removeEventListener('pointerup', handlePointerUp);
    canvas.removeEventListener('pointercancel', handlePointerUp);
    canvas.removeEventListener('webglcontextlost', handleContextLost);
    hoverElement.removeEventListener('pointermove', handleHover);
    hoverElement.removeEventListener('pointerleave', handleHoverEnd);
    field.destroy();
  };
}

// Coordinates go from -1 to 1 across the width of the element
function getPositionFromCenter(element: HTMLElement, { clientX, clientY }: PointerEvent) {
  const { left, top, width, height } = element.getBoundingClientRect();

  return {
    x: (clientX - left - width / 2) / (width / 2),
    y: (clientY - top - height / 2) / (width / 2),
  };
}

function getShortestTurn(degrees: number) {
  return degrees - Math.round(degrees / FULL_TURN) * FULL_TURN;
}
