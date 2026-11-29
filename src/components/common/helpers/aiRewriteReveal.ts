import { addExtraClass, removeExtraClass } from '../../../lib/teact/teact-dom';

import { pick } from '../../../util/iteratees';
import { pause } from '../../../util/schedulers';

const DISSOLVE_DURATION = 280;
const WORDS_DURATION = 700;
const WORD_FOCUS_DURATION = 140;
const WORD_HANDOVER_DURATION = 100;
const WORD_COOL_DURATION = 100;
const WORD_DURATION = WORD_FOCUS_DURATION + WORD_HANDOVER_DURATION;
const MAX_WORDS = 48;

const LAYER_CLASS = 'ai-rewrite-layer';
const PIECE_CLASS = 'ai-rewrite-piece';
const GLOW_CLASS = 'ai-rewrite-glow';
const HIDDEN_TEXT_CLASS = 'ai-rewrite-hidden-text';

const TEXT_STYLE_KEYS: (keyof CSSStyleDeclaration)[] = [
  'color', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontStretch', 'fontVariant', 'fontFeatureSettings',
  'fontVariationSettings', 'letterSpacing', 'wordSpacing', 'textTransform', 'direction',
];

type TextStyle = Partial<CSSStyleDeclaration>;

type TextPiece = {
  text: string;
  left: number;
  top: number;
  width: number;
  height: number;
  style: TextStyle;
  node: Text;
  start: number;
  end: number;
};

export type AiRewriteReveal = {
  hold: NoneToVoidFunction;
  measure: NoneToVoidFunction;
  play: () => Promise<void>;
  destroy: NoneToVoidFunction;
};

