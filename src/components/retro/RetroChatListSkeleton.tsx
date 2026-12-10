import { memo } from '../../lib/teact/teact';

import useLang from '../../hooks/useLang';

import styles from './RetroChatListSkeleton.module.scss';

// Name and preview widths of the placeholder rows, varied so the list reads as chats rather than a pattern
const ROWS = [
  [46, 78], [62, 54], [38, 70], [55, 86], [42, 60], [68, 74],
  [50, 48], [36, 82], [58, 66], [44, 58], [64, 76], [40, 52],
];
const CHUNK_COUNT = 6;

// Chat list loading state: a status strip with the transfer chunks and placeholder rows lit one after another, in
// place of the round spinner. On the collapsed sidebar only the avatars remain.
const RetroChatListSkeleton = () => {
  const lang = useLang();

  return (
    <div className={styles.root} role="status" aria-label={lang('Loading')}>
      <div className={styles.status}>
        <span className={styles.chunks}>
          {Array.from({ length: CHUNK_COUNT }, (_, i) => (
            <span key={i} className={styles.chunk} style={`--chunk-index: ${i}`} />
          ))}
        </span>
        <span className={styles.label}>{lang('Loading')}</span>
      </div>
      {ROWS.map(([nameWidth, previewWidth], i) => (
        <div key={i} className={styles.row} style={`--row-index: ${i}`}>
          <span className={styles.avatar} />
          <span className={styles.lines}>
            <span className={styles.name} style={`width: ${nameWidth}%`} />
            <span className={styles.preview} style={`width: ${previewWidth}%`} />
          </span>
        </div>
      ))}
    </div>
  );
};

export default memo(RetroChatListSkeleton);
