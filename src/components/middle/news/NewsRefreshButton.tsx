import { memo, useEffect } from '../../../lib/teact/teact';

import buildClassName from '../../../util/buildClassName';

import useFlag from '../../../hooks/useFlag';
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
  const [isSpinning, markSpinning, unmarkSpinning] = useFlag(Boolean(isRefreshing));

  useEffect(() => {
    if (isRefreshing) markSpinning();
  }, [isRefreshing]);

  // A spin ends on a whole turn, so the icon never jumps back
  const handleAnimationIteration = useLastCallback(() => {
    if (!isRefreshing) unmarkSpinning();
  });

  return (
    <div className={styles.refreshButton} onAnimationIteration={handleAnimationIteration}>
      <Button
        round
        size="tiny"
        color="translucent"
        noFastClick
        iconName="reload"
        iconClassName={buildClassName(isSpinning && styles.refreshIconSpinning)}
        noClickTransitionReset
        ariaLabel={lang('NewsRefresh')}
        onClick={onClick}
      />
    </div>
  );
};

export default memo(NewsRefreshButton);
