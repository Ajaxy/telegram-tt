import type { ApiAppConfig, ApiSavedStarGift } from '../../api/types';
import type { ResaleGiftsFilterOptions } from '../../types';

import { DEFAULT_MERGED_RESALE_COLLECTIONS_LIMIT } from '../../limits';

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

export function getMergedResaleCollectionsLimit(appConfig: ApiAppConfig) {
  const limit = appConfig.starGiftsMergedResaleCollectionsLimit;
  return limit && Number.isInteger(limit) && limit > 0 ? limit : DEFAULT_MERGED_RESALE_COLLECTIONS_LIMIT;
}

// Several or all collections, a text query and the descending order exist only in `getResaleStarGiftsMerged`
export function getIsMergedResaleRequest(filter: ResaleGiftsFilterOptions) {
  return filter.giftIds?.length !== 1 || Boolean(filter.query) || filter.sortType === 'byPriceDesc';
}

// As in Telegram for Android: stars to USD by the sell rate, then to Gram by its rate, cut to two decimals
export function getStarsInTon(stars: number, appConfig: ApiAppConfig) {
  const { starsUsdSellRateX1000, tonUsdRate } = appConfig;
  if (!stars || !starsUsdSellRateX1000 || !tonUsdRate) return undefined;

  const usd = (stars / 1000) * starsUsdSellRateX1000 / 100;
  return Math.floor((usd / tonUsdRate) * 100) / 100;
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
