import { describe, expect, it } from 'vitest';

import { Marked } from 'marked';
import { Editor } from '@tiptap/core';

import { __buildRichEditorSchemaExtensions } from './richEditor';
import { RichEditorMarkdown, RichEditorReverseMarkdown } from './richEditorMarkdown';

const ISSUE_302_URL = 'https://domclick.ru/card/sale__house__1773803734';

function createEditor() {
  return new Editor({
    extensions: [
      ...__buildRichEditorSchemaExtensions(),
      RichEditorMarkdown.configure({ marked: new Marked() as any }),
      RichEditorReverseMarkdown,
    ],
  });
}

function collectText(json: any): string {
  if (!json) return '';
  if (json.text) return json.text;
  return (json.content || []).map(collectText).join('');
}

function collectMarkTypes(json: any): string[] {
  const types: string[] = [];
  const walk = (node: any) => {
    node?.marks?.forEach(({ type }: { type: string }) => types.push(type));
    node?.content?.forEach(walk);
  };
  walk(json);
  return types;
}

describe('issue #302: simulating character-by-character typing', () => {
  it('typing the URL never applies italic/bold and keeps underscores', () => {
    const editor = createEditor();

    for (const char of ISSUE_302_URL) {
      editor.view.dispatch(editor.state.tr.insertText(char));
    }

    expect(editor.getText()).toBe(ISSUE_302_URL);
    expect(collectMarkTypes(editor.getJSON())).not.toContain('italic');
    expect(collectMarkTypes(editor.getJSON())).not.toContain('bold');
  });

  it('typing the URL inside a sentence keeps it intact', () => {
    const editor = createEditor();
    const sentence = `Check this: ${ISSUE_302_URL}`;

    for (const char of sentence) {
      editor.view.dispatch(editor.state.tr.insertText(char));
    }

    expect(editor.getText()).toBe(sentence);
    expect(collectMarkTypes(editor.getJSON())).not.toContain('italic');
    expect(collectMarkTypes(editor.getJSON())).not.toContain('bold');
  });
});

describe('issue #302: URL underscore variants', () => {
  const variants = [
    'https://domclick.ru/card/sale_house_1773803734',
    'https://en.wikipedia.org/wiki/Don%27t_repeat_yourself',
    'https://example.com/__leading__underscores',
    'https://example.com/path__with__many__underscores.html',
  ];

  variants.forEach((url) => {
    it(`paste path keeps "${url}" intact`, () => {
      const editor = createEditor();
      const json = editor.markdown.parse(url);

      expect(collectText(json)).toBe(url);
      expect(collectMarkTypes(json)).not.toContain('italic');
      expect(collectMarkTypes(json)).not.toContain('bold');
    });
  });
});
