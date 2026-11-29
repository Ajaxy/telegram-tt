import type { ApiMediaAreaTransform } from '../../../api/types';
import type {
  CropState, EditorLayer, MediaEditDocument, MediaEditorBackground, MediaTrim, VideoQualityLevel,
} from '../../../types/mediaEditor';
import type { VideoProcessingMode } from './export/videoQuality';
import type { Size } from './render/transform';

import {
  AVATAR_VIDEO_MAX_DURATION,
  MIN_VIDEO_TRIM_DURATION,
  STORY_FRAME_HEIGHT,
  STORY_FRAME_WIDTH,
  STORY_TALL_MEDIA_RATIO,
  STORY_VIDEO_MAX_DURATION,
} from '../../../config';
import { compact, uniqueByField } from '../../../util/iteratees';
import { clamp } from '../../../util/math';
import { getCropSize } from './export/videoQuality';
import { hasColorAdjustments } from './render/adjustments/values';
import { getIsLayerBaked, getIsLayerVisible } from './render/layers';
import { getEffectiveDimensions } from './render/transform';
import { computeCenteredCrop, DEFAULT_CROP_STATE, getFrameMatrix } from './crop';

const PERCENT = 100;

export const EMPTY_EDIT_DOCUMENT: MediaEditDocument = {
  crop: DEFAULT_CROP_STATE,
  paint: [],
};

export function createEditDocument(sourceSize: Size, lockedAspectRatio?: number): MediaEditDocument {
  return {
    crop: {
      ...DEFAULT_CROP_STATE,
      ...computeCenteredCrop(sourceSize.width, sourceSize.height, lockedAspectRatio),
    },
    paint: [],
  };
}

export function createStoryEditDocument(
  sourceSize: Size, background: MediaEditorBackground, duration?: number,
): MediaEditDocument {
  return {
    crop: createStoryCrop(sourceSize),
    paint: [],
    trim: duration && duration > STORY_VIDEO_MAX_DURATION ? { start: 0, end: STORY_VIDEO_MAX_DURATION } : undefined,
    background,
  };
}

function createStoryCrop(sourceSize: Size): CropState {
  return {
    ...DEFAULT_CROP_STATE,
    aspectRatio: '9:16',
    ...computeStoryFrame(sourceSize.width, sourceSize.height),
  };
}

// Same placement as Telegram Desktop `CanvasPlacement`: full frame width, tall media covers the whole frame
export function computeStoryFrame(effW: number, effH: number) {
  const frameRatio = STORY_FRAME_HEIGHT / STORY_FRAME_WIDTH;
  const isTall = effH / effW > STORY_TALL_MEDIA_RATIO;
  const width = isTall ? Math.min(effW, effH / frameRatio) : effW;
  const height = width * frameRatio;

  return {
    cropperX: (effW - width) / 2,
    cropperY: (effH - height) / 2,
    cropperWidth: width,
    cropperHeight: height,
  };
}

export function computeStoryFrameAfterTurn(crop: CropState, sourceSize: Size, quarterTurns: number) {
  const { width: prevW, height: prevH } = getEffectiveDimensions(
    sourceSize.width, sourceSize.height, crop.quarterTurns,
  );
  const { width: effW, height: effH } = getEffectiveDimensions(sourceSize.width, sourceSize.height, quarterTurns);
  const scale = computeStoryFrame(effW, effH).cropperWidth / computeStoryFrame(prevW, prevH).cropperWidth;

  return {
    cropperX: effW / 2 - (prevW / 2 - crop.cropperX) * scale,
    cropperY: effH / 2 - (prevH / 2 - crop.cropperY) * scale,
    cropperWidth: crop.cropperWidth * scale,
    cropperHeight: crop.cropperHeight * scale,
  };
}

export function turnStoryFrameAroundMedia(crop: CropState, sourceSize: Size, rotation: number, scale: number) {
  const { width: effW, height: effH } = getEffectiveDimensions(
    sourceSize.width, sourceSize.height, crop.quarterTurns,
  );
  const cropperWidth = crop.cropperWidth / scale;
  const cropperHeight = crop.cropperHeight / scale;

  return {
    ...crop,
    rotation: crop.rotation + rotation,
    cropperX: effW / 2 - ((effW / 2 - crop.cropperX) * cropperWidth) / crop.cropperWidth,
    cropperY: effH / 2 - ((effH / 2 - crop.cropperY) * cropperHeight) / crop.cropperHeight,
    cropperWidth,
    cropperHeight,
  };
}

export function clampCoverTime(time: number, start: number, end: number, frameDuration: number) {
  return clamp(time, start, Math.max(start, end - frameDuration));
}

export function createAvatarVideoDocument(
  sourceSize: Size, duration: number, frameDuration: number, coverTime = 0,
): MediaEditDocument {
  const trim = duration > AVATAR_VIDEO_MAX_DURATION ? { start: 0, end: AVATAR_VIDEO_MAX_DURATION } : undefined;

  return {
    ...createEditDocument(sourceSize, 1),
    trim,
    cover: { type: 'frame', time: clampCoverTime(coverTime, 0, trim?.end ?? duration, frameDuration) },
    isMuted: true,
  };
}

