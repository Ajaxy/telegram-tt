import { memo } from '../../../lib/teact/teact';

import buildClassName from '../../../util/buildClassName';
import { getTonPluralValue } from '../../../util/formatCurrency';

import useLang from '../../../hooks/useLang';

import AnimatedCounter from '../../common/AnimatedCounter';
import ExpandableTonAmount from './ExpandableTonAmount';

import styles from './WalletAmountHeadline.module.scss';

type OwnProps = {
  nanos: bigint;
  sign?: string;
  fiatAmount?: string;
  isPositive?: boolean;
  isAnimated?: boolean;
  className?: string;
};

// The amount in large type under the diamond of a screen, with its value in fiat
const WalletAmountHeadline = ({
  nanos, sign, fiatAmount, isPositive, isAnimated, className,
}: OwnProps) => {
  const lang = useLang();

  return (
    <>
      <div className={buildClassName(styles.amount, isPositive && styles.positive, className)}>
        {lang('GramAmountText', {
          amount: (
            <span className={styles.value}>
              {sign}
              <ExpandableTonAmount nanos={nanos} fractionClassName={styles.fraction} isAnimated={isAnimated} />
            </span>
          ),
        }, { withNodes: true, pluralValue: getTonPluralValue(nanos, true) })}
      </div>
      {fiatAmount && <AnimatedCounter text={fiatAmount} isDisabled={!isAnimated} className={styles.fiat} />}
    </>
  );
};

export default memo(WalletAmountHeadline);
