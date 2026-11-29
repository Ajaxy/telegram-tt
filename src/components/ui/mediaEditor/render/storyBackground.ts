import type { MediaEditorBackground } from '../../../../types/mediaEditor';
import type { Size } from './transform';

import { buildColor, convertColor } from '../../../../lib/color';
import { buildHexFromColor } from '../../../../util/colors';
import { clamp } from '../../../../util/math';

// Same sampling and color adaptation as Telegram Desktop `DominantCanvasBackground`
const SAMPLE_SIDE = 240;
const SAMPLE_TOP = 0.1;
const SAMPLE_BOTTOM = 0.9;
const VALUE_SHIFT = 0.05;
const VALUE_MIN = 0.15;
const VALUE_MAX = 0.85;
const SATURATION_ADJUST_MIN = 0.1;
const SATURATION_ADJUST_MAX = 0.95;
const SATURATION_LOW = 0.5;
const SATURATION_LOW_BOOST = 0.2;
const SATURATION_HIGH = 0.8;
const SATURATION_HIGH_CUT = 0.4;
const COLOR_PERCENT_MAX = 100;

export function getStoryBackground(frame: CanvasImageSource, size: Size): MediaEditorBackground {
  const scale = Math.min(1, SAMPLE_SIDE / Math.max(size.width, size.height));
  const width = Math.max(1, Math.round(size.width * scale));
  const height = Math.max(1, Math.round(size.height * scale));

  const ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(frame, 0, 0, width, height);

  const x = Math.floor(width / 2);
  const top = ctx.getImageData(x, Math.floor(height * SAMPLE_TOP), 1, 1).data;
  const bottom = ctx.getImageData(x, Math.min(Math.floor(height * SAMPLE_BOTTOM), height - 1), 1, 1).data;

  return {
    top: adaptColor(top),
    bottom: adaptColor(bottom),
  };
}

function adaptColor([red, green, blue]: ImageDataArray) {
  const color = buildColor(`rgb(${red}, ${green}, ${blue})`);
  const [hue, initialSaturation, initialValue] = convertColor(color, 'hsv').coords;
  let saturation = initialSaturation! / COLOR_PERCENT_MAX;
  const value = clamp(initialValue! / COLOR_PERCENT_MAX - VALUE_SHIFT, VALUE_MIN, VALUE_MAX);

  if (saturation > SATURATION_ADJUST_MIN && saturation <= SATURATION_ADJUST_MAX) {
    if (saturation <= SATURATION_LOW) {
      saturation = Math.min(saturation + SATURATION_LOW_BOOST, 1);
    } else if (saturation > SATURATION_HIGH) {
      saturation = Math.max(saturation - SATURATION_HIGH_CUT, 0);
    }
  }

  return buildHexFromColor(buildColor({
    space: 'hsv',
    coords: [hue || 0, saturation * COLOR_PERCENT_MAX, value * COLOR_PERCENT_MAX],
  }));
}