export function applyTrim(
  doc: MediaEditDocument, trim: MediaTrim, duration: number, frameDuration: number,
): MediaEditDocument {
  const start = clamp(trim.start, 0, duration - MIN_VIDEO_TRIM_DURATION);
  const end = clamp(trim.end, start + MIN_VIDEO_TRIM_DURATION, duration);
  let { cover } = doc;
  if (cover?.type === 'frame') {
    const time = clampCoverTime(cover.time, start, end, frameDuration);
    if (time !== cover.time) cover = { type: 'frame', time };
  }

  return {
    ...doc,
    trim: start <= 0 && end >= duration ? undefined : { start, end },
    cover,
  };
}

// Layers keep their place on the image, like the paint, which lives in source pixels
export function applyCrop(doc: MediaEditDocument, crop: CropState, sourceSize: Size): MediaEditDocument {
  const { crop: prevCrop, layers } = doc;
  if (crop === prevCrop || !layers?.length) return { ...doc, crop };

  const {
    matrix, angle, scale, isMirrored,
  } = getCropTransform(prevCrop, crop, sourceSize, Boolean(doc.background));

  return {
    ...doc,
    crop,
    layers: layers.map((layer) => {
      const { x, y } = matrix.transformPoint({
        x: layer.x * prevCrop.cropperWidth,
        y: layer.y * prevCrop.cropperHeight,
      });

      return {
        ...layer,
        x: x / crop.cropperWidth,
        y: y / crop.cropperHeight,
        rotation: isMirrored ? angle - layer.rotation : layer.rotation + angle,
        scale: layer.scale * scale * (getLayerBaseSize(layer, prevCrop) / getLayerBaseSize(layer, crop)),
      };
    }),
  };
}

function getCropTransform(prevCrop: CropState, crop: CropState, sourceSize: Size, hasBackground: boolean) {
  const matrix = getFrameMatrix(crop, sourceSize, hasBackground)
    .multiply(getFrameMatrix(prevCrop, sourceSize, hasBackground).inverse());
  const { a, b } = matrix;
  const determinant = a * matrix.d - b * matrix.c;
  const isMirrored = determinant < 0;

  return {
    matrix,
    isMirrored,
    angle: (Math.atan2(isMirrored ? -b : b, isMirrored ? -a : a) * 180) / Math.PI,
    scale: Math.sqrt(Math.abs(determinant)),
  };
}

// The areas of a story from another client were placed on the frame the editor starts with
export function buildRetainedAreasTransform(crop: CropState, sourceSize: Size): ApiMediaAreaTransform {
  const initialCrop = createStoryCrop(sourceSize);
  const {
    matrix, angle, scale, isMirrored,
  } = getCropTransform(initialCrop, crop, sourceSize, true);
  const { a, b, c, d, e, f } = new DOMMatrix()
    .scale(PERCENT / crop.cropperWidth, PERCENT / crop.cropperHeight)
    .multiply(matrix)
    .scale(initialCrop.cropperWidth / PERCENT, initialCrop.cropperHeight / PERCENT);

  return {
    matrix: [a, b, c, d, e, f],
    scale: (scale * initialCrop.cropperWidth) / crop.cropperWidth,
    rotation: angle,
    isMirrored: isMirrored || undefined,
  };
}

function getLayerBaseSize(layer: EditorLayer, crop: CropState) {
  return layer.type === 'sticker' ? Math.min(crop.cropperWidth, crop.cropperHeight) : crop.cropperWidth;
}

export function getAttachedStickers({ layers, crop }: MediaEditDocument) {
  const frameSize = getCropSize(crop);
  const stickers = compact(layers?.map((layer) => (
    layer.sticker && getIsLayerVisible(layer, frameSize) ? layer.sticker : undefined
  )) ?? []);
  return stickers.length ? uniqueByField(stickers, 'id') : undefined;
}

export function getVideoProcessingMode(
  doc: MediaEditDocument, sourceSize: Size, qualityLevel?: VideoQualityLevel, shouldTranscodeAudio?: boolean,
): VideoProcessingMode {
  if (qualityLevel || hasPictureEdits(doc, sourceSize) || (doc.trim && doc.trim.start > 0)) {
    return 'transcode';
  }

  if (!doc.trim && !doc.isMuted && doc.volume === undefined) return 'none';

  return shouldTranscodeAudio && !doc.isMuted ? 'transcode' : 'remux';
}

export function hasPictureEdits(doc: MediaEditDocument, sourceSize: Size) {
  return Boolean(
    doc.paint.length || doc.layers?.some(getIsLayerBaked) || hasColorAdjustments(doc)
    || isCropChanged(doc.crop, sourceSize),
  );
}

function isCropChanged(crop: CropState, sourceSize: Size) {
  return crop.rotation !== 0 || crop.quarterTurns !== 0 || crop.flipH
    || Math.round(crop.cropperX) !== 0 || Math.round(crop.cropperY) !== 0
    || Math.round(crop.cropperWidth) !== sourceSize.width || Math.round(crop.cropperHeight) !== sourceSize.height;
}
