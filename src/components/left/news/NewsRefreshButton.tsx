import { memo, useEffect, useState } from '../../../lib/teact/teact';

import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Button from '../../ui/Button';

import styles from './NewsFeed.module.scss';

type OwnProps = {
  isRefreshing?: boolean;
  onClick: NoneToVoidFunction;
};

const NewsRefreshButton = ({ isRefreshing, onClick }: OwnProps) => {
  const lang = useLang();
  const [isSpinning, setIsSpinning] = useState(Boolean(isRefreshing));

  useEffect(() => {
    if (isRefreshing) {
      setIsSpinning(true);
    }
  }, [isRefreshing]);

  const handleAnimationIteration = useLastCallback(() => {
    if (!isRefreshing) {
      setIsSpinning(false);
    }
  });

  return (
    <div className={styles.refreshButton} onAnimationIteration={handleAnimationIteration}>
      <Button
        round
        size="smaller"
        color="translucent"
        iconName="reload-arrows"
        iconClassName={isSpinning ? styles.refreshIconSpinning : undefined}
        disabled={isRefreshing}
        noClickTransitionReset
        ariaLabel={lang('NewsRefresh')}
        onClick={onClick}
      />
    </div>
  );
};

export default memo(NewsRefreshButton);
