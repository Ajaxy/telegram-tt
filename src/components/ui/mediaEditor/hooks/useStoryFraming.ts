import { type ElementRef, useEffect, useRef } from '@teact';

import type { CropState } from '../../../../types/mediaEditor';
import type { Size } from '../render/transform';

import { STORY_ZOOM_MAX, STORY_ZOOM_MIN } from '../../../../config';
import { areDeepEqual } from '../../../../util/areDeepEqual';
import { clamp } from '../../../../util/math';
import { computeStoryFrame } from '../editDocument';
import { getEffectiveDimensions } from '../render/transform';

import useLastCallback from '../../../../hooks/useLastCallback';
import useWindow from '../../../../hooks/useWindow';

// Same zoom speed as Telegram Desktop: `1.0015 ^ delta` per wheel delta unit
const WHEEL_ZOOM_BASE = 1.0015;
const WHEEL_COMMIT_DELAY = 300;

type Point = { x: number; y: number };

type Gesture = {
  startCrop: CropState;
  baseCrop: CropState;
  basePoint: Point;
  baseDistance?: number;
};

interface UseStoryFramingOptions {
  isActive: boolean;
  containerRef: ElementRef<HTMLDivElement>;
  sourceSize?: Size;
  getCanvasRect: () => DOMRect | undefined;
  getCrop: () => CropState;
  onPreview: (crop: CropState) => void;
  onCommit: (crop: CropState) => void;
}

