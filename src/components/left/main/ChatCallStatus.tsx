import { memo, useRef } from '../../../lib/teact/teact';

import buildClassName from '../../../util/buildClassName';

import useOffscreenClass from '../../../hooks/useOffscreenClass';

import styles from './ChatCallStatus.module.scss';

type OwnProps = {
  isSelected?: boolean;
  isActive?: boolean;
  isMobile?: boolean;
};

const ChatCallStatus = ({
  isSelected,
  isActive,
  isMobile,
}: OwnProps) => {
  const ref = useRef<HTMLDivElement>();

  // Running bars keep the main thread rendering every frame, even in rows scrolled out of view
  useOffscreenClass(ref, styles.paused, !isActive);

  return (
    <div
      ref={ref}
      className={buildClassName(
        styles.root,
        isActive && styles.active,
        isSelected && !isMobile && styles.selected,
      )}
    >
      <div className={styles.indicator}>
        <div className={styles.indicatorInner} />
        <div className={styles.indicatorInner} />
        <div className={styles.indicatorInner} />
      </div>
    </div>
  );
};

export default memo(ChatCallStatus);
