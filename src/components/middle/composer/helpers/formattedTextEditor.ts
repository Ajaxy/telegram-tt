import { type AnyExtension, Editor, type JSONContent as TiptapJsonContent } from '@tiptap/core';
import PlaceholderExtension from '@tiptap/extension-placeholder';
import { type Node as ProseMirrorNode, Slice } from '@tiptap/pm/model';
import {
  type EditorState, Plugin, PluginKey, type Transaction,
} from '@tiptap/pm/state';
import StarterKitExtension from '@tiptap/starter-kit';
import { Marked, type marked, type TokenizerObject } from 'marked';

import type { RichEditorTooltipsConfig } from '../../../common/tooltips/types';
import { ApiMessageEntityTypes } from '../../../../api/types';

import { getUtf8Length } from '../../../../util/text/textFormat';
import { CustomEmojiNode, EmojiNode, SpoilerMark } from '../../../../util/tiptap';
import { buildSingleLinePlugin } from '../../../../util/tiptap/singleLine';
import tiptapStyles from '../../../../util/tiptap/styling.module.scss';
import { buildRichEditorFormatting } from '../../../ui/textInput/richEditorFormatting';
import { buildRichMessageFromTiptapJson, getRichInputAsFormatted } from '../../../ui/textInput/richText';
import {
  RichEditorInlineCode, RichEditorStrike, RichEditorTextLink, RichEditorUnderline,
} from './richEditor';
import { RichEditorBotApiHtml } from './richEditorBotApiHtml';
import { RichEditorKeyboardShortcuts } from './richEditorKeyboardShortcuts';
import { RichEditorMarkdown, RichEditorReverseMarkdown } from './richEditorMarkdown';
import { RichEditorTextReplacements } from './richEditorTextReplacements';

import { buildRichEditorTooltips } from '../../../common/tooltips/extensions/RichEditorTooltips';

type CreateFormattedTextEditorParams = {
  element: HTMLDivElement;
  content: TiptapJsonContent;
  allowedFormats: readonly ApiMessageEntityTypes[];
  isMultiline?: boolean;
  placeholderClassName: string;
  tooltips: RichEditorTooltipsConfig;
  getPlaceholder: () => string;
  getMaxLength: () => number | undefined;
  isCodePointLength?: boolean;
  onUpdate: (editor: Editor) => void;
  onSubmit: NoneToVoidFunction;
};

const EXTENSION_BY_FORMAT: Partial<Record<ApiMessageEntityTypes, AnyExtension>> = {
  [ApiMessageEntityTypes.Underline]: RichEditorUnderline,
  [ApiMessageEntityTypes.Strike]: RichEditorStrike,
  [ApiMessageEntityTypes.Code]: RichEditorInlineCode,
  [ApiMessageEntityTypes.TextUrl]: RichEditorTextLink,
  [ApiMessageEntityTypes.Spoiler]: SpoilerMark,
  [ApiMessageEntityTypes.CustomEmoji]: CustomEmojiNode,
};

// Fields hold inline formatting only, so block markdown stays text
const BLOCK_TOKENIZERS = [
  'code', 'fences', 'heading', 'hr', 'blockquote', 'list', 'html', 'def', 'table', 'lheading',
] as const;
// One tokenizer reads both `**bold**` and `_italic_`, so it needs both formats
const TOKENIZERS_BY_FORMATS = [
  [[ApiMessageEntityTypes.Bold, ApiMessageEntityTypes.Italic], ['emStrong']],
  [[ApiMessageEntityTypes.Code], ['codespan']],
  [[ApiMessageEntityTypes.Strike], ['del']],
  [[ApiMessageEntityTypes.TextUrl], ['link', 'reflink', 'autolink', 'url']],
] as const;

const MAX_LENGTH_PLUGIN_KEY = new PluginKey('formattedTextMaxLength');

const getFalse = () => false;

