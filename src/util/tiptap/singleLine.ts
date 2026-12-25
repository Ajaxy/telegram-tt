import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { type EditorState, Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';

const SINGLE_LINE_PLUGIN_KEY = new PluginKey('singleLine');
const RE_LINE_BREAKS = /\r\n?|\n/g;

export function buildSingleLinePlugin() {
  return new Plugin({
    key: SINGLE_LINE_PLUGIN_KEY,
    appendTransaction: (transactions, _oldState, state) => (
      transactions.some((transaction) => transaction.docChanged) ? removeLineBreaks(state) : undefined
    ),
  });
}

function removeLineBreaks(state: EditorState) {
  const { doc, schema, selection } = state;
  let hasLineBreaks = /[\r\n]/.test(doc.textBetween(0, doc.content.size, '\n'));
  doc.descendants((node) => {
    if (node.type.name === 'hardBreak') hasLineBreaks = true;
    return !hasLineBreaks;
  });
  if (!hasLineBreaks) return undefined;

  const paragraph = schema.nodes.paragraph.create(undefined, buildSingleLineNodes(doc, doc.content.size));
  const transaction = state.tr.replaceWith(0, doc.content.size, paragraph);
  // The caret keeps its place among the rebuilt nodes before it
  const [anchor, head] = [selection.anchor, selection.head].map((position) => (
    buildSingleLineNodes(doc, position).reduce((offset, node) => offset + node.nodeSize, 1)
  ));

  return transaction.setSelection(TextSelection.create(transaction.doc, anchor, head));
}

// Line and paragraph breaks before `to` become spaces, so the words around them stay apart
function buildSingleLineNodes(doc: ProseMirrorNode, to: number) {
  const { schema } = doc.type;
  const nodes: ProseMirrorNode[] = [];

  doc.nodesBetween(0, to, (node, start) => {
    if (node.isTextblock && nodes.length) nodes.push(schema.text(' '));
    if (!node.isInline) return undefined;

    if (node.type.name === 'hardBreak') {
      nodes.push(schema.text(' '));
    } else if (node.isText) {
      const text = node.text!.slice(0, to - start).replace(RE_LINE_BREAKS, ' ');
      if (text) nodes.push(schema.text(text, node.marks));
    } else {
      nodes.push(node);
    }
    return false;
  });

  return nodes;
}
