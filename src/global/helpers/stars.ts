import type { ApiAppConfig, ApiSavedStarGift } from '../../api/types';
import type { ResaleGiftsFilterOptions } from '../../types';

type ResaleGiftsSources = Required<Pick<ResaleGiftsFilterOptions, 'starsOnly' | 'tonOnly' | 'fragmentOnly'>>;

export function getVisibleResaleGiftsSources(
  appConfig: ApiAppConfig, canIncludeFragment?: boolean,
): ResaleGiftsSources {
  return {
    starsOnly: appConfig.starGiftStarsResale !== 'hidden',
    tonOnly: appConfig.starGiftTonResale !== 'hidden',
    fragmentOnly: Boolean(canIncludeFragment),
  };
}

// Sources marked `default` in the app config and an available Fragment are selected; without them, all visible ones
export function getDefaultResaleGiftsSources(
  appConfig: ApiAppConfig, canIncludeFragment?: boolean,
): ResaleGiftsSources {
  const starsOnly = (appConfig.starGiftStarsResale ?? 'default') === 'default';
  const tonOnly = (appConfig.starGiftTonResale ?? 'default') === 'default';
  const fragmentOnly = Boolean(canIncludeFragment);
  if (!starsOnly && !tonOnly && !fragmentOnly) {
    return getVisibleResaleGiftsSources(appConfig, canIncludeFragment);
  }

  return { starsOnly, tonOnly, fragmentOnly };
}

export function areResaleGiftsSourcesEqual(filter: ResaleGiftsFilterOptions, sources: ResaleGiftsSources) {
  return Boolean(filter.starsOnly) === sources.starsOnly
    && Boolean(filter.tonOnly) === sources.tonOnly
    && Boolean(filter.fragmentOnly) === sources.fragmentOnly;
}

export function getSavedGiftKey(gift: ApiSavedStarGift, withoutTag?: boolean) {
  return [
    gift.date,
    gift.fromId,
    gift.gift.id,
    gift.gift.type === 'starGiftUnique' ? gift.gift.number : undefined,
    !withoutTag ? gift.localTag : undefined,
  ].filter(Boolean).join('-');
}
