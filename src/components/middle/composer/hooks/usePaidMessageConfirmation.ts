import { useEffect, useMemo, useRef, useState } from '../../../../lib/teact/teact';
import { getActions, getGlobal } from '../../../../global';

import { PAID_MESSAGES_PURPOSE } from '../../../../config';
import { selectTabState } from '../../../../global/selectors';
import { MEMO_EMPTY_ARRAY } from '../../../../util/memo';
import useWaitForPaidMessagesStars from './useWaitForPaidMessagesStars';

import useLastCallback from '../../../../hooks/useLastCallback';

export default function usePaidMessageConfirmation(
  dialogKey: string,
  peerId: string | undefined,
  starsForAllMessages: number,
  isStarsBalanceModeOpen: boolean,
  starsBalance: number,
  shouldDelayConfirmHandler?: boolean,
) {
  const {
    shouldPaidMessageAutoApprove,
  } = getGlobal().settings.byKey;

  const [shouldAutoApprove, setShouldAutoApprove] = useState(Boolean(shouldPaidMessageAutoApprove));
  const [isWaitingStarsTopup, setIsWaitingStarsTopup] = useState(false);
  const confirmPaymentHandlerRef = useRef<NoneToVoidFunction | undefined>(undefined);
  const approvedStarsRef = useRef(0);

  const peerIds = useMemo(() => (peerId ? [peerId] : MEMO_EMPTY_ARRAY), [peerId]);
  const { runWithKnownStars, cancelWaitingForStars } = useWaitForPaidMessagesStars(peerIds);

  const closeConfirmDialog = useLastCallback(() => {
    getActions().closePaymentMessageConfirmDialogOpen();
  });

  useEffect(() => {
    return () => {
      cancelWaitingForStars();
      confirmPaymentHandlerRef.current = undefined;
      setIsWaitingStarsTopup(false);

      const { paymentMessageConfirmDialogKey } = selectTabState(getGlobal());
      if (paymentMessageConfirmDialogKey === dialogKey) {
        getActions().closePaymentMessageConfirmDialogOpen();
      }
    };
  }, [dialogKey, cancelWaitingForStars]);

  const runApprovedHandler = useLastCallback(() => {
    if (starsForAllMessages > approvedStarsRef.current) {
      getActions().openPaymentMessageConfirmDialogOpen({ dialogKey });
      return;
    }

    confirmPaymentHandlerRef.current?.();
  });

  useEffect(() => {
    if (isWaitingStarsTopup && !isStarsBalanceModeOpen) {
      setIsWaitingStarsTopup(false);

      if (starsBalance >= starsForAllMessages) {
        runApprovedHandler();
      } else {
        getActions().openPaymentMessageConfirmDialogOpen({ dialogKey });
      }
    }
  }, [isWaitingStarsTopup, isStarsBalanceModeOpen, starsBalance, starsForAllMessages, dialogKey]);

  const handleStarsTopup = useLastCallback(() => {
    getActions().openStarsBalanceModal({
      topup: {
        balanceNeeded: starsForAllMessages,
        purpose: PAID_MESSAGES_PURPOSE,
      },
    });
    setIsWaitingStarsTopup(true);
  });

  const dialogHandler = useLastCallback(() => {
    approvedStarsRef.current = starsForAllMessages;

    if (starsForAllMessages > starsBalance) {
      handleStarsTopup();
    } else if (shouldDelayConfirmHandler) {
      setTimeout(runApprovedHandler, 250);
    } else {
      runApprovedHandler();
    }

    getActions().closePaymentMessageConfirmDialogOpen();
    if (shouldAutoApprove) getActions().setPaidMessageAutoApprove();
  });

  const confirmAndRun = useLastCallback(<T extends (...args: any[]) => void>(
    handler: T,
    ...args: Parameters<T>
  ) => {
    if (starsForAllMessages) {
      confirmPaymentHandlerRef.current = () => handler(...args);
      if (!shouldPaidMessageAutoApprove) {
        getActions().openPaymentMessageConfirmDialogOpen({ dialogKey });
        return;
      }

      if (starsForAllMessages > starsBalance) {
        approvedStarsRef.current = starsForAllMessages;
        handleStarsTopup();
        return;
      }
    }

    handler(...args);
  });

  const handleWithConfirmation = useLastCallback(<T extends (...args: any[]) => void>(
    handler: T,
    ...args: Parameters<T>
  ) => {
    runWithKnownStars(() => confirmAndRun(handler, ...args));
  });

  return {
    closeConfirmDialog,
    handleWithConfirmation,
    dialogHandler,
    shouldAutoApprove,
    setAutoApprove: setShouldAutoApprove,
    cancelWaitingForStars,
  };
}
