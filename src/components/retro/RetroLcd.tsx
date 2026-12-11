import type { RetroIconName } from './retroIcons';

import buildClassName from '../../util/buildClassName';

import RetroIcon from './RetroIcon';

import styles from './RetroLcd.module.scss';

type OwnProps = {
  icon?: RetroIconName;
  label: string;
  value?: string;
  className?: string;
};

const RetroLcd = ({
  icon, label, value, className,
}: OwnProps) => {
  return (
    <div className={buildClassName(styles.root, className)}>
      {icon && <RetroIcon name={icon} size={13} className={styles.icon} />}
      <span className={styles.label}>{label}</span>
      {value && <span className={styles.value}>{value}</span>}
    </div>
  );
};

export default RetroLcd;
