import { memo, useMemo, useRef } from '../../../lib/teact/teact';
import { withGlobal } from '../../../global';

import type { ApiWalletStakingInfo, ApiWalletTransaction } from '../../../api/types';

import {
  selectWalletCurrency, selectWalletCurrencyRate, selectWalletStaking, selectWalletTransactions,
} from '../../../global/selectors';
import { formatTonInFiat } from '../../../util/formatCurrency';
import { getIsPendingStakeWithdrawal, getPendingStake } from './helpers/staking';

import useIsServerTimeReached from '../../../hooks/schedulers/useIsServerTimeReached';
import useCurrentOrPrev from '../../../hooks/useCurrentOrPrev';
import useLang from '../../../hooks/useLang';

import Button from '../../ui/Button';
import Spinner from '../../ui/Spinner';
import TextTimer from '../../ui/TextTimer';
import TableInfo, { type TableData } from '../common/TableInfo';
import WalletAmountHeadline from './WalletAmountHeadline';
import WalletThrowableDiamond from './WalletThrowableDiamond';

import styles from './WalletStakingPendingScreen.module.scss';

type OwnProps = {
  isActive: boolean;
  onDone: NoneToVoidFunction;
};

type StateProps = {
  staking?: ApiWalletStakingInfo;
  transactions?: ApiWalletTransaction[];
  currency: string;
  tonUsdRate?: number;
  currencyRate?: number;
};

const WalletStakingPendingScreen = ({
  isActive, staking, transactions, currency, tonUsdRate, currencyRate, onDone,
}: OwnProps & StateProps) => {
  const lang = useLang();

  const rootRef = useRef<HTMLDivElement>();

  // A failed refresh drops the position, and the screen keeps showing the last one
  const shownStaking = useCurrentOrPrev(staking, true);
  const pendingStake = getPendingStake(shownStaking);
  const pending = pendingStake?.pending;
  const isWithdrawal = useMemo(
    () => pendingStake && getIsPendingStakeWithdrawal(transactions, pendingStake.roundClosesAt),
    [pendingStake, transactions],
  );
  // The payout empties the pending amount, and the screen keeps showing it, in the same wording, with the status that
  // it has completed
  const shownPending = useCurrentOrPrev(pending, true);
  const shownIsWithdrawal = useCurrentOrPrev(isWithdrawal, true);
  // The pool pays out some time after the round closes
  const isRoundClosed = useIsServerTimeReached(pendingStake?.roundClosesAt);

  const tableData = useMemo<TableData | undefined>(() => {
    if (!shownStaking) return undefined;

    // A table cell lays out its children with flex, which drops the space before the time. Without evidence of a
    // withdrawal the amount may go into the stake, so nothing promises a payout.
    const status = pending === undefined ? lang('WalletStakingStatusCompleted')
      : isRoundClosed ? lang(shownIsWithdrawal ? 'WalletStakingStatusUnlocking' : 'WalletStakingStatusCompleting') : (
        <span>
          {lang(shownIsWithdrawal ? 'WalletStakingStatusUnlocksIn' : 'WalletStakingStatusCompletesIn', {
            time: <TextTimer endsAt={shownStaking.roundClosesAt} isPaused={!isActive} shouldShowZeroOnEnd />,
          }, { withNodes: true })}
        </span>
      );
    const statusRow: TableData[number] = [lang('WalletStakingStatus'), status];

    return shownIsWithdrawal
      ? [[lang('WalletStakingReason'), lang('WalletTransactionStakingWithdrawal')], statusRow]
      : [statusRow];
  }, [shownStaking, pending, shownIsWithdrawal, isRoundClosed, isActive, lang]);

  if (!shownStaking) {
    return (
      <div className={styles.loading}>
        <Spinner />
      </div>
    );
  }

  return (
    <div ref={rootRef} className={styles.root}>
      <WalletThrowableDiamond blockRef={rootRef} />
      {shownPending !== undefined && (
        <WalletAmountHeadline
          nanos={shownPending}
          sign={shownIsWithdrawal ? '+' : undefined}
          fiatAmount={formatTonInFiat(shownPending, tonUsdRate, currency, currencyRate, lang.code)}
          isPositive={shownIsWithdrawal}
          isAnimated
          className={styles.amount}
        />
      )}
      <TableInfo tableData={tableData} className={styles.table} />
      <Button className={styles.done} pill onClick={onDone}>
        {lang('OK')}
      </Button>
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => ({
    staking: selectWalletStaking(global),
    transactions: selectWalletTransactions(global),
    currency: selectWalletCurrency(global),
    tonUsdRate: global.appConfig.tonUsdRate,
    currencyRate: selectWalletCurrencyRate(global),
  }),
)(WalletStakingPendingScreen));
