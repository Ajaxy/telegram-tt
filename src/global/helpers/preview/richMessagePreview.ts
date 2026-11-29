import type {
  ApiPageBlock,
  ApiPageCaption,
  ApiPageListItem,
  ApiPageListOrderedItem,
  ApiRichMessage,
  ApiRichText,
} from '../../../api/types';
import type { IconName } from '../../../types/icons';
import type { PreviewEntity, PreviewFormattedText } from '../../../types/preview';
import type { LangFn } from '../../../util/localization';
import { ApiMessageEntityTypes } from '../../../api/types';
import { PREVIEW_ICON_ENTITY_TYPE } from '../../../types/preview';

import sliceFormattedText from '../../../util/text/sliceFormattedText';
import { getNestedRichText } from '../richMessage';

// Stands for a preview icon, which renders over it
export const PREVIEW_ICON_PLACEHOLDER = '￼';

const DEFAULT_MAX_NODES = 512;
const MAX_DEPTH = 16;
const BLOCK_SEPARATOR = '\n';
const LIST_MARKER = '• ';
const TASK_ALT = '✓';

type Output = {
  text: string;
  entities: PreviewEntity[];
  // Entities that wait for their first character to get an offset
  openEntities: PreviewEntity[];
  hasPendingBreak?: boolean;
  nodeCount: number;
  limit: number;
  maxNodes: number;
  lang: LangFn;
};

export function getRichMessagePreview(richMessage: Pick<ApiRichMessage, 'blocks'>, {
  limit,
  lang,
  maxNodes = DEFAULT_MAX_NODES,
}: {
  limit: number;
  lang: LangFn;
  maxNodes?: number;
}): PreviewFormattedText {
  const output: Output = {
    text: '',
    entities: [],
    openEntities: [],
    nodeCount: 0,
    limit,
    maxNodes,
    lang,
  };

  appendBlocks(output, richMessage.blocks, 0);

  return sliceFormattedText({
    text: output.text,
    entities: output.entities.filter((entity) => entity.length > 0),
  }, limit);
}

function checkIsFull(output: Output, depth: number) {
  return depth > MAX_DEPTH || output.text.length > output.limit || output.nodeCount >= output.maxNodes;
}

function appendBlocks(output: Output, blocks: ApiPageBlock[], depth: number) {
  for (const block of blocks) {
    if (checkIsFull(output, depth)) return;
    appendBlock(output, block, depth);
  }
}

function appendBlock(output: Output, block: ApiPageBlock, depth: number) {
  output.nodeCount++;
  const { lang } = output;

  switch (block.type) {
    case 'title':
    case 'subtitle':
    case 'header':
    case 'subheader':
    case 'paragraph':
    case 'preformatted':
    case 'footer':
    case 'kicker':
    case 'heading1':
    case 'heading2':
    case 'heading3':
    case 'heading4':
    case 'heading5':
    case 'heading6':
    case 'thinking':
      appendRichText(output, block.text, depth + 1);
      break;
    case 'authorDate':
      appendRichText(output, block.author, depth + 1);
      break;
    case 'details':
      appendLabelIcon(output, 'details-block');
      if (!appendRichText(output, block.title, depth + 1)) appendText(output, lang('RichEditorDetails'));
      break;
    case 'buttonRow':
      block.buttons.forEach((button, index) => {
        appendText(output, index ? ' ' : '');
        appendLabelIcon(output, 'button');
        if (!appendRichText(output, button.text, depth + 1)) appendText(output, lang('RichButtonInline'));
      });
      break;
    case 'list':
      appendListItems(output, block.items, depth);
      return;
    case 'orderedList':
      appendListItems(output, block.items, depth, block.start ?? 1);
      return;
    case 'blockquote':
    case 'pullquote':
      appendRichText(output, block.text, depth + 1);
      breakLine(output);
      appendRichText(output, block.caption, depth + 1);
      break;
    case 'blockquoteBlocks':
      appendBlocks(output, block.blocks, depth + 1);
      appendRichText(output, block.caption, depth + 1);
      break;
    case 'cover':
      appendBlock(output, block.cover, depth + 1);
      return;
    case 'embedPost':
      appendBlocks(output, block.blocks, depth + 1);
      appendCaption(output, block.caption, depth);
      break;
    case 'table':
      appendLabelIcon(output, 'table');
      if (!appendRichText(output, block.title, depth + 1)) appendText(output, lang('RichEditorTable'));
      break;
    case 'math':
      appendIcon(output, 'formula', lang('RichTextMathPreview'));
      break;
    case 'map':
      appendLabelIcon(output, 'location');
      appendText(output, lang('AttachLocation'));
      breakLine(output);
      appendCaption(output, block.caption, depth);
      break;
    case 'audio': {
      const { performer, title } = block.audio;
      appendLabelIcon(output, 'music');
      appendText(output, [performer, title].filter(Boolean).join(' – ') || lang('AttachMusic'));
      break;
    }
    case 'document':
      appendLabelIcon(output, 'document');
      appendText(output, block.document.fileName);
      break;
    case 'photo':
      appendMediaLabel(output, 'media', lang('AttachPhoto'), block.caption, depth);
      break;
    case 'video':
      appendMediaLabel(output, 'video', lang('AttachVideo'), block.caption, depth);
      break;
    case 'collage':
      appendMediaLabel(output, 'collage', lang('RichMediaCollage'), block.caption, depth);
      break;
    case 'slideshow':
      appendMediaLabel(output, 'carousel', lang('RichMediaSlideshow'), block.caption, depth);
      break;
    case 'embed':
      appendMediaLabel(output, 'link', lang('PageContentEmbed'), block.caption, depth);
      break;
    case 'unsupported':
    case 'divider':
    case 'anchor':
    case 'channel':
    case 'relatedArticles':
      return;
  }

  breakLine(output);
}

