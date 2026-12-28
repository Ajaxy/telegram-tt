import { memo } from '../../../lib/teact/teact';

import type { ApiPremiumGiftCodeOption, ApiPremiumSubscriptionOption } from '../../../api/types';

import { formatCurrencyAsString } from '../../../util/formatCurrency';

import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Control, { ControlAfter, ControlDescription, ControlLabel } from '@gili/layout/Control';
import Interactive from '@gili/layout/Interactive';
import Radio from '@gili/primitives/Radio';

import styles from './PremiumSubscriptionOption.module.scss';

type OwnProps = {
  option: ApiPremiumSubscriptionOption | ApiPremiumGiftCodeOption;
  isGiveaway?: boolean;
  checked?: boolean;
  fullMonthlyAmount?: number;
  onChange: (month: number) => void;
};

const PremiumSubscriptionOption = ({
  option, checked, fullMonthlyAmount, isGiveaway, onChange,
}: OwnProps) => {
  const lang = useLang();

  const { months, amount, currency } = option;
  const users = 'users' in option ? option.users : undefined;
  const perMonth = Math.floor(amount / months);
  const discount = fullMonthlyAmount && fullMonthlyAmount > perMonth
    ? Math.ceil(100 - perMonth / (fullMonthlyAmount / 100))
    : undefined;
  const formattedAmount = formatCurrencyAsString(amount, currency, lang.code);

  const handleChange = useLastCallback(() => {
    onChange(months);
  });

  return (
    <Interactive asLabel clickable>
      <Control className={isGiveaway ? styles.giveaway : undefined}>
        <Radio name="subscription_option" value={months.toString()} checked={checked} onChange={handleChange} />
        <ControlLabel>
          <span className={styles.months}>{lang('Months', { count: months }, { pluralValue: months })}</span>
          {Boolean(discount) && (
            <span className={styles.discount}>{lang('GiftDiscount', { percent: discount })}</span>
          )}
        </ControlLabel>
        <ControlDescription>
          {isGiveaway || (users && users > 1)
            ? `${formattedAmount} x ${users!}`
            : lang('PricePerMonth', { amount: formatCurrencyAsString(perMonth, currency, lang.code) })}
        </ControlDescription>
        <ControlAfter className={styles.amount}>{formattedAmount}</ControlAfter>
      </Control>
    </Interactive>
  );
};

export default memo(PremiumSubscriptionOption);
