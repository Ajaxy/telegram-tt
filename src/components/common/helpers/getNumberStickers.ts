import type { ApiStickerSet } from '../../../api/types';

import { buildCollectionByKey } from '../../../util/iteratees';

const NUMBER_EMOJI_SUFFIX = '\uFE0F\u20E3';

export default function getNumberStickers(numberSet: ApiStickerSet | undefined, value: number) {
  const stickers = numberSet?.stickers?.filter(({ emoji }) => emoji?.endsWith(NUMBER_EMOJI_SUFFIX));
  if (!stickers) return undefined;

  const stickersByEmoji = buildCollectionByKey(stickers, 'emoji');
  return String(value).split('').map((digit) => stickersByEmoji[digit + NUMBER_EMOJI_SUFFIX]);
}
