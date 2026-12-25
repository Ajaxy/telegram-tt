import { memo } from '../../../lib/teact/teact';

import useLang from '../../../hooks/useLang';
import useShowTransition from '../../../hooks/useShowTransition';

import Badge from '../../ui/Badge';
import Button from '../../ui/Button';

import styles from './NewsFeed.module.scss';

type OwnProps = {
  isShown: boolean;
  count: number;
  isLoading?: boolean;
  onClick: NoneToVoidFunction;
};

const NewsSaveInterestsButton = ({
  isShown, count, isLoading, onClick,
}: OwnProps) => {
  const lang = useLang();
  const { ref, shouldRender } = useShowTransition({ isOpen: isShown, withShouldRender: true, className: false });

  if (!shouldRender) return undefined;

  const label = lang('NewsSaveInterests');

  return (
    <div ref={ref} className={styles.saveButtonWrapper}>
      <Button
        pill
        size="smaller"
        className={styles.saveButton}
        disabled={isLoading}
        isLoading={isLoading}
        ariaLabel={`${label}, ${count}`}
        noForcedUpperCase
        noFastClick
        onClick={onClick}
      >
        {label}
        <Badge text={String(count)} isAlternateColor className={styles.saveCounter} />
      </Button>
    </div>
  );
};

export default memo(NewsSaveInterestsButton);
