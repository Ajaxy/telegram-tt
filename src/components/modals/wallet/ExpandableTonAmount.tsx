import { memo, useState } from '../../../lib/teact/teact';

import buildClassName from '../../../util/buildClassName';
import { formatTonFromNanos, formatTonShortFromNanos, getTonPluralValue } from '../../../util/formatCurrency';
import { formatTonParts } from '../../../util/localization/format';

import useClickable from '../../../hooks/useClickable';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import AnimatedCounter from '../../common/AnimatedCounter';

import styles from './ExpandableTonAmount.module.scss';

type OwnProps = {
  // Nanotons
  nanos: bigint;
  className?: string;
  fractionClassName?: string;
  withTicker?: boolean;
  isAnimated?: boolean;
};

const ExpandableTonAmount = ({
  nanos, className, fractionClassName, withTicker, isAnimated,
}: OwnProps) => {
  const lang = useLang();
  const [isExpanded, setIsExpanded] = useState(false);

  const collapsed = formatTonShortFromNanos(nanos);
  const expanded = formatTonFromNanos(nanos);
  const canExpand = collapsed !== expanded;

  const toggleExpanded = useLastCallback((e: React.MouseEvent) => {
    // The amount often sits inside a clickable row
    e.stopPropagation();
    setIsExpanded(!isExpanded);
  });

  const clickableProps = useClickable<HTMLSpanElement>(canExpand ? toggleExpanded : undefined);

  const parts = formatTonParts(lang, nanos, !isExpanded);
  const [whole, fraction] = fractionClassName ? parts : [parts.join('')];

  // Expanding is not a change of the amount, so it starts fresh counters rather than rolling every digit
  const counterKey = isExpanded ? 'expanded' : 'collapsed';

  const amount = (
    <span
      className={buildClassName(canExpand && styles.expandable, className)}
      data-nested-control={canExpand || undefined}
      {...clickableProps}
    >
      {isAnimated ? <AnimatedCounter key={`whole-${counterKey}`} text={whole} /> : whole}
      {fraction && (isAnimated
        ? <AnimatedCounter key={`fraction-${counterKey}`} text={fraction} className={fractionClassName} />
        : <span className={fractionClassName}>{fraction}</span>)}
    </span>
  );

  if (!withTicker) {
    return amount;
  }

  return lang('GramAmountText', { amount }, { withNodes: true, pluralValue: getTonPluralValue(nanos, !isExpanded) });
};

export default memo(ExpandableTonAmount);
