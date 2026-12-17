import type { RowProps } from '../../gili/layout/Row';

import Icon from '../../common/icons/Icon';
import Row from '../../gili/layout/Row';

import styles from './SettingsMain.module.scss';

type OwnProps = RowProps & {
  isMobile?: boolean;
};

const SettingsRow = ({ isMobile = true, after, ...props }: OwnProps) => {
  return (
    <Row
      {...props}
      after={isMobile ? (
        <span className={styles.rowAccessory}>
          {after}
          <Icon name="next" className={styles.rowChevron} />
        </span>
      ) : after}
    />
  );
};

export default SettingsRow;