export function __createFormattedTextEditor({
  element,
  content,
  allowedFormats,
  isMultiline,
  placeholderClassName,
  tooltips,
  getPlaceholder,
  getMaxLength,
  isCodePointLength,
  onUpdate,
  onSubmit,
}: CreateFormattedTextEditorParams) {
  const editor = new Editor({
    element: { mount: element } as unknown as HTMLElement,
    content,
    extensions: [
      StarterKitExtension.configure({
        blockquote: false,
        bold: allowedFormats.includes(ApiMessageEntityTypes.Bold) ? {} : false,
        bulletList: false,
        code: false,
        codeBlock: false,
        heading: false,
        horizontalRule: false,
        italic: allowedFormats.includes(ApiMessageEntityTypes.Italic) ? {} : false,
        link: false,
        listItem: false,
        listKeymap: false,
        orderedList: false,
        paragraph: {
          HTMLAttributes: {
            class: tiptapStyles.paragraph,
          },
        },
        strike: false,
        underline: false,
      }),
      ...allowedFormats.map((format) => EXTENSION_BY_FORMAT[format]).filter(Boolean),
      EmojiNode,
      // Typed and pasted markdown work as in the composer, for the allowed formats only. See `richEditor.ts`
      RichEditorMarkdown.configure({ marked: buildMarkdownParser(allowedFormats) as unknown as typeof marked }),
      RichEditorReverseMarkdown,
      PlaceholderExtension.configure({
        placeholder: getPlaceholder,
        emptyEditorClass: placeholderClassName,
      }),
      buildRichEditorFormatting(getFalse),
      RichEditorBotApiHtml,
      RichEditorKeyboardShortcuts,
      RichEditorTextReplacements,
      buildRichEditorTooltips(tooltips),
    ],
    editorProps: {
      handleKeyDown: (view, event) => {
        if (isMultiline || event.key !== 'Enter') return false;
        // An Enter that commits IME text belongs to the IME. ProseMirror does not always track the composition
        if (event.isComposing || event.keyCode === 229 || view.composing) return false;

        event.preventDefault();
        onSubmit();
        return true;
      },
    },
    onUpdate: ({ editor: updatedEditor }) => onUpdate(updatedEditor),
  });

  if (!isMultiline) editor.registerPlugin(buildSingleLinePlugin());
  // Goes first, so a paste over the limit is cut before the markdown paste handles it
  editor.registerPlugin(
    buildMaxLengthPlugin(
      getMaxLength, isCodePointLength ? getUtf8Length : getUtf16Length, (event, isPlainText) => (
        getMarkdownPasteSlice(editor, event, isPlainText)
      ),
    ),
    (plugin, plugins) => [plugin, ...plugins],
  );
  if (allowedFormats.includes(ApiMessageEntityTypes.Code)) editor.registerPlugin(buildCustomEmojiCodePlugin());

  return editor;
}

// A tokenizer that returns nothing is skipped, so markdown for a format the field does not allow stays text.
// Formats with their own tokenizers, such as spoilers and custom emoji, come only with their extensions
function buildMarkdownParser(allowedFormats: readonly ApiMessageEntityTypes[]) {
  const disabledTokenizers: string[] = [...BLOCK_TOKENIZERS];
  TOKENIZERS_BY_FORMATS.forEach(([formats, tokenizers]) => {
    if (!formats.every((format) => allowedFormats.includes(format))) disabledTokenizers.push(...tokenizers);
  });

  const tokenizer = Object.fromEntries(disabledTokenizers.map((name) => [name, () => undefined])) as TokenizerObject;
  return new Marked({ tokenizer });
}

// The paste as the markdown paste in `richEditorMarkdown.ts` would insert it, skipped in the same cases
function getMarkdownPasteSlice(editor: Editor, event: ClipboardEvent, isPlainText: boolean) {
  const text = event.clipboardData?.getData('text/plain');
  const { $from } = editor.state.selection;
  if (
    !text || isPlainText || event.clipboardData?.getData('text/html') || !editor.markdown
    || $from.parent.type.spec.code || $from.marks().some(({ type }) => type.spec.code)
  ) {
    return undefined;
  }

  try {
    const doc = editor.schema.nodeFromJSON(editor.markdown.parse(text));
    return new Slice(doc.content, 1, 1);
  } catch (err) {
    return undefined;
  }
}

