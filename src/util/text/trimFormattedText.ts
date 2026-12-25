import type { ApiFormattedText } from '../../api/types';

// Cuts whitespace from both ends and moves the entities with the text, dropping the ones left empty
export default function trimFormattedText(formattedText: ApiFormattedText): ApiFormattedText {
  const { text, entities } = formattedText;
  const start = text.length - text.trimStart().length;
  const end = text.trimEnd().length;
  if (!start && end === text.length) return formattedText;

  return {
    text: text.slice(start, Math.max(start, end)),
    entities: entities
      ?.map((entity) => {
        const offset = Math.max(entity.offset, start);
        const length = Math.min(entity.offset + entity.length, end) - offset;
        return { ...entity, offset: offset - start, length };
      })
      .filter((entity) => entity.length > 0),
  };
}
