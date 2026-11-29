import type { ApiMediaAreaCoordinates, ApiMediaAreaTransform } from '../api/types';

import { STORY_FRAME_HEIGHT, STORY_FRAME_WIDTH } from '../config';

const PERCENT = 100;

export function transformMediaAreaCoordinates(coordinates: ApiMediaAreaCoordinates, {
  matrix: [a, b, c, d, e, f], scale, rotation, isMirrored,
}: ApiMediaAreaTransform): ApiMediaAreaCoordinates {
  const { x, y } = coordinates;

  return {
    x: a * x + c * y + e,
    y: b * x + d * y + f,
    width: coordinates.width * scale,
    height: coordinates.height * scale,
    rotation: isMirrored ? rotation - coordinates.rotation : coordinates.rotation + rotation,
    radius: coordinates.radius,
  };
}

// The check of the editor for widget layers: an area is out of the story when its bounding circle misses the frame
export function getIsMediaAreaVisible({
  x, y, width, height,
}: ApiMediaAreaCoordinates) {
  const centerX = (x / PERCENT) * STORY_FRAME_WIDTH;
  const centerY = (y / PERCENT) * STORY_FRAME_HEIGHT;
  const radius = Math.hypot((width / PERCENT) * STORY_FRAME_WIDTH, (height / PERCENT) * STORY_FRAME_HEIGHT) / 2;

  return centerX + radius > 0 && centerY + radius > 0
    && centerX - radius < STORY_FRAME_WIDTH && centerY - radius < STORY_FRAME_HEIGHT;
}
