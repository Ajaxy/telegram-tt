import type { ApiFormattedText, ApiMessageEntity } from '../../../../api/types';
import { ApiMessageEntityTypes } from '../../../../api/types';

import sliceFormattedText from '../../../../util/text/sliceFormattedText';

const CUT_LENGTH = 420;
const CUT_LINES = 8;

// A cut mention, hashtag or number could point to something else, so it is dropped, and a cut URL keeps its address
const OWN_TEXT_ENTITY_TYPES = new Set<string>([
  ApiMessageEntityTypes.Url,
  ApiMessageEntityTypes.Mention,
  ApiMessageEntityTypes.Hashtag,
  ApiMessageEntityTypes.Cashtag,
  ApiMessageEntityTypes.BotCommand,
  ApiMessageEntityTypes.Email,
  ApiMessageEntityTypes.Phone,
  ApiMessageEntityTypes.TonAddress,
  ApiMessageEntityTypes.FormattedDate,
]);

export default function cutNewsFeedText(formattedText: ApiFormattedText): ApiFormattedText | undefined {
  const { text, entities } = formattedText;
  const lines = text.split('\n');
  if (text.length <= CUT_LENGTH && lines.length <= CUT_LINES) return undefined;

  let end = Math.min(CUT_LENGTH, lines.slice(0, CUT_LINES).join('\n').length);
  while (end > 0 && /\s/.test(text[end - 1])) end--;
  if (!end) return undefined;

  const keptEntities = entities?.flatMap((entity): ApiMessageEntity[] => {
    const entityEnd = entity.offset + entity.length;
    if (entity.offset >= end || entityEnd <= end) return [entity];

    if (entity.type === ApiMessageEntityTypes.Url) {
      return [{
        type: ApiMessageEntityTypes.TextUrl,
        offset: entity.offset,
        length: entity.length,
        url: text.slice(entity.offset, entityEnd),
      }];
    }

    return OWN_TEXT_ENTITY_TYPES.has(entity.type) ? [] : [entity];
  });

  const cut = sliceFormattedText({ text, entities: keptEntities }, end);
  const ellipsisOffset = cut.text.length - 1;

  return {
    text: cut.text,
    // Formatting that reaches the cut covers the ellipsis too, while a custom emoji would render over it
    entities: cut.entities?.map((entity) => (
      entity.offset + entity.length === ellipsisOffset && !OWN_TEXT_ENTITY_TYPES.has(entity.type)
      && entity.type !== ApiMessageEntityTypes.CustomEmoji
        ? { ...entity, length: entity.length + 1 }
        : entity
    )),
  };
}
