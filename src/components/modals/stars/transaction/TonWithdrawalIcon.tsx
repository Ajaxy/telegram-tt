import { memo } from '../../../../lib/teact/teact';

import buildClassName from '../../../../util/buildClassName';

import Icon from '../../../common/icons/Icon';

import styles from './TonWithdrawalIcon.module.scss';

type OwnProps = {
  className?: string;
};

const TonWithdrawalIcon = ({ className }: OwnProps) => {
  return (
    <div className={buildClassName(styles.root, className)}>
      <Icon name="arrow-up-circle-filled" className={styles.icon} />
    </div>
  );
};

export default memo(TonWithdrawalIcon);