export function createAiRewriteReveal(input: HTMLElement): AiRewriteReveal | undefined {
  const content = input.parentElement!;
  const scroller = content.parentElement!;
  const holder = scroller.offsetParent;
  if (!holder) return undefined;

  const oldPieces = measureText(input, holder, scroller);
  let words: TextPiece[] = [];
  let oldLayer: HTMLElement | undefined;
  let wordsLayer: HTMLElement | undefined;

  const hold = () => {
    oldLayer = createLayer(input);
    oldLayer.append(...oldPieces.map((piece) => drawPiece(input, piece, piece.text, true)));
    holder.append(oldLayer);
    addExtraClass(input, HIDDEN_TEXT_CLASS);
  };

  const measure = () => {
    words = measureText(input, content, undefined, true);
  };

  const play = () => {
    oldLayer!.animate([
      { opacity: 1, transform: 'none', filter: 'blur(0)' },
      { opacity: 0, transform: 'translateY(-6px)', filter: 'blur(6px)' },
    ], { duration: DISSOLVE_DURATION, easing: 'ease-in-out', fill: 'both' });

    wordsLayer = createLayer(input);
    const stagger = WORDS_DURATION / Math.max(1, words.length);
    const focusOffset = WORD_FOCUS_DURATION / WORD_DURATION;
    const coolOffset = (WORD_FOCUS_DURATION - WORD_COOL_DURATION) / WORD_DURATION;

    words.forEach((piece, index) => {
      const word = drawPiece(input, piece, '');
      const glow = drawPiece(input, piece, piece.text);
      const settled = drawPiece(input, piece, piece.text, true);
      glow.classList.add(GLOW_CLASS);
      glow.style.left = glow.style.top = settled.style.left = settled.style.top = '0';
      word.append(glow, settled);
      wordsLayer!.append(word);

      const delay = index * stagger;
      word.animate([
        { opacity: 0 },
        { opacity: 1, offset: WORD_HANDOVER_DURATION / WORD_DURATION },
        { opacity: 1 },
      ], { duration: WORD_DURATION, delay, fill: 'both' });
      word.animate([
        { transform: 'translateY(3px) scale(0.96)', filter: 'blur(7px)' },
        { transform: 'none', filter: 'blur(0)' },
      ], { duration: WORD_FOCUS_DURATION, delay, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)', fill: 'both' });
      glow.animate([
        { opacity: 1 },
        { opacity: 1, offset: coolOffset },
        { opacity: 0, offset: focusOffset },
        { opacity: 0 },
      ], { duration: WORD_DURATION, delay, fill: 'both' });
      settled.animate([
        { opacity: 0 },
        { opacity: 0, offset: coolOffset },
        { opacity: 1, offset: focusOffset },
        { opacity: 1 },
      ], { duration: WORD_DURATION, delay, fill: 'both' });
    });

    content.append(wordsLayer);

    return pause(Math.max(DISSOLVE_DURATION, (words.length - 1) * stagger + WORD_DURATION));
  };

  const destroy = () => {
    oldLayer?.remove();
    wordsLayer?.remove();
    removeExtraClass(input, HIDDEN_TEXT_CLASS);
  };

  return {
    hold, measure, play, destroy,
  };
}

function measureText(input: HTMLElement, origin: Element, view?: Element, isByWord?: boolean) {
  const { ownerDocument } = input;
  const originRect = origin.getBoundingClientRect();
  const viewRect = view?.getBoundingClientRect();
  const range = ownerDocument.createRange();
  const walker = ownerDocument.createTreeWalker(input, NodeFilter.SHOW_TEXT);
  const styleByParent = new Map<Element, TextStyle>();
  const pieces: TextPiece[] = [];

  while (walker.nextNode()) {
    const node = walker.currentNode;
    const parent = node.parentElement;
    if (!isTextNode(node) || !parent) continue;

    let style = styleByParent.get(parent);
    if (!style) {
      style = pick(ownerDocument.defaultView!.getComputedStyle(parent), TEXT_STYLE_KEYS);
      styleByParent.set(parent, style);
    }

    for (const match of node.data.matchAll(/\S+/g)) {
      const wordStart = match.index;
      const wordEnd = wordStart + match[0].length;

      for (const { start, end, rect } of splitByLines(range, node, wordStart, wordEnd)) {
        if (!rect.width || (viewRect && (rect.bottom <= viewRect.top || rect.top >= viewRect.bottom))) continue;

        pieces.push({
          text: node.data.slice(start, end),
          left: rect.left - originRect.left,
          top: rect.top - originRect.top,
          width: rect.width,
          height: rect.height,
          style,
          node,
          start,
          end,
        });
      }
    }
  }

  return isByWord && pieces.length <= MAX_WORDS ? pieces : mergeLineRuns(pieces);
}

function isTextNode(node: Node): node is Text {
  return node.nodeType === Node.TEXT_NODE;
}

function splitByLines(range: Range, node: Text, start: number, end: number) {
  range.setStart(node, start);
  range.setEnd(node, end);
  const rects = range.getClientRects();
  if (rects.length <= 1) {
    return rects.length ? [{ start, end, rect: rects[0] }] : [];
  }

  const parts: { start: number; end: number; rect: DOMRect }[] = [];
  for (let i = start; i < end; i++) {
    range.setStart(node, i);
    range.setEnd(node, i + 1);
    const rect = range.getBoundingClientRect();
    const last = parts.at(-1);
    if (last && Math.abs(last.rect.top - rect.top) < 1) {
      const left = Math.min(last.rect.left, rect.left);
      last.end = i + 1;
      last.rect = new DOMRect(left, last.rect.top, Math.max(last.rect.right, rect.right) - left, last.rect.height);
    } else {
      parts.push({ start: i, end: i + 1, rect });
    }
  }

  return parts;
}

function mergeLineRuns(pieces: TextPiece[]) {
  const runs: TextPiece[] = [];
  for (const piece of pieces) {
    const last = runs.at(-1);
    if (last && last.node === piece.node && Math.abs(last.top - piece.top) < 1) {
      const right = Math.max(last.left + last.width, piece.left + piece.width);
      last.left = Math.min(last.left, piece.left);
      last.width = right - last.left;
      last.end = piece.end;
      last.text = piece.node.data.slice(last.start, last.end);
    } else {
      runs.push({ ...piece });
    }
  }

  return runs;
}

function createLayer(input: HTMLElement) {
  const layer = input.ownerDocument.createElement('div');
  layer.className = LAYER_CLASS;
  layer.setAttribute('aria-hidden', 'true');
  return layer;
}

function drawPiece(input: HTMLElement, piece: TextPiece, text: string, hasOwnColor?: boolean) {
  const element = input.ownerDocument.createElement('span');
  const { color, ...style } = piece.style;
  element.className = PIECE_CLASS;
  element.textContent = text;
  Object.assign(element.style, style, {
    left: `${piece.left}px`,
    top: `${piece.top}px`,
    width: `${piece.width}px`,
    height: `${piece.height}px`,
    lineHeight: `${piece.height}px`,
  });
  if (hasOwnColor) element.style.color = color!;
  return element;
}
