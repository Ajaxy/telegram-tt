import type { Editor } from '@tiptap/core';
import { memo } from '../../lib/teact/teact';

import type { RetroIconName } from './retroIcons';

import useLastCallback from '../../hooks/useLastCallback';

import { openRichEditorFormatterControl } from '../common/tooltips/extensions/RichEditorTooltips';
import RetroButton from './RetroButton';

import styles from './RetroComposer.module.scss';

type OwnProps = {
  editor?: Editor;
  aiEditorLabel?: string;
  canOpenAiEditor?: boolean;
  onOpenAiEditor?: NoneToVoidFunction;
};

type Format = {
  icon: RetroIconName;
  title: string;
  run: (editor: Editor) => unknown;
};

const FORMATS: Format[] = [
  { icon: 'bold', title: 'Bold (Ctrl+B)', run: (editor) => editor.chain().focus().toggleBold().run() },
  { icon: 'italic', title: 'Italic (Ctrl+I)', run: (editor) => editor.chain().focus().toggleItalic().run() },
  { icon: 'underline', title: 'Underline (Ctrl+U)', run: (editor) => editor.chain().focus().toggleUnderline().run() },
  { icon: 'strikethrough', title: 'Strikethrough', run: (editor) => editor.chain().focus().toggleStrike().run() },
  {
    icon: 'code',
    title: 'Monospace (Ctrl+Shift+M)',
    run: (editor) => (editor.state.selection.empty
      ? editor.chain().focus().toggleCode().run()
      : editor.chain().focus().toggleSelectionCode().run()),
  },
  { icon: 'link', title: 'Link (Ctrl+K)', run: (editor) => openRichEditorFormatterControl(editor, 'link') },
  { icon: 'eye-off', title: 'Spoiler', run: (editor) => editor.chain().focus().toggleMark('spoiler').run() },
];

const RetroFormatBar = ({
  editor, aiEditorLabel, canOpenAiEditor, onOpenAiEditor,
}: OwnProps) => {
  const handleMouseDown = useLastCallback((e: React.MouseEvent) => {
    // Keeps the editor selection while a format button is pressed
    e.preventDefault();
  });

  return (
    <div className={styles.formatBar} onMouseDown={handleMouseDown}>
      {FORMATS.map(({ icon, title, run }) => (
        <RetroButton
          key={icon}
          variant="ghost"
          size="iconSmall"
          icon={icon}
          title={title}
          disabled={!editor}
          onClick={() => editor && run(editor)}
        />
      ))}
      {onOpenAiEditor && (
        // Takes the place of the stock AI key, which the Retro composer hides as it overlaps the bar
        <RetroButton
          className={styles.aiButton}
          variant="ghost"
          size="small"
          icon="sparkles"
          title={aiEditorLabel}
          disabled={!canOpenAiEditor}
          onClick={onOpenAiEditor}
        >
          AI
        </RetroButton>
      )}
    </div>
  );
};

export default memo(RetroFormatBar);
