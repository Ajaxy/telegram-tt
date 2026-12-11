import { memo, useEffect, useState } from '../../lib/teact/teact';

import type { Editor } from '@tiptap/core';

import styles from './RetroComposer.module.scss';

type OwnProps = {
  editor?: Editor;
};

const MESSAGE_MAX_LENGTH = 4096;

const RetroComposerHint = ({ editor }: OwnProps) => {
  const [length, setLength] = useState(0);

  useEffect(() => {
    if (!editor) return undefined;

    const update = () => setLength(editor.getText().length);
    update();
    editor.on('update', update);

    return () => {
      editor.off('update', update);
    };
  }, [editor]);

  return (
    <div className={styles.hintRow}>
      <span>Enter to send · Shift + Enter for new line</span>
      <span className={length > MESSAGE_MAX_LENGTH ? styles.counterOver : styles.counter}>
        {length} / {MESSAGE_MAX_LENGTH}
      </span>
    </div>
  );
};

export default memo(RetroComposerHint);
