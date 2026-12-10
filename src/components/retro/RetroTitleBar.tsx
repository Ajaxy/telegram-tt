import { memo } from '../../lib/teact/teact';

import RetroIcon from './RetroIcon';

import styles from './RetroWindow.module.scss';

type OwnProps = {
  title: string;
};

const RetroTitleBar = ({ title }: OwnProps) => {
  return (
    <header className={styles.titleBar}>
      <div className={styles.titleGroup}>
        <span className={styles.appIcon}>
          <RetroIcon name="send" size={12} />
        </span>
        <h1 className={styles.windowTitle}>{title}</h1>
      </div>
    </header>
  );
};

export default memo(RetroTitleBar);
