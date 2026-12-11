import { useEffect, useState } from '../../../lib/teact/teact';
import { getActions, getGlobal } from '../../../global';

import type { TabState } from '../../../global/types';
import type { WalletStakingPayload } from './types';
import type useWalletCredentials from './useWalletCredentials';
import type useWalletNavigation from './useWalletNavigation';
import { EMPTY_STAKING_DRAFT, WalletScreen } from './types';

import { getIsWalletTransferSubmitted, WALLET_ERROR_LANG_KEYS } from '../../../global/helpers/wallet';
import { selectTabState, selectWalletTransactions } from '../../../global/selectors';
import { formatTonFromNanos } from '../../../util/formatCurrency';
import { getMaxStakeNanos, getStakingBlock, getStakingFormError } from './helpers/staking';
import useWalletRequestHandOff from './useWalletRequestHandOff';

import useEffectWithPrevDeps from '../../../hooks/useEffectWithPrevDeps';
import useLastCallback from '../../../hooks/useLastCallback';
import { useStateRef } from '../../../hooks/useStateRef';

type Options = {
  navigation: ReturnType<typeof useWalletNavigation>;
  credentials: ReturnType<typeof useWalletCredentials>;
  isOpen: boolean;
  isKeyMissing?: boolean;
  address?: string;
  balance?: bigint;
  // Staking is on and its position is loaded
  hasStaking: boolean;
  walletStaking?: TabState['walletStaking'];
  isFlightReady?: boolean;
  onKeyMissing: NoneToVoidFunction;
  onFlightStart: NoneToVoidFunction;
};

const STAKING_SCREENS = new Set([
  WalletScreen.Staking, WalletScreen.Stake, WalletScreen.Unstake, WalletScreen.StakingPending,
]);
const FORM_SCREENS = new Set([WalletScreen.Stake, WalletScreen.Unstake]);

export default function useWalletStakingFlow({
  navigation, credentials, isOpen, isKeyMissing, address, balance, hasStaking, walletStaking, isFlightReady,
  onKeyMissing, onFlightStart,
}: Options) {
  const {
    sendWalletStaking, clearWalletStaking, loadWalletStaking, showNotification,
  } = getActions();

  const {
    screen, stack, push, back, reset: resetNavigation,
  } = navigation;
  const { intent: credentialIntent, drop: dropCredentials } = credentials;
  const isFormScreen = FORM_SCREENS.has(screen);
  const isCredentialScreen = screen === WalletScreen.Passcode || screen === WalletScreen.Password;
  // The form, or the passcode or password screen that covers it for this request
  const isRequestScreen = isFormScreen || (isCredentialScreen && credentialIntent === 'staking');
  const hasStakingScreen = stack.some((item) => STAKING_SCREENS.has(item));

  // Only the main screen shows the history, and the flying diamond lands in its new row
  const canFlightLand = stack[0] === WalletScreen.Main && isFlightReady;

  // The amount screen unmounts when another slides over it, so its draft lives here
  const [draft, setDraft] = useState(EMPTY_STAKING_DRAFT);

  const isRequestScreenRef = useStateRef(isRequestScreen);

  const markLaunch = useWalletRequestHandOff({
    isQueued: walletStaking?.status === 'queued',
    isOpen,
    canFlightLand,
    dropCredentials,
    resetNavigation,
    onClear: () => {
      clearWalletStaking();
      setDraft(EMPTY_STAKING_DRAFT);
    },
    // A user who has left the form meanwhile, for a transaction say, stays where they are
    onLeave: () => !isRequestScreenRef.current,
    onFlightStart,
  });

  // Typing the passcode again would send the same request, so a refusal that is not about the credentials takes the user
  // back to the form, which keeps the error to show
  const formError = getStakingFormError(walletStaking);

  useEffect(() => {
    if (!formError || !isCredentialScreen || credentialIntent !== 'staking') return;

    dropCredentials();
    back();
  }, [formError, isCredentialScreen, credentialIntent, dropCredentials, back]);

  // The form shows a refusal under the amount, and a notification tells it only to a user who has left the form
  useEffectWithPrevDeps(([prevWalletStaking]) => {
    if (!formError || walletStaking === prevWalletStaking || isRequestScreen) return;

    showNotification({ message: { key: WALLET_ERROR_LANG_KEYS[formError] } });
  }, [walletStaking, formError, isRequestScreen]);

  // Staking turned off, or the wallet gone, leaves the staking screens nothing to show
  useEffect(() => {
    if (hasStaking || !hasStakingScreen) return;

    setDraft(EMPTY_STAKING_DRAFT);
    if (credentialIntent === 'staking') dropCredentials();
    resetNavigation();
  }, [hasStaking, hasStakingScreen, credentialIntent, dropCredentials, resetNavigation]);

  const handleOpenStake = useLastCallback(() => {
    openForm(WalletScreen.Stake);
  });

  // The offer to stake the rest names the reward for all of it, so the form opens with all of it
  const handleOpenStakeAll = useLastCallback(() => {
    openForm(WalletScreen.Stake, formatTonFromNanos(getMaxStakeNanos(balance ?? 0n)));
  });

  const handleOpenUnstake = useLastCallback(() => {
    openForm(WalletScreen.Unstake);
  });

  const handleSubmit = useLastCallback((payload: WalletStakingPayload) => {
    // The submitted status stops the action from sending twice. A second press before the re-render would clear it, so
    // the press is ignored while the status is set.
    if (getIsWalletTransferSubmitted(selectTabState(getGlobal()).walletStaking)) return;

    clearWalletStaking();

    // The passcode and password screens cover the amount screen, so its diamond has nothing to fly from
    credentials.ask({
      intent: 'staking',
      isSigning: true,
      run: (entered) => {
        const isAnimated = payload.isAnimated && canFlightLand && !entered.passcode && !entered.password;
        markLaunch(isAnimated);

        sendWalletStaking({
          ...payload, ...entered, isAnimated, fromAddress: draft.fromAddress!,
        });
      },
    });
  });

  // A request already out keeps its flow, so its outcome still lands: the queued one flies off, a refused one is told
  const handleBack = useLastCallback(() => {
    if (!isFormScreen || getIsWalletTransferSubmitted(walletStaking)) return;

    clearWalletStaking();
    setDraft(EMPTY_STAKING_DRAFT);
  });

  const reset = useLastCallback(() => {
    clearWalletStaking();
    setDraft(EMPTY_STAKING_DRAFT);
  });

  function openForm(nextScreen: WalletScreen, allAmount?: string) {
    if (isKeyMissing) {
      onKeyMissing();
      return;
    }

    // As in the Android app, the form would show the position before the last request
    const global = getGlobal();
    if (getStakingBlock(selectWalletTransactions(global), Boolean(global.wallet?.stakingPoll)) === 'updating') {
      showNotification({ message: { key: 'WalletStakingUpdating' } });
      return;
    }

    clearWalletStaking();
    // The pool can have changed since the last poll, and the form checks the amount against it
    loadWalletStaking();
    setDraft(allAmount === undefined
      ? { ...EMPTY_STAKING_DRAFT, fromAddress: address }
      : { fromAddress: address, amount: allAmount, isAll: true });
    push(nextScreen);
  }

  return {
    draft,
    setDraft,
    handleOpenStake,
    handleOpenStakeAll,
    handleOpenUnstake,
    handleSubmit,
    handleBack,
    reset,
  };
}
