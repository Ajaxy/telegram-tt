import type {
  ApiAuctionBidLevel,
  ApiStarGift,
  ApiStarGiftAttribute,
  ApiStarGiftAttributeBackdrop,
  ApiStarGiftAttributeModel,
  ApiStarGiftAttributeOriginalDetails,
  ApiStarGiftAttributePattern,
  ApiStarGiftUnique,
  ApiSticker,
} from '../../../api/types';
import type { ApiMessageActionStarGiftOnchainOffer } from '../../../api/types/messageActions';
import type { LangFn } from '../../../util/localization';
import { ApiMediaFormat } from '../../../api/types';

import { STARS_CURRENCY_CODE, TON_CURRENCY_CODE } from '../../../config';
import { getStickerMediaHash } from '../../../global/helpers';
import { fetch } from '../../../util/mediaLoader';
import { formatPercent } from '../../../util/text/textFormat';

export type GiftAttributes = {
  model?: ApiStarGiftAttributeModel;
  originalDetails?: ApiStarGiftAttributeOriginalDetails;
  pattern?: ApiStarGiftAttributePattern;
  backdrop?: ApiStarGiftAttributeBackdrop;
};

export type GiftPreviewAttributes = {
  model: ApiStarGiftAttributeModel;
  pattern: ApiStarGiftAttributePattern;
  backdrop: ApiStarGiftAttributeBackdrop;
};

export function getStickerFromGift(gift: ApiStarGift): ApiSticker | undefined {
  if (gift.type === 'starGift') {
    return gift.sticker;
  }

  return gift.attributes.find((attr): attr is ApiStarGiftAttributeModel => attr.type === 'model')?.sticker;
}

// The price a gift is listed for. As in the Android app, an on-chain lot is priced in Grams, and a sale inside Telegram
// is shown in Grams only when it accepts nothing else.
export function getGiftResalePrice(gift: ApiStarGiftUnique, isInTon?: boolean) {
  const isTonPrice = isInTon || gift.resaleTonOnly || gift.isOnchainSale || gift.isFixedSale;
  const currency = isTonPrice ? TON_CURRENCY_CODE : STARS_CURRENCY_CODE;

  return gift.resellPrice?.find((amount) => amount.currency === currency);
}

export function getTotalGiftAvailability(gift: ApiStarGift): number | undefined {
  if (gift.type === 'starGift') {
    return gift.availabilityTotal;
  }

  return gift.totalCount;
}

export function getGiftAttributes(gift: ApiStarGift): GiftAttributes | undefined {
  if (gift.type !== 'starGiftUnique') return undefined;

  return getGiftAttributesFromList(gift.attributes);
}

function getGiftAttributesFromList(attributes: ApiStarGiftAttribute[]) {
  const model = attributes.find((attr): attr is ApiStarGiftAttributeModel => attr.type === 'model');
  const backdrop = attributes.find((attr): attr is ApiStarGiftAttributeBackdrop => attr.type === 'backdrop');
  const pattern = attributes.find((attr): attr is ApiStarGiftAttributePattern => attr.type === 'pattern');
  const originalDetails = attributes.find((attr): attr is ApiStarGiftAttributeOriginalDetails => (
    attr.type === 'originalDetails'
  ));

  return {
    model,
    originalDetails,
    pattern,
    backdrop,
  };
}

