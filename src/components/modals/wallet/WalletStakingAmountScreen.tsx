import type { TeactNode } from '../../../lib/teact/teact';
import { memo, useEffect, useMemo, useRef } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiWalletStakingInfo, ApiWalletStakingOperation, ApiWalletTransaction } from '../../../api/types';
import type { TabState } from '../../../global/types';
import type StandaloneDiamond from '../../../lib/diamond/standalone';
import type { WalletStakingDraft, WalletStakingPayload } from './types';

import {
  STAKING_DEPOSIT_RESERVE_NANOS, STAKING_STAKE_ALL_KEPT_NANOS, STAKING_STAKE_MIN_NANOS, STAKING_UNSTAKE_ATTACHED_NANOS,
  STAKING_UNSTAKE_MIN_NANOS,
} from '../../../config';
import { getIsWalletTransferSubmitted, WALLET_ERROR_LANG_KEYS } from '../../../global/helpers';
import {
  selectCanAnimateInterface, selectTabState, selectWalletCurrency, selectWalletCurrencyRate, selectWalletStaking,
  selectWalletTransactions,
} from '../../../global/selectors';
import areShallowEqual from '../../../util/areShallowEqual';
import buildClassName from '../../../util/buildClassName';
import { formatShortDuration } from '../../../util/dates/duration';
import { formatTonFromNanos, getTonPluralValue, parseTonToNanos } from '../../../util/formatCurrency';
import { animateShift } from '../../../util/layoutChangeAnimation';
import { formatTonAsIcon, formatTonNumber } from '../../../util/localization/format';
import { getBigIntMin } from '../../../util/numbers';
import { getServerTime } from '../../../util/serverTime';
import { formatGramAmount } from './helpers/amount';
import { REFUSAL_VIBRATION } from './helpers/amountFrames';
import {
  formatStakingRate, getIsStakingAmountRefused, getMaxStakeNanos, getStakingBlock, getStakingFormError,
  getYearlyRewardNanos,
} from './helpers/staking';
import useLineSwap from './useLineSwap';

import useIntervalForceUpdate from '../../../hooks/schedulers/useIntervalForceUpdate';
import useIsServerTimeReached from '../../../hooks/schedulers/useIsServerTimeReached';
import useEffectOnce from '../../../hooks/useEffectOnce';
import useFrozenProps from '../../../hooks/useFrozenProps';
import useHeightChange from '../../../hooks/useHeightChange';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import { useStateRef } from '../../../hooks/useStateRef';

import AnimatedCounter from '../../common/AnimatedCounter';
import Icon from '../../common/icons/Icon';
import Button from '../../ui/Button';
import Link from '../../ui/Link';
import ExpandableTonAmount from './ExpandableTonAmount';
import WalletAmountField, { type AmountFieldControls } from './WalletAmountField';

import styles from './WalletStakingAmountScreen.module.scss';

type OwnProps = {
  operation: ApiWalletStakingOperation;
  isActive: boolean;
  // The staking dialog lies over the screen and takes the keys
  isInfoOpen?: boolean;
  draft: WalletStakingDraft;
  onDraftChange: (draft: WalletStakingDraft) => void;
  onSubmit: (payload: WalletStakingPayload) => void;
  onDeposit: NoneToVoidFunction;
  onOpenInfo: NoneToVoidFunction;
};

type StateProps = {
  balance?: bigint;
  staking?: ApiWalletStakingInfo;
  usdRate?: number;
  currency: string;
  currencyRate?: number;
  walletStaking?: TabState['walletStaking'];
  transactions?: ApiWalletTransaction[];
  isStakingPolling?: boolean;
  canAnimate?: boolean;
  // `Modal` freezes its content while it closes, so the screen learns about the closing from here
  isModalOpen: boolean;
};

type BannerState = 'offer' | 'reward' | 'instant' | 'twoParts' | 'delayed' | 'roundClosed';

// The time left in the round is told in minutes at most
const ROUND_TIME_UPDATE_INTERVAL = 60000;
const BANNER_RESIZE_DURATION = 320;
// Below it the smallest stake cannot go: the wallet keeps the fee of the deposit, and the pool keeps the gas reserve
const STAKE_MIN_BALANCE_NANOS = STAKING_STAKE_MIN_NANOS + STAKING_DEPOSIT_RESERVE_NANOS + STAKING_STAKE_ALL_KEPT_NANOS;

