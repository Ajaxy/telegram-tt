import type {
  ApiInputStoryMediaArea, ApiMediaArea, ApiMediaAreaCoordinates, ApiMediaAreaTransform,
} from '../../../../api/types';
import type { EditorLayer, MediaEditDocument } from '../../../../types/mediaEditor';
import type { Size } from '../render/transform';

import { compact } from '../../../../util/iteratees';
import { getIsMediaAreaVisible, transformMediaAreaCoordinates } from '../../../../util/storyMediaAreas';
import { getCropSize } from '../export/videoQuality';
import { getIsLayerVisible, measureLayer } from '../render/layers';

const PERCENT = 100;
// The weather pill is a capsule; other clients read the radius as a percentage of the area width
const WEATHER_RADIUS_RATIO = 0.5;
// The weather pill is white; the color goes as ARGB in a signed 32-bit integer
const WEATHER_BACKGROUND_COLOR = 0xFFFFFFFF | 0;

export function buildStoryMediaAreas({ layers, crop }: MediaEditDocument): ApiInputStoryMediaArea[] | undefined {
  const frameSize = getCropSize(crop);
  const areas = compact((layers || [])
    .filter((layer) => layer.widget && getIsLayerVisible(layer, frameSize))
    .map((layer) => buildMediaArea(layer, frameSize)));

  return areas.length ? areas : undefined;
}

// Areas kept from the story are moved with the media and those left out of the frame are dropped, as on publication
export function transformRetainedAreas(areas: ApiMediaArea[], transform: ApiMediaAreaTransform) {
  return areas
    .map((area) => ({ ...area, coordinates: transformMediaAreaCoordinates(area.coordinates, transform) }))
    .filter((area) => getIsMediaAreaVisible(area.coordinates));
}

// The viewer draws reactions and weather over the media, and the rest of the kept areas is in its pixels
export function getIsViewerDrawnArea(area: ApiMediaArea) {
  return area.type === 'suggestedReaction' || area.type === 'weather';
}

function buildMediaArea(layer: EditorLayer, frameSize: Size): ApiInputStoryMediaArea {
  const { width, height } = measureLayer(layer, frameSize);
  const coordinates: ApiMediaAreaCoordinates = {
    x: layer.x * PERCENT,
    y: layer.y * PERCENT,
    width: (width / frameSize.width) * PERCENT,
    height: (height / frameSize.height) * PERCENT,
    rotation: layer.rotation,
  };
  const widget = layer.widget!;

  switch (widget.type) {
    case 'link':
      return { type: 'url', coordinates, url: widget.url };
    case 'reaction':
      return {
        type: 'suggestedReaction',
        coordinates,
        reaction: widget.reaction,
        isDark: widget.isDark,
        isFlipped: widget.isFlipped,
      };
    case 'weather':
      return {
        type: 'weather',
        coordinates: { ...coordinates, radius: (WEATHER_RADIUS_RATIO * height * PERCENT) / width },
        emoji: widget.emoji,
        temperatureC: widget.temperatureC,
        color: WEATHER_BACKGROUND_COLOR,
      };
    case 'channelPost':
      return {
        type: 'channelPost',
        coordinates,
        channel: { id: widget.chatId, accessHash: widget.accessHash },
        messageId: widget.messageId,
      };
  }
}