export function getRandomGiftPreviewAttributes(
  list: ApiStarGiftAttribute[],
  previousSelection?: GiftPreviewAttributes,
): GiftPreviewAttributes {
  const models = list.filter((attr): attr is ApiStarGiftAttributeModel => (
    attr.type === 'model' && attr.name !== previousSelection?.model.name
  ));
  const patterns = list.filter((attr): attr is ApiStarGiftAttributePattern => (
    attr.type === 'pattern' && attr.name !== previousSelection?.pattern.name
  ));
  const backdrops = list.filter((attr): attr is ApiStarGiftAttributeBackdrop => (
    attr.type === 'backdrop' && attr.name !== previousSelection?.backdrop.name
  ));

  if (!models.length || !patterns.length || !backdrops.length) {
    // Fallback: re-filter without exclusions if any category is empty
    const fallbackModels = models.length ? models
      : list.filter((attr): attr is ApiStarGiftAttributeModel => attr.type === 'model');

    const fallbackPatterns = patterns.length ? patterns
      : list.filter((attr): attr is ApiStarGiftAttributePattern => attr.type === 'pattern');

    const fallbackBackdrops = backdrops.length ? backdrops
      : list.filter((attr): attr is ApiStarGiftAttributeBackdrop => attr.type === 'backdrop');

    return {
      model: fallbackModels[Math.floor(Math.random() * fallbackModels.length)],
      pattern: fallbackPatterns[Math.floor(Math.random() * fallbackPatterns.length)],
      backdrop: fallbackBackdrops[Math.floor(Math.random() * fallbackBackdrops.length)],
    };
  }

  const randomModel = models[Math.floor(Math.random() * models.length)];
  const randomPattern = patterns[Math.floor(Math.random() * patterns.length)];
  const randomBackdrop = backdrops[Math.floor(Math.random() * backdrops.length)];

  return {
    model: randomModel,
    pattern: randomPattern,
    backdrop: randomBackdrop,
  };
}

export function preloadGiftAttributeStickers(attributes: ApiStarGiftAttribute[]) {
  const patternStickers = attributes
    .filter((attr): attr is ApiStarGiftAttributePattern => attr.type === 'pattern')
    .map((attr) => attr.sticker);
  const modelStickers = attributes
    .filter((attr): attr is ApiStarGiftAttributeModel => attr.type === 'model')
    .map((attr) => attr.sticker);

  const mediaHashes = [...patternStickers, ...modelStickers].map((sticker) => getStickerMediaHash(sticker, 'full'));
  mediaHashes.forEach((hash) => {
    fetch(hash, ApiMediaFormat.BlobUrl);
  });
}

export function getBidAuctionPosition(bidAmount: number, bidDate: number, bidLevels: ApiAuctionBidLevel[]) {
  if (!bidLevels.length) return 1;

  for (const level of bidLevels) {
    if (level.amount < bidAmount
      || (level.amount === bidAmount && level.date >= bidDate)) {
      return level.pos;
    }
  }

  return bidLevels[bidLevels.length - 1].pos + 1;
}

export function getGiftRarityTitle(
  lang: LangFn,
  rarity: ApiStarGiftAttributeModel['rarity'],
) {
  switch (rarity.type) {
    case 'uncommon':
      return lang('GiftRarityUncommon');
    case 'rare':
      return lang('GiftRarityRare');
    case 'epic':
      return lang('GiftRarityEpic');
    case 'legendary':
      return lang('GiftRarityLegendary');
    case 'regular':
      return formatPercent(rarity.rarityPercent);
    default:
      return undefined;
  }
}

export type StarGiftOnchainOfferStatus = 'accepted' | 'settled' | 'declined' | 'cancelled' | 'expired' | 'cancelling'
  | 'awaitingRefund' | 'active';

// The flags arrive as the chain executes the offer, so a final one wins over the one that preceded it. The end of the
// term is not a refund: the server confirms it with its own flag.
export function getStarGiftOnchainOfferStatus(
  action: ApiMessageActionStarGiftOnchainOffer, serverTime: number,
): StarGiftOnchainOfferStatus {
  if (action.isAccepted) return 'accepted';
  if (action.isSettled) return 'settled';
  if (action.isDeclined) return 'declined';
  if (action.isCancelled) return 'cancelled';
  if (action.isExpired) return 'expired';
  if (action.isCancelling) return 'cancelling';

  return action.expiresAt <= serverTime ? 'awaitingRefund' : 'active';
}
