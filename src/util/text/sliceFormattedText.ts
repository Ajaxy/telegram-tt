import type { PreviewEntity } from '../../types/preview';
import { ApiMessageEntityTypes } from '../../api/types';
import { PREVIEW_ICON_ENTITY_TYPE } from '../../types/preview';

const ELLIPSIS = '…';
const HIGH_SURROGATE_START = 0xD800;
const HIGH_SURROGATE_END = 0xDBFF;

// Atomic entities stand for a single symbol, so the cut never goes through them
const ATOMIC_ENTITY_TYPES = new Set<string>([ApiMessageEntityTypes.CustomEmoji, PREVIEW_ICON_ENTITY_TYPE]);

export default function sliceFormattedText<T extends PreviewEntity>(
  formattedText: { text: string; entities?: T[] }, limit: number, ellipsis = ELLIPSIS,
): { text: string; entities?: T[] } {
  const { text, entities } = formattedText;
  // The limit can be missing from the app config
  if (!limit || text.length <= limit) return formattedText;

  let end = limit;
  const lastCode = text.charCodeAt(end - 1);
  if (lastCode >= HIGH_SURROGATE_START && lastCode <= HIGH_SURROGATE_END) end--;

  entities?.forEach((entity) => {
    if (ATOMIC_ENTITY_TYPES.has(entity.type) && entity.offset < end && entity.offset + entity.length > end) {
      end = entity.offset;
    }
  });

  return {
    text: `${text.slice(0, end)}${ellipsis}`,
    entities: entities
      ?.filter((entity) => entity.offset < end && !(
        ATOMIC_ENTITY_TYPES.has(entity.type) && entity.offset + entity.length > end
      ))
      .map((entity) => (
        entity.offset + entity.length > end ? { ...entity, length: end - entity.offset } : entity
      )),
  };
}