export default function useStoryFraming({
  isActive,
  containerRef,
  sourceSize,
  getCanvasRect,
  getCrop,
  onPreview,
  onCommit,
}: UseStoryFramingOptions) {
  const renderingWindow = useWindow();
  const gestureRef = useRef<Gesture>();
  const stopGestureRef = useRef<NoneToVoidFunction>();
  const wheelStartCropRef = useRef<CropState>();
  const wheelTimeoutRef = useRef<number>();

  // The media center stays inside the frame, so the media can't be lost behind the edges
  const placeFrame = (crop: CropState, cropperX: number, cropperY: number, cropperWidth: number): CropState => {
    const { width: effW, height: effH } = getEffectiveDimensions(
      sourceSize!.width, sourceSize!.height, crop.quarterTurns,
    );
    const cropperHeight = cropperWidth * (crop.cropperHeight / crop.cropperWidth);

    return {
      ...crop,
      cropperX: clamp(cropperX, effW / 2 - cropperWidth, effW / 2),
      cropperY: clamp(cropperY, effH / 2 - cropperHeight, effH / 2),
      cropperWidth,
      cropperHeight,
    };
  };

  const zoomFrame = (crop: CropState, point: Point, displayWidth: number, scale: number) => {
    const { width: effW, height: effH } = getEffectiveDimensions(
      sourceSize!.width, sourceSize!.height, crop.quarterTurns,
    );
    const { cropperWidth: startWidth } = computeStoryFrame(effW, effH);
    const cropperWidth = clamp(crop.cropperWidth / scale, startWidth / STORY_ZOOM_MAX, startWidth / STORY_ZOOM_MIN);
    const unitsPerPixel = crop.cropperWidth / displayWidth;
    const newUnitsPerPixel = cropperWidth / displayWidth;

    return placeFrame(
      crop,
      crop.cropperX + point.x * (unitsPerPixel - newUnitsPerPixel),
      crop.cropperY + point.y * (unitsPerPixel - newUnitsPerPixel),
      cropperWidth,
    );
  };

  // A burst of wheel steps becomes one change, and only if the frame really moved
  const flushWheelZoom = useLastCallback(() => {
    clearTimeout(wheelTimeoutRef.current);
    const startCrop = wheelStartCropRef.current;
    wheelStartCropRef.current = undefined;
    if (startCrop && !areDeepEqual(startCrop, getCrop())) onCommit(getCrop());
  });

  const handleWheel = useLastCallback((e: WheelEvent) => {
    const rect = getCanvasRect();
    if (!sourceSize || !rect?.width || !(e.ctrlKey || e.metaKey)) return;

    e.preventDefault();
    const crop = getCrop();
    wheelStartCropRef.current ??= crop;
    const point = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    onPreview(zoomFrame(crop, point, rect.width, WHEEL_ZOOM_BASE ** -e.deltaY));
    clearTimeout(wheelTimeoutRef.current);
    wheelTimeoutRef.current = window.setTimeout(flushWheelZoom, WHEEL_COMMIT_DELAY);
  });

  // Teact delegates wheel events to a passive document listener, which can't keep the page itself from zooming
  useEffect(() => {
    const container = containerRef.current;
    if (!isActive || !container) return undefined;

    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      container.removeEventListener('wheel', handleWheel);
      clearTimeout(wheelTimeoutRef.current);
      stopGestureRef.current?.();
    };
  }, [isActive, containerRef, handleWheel]);

  const handleMove = (e: MouseEvent | TouchEvent) => {
    const gesture = gestureRef.current;
    const rect = getCanvasRect();
    if (!gesture || !rect?.width) return;

    const { point, distance } = readPointers(e, rect);
    const { baseCrop, basePoint, baseDistance } = gesture;
    const crop = distance && baseDistance
      ? zoomFrame(baseCrop, basePoint, rect.width, distance / baseDistance)
      : baseCrop;
    const unitsPerPixel = crop.cropperWidth / rect.width;

    onPreview(placeFrame(
      crop,
      crop.cropperX - (point.x - basePoint.x) * unitsPerPixel,
      crop.cropperY - (point.y - basePoint.y) * unitsPerPixel,
      crop.cropperWidth,
    ));
  };

  const rebaseGesture = (e: React.MouseEvent | React.TouchEvent | MouseEvent | TouchEvent, rect: DOMRect) => {
    const { point, distance } = readPointers(e, rect);
    gestureRef.current = {
      startCrop: gestureRef.current?.startCrop ?? getCrop(),
      baseCrop: getCrop(),
      basePoint: point,
      baseDistance: distance,
    };
  };

  const handlePointerDown = useLastCallback((e: React.MouseEvent | React.TouchEvent) => {
    const rect = getCanvasRect();
    if (!sourceSize || !rect?.width || ('button' in e && e.button !== 0)) return;

    e.preventDefault();
    const hasGesture = Boolean(gestureRef.current);
    rebaseGesture(e, rect);

    // Another finger joined the gesture, the listeners are already in place
    if (hasGesture) return;

    const targetDocument = renderingWindow.document;
    const handleUp = (upEvent: MouseEvent | TouchEvent) => {
      // A finger left while another one still holds the media
      if ('touches' in upEvent && upEvent.touches.length) {
        rebaseGesture(upEvent, getCanvasRect()!);
        return;
      }

      const { startCrop } = gestureRef.current!;
      stopGestureRef.current!();
      if (!areDeepEqual(startCrop, getCrop())) onCommit(getCrop());
    };

    stopGestureRef.current = () => {
      gestureRef.current = undefined;
      stopGestureRef.current = undefined;
      targetDocument.removeEventListener('mousemove', handleMove);
      targetDocument.removeEventListener('touchmove', handleMove);
      targetDocument.removeEventListener('mouseup', handleUp);
      targetDocument.removeEventListener('touchend', handleUp);
      targetDocument.removeEventListener('touchcancel', handleUp);
    };

    targetDocument.addEventListener('mousemove', handleMove);
    targetDocument.addEventListener('touchmove', handleMove);
    targetDocument.addEventListener('mouseup', handleUp);
    targetDocument.addEventListener('touchend', handleUp);
    targetDocument.addEventListener('touchcancel', handleUp);
  });

  return { handlePointerDown, flushWheelZoom };
}

function readPointers(e: React.MouseEvent | React.TouchEvent | MouseEvent | TouchEvent, rect: DOMRect) {
  if (!('touches' in e)) {
    return { point: { x: e.clientX - rect.left, y: e.clientY - rect.top } };
  }

  const [first, second] = [e.touches[0], e.touches[1]];
  if (!second) {
    return { point: { x: first.clientX - rect.left, y: first.clientY - rect.top } };
  }

  return {
    point: {
      x: (first.clientX + second.clientX) / 2 - rect.left,
      y: (first.clientY + second.clientY) / 2 - rect.top,
    },
    distance: Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY),
  };
}
