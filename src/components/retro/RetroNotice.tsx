import type { TeactNode } from '../../lib/teact/teact';

import type { RetroIconName } from './retroIcons';

import buildClassName from '../../util/buildClassName';

import RetroIcon from './RetroIcon';

import styles from './RetroNotice.module.scss';

type OwnProps = {
  variant?: 'info' | 'success' | 'warning' | 'error' | 'neutral';
  icon: RetroIconName;
  title: TeactNode;
  children?: TeactNode;
  className?: string;
};

const RetroNotice = ({
  variant = 'info', icon, title, children, className,
}: OwnProps) => {
  return (
    <div className={buildClassName(styles.root, styles[variant], className)}>
      <RetroIcon name={icon} size={16} className={styles.icon} />
      <div className={styles.text}>
        <div className={styles.title}>{title}</div>
        {children && <div className={styles.description}>{children}</div>}
      </div>
    </div>
  );
};

export default RetroNotice;
