import { memo, useMemo, useRef } from '../../../lib/teact/teact';
import { withGlobal } from '../../../global';

import type { ApiWalletStakingInfo } from '../../../api/types';

import { selectWalletCurrency, selectWalletCurrencyRate, selectWalletStaking } from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import { formatTonInFiat } from '../../../util/formatCurrency';
import { formatStakingRate } from './helpers/staking';

import useCurrentOrPrev from '../../../hooks/useCurrentOrPrev';
import useLang from '../../../hooks/useLang';

import AnimatedCounter from '../../common/AnimatedCounter';
import GramIcon from '../../common/icons/GramIcon';
import Button from '../../ui/Button';
import Spinner from '../../ui/Spinner';
import TableInfo, { type TableData } from '../common/TableInfo';
import ExpandableTonAmount from './ExpandableTonAmount';
import WalletThrowableDiamond from './WalletThrowableDiamond';

import styles from './WalletStakingScreen.module.scss';

type OwnProps = {
  onStake: NoneToVoidFunction;
  onUnstake: NoneToVoidFunction;
};

type StateProps = {
  staking?: ApiWalletStakingInfo;
  currency: string;
  tonUsdRate?: number;
  currencyRate?: number;
};

const WalletStakingScreen = ({
  staking, currency, tonUsdRate, currencyRate, onStake, onUnstake,
}: OwnProps & StateProps) => {
  const lang = useLang();

  const rootRef = useRef<HTMLDivElement>();

  // A failed refresh drops the position, and the screen keeps showing the last one
  const shownStaking = useCurrentOrPrev(staking, true);

  const tableData = useMemo<TableData | undefined>(() => {
    if (!shownStaking) return undefined;

    const { staked, apr } = shownStaking;
    const fiatStaked = formatTonInFiat(staked, tonUsdRate, currency, currencyRate, lang.code);

    return [
      [
        lang('WalletStakingStakedLabel'),
        <span className={styles.staked}>
          <GramIcon className={styles.gramIcon} />
          <ExpandableTonAmount nanos={staked} className={styles.stakedAmount} isAnimated />
          {fiatStaked && <AnimatedCounter text={`≈ ${fiatStaked}`} className={styles.fiat} />}
        </span>,
      ],
      [lang('WalletStakingRate'), lang('WalletStakingRateValue', { percent: formatStakingRate(apr) })],
    ];
  }, [shownStaking, tonUsdRate, currency, currencyRate, lang]);

  if (!shownStaking) {
    return (
      <div className={styles.loading}>
        <Spinner />
      </div>
    );
  }

  const { staked, isHalted, areDepositsClosed } = shownStaking;
  const noticeKey = isHalted ? 'WalletStakingHaltedNotice'
    : areDepositsClosed ? 'WalletStakingDepositsClosedNotice' : undefined;

  return (
    <div ref={rootRef} className={styles.root}>
      <WalletThrowableDiamond blockRef={rootRef} />
      <div className={styles.title}>{lang('WalletStakingYourStake')}</div>
      <TableInfo tableData={tableData} className={styles.table} />
      {noticeKey && <div className={styles.notice}>{lang(noticeKey)}</div>}
      <div className={styles.actions}>
        <Button
          className={buildClassName(styles.action, styles.unstake)}
          pill
          fluid
          iconName="remove-filled"
          iconClassName={styles.actionIcon}
          disabled={isHalted || !staked}
          onClick={onUnstake}
        >
          {lang('WalletStakingUnstake')}
        </Button>
        <Button
          className={styles.action}
          pill
          fluid
          iconName="add-filled"
          iconClassName={styles.actionIcon}
          disabled={isHalted || areDepositsClosed}
          onClick={onStake}
        >
          {lang('WalletStakingStakeMore')}
        </Button>
      </div>
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => ({
    staking: selectWalletStaking(global),
    currency: selectWalletCurrency(global),
    tonUsdRate: global.appConfig.tonUsdRate,
    currencyRate: selectWalletCurrencyRate(global),
  }),
)(WalletStakingScreen));
