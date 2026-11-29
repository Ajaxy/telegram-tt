import { getActions, getGlobal } from '../../../../global';

import type { ApiMediaArea } from '../../../../api/types';
import type { EditorLayer, StoryWidget } from '../../../../types/mediaEditor';

import { JPEG_MIME_TYPE } from '../../../../config';
import { selectIsCurrentUserPremium } from '../../../../global/selectors';
import { selectCurrentLimit } from '../../../../global/selectors/limits';
import { blobToDataUri } from '../../../../util/files';
import generateUniqueId from '../../../../util/generateUniqueId';

type LimitedWidgetType = 'link' | 'reaction';

const NEW_LAYER_PLACEMENT = {
  x: 0.5, y: 0.5, scale: 1, rotation: 0,
};
const PHOTO_MAX_SIDE = 1280;
const PHOTO_QUALITY = 0.9;
const PNG_MIME_TYPE = 'image/png';
const RGBA_CHANNELS = 4;
const MAX_ALPHA = 255;
const WEATHER_CACHE_TIME = 60 * 60 * 1000; // ms
const WEATHER_CACHE_PRECISION = 1000;
export const MARKDOWN_OPTIONS = { withNodes: true, withMarkdown: true } as const;
const LIMITED_AREA_TYPES: Record<LimitedWidgetType, ApiMediaArea['type']> = {
  link: 'url',
  reaction: 'suggestedReaction',
};

type WeatherInfo = { emoji: string; temperatureC: number };

let weatherCache: { key: string; date: number; info: WeatherInfo } | undefined;

export function createWidgetLayer(widget: StoryWidget): EditorLayer {
  return {
    id: generateUniqueId(), type: 'widget', ...NEW_LAYER_PLACEMENT, widget,
  };
}

// The photo lives in the layer itself, so it stays with the edit state in history, drafts and edit sources
export async function createPhotoLayer(file: File): Promise<EditorLayer | undefined> {
  const bitmap = await createImageBitmap(file).catch(() => undefined);
  if (!bitmap) return undefined;

  const ratio = Math.min(1, PHOTO_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(bitmap.width * ratio)), Math.max(1, Math.round(bitmap.height * ratio)),
  );
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const isTransparent = file.type !== JPEG_MIME_TYPE && getHasTransparentPixels(ctx, canvas.width, canvas.height);
  const blob = await canvas.convertToBlob(
    isTransparent ? { type: PNG_MIME_TYPE } : { type: JPEG_MIME_TYPE, quality: PHOTO_QUALITY },
  );

  return {
    id: generateUniqueId(),
    type: 'photo',
    ...NEW_LAYER_PLACEMENT,
    photo: { dataUrl: await blobToDataUri(blob), aspectRatio: canvas.width / canvas.height },
  };
}

function getHasTransparentPixels(ctx: OffscreenCanvasRenderingContext2D, width: number, height: number) {
  const { data } = ctx.getImageData(0, 0, width, height);
  for (let i = RGBA_CHANNELS - 1; i < data.length; i += RGBA_CHANNELS) {
    if (data[i] < MAX_ALPHA) return true;
  }

  return false;
}

export function countWidgets(layers: EditorLayer[] | undefined, type: StoryWidget['type']) {
  return layers?.filter((layer) => layer.widget?.type === type).length ?? 0;
}

export function getStoryWidgetLimit(type: LimitedWidgetType) {
  const global = getGlobal();
  return type === 'link' ? global.appConfig.storyLinksLimit : selectCurrentLimit(global, 'storySuggestedReactions');
}

export function showStoryWidgetLimitNotification(type: LimitedWidgetType, limit: number) {
  const { showNotification } = getActions();
  if (type === 'link') {
    showNotification({
      message: { key: 'StoryLinkLimit', variables: { count: limit }, options: { pluralValue: limit } },
    });
    return;
  }

  showNotification(selectIsCurrentUserPremium(getGlobal()) ? {
    message: { key: 'StoryReactionsLimit', variables: { count: limit }, options: { pluralValue: limit } },
  } : {
    message: { key: 'StoryReactionsLimitPremium', options: MARKDOWN_OPTIONS },
    action: { action: 'openPremiumModal', payload: { initialSection: 'stories' } },
    actionText: { key: 'PremiumMore' },
  });
}

// Reframing brings kept areas back into the frame after a widget was added, so the total is checked again on save
export function checkStoryWidgetLimits(areas: Pick<ApiMediaArea, 'type'>[]) {
  return (['link', 'reaction'] as const).every((type) => {
    const limit = getStoryWidgetLimit(type);
    if (areas.filter((area) => area.type === LIMITED_AREA_TYPES[type]).length <= limit) return true;

    showStoryWidgetLimitNotification(type, limit);
    return false;
  });
}

export function countRetainedAreas(areas: ApiMediaArea[] | undefined, type: ApiMediaArea['type']) {
  return areas?.filter((area) => area.type === type).length ?? 0;
}

// The weather of a place stays for an hour, as in Telegram Desktop
export function getCachedWeather(latitude: number, longitude: number) {
  const key = buildWeatherKey(latitude, longitude);
  return weatherCache?.key === key && Date.now() - weatherCache.date < WEATHER_CACHE_TIME
    ? weatherCache.info
    : undefined;
}

export function cacheWeather(latitude: number, longitude: number, info: WeatherInfo) {
  weatherCache = { key: buildWeatherKey(latitude, longitude), date: Date.now(), info };
}

function buildWeatherKey(latitude: number, longitude: number) {
  return `${Math.round(latitude * WEATHER_CACHE_PRECISION)}:${Math.round(longitude * WEATHER_CACHE_PRECISION)}`;
}
