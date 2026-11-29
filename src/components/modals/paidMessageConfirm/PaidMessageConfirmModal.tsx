import { memo, useEffect, useState } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiPeer } from '../../../api/types';
import type { TabState } from '../../../global/types';

import { PAID_MESSAGES_PURPOSE } from '../../../config';
import { getPeerTitle } from '../../../global/helpers/peers';
import { selectPeer, selectTabState } from '../../../global/selectors';

import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import PaymentMessageConfirmDialog from '../../common/PaymentMessageConfirmDialog';

export type OwnProps = {
  modal: NonNullable<TabState['paidMessageConfirmModal']>;
  isOpen: boolean;
};

type StateProps = {
  peer?: ApiPeer;
  starsBalance: number;
  isStarsBalanceModalOpen: boolean;
};

const PaidMessageConfirmModal = ({
  modal, isOpen, peer, starsBalance, isStarsBalanceModalOpen,
}: OwnProps & StateProps) => {
  const {
    closePaidMessageConfirmModal, sendConfirmedPaidMessage, setPaidMessageAutoApprove, openStarsBalanceModal,
  } = getActions();

  const lang = useLang();

  const [shouldAutoApprove, setShouldAutoApprove] = useState(false);
  const [modalWaitingForTopup, setModalWaitingForTopup] = useState<typeof modal>();
  const isWaitingForTopup = modalWaitingForTopup === modal;

  const { messagePriceInStars, messagesCount } = modal;
  const totalStars = messagePriceInStars * messagesCount;

  useEffect(() => {
    if (!modalWaitingForTopup || isStarsBalanceModalOpen) return;

    setModalWaitingForTopup(undefined);
    if (modalWaitingForTopup === modal && starsBalance >= totalStars) {
      sendConfirmedPaidMessage();
    }
  }, [modalWaitingForTopup, modal, isStarsBalanceModalOpen, starsBalance, totalStars]);

  const handleClose = useLastCallback(() => {
    closePaidMessageConfirmModal();
  });

  const handleConfirm = useLastCallback(() => {
    if (!isOpen || isWaitingForTopup) return;

    if (shouldAutoApprove) setPaidMessageAutoApprove();

    if (totalStars > starsBalance) {
      openStarsBalanceModal({ topup: { balanceNeeded: totalStars, purpose: PAID_MESSAGES_PURPOSE } });
      setModalWaitingForTopup(modal);
      return;
    }

    sendConfirmedPaidMessage();
  });

  return (
    <PaymentMessageConfirmDialog
      isOpen={isOpen && !isWaitingForTopup}
      onClose={handleClose}
      userName={peer && getPeerTitle(lang, peer)}
      messagePriceInStars={messagePriceInStars}
      messagesCount={messagesCount}
      shouldAutoApprove={shouldAutoApprove}
      setAutoApprove={setShouldAutoApprove}
      confirmHandler={handleConfirm}
    />
  );
};

export default memo(withGlobal<OwnProps>((global, { modal }): Complete<StateProps> => {
  return {
    peer: selectPeer(global, modal.chatId),
    starsBalance: global.stars?.balance.amount || 0,
    isStarsBalanceModalOpen: Boolean(selectTabState(global).starsBalanceModal),
  };
})(PaidMessageConfirmModal));
