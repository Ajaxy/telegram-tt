import { memo, useRef } from '../../../lib/teact/teact';

import type { ApiWalletStakingInfo } from '../../../api/types';

import { STAKING_STAKE_MIN_NANOS } from '../../../config';
import { requestMutation } from '../../../lib/fasterdom/fasterdom';
import buildClassName from '../../../util/buildClassName';
import { getTonPluralValue } from '../../../util/formatCurrency';
import { formatTonNumber } from '../../../util/localization/format';
import { POP_DURATION, POP_FRAMES } from './helpers/amountFrames';
import { formatStakingRate, getMaxStakeNanos, getYearlyRewardNanos } from './helpers/staking';
import useLineSwap from './useLineSwap';

import useCurrentOrPrev from '../../../hooks/useCurrentOrPrev';
import useEffectWithPrevDeps from '../../../hooks/useEffectWithPrevDeps';
import useLang from '../../../hooks/useLang';

import AnimatedCounter from '../../common/AnimatedCounter';
import Icon from '../../common/icons/Icon';
import Link from '../../ui/Link';
import WalletReveal from './WalletReveal';
import Control, {
  ControlAfter, ControlBefore, ControlDescription, ControlLabel,
} from '@gili/layout/Control';
import Interactive from '@gili/layout/Interactive';
import Island, { IslandDescription } from '@gili/layout/Island';

import styles from './WalletStakingCard.module.scss';

type OwnProps = {
  staking: ApiWalletStakingInfo;
  // Nanotons
  balance?: bigint;
  // The last request does not show in the position yet
  isUpdating?: boolean;
  noAnimation?: boolean;
  onClick: NoneToVoidFunction;
  onStakeRemaining: NoneToVoidFunction;
};

type Footnote = 'halted' | 'depositsClosed' | 'remaining';

const WalletStakingCard = ({
  staking, balance, isUpdating, noAnimation, onClick, onStakeRemaining,
}: OwnProps) => {
  const lang = useLang();

  const iconRef = useRef<HTMLDivElement>();
  const titleRef = useRef<HTMLSpanElement>();
  const subtitleRef = useRef<HTMLSpanElement>();

  const {
    staked, apr, isHalted, areDepositsClosed,
  } = staking;
  const hasStake = staked > 0n;
  const rate = formatStakingRate(apr);
  const reward = getYearlyRewardNanos(staked, apr);
  const remaining = balance !== undefined ? getMaxStakeNanos(balance) : 0n;
  const remainingReward = getYearlyRewardNanos(remaining, apr);
  // As in the Android app, with a position the note tells why the pool takes no requests, or offers to stake the rest
  // of the balance once the position shows the last request
  const footnote: Footnote | undefined = !hasStake ? undefined
    : isHalted ? 'halted'
      : areDepositsClosed ? 'depositsClosed'
        : !isUpdating && remaining >= STAKING_STAKE_MIN_NANOS ? 'remaining' : undefined;
  // A note that folds away keeps its wording
  const shownFootnote = useCurrentOrPrev(footnote, true);

  // The offer and the position swap their lines, and the reward of the position swaps with the update
  useLineSwap(hasStake ? 'position' : 'offer', [titleRef], noAnimation);
  useLineSwap(hasStake ? (isUpdating ? 'updating' : 'position') : 'offer', [subtitleRef], noAnimation);

  // A stake that has grown bumps the icon
  useEffectWithPrevDeps(([prevStaked]) => {
    if (noAnimation || prevStaked === undefined || staked <= prevStaked) return;

    requestMutation(() => {
      iconRef.current?.animate(POP_FRAMES, POP_DURATION);
    });
  }, [staked, noAnimation]);

  const isRewardShown = hasStake && !isUpdating;
  const title = hasStake ? lang('WalletStakingStaked', {
    amount: <AnimatedCounter text={formatTonNumber(lang, staked, true)} isDisabled={noAnimation} />,
  }, { withNodes: true, pluralValue: getTonPluralValue(staked, true) }) : lang('WalletStakingEarn', { percent: rate });
  const subtitle = isRewardShown ? lang('WalletStakingYearly', {
    percent: rate,
    amount: <AnimatedCounter text={formatTonNumber(lang, reward, true)} isDisabled={noAnimation} />,
  }, { withNodes: true, pluralValue: getTonPluralValue(reward, true) })
    : lang(hasStake ? 'WalletStakingUpdating' : 'WalletStakingWithdrawAnyTime');

  function renderFootnote() {
    if (shownFootnote === 'halted') return lang('WalletStakingHaltedNotice');
    if (shownFootnote === 'depositsClosed') return lang('WalletStakingDepositsClosedNotice');

    return lang('WalletStakingRemaining', {
      link: <Link isPrimary onClick={onStakeRemaining}>{lang('WalletStakingRemainingLink')}</Link>,
      amount: formatTonNumber(lang, remainingReward, true),
    }, { withNodes: true, pluralValue: getTonPluralValue(remainingReward, true) });
  }

  return (
    <>
      <Island>
        <Interactive clickable ripple onClick={onClick}>
          <Control>
            <ControlBefore>
              <div ref={iconRef} className={styles.icon}>
                <Icon name="earnings" className={styles.glyph} />
              </div>
            </ControlBefore>
            <ControlLabel className={styles.title}>
              <span ref={titleRef} className={styles.line}>{title}</span>
            </ControlLabel>
            <ControlDescription className={buildClassName(styles.description, isRewardShown && styles.reward)}>
              <span ref={subtitleRef} className={styles.line}>{subtitle}</span>
            </ControlDescription>
            <ControlAfter>
              <Icon name="next" className={styles.chevron} />
            </ControlAfter>
          </Control>
        </Interactive>
      </Island>
      <WalletReveal isOpen={Boolean(footnote)} className={styles.footnote} noAnimation={noAnimation}>
        <IslandDescription className={styles.footnoteText}>{renderFootnote()}</IslandDescription>
      </WalletReveal>
    </>
  );
};

export default memo(WalletStakingCard);
