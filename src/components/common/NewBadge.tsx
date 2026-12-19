import { memo } from '../../lib/teact/teact';

import buildClassName from '../../util/buildClassName';

import useLang from '../../hooks/useLang';

import styles from './NewBadge.module.scss';

type OwnProps = {
  className?: string;
};

const NewBadge = ({ className }: OwnProps) => {
  const lang = useLang();

  return (
    <span className={buildClassName(styles.root, className)}>
      {lang('New')}
    </span>
  );
};

export default memo(NewBadge);
