import buildClassName from '../../util/buildClassName';

import RetroIcon from './RetroIcon';

import styles from './RetroTransferProgress.module.scss';

type OwnProps = {
  progress?: number;
  // Shows a cancel cross and takes clicks; otherwise the key shows a download arrow and lets clicks through
  isCancelable?: boolean;
  size?: 'default' | 'large';
  className?: string;
  onClick?: (e: React.MouseEvent<HTMLElement>) => void;
};

const CHUNKS_COUNT = 6;

// `.pen` › Telegram Retro — Media Components › Transfer Progress: a sunken key with a chunked progress bar,
// in place of the round spinner of audio and file rows
const RetroTransferProgress = ({
  progress = 0,
  isCancelable,
  size = 'default',
  className,
  onClick,
}: OwnProps) => {
  const filledCount = Math.min(CHUNKS_COUNT, Math.floor(Math.max(0, progress) * CHUNKS_COUNT));

  return (
    <div
      className={buildClassName(styles.root, styles[size], isCancelable && styles.cancelable, className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
      onClick={isCancelable ? onClick : undefined}
    >
      <RetroIcon name={isCancelable ? 'x' : 'arrow-down'} size={14} className={styles.icon} />
      <div className={styles.chunks}>
        {Array.from({ length: CHUNKS_COUNT }, (_, i) => (
          <i
            key={i}
            className={buildClassName(
              styles.chunk,
              i < filledCount && styles.filled,
              i === filledCount && styles.current,
            )}
          />
        ))}
      </div>
    </div>
  );
};

export default RetroTransferProgress;
