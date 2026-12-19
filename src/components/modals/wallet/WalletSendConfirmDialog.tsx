import { memo, useMemo } from '../../../lib/teact/teact';

import type { ApiWalletTransaction } from '../../../api/types';

import { getServerTime } from '../../../util/serverTime';

import useLang from '../../../hooks/useLang';

import Button from '../../ui/Button';
import WalletTransactionScreen from './WalletTransactionScreen';
import Modal, {
  ModalCloseButton, ModalHeader, ModalTitle,
} from '@gili/modal/Modal';

import styles from './WalletSendConfirmDialog.module.scss';

type OwnProps = {
  isOpen: boolean;
  amount: bigint;
  address: string;
  fee?: bigint;
  isGasless?: boolean;
  comment?: string;
  isCommentEncrypted?: boolean;
  submitText: string;
  onConfirm?: NoneToVoidFunction;
  onClose: NoneToVoidFunction;
};

const TRANSACTION_ID = 'send-confirm';

// As in the Android app, the transfer is shown as the details of the record it is about to add
const WalletSendConfirmDialog = ({
  isOpen, amount, address, fee, isGasless, comment, isCommentEncrypted, submitText, onConfirm, onClose,
}: OwnProps) => {
  const lang = useLang();

  const transaction = useMemo<ApiWalletTransaction | undefined>(() => {
    if (!isOpen) return undefined;

    return {
      id: TRANSACTION_ID,
      isIncoming: false,
      peer: { type: 'address', address },
      amount,
      fee,
      isGasless,
      comment,
      timestamp: getServerTime(),
    };
  }, [isOpen, address, amount, fee, isGasless, comment]);

  const header = useMemo(() => (
    <ModalHeader>
      <ModalCloseButton onBack={onClose} />
      <ModalTitle>{lang('WalletConnectTransfer')}</ModalTitle>
    </ModalHeader>
  ), [lang, onClose]);

  const footer = useMemo(() => (
    <div className={styles.footer}>
      {comment && (
        <div className={styles.commentHint}>
          {lang(isCommentEncrypted ? 'WalletPrivateCommentInfo' : 'WalletPublicCommentInfo')}
        </div>
      )}
      <Button pill onClick={onConfirm}>
        {submitText}
      </Button>
    </div>
  ), [lang, comment, isCommentEncrypted, submitText, onConfirm]);

  return (
    <Modal
      isOpen={isOpen}
      width="slim"
      height="auto"
      header={header}
      stickyFooter={footer}
      onClose={onClose}
    >
      {transaction && <WalletTransactionScreen transaction={transaction} />}
    </Modal>
  );
};

export default memo(WalletSendConfirmDialog);