// Ordered lists pass their `start`
function appendListItems(
  output: Output, items: (ApiPageListItem | ApiPageListOrderedItem)[], depth: number, start?: number,
) {
  items.forEach((item, index) => {
    if (checkIsFull(output, depth + 1)) return;
    output.nodeCount++;

    // Tasks share one icon, whether they are done or not
    if (item.isCheckbox || item.isChecked) {
      appendIcon(output, 'check', TASK_ALT);
      appendText(output, ' ');
    } else if (start !== undefined) {
      appendText(output, `${(item as ApiPageListOrderedItem).num ?? start + index}. `);
    } else {
      appendText(output, LIST_MARKER);
    }

    if (item.type === 'text') {
      appendRichText(output, item.text, depth + 1);
    } else {
      appendBlocks(output, item.blocks, depth + 1);
    }
    breakLine(output);
  });
}

function appendMediaLabel(output: Output, icon: IconName, label: string, caption: ApiPageCaption, depth: number) {
  appendLabelIcon(output, icon);
  if (!appendCaption(output, caption, depth)) appendText(output, label);
}

function appendCaption(output: Output, caption: ApiPageCaption, depth: number) {
  return appendRichText(output, caption.text, depth + 1);
}

// Returns whether the text has added anything
function appendRichText(output: Output, text: ApiRichText, depth: number): boolean {
  if (checkIsFull(output, depth)) return false;
  output.nodeCount++;

  const startLength = output.text.length;

  switch (text.type) {
    case 'empty':
    case 'image':
      break;
    case 'plain':
      appendText(output, text.text);
      break;
    case 'concat':
      text.texts.forEach((part) => appendRichText(output, part, depth + 1));
      break;
    case 'math':
      appendIcon(output, 'formula', output.lang('RichTextMathPreview'));
      break;
    case 'customEmoji':
      wrapEntity(output, {
        type: ApiMessageEntityTypes.CustomEmoji, offset: 0, length: 0, documentId: text.documentId,
      }, () => appendText(output, text.alt));
      break;
    case 'italic':
      wrapEntity(output, { type: ApiMessageEntityTypes.Italic, offset: 0, length: 0 }, () => {
        appendRichText(output, text.text, depth + 1);
      });
      break;
    case 'underline':
      wrapEntity(output, { type: ApiMessageEntityTypes.Underline, offset: 0, length: 0 }, () => {
        appendRichText(output, text.text, depth + 1);
      });
      break;
    case 'spoiler':
      wrapEntity(output, { type: ApiMessageEntityTypes.Spoiler, offset: 0, length: 0 }, () => {
        appendRichText(output, text.text, depth + 1);
      });
      break;
    case 'date':
      wrapEntity(output, {
        type: ApiMessageEntityTypes.FormattedDate,
        offset: 0,
        length: 0,
        date: text.date,
        relative: text.relative,
        shortTime: text.shortTime,
        longTime: text.longTime,
        shortDate: text.shortDate,
        longDate: text.longDate,
        dayOfWeek: text.dayOfWeek,
      }, () => appendRichText(output, text.text, depth + 1));
      break;
    default:
      appendRichText(output, getNestedRichText(text), depth + 1);
      break;
  }

  return output.text.length > startLength;
}

// The label after the icon names it, so the icon itself has no alternative text
function appendLabelIcon(output: Output, icon: IconName) {
  appendIcon(output, icon);
  appendText(output, ' ');
}

function appendIcon(output: Output, icon: IconName, alt = '') {
  wrapEntity(output, {
    type: PREVIEW_ICON_ENTITY_TYPE, offset: 0, length: 0, icon, alt,
  }, () => appendText(output, PREVIEW_ICON_PLACEHOLDER));
}

// The entity is added before the nested ones, which keeps the parents first for rendering
function wrapEntity(output: Output, entity: PreviewEntity, callback: NoneToVoidFunction) {
  output.entities.push(entity);
  output.openEntities.push(entity);

  callback();

  const openIndex = output.openEntities.indexOf(entity);
  if (openIndex !== -1) {
    output.openEntities.splice(openIndex, 1);
    return;
  }

  entity.length = output.text.length - entity.offset;
}

function breakLine(output: Output) {
  output.hasPendingBreak = true;
}

function appendText(output: Output, text: string) {
  if (!text) return;

  if (output.hasPendingBreak && output.text) {
    output.text += BLOCK_SEPARATOR;
  }
  output.hasPendingBreak = false;

  output.openEntities.forEach((entity) => {
    entity.offset = output.text.length;
  });
  output.openEntities = [];

  output.text += text;
}