const WalletStakingAmountScreen = (props: OwnProps & StateProps) => {
  const { clearWalletStaking } = getActions();

  const { isActive, isModalOpen } = props;

  // A screen leaving with its slide or the modal keeps its last values, so nothing changes under the animation
  const formProps = useFrozenProps(props, !isActive || !isModalOpen);
  const {
    operation, isInfoOpen, draft, usdRate, currency, currencyRate, walletStaking, transactions, isStakingPolling,
    canAnimate, onDraftChange, onSubmit, onDeposit, onOpenInfo,
  } = formProps;

  const isSubmitted = getIsWalletTransferSubmitted(walletStaking);
  // A queued stake lowers the balance at once, and its amount would then show as more than the balance. So the balance
  // and the position stay as they were before the request.
  const { balance, staking } = useFrozenProps(formProps, isSubmitted);

  const lang = useLang();

  const diamondRef = useRef<StandaloneDiamond>();
  const amountControlsRef = useRef<AmountFieldControls>();
  const submitTimeoutRef = useRef<number>();
  const bannerRef = useRef<HTMLDivElement>();
  const iconRef = useRef<HTMLDivElement>();
  const helpRef = useRef<HTMLButtonElement>();
  const titleRef = useRef<HTMLDivElement>();
  const textRef = useRef<HTMLDivElement>();
  const isActiveRef = useStateRef(isActive);

  const isStake = operation === 'stake';
  const staked = staking?.staked ?? 0n;
  const maxNanos = isStake ? getMaxStakeNanos(balance ?? 0n) : staked;
  // Unstaking everything takes any amount, and staking everything needs the smallest stake
  const isAllAvailable = isStake ? maxNanos >= STAKING_STAKE_MIN_NANOS : maxNanos > 0n;
  const maxAmount = isAllAvailable ? formatTonFromNanos(maxNanos) : '';
  // Everything is the current maximum, which follows the balance or the position up to the submit
  const amount = draft.isAll ? maxAmount : draft.amount;
  const amountNanos = parseTonToNanos(amount);
  const hasAmount = amountNanos > 0n;
  // The maximum goes as a request for everything, for which the server counts the amount itself
  const isAll = hasAmount && amountNanos === maxNanos;

  const isHalted = Boolean(staking?.isHalted);
  const areDepositsClosed = isStake && Boolean(staking?.areDepositsClosed);
  // Once the pool takes the request of this form, its row in the history would block it
  const stakingBlock = useMemo(
    () => (isSubmitted ? undefined : getStakingBlock(transactions, isStakingPolling)),
    [isSubmitted, transactions, isStakingPolling],
  );
  const isOverMax = amountNanos > maxNanos;
  const minNanos = isStake ? STAKING_STAKE_MIN_NANOS : STAKING_UNSTAKE_MIN_NANOS;
  // Unstaking everything takes any amount
  const isBelowMin = hasAmount && amountNanos < minNanos && (isStake || amountNanos < staked);
  // The Android app sends a request that would leave less than the minimum staked as one to unstake everything. The
  // button tells the amount of the request, so here the user picks everything instead.
  const isRestBelowMin = !isStake && hasAmount && amountNanos < staked
    && staked - amountNanos < STAKING_UNSTAKE_MIN_NANOS;
  // A request to unstake attaches the cost of the burn whatever the amount. The server sizes the reserve of staking
  // everything to cover it with the fee, so the form asks for the attached amount alone.
  const isBurnUncovered = !isStake && balance !== undefined && balance < STAKING_UNSTAKE_ATTACHED_NANOS;
  const flowError = getStakingFormError(walletStaking);
  // A refusal of the amount stands only while the form shows the amount it refers to
  const isRefusalStale = getIsStakingAmountRefused(flowError) && walletStaking!.amount !== amountNanos;
  const formError = isRefusalStale ? undefined : flowError;
  const isAmountRefused = getIsStakingAmountRefused(formError);

  const canSubmit = Boolean(staking)
    && hasAmount
    && !isHalted
    && !areDepositsClosed
    && !stakingBlock
    && !isOverMax
    && !isBelowMin
    && !isRestBelowMin
    && !isBurnUncovered
    && !isAmountRefused;

  // As in the Android app, the pool pays out at once what it holds, up to the position, and the rest when the round
  // closes. Without an amount, the banner tells how the whole position would come back.
  const requestedNanos = hasAmount ? getBigIntMin(amountNanos, staked) : staked;
  const instantNanos = getBigIntMin(requestedNanos, getBigIntMin(staking?.available ?? 0n, staked));
  const laterNanos = requestedNanos - instantNanos;
  const isRoundClosed = useIsServerTimeReached(staking?.roundClosesAt);
  const bannerState: BannerState = isStake ? (hasAmount ? 'reward' : 'offer')
    : !laterNanos ? 'instant' : instantNanos ? 'twoParts' : isRoundClosed ? 'roundClosed' : 'delayed';
  const isRoundTimeShown = bannerState === 'delayed' || (bannerState === 'twoParts' && !isRoundClosed);

  // The icon of a stake stays the same through its states
  useLineSwap(bannerState, isStake ? [titleRef, textRef] : [iconRef, titleRef, textRef], !canAnimate);
  useIntervalForceUpdate(isActive && isRoundTimeShown ? ROUND_TIME_UPDATE_INTERVAL : undefined);

  const handleBannerHeightChange = useLastCallback((prevHeight: number, nextHeight: number) => {
    const shift = (prevHeight - nextHeight) / 2;
    bannerRef.current!.animate([
      { transform: `scaleY(${prevHeight / nextHeight})` },
      { transform: 'none' },
    ], { duration: BANNER_RESIZE_DURATION, easing: 'ease', pseudoElement: '::before' });
    animateShift(iconRef.current!, 0, shift, BANNER_RESIZE_DURATION);
    if (helpRef.current) animateShift(helpRef.current, 0, shift, BANNER_RESIZE_DURATION);
  });
  useHeightChange(bannerRef, handleBannerHeightChange, !canAnimate);

  useEffect(() => {
    if (!isAmountRefused) return;

    navigator.vibrate?.(REFUSAL_VIBRATION);
    amountControlsRef.current?.shake();
  }, [isAmountRefused]);

  const changeDraft = useLastCallback((update: Partial<WalletStakingDraft>) => {
    if (walletStaking?.status === 'error') clearWalletStaking();

    onDraftChange({ ...draft, ...update });
  });

  // The swap back from fiat before a submit sets the same amount again, which is not an edit
  const handleAmountChange = useLastCallback((nextAmount: string) => {
    changeDraft({ amount: nextAmount, isAll: nextAmount === amount ? draft.isAll : undefined });
  });

  // The field leaves fiat when its amount changes, so everything swapped to fiat keeps the maximum it showed and stops
  // following the balance or the position
  const handleFiatEntryChange = useLastCallback((isFiat: boolean) => {
    if (isFiat && draft.isAll) onDraftChange({ ...draft, amount, isAll: undefined });
  });

  const handleSubmit = useLastCallback(() => {
    window.clearTimeout(submitTimeoutRef.current);
    // The screen stays mounted after it is left, and a submit delayed by the currency swap must not fire there
    if (!isActiveRef.current || !isModalOpen) return;

    if (!canSubmit || isSubmitted) {
      navigator.vibrate?.(REFUSAL_VIBRATION);
      amountControlsRef.current?.shake();
      return;
    }

    // A request always goes in grams, so an amount in fiat rolls back to grams first
    const swap = amountControlsRef.current?.showGrams();
    if (swap) {
      const swappedDraft = { ...draft, amount: swap.amount };
      submitTimeoutRef.current = window.setTimeout(() => submitAfterSwap(swappedDraft), swap.delay);
      return;
    }

    onSubmit({
      operation,
      amount: amountNanos,
      isAll,
      // The history shows the request as the banner told it
      isPayoutDelayed: !isStake && laterNanos > 0n,
      // Only a stake sends Grams away, so only its diamond flies off into the history
      isAnimated: isStake && Boolean(diamondRef.current) && canAnimate,
    });
  });

  // Any edit during the currency swap cancels the press, so the request goes out exactly as the user last saw it
  const submitAfterSwap = useLastCallback((swappedDraft: WalletStakingDraft) => {
    if (areShallowEqual(draft, swappedDraft)) handleSubmit();
  });

  useEffectOnce(() => () => window.clearTimeout(submitTimeoutRef.current));

  const handleMaxClick = useLastCallback(() => {
    if (maxAmount !== amount) amountControlsRef.current?.spin(maxNanos > amountNanos);

    changeDraft({ amount: maxAmount, isAll: true });
  });

  const isLaunching = isStake && isSubmitted && canAnimate && Boolean(diamondRef.current);
  const submitText = hasAmount
    ? lang(isStake ? 'WalletStakeButton' : 'WalletUnstakeButton', {
      amount: formatTonAsIcon(lang, formatTonNumber(lang, amountNanos), { isMono: true }),
    }, { withNodes: true })
    : lang(isStake ? 'WalletStakeTitle' : 'WalletUnstakeTitle');

  function renderBanner() {
    const rate = formatStakingRate(staking?.apr ?? 0);
    let title: TeactNode;
    let text: TeactNode;

    if (bannerState === 'reward') {
      const reward = getYearlyRewardNanos(amountNanos, staking?.apr ?? 0);

      title = lang('WalletStakeYearlyTitle', {
        amount: <AnimatedCounter text={formatTonNumber(lang, reward, true)} isDisabled={!canAnimate} />,
      }, { withNodes: true, pluralValue: getTonPluralValue(reward, true) });
      text = lang('WalletStakeYearlyText', { percent: rate });
    } else if (bannerState === 'offer') {
      title = lang('WalletStakingEarn', { percent: rate });
      text = lang('WalletStakingWithdrawAnyTime');
    } else if (bannerState === 'instant') {
      title = lang('WalletUnstakeInstantTitle');
      text = lang('WalletUnstakeInstantText');
    } else if (bannerState === 'twoParts') {
      title = lang('WalletUnstakeTwoPartsTitle');
      text = (
        <>
          {renderPart(1, lang('WalletUnstakePartNow', {
            amount: formatGramAmount(lang, instantNanos),
          }, { withNodes: true }))}
          {renderPart(2, isRoundClosed
            ? lang('WalletUnstakePartRoundEnd', { amount: formatGramAmount(lang, laterNanos) }, { withNodes: true })
            : lang('WalletUnstakePartLater', {
              amount: formatGramAmount(lang, laterNanos),
              time: formatRoundTime(),
            }, { withNodes: true }))}
        </>
      );
    } else {
      title = bannerState === 'roundClosed'
        ? lang('WalletUnstakeDelayedSoonTitle')
        : lang('WalletUnstakeDelayedTitle', { time: formatRoundTime() });
      text = lang('WalletUnstakeDelayedNoInstant');
    }

    return (
      <div ref={bannerRef} className={styles.banner}>
        <div ref={iconRef} className={styles.bannerIcon}>
          <Icon
            name={isStake ? 'earnings' : bannerState === 'instant' ? 'bolt' : 'clock-filled'}
            className={styles.bannerGlyph}
          />
        </div>
        <div className={styles.bannerInfo}>
          <div ref={titleRef} className={styles.bannerTitle}>{title}</div>
          <div ref={textRef} className={styles.bannerText}>{text}</div>
        </div>
        {isStake && (
          <Button
            ref={helpRef}
            round
            size="smaller"
            color="translucent"
            className={styles.bannerHelp}
            iconName="help"
            iconClassName={styles.bannerHelpIcon}
            ariaLabel={lang('WalletStakingIntroTitle')}
            onClick={onOpenInfo}
          />
        )}
      </div>
    );
  }

  function renderPart(index: number, text: TeactNode) {
    return (
      <span className={styles.part}>
        <span className={styles.partIndex}>{index}</span>
        <span>{text}</span>
      </span>
    );
  }

  function formatRoundTime() {
    return formatShortDuration(lang, (staking?.roundClosesAt ?? 0) - getServerTime());
  }

  function renderStatus() {
    if (isHalted) return lang('WalletStakingHalted');
    if (areDepositsClosed) return lang('WalletStakingDepositsClosed');
    if (formError) return lang(WALLET_ERROR_LANG_KEYS[formError]);
    if (stakingBlock === 'updating') return <span className={styles.note}>{lang('WalletStakingUpdating')}</span>;
    if (stakingBlock) return lang('WalletStakingWaitTransfer');

    // Too little to stake or nothing to unstake leaves the link to everything out, and says why
    if (!isAllAvailable) {
      return isStake ? renderDepositHint(lang('WalletStakeNeedsBalance', {
        amount: <ExpandableTonAmount nanos={STAKE_MIN_BALANCE_NANOS} withTicker />,
      }, { withNodes: true })) : lang('WalletStakingNothing');
    }

    if (isBurnUncovered) {
      return renderDepositHint(lang('WalletUnstakeNeedsFee', {
        amount: <ExpandableTonAmount nanos={STAKING_UNSTAKE_ATTACHED_NANOS} withTicker />,
      }, { withNodes: true }));
    }

    if (isRestBelowMin) {
      return lang('WalletUnstakeRestMinimum', {
        amount: <ExpandableTonAmount nanos={STAKING_UNSTAKE_MIN_NANOS} withTicker />,
      }, { withNodes: true });
    }

    if (isBelowMin) {
      return lang('WalletStakingMinimum', {
        amount: <ExpandableTonAmount nanos={minNanos} withTicker />,
      }, { withNodes: true });
    }

    if (isOverMax && !isStake) {
      return lang('WalletUnstakeMax', {
        amount: <ExpandableTonAmount nanos={staked} withTicker />,
      }, { withNodes: true });
    }

    if (isOverMax) {
      return renderDepositHint(lang('WalletStakeMax', {
        amount: <ExpandableTonAmount nanos={maxNanos} withTicker />,
      }, { withNodes: true }));
    }

    return undefined;
  }

  function renderDepositHint(text: TeactNode) {
    return (
      <>
        {text}
        {' '}
        <Link isPrimary onClick={onDeposit}>{lang('WalletDepositFunds')}</Link>
      </>
    );
  }

  const shownMax = isStake ? balance ?? 0n : staked;
  const status = renderStatus();

  return (
    <div className={buildClassName(styles.root, isLaunching && styles.launching)}>
      <div className={styles.bannerSlot}>{renderBanner()}</div>
      <WalletAmountField
        amount={amount}
        currency={currency}
        usdRate={usdRate}
        currencyRate={currencyRate}
        isActive={isActive}
        isSubmitted={isSubmitted}
        isLaunching={isLaunching}
        isAmountPreset={Boolean(draft.isAll)}
        noKeyCapture={!isModalOpen || isInfoOpen}
        noCaret={isInfoOpen}
        noAnimation={!canAnimate}
        diamondRef={diamondRef}
        controlsRef={amountControlsRef}
        onAmountChange={handleAmountChange}
        onFiatEntryChange={handleFiatEntryChange}
        onSubmit={handleSubmit}
      />
      {Boolean(status) && (
        <div className={styles.statusSlot}>
          <div className={styles.status}>{status}</div>
        </div>
      )}
      <div className={styles.max} inert={isSubmitted}>
        <Link
          isPrimary
          className={buildClassName(styles.maxLink, !maxAmount && styles.maxLinkHidden)}
          onClick={handleMaxClick}
        >
          {lang(isStake ? 'WalletStakeAll' : 'WalletUnstakeAll')}
        </Link>
        <div className={styles.maxAmount}>
          {lang(isStake ? 'WalletStakeBalance' : 'WalletUnstakeStaked', {
            amount: <AnimatedCounter text={formatTonNumber(lang, shownMax, true)} isDisabled={!canAnimate} />,
          }, { withNodes: true, pluralValue: getTonPluralValue(shownMax, true) })}
        </div>
      </div>
      <div className={styles.footer}>
        <Button
          pill
          disabled={!canSubmit || isSubmitted}
          isLoading={isSubmitted}
          onClick={handleSubmit}
        >
          {submitText}
        </Button>
      </div>
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const tabState = selectTabState(global);

    return {
      balance: global.wallet?.state?.balance,
      staking: selectWalletStaking(global),
      usdRate: global.appConfig.tonUsdRate,
      currency: selectWalletCurrency(global),
      currencyRate: selectWalletCurrencyRate(global),
      walletStaking: tabState.walletStaking,
      transactions: selectWalletTransactions(global),
      isStakingPolling: Boolean(global.wallet?.stakingPoll),
      canAnimate: selectCanAnimateInterface(global),
      isModalOpen: Boolean(tabState.walletModal),
    };
  },
)(WalletStakingAmountScreen));