function buildMaxLengthPlugin(
  getMaxLength: () => number | undefined,
  measureText: (text: string) => number,
  getMarkdownSlice: (event: ClipboardEvent, isPlainText: boolean) => Slice | undefined,
) {
  let isPlainTextPaste = false;
  const getLength = (doc: ProseMirrorNode) => measureText(getFormattedText(doc)) + getPendingLineCost(doc);
  // Plugins such as the single-line one normalize the document after a change, so the limit is checked on the result.
  // The meta keeps this plugin from checking the trial run again
  const getResultLength = (state: EditorState, transaction: Transaction) => (
    getLength(state.applyTransaction(transaction.setMeta(MAX_LENGTH_PLUGIN_KEY, true)).state.doc)
  );

  return new Plugin({
    key: MAX_LENGTH_PLUGIN_KEY,
    props: {
      // Set for Ctrl+Shift+V, which keeps markdown as text
      transformPastedText: (text, isPlainText) => {
        isPlainTextPaste = isPlainText;
        return text;
      },
      // As in native inputs, a paste over the limit keeps the part that fits. Markdown is measured and cut as converted
      handlePaste: (view, event, slice) => {
        const isPlainText = isPlainTextPaste;
        isPlainTextPaste = false;
        const maxLength = getMaxLength();
        if (maxLength === undefined) return false;

        const { state } = view;
        const pasteSlice = getMarkdownSlice(event, isPlainText) || slice;
        const buildPaste = () => state.tr.replaceSelection(pasteSlice);
        const pasted = buildPaste();
        const pastedLength = getResultLength(state, pasted);
        // A paste that fits is left to the other handlers, such as the markdown paste. As in typing, a value already
        // over the limit takes a paste that does not make it longer
        if (pastedLength <= maxLength || pastedLength <= getLength(state.doc)) return false;

        const start = pasted.mapping.map(state.selection.from, -1);
        const pastedEnd = pasted.selection.from;
        const fittingEnd = findLongestFittingEnd(pasted.doc, start, pastedEnd, (end) => (
          getResultLength(state, buildPaste().delete(end, pastedEnd)) <= maxLength
        ));
        if (fittingEnd > start) {
          view.dispatch(buildPaste().delete(fittingEnd, pastedEnd)
            .setMeta('paste', true)
            .setMeta('uiEvent', 'paste')
            .scrollIntoView());
        }
        return true;
      },
    },
    filterTransaction: (transaction, state) => {
      const maxLength = getMaxLength();
      // Values set from outside are the parent's to limit, so they load as they do on creation
      if (maxLength === undefined || !transaction.docChanged || transaction.getMeta(MAX_LENGTH_PLUGIN_KEY)
        || transaction.getMeta('preventUpdate')) {
        return true;
      }

      const length = getResultLength(state, transaction);
      return length <= maxLength || length <= getLength(state.doc);
    },
  });
}

// Telegram rejects code over a custom emoji, so an emoji typed into code drops the mark instead of the whole value
function buildCustomEmojiCodePlugin() {
  return new Plugin({
    appendTransaction: (transactions, _oldState, state) => {
      const codeMark = state.schema.marks.code;
      if (!codeMark || !transactions.some(({ docChanged }) => docChanged)) return undefined;

      const { tr } = state;
      state.doc.descendants((node, pos) => {
        if (node.type.name === 'customEmoji' && codeMark.isInSet(node.marks)) {
          tr.removeMark(pos, pos + node.nodeSize, codeMark);
        }
      });

      return tr.docChanged ? tr : undefined;
    },
  });
}

// The pasted range `start..end` is cut at the furthest point where the result still fits
function findLongestFittingEnd(doc: ProseMirrorNode, start: number, end: number, getFits: (end: number) => boolean) {
  let fitting = start;
  let overflowing = end;
  while (overflowing - fitting > 1) {
    const middle = Math.floor((fitting + overflowing) / 2);
    if (getFits(middle)) {
      fitting = middle;
    } else {
      overflowing = middle;
    }
  }

  // A cut between the halves of a surrogate pair would leave a broken character
  const lastCharCode = doc.textBetween(fitting - 1, fitting).charCodeAt(0);
  return lastCharCode >= 0xD800 && lastCharCode <= 0xDBFF ? fitting - 1 : fitting;
}

// The text of the value the field reports, which its counter measures
function getFormattedText(doc: ProseMirrorNode) {
  const richMessage = buildRichMessageFromTiptapJson(doc.toJSON());
  return getRichInputAsFormatted(richMessage, { isApproximate: true })?.text || '';
}

// The value drops blank lines at the end until text follows them, and then they need a character each and one more
// for that text. Counting them now keeps a line that could never be filled from being added
function getPendingLineCost(doc: ProseMirrorNode) {
  let count = 0;
  for (let i = doc.childCount - 1; i >= 0 && doc.child(i).isTextblock && !doc.child(i).content.size; i--) count++;

  return count && count < doc.childCount ? count + 1 : 0;
}

function getUtf16Length(text: string) {
  return text.length;
}
