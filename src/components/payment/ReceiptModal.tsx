import { memo, useEffect, useMemo } from '../../lib/teact/teact';
import { withGlobal } from '../../global';

import type { ApiReceiptRegular, ApiShippingAddress } from '../../api/types';

import { selectTabState } from '../../global/selectors';

import useFlag from '../../hooks/useFlag';
import useLang from '../../hooks/useLang';
import usePrevious from '../../hooks/usePrevious';

import Modal, { ModalCloseButton, ModalHeader, ModalTitle } from '../gili/modal/Modal';
import Checkout from './Checkout';

export type OwnProps = {
  isOpen?: boolean;
  onClose: () => void;
};

type StateProps = {
  receipt?: ApiReceiptRegular;
};

const ReceiptModal = ({
  isOpen,
  onClose,
  receipt,
}: OwnProps & StateProps) => {
  const lang = useLang();

  const [isModalOpen, openModal, closeModal] = useFlag();

  useEffect(() => {
    if (isOpen) {
      openModal();
    }
  }, [isOpen, openModal]);

  const prevReceipt = usePrevious(receipt);
  const renderingReceipt = receipt || prevReceipt;

  const checkoutInfo = useMemo(() => {
    if (!renderingReceipt) return undefined;
    return getCheckoutInfo(renderingReceipt.credentialsTitle, renderingReceipt.info, renderingReceipt.shippingMethod);
  }, [renderingReceipt]);

  const header = (
    <ModalHeader>
      <ModalCloseButton />
      <ModalTitle>{lang('PaymentReceipt')}</ModalTitle>
    </ModalHeader>
  );

  return (
    <Modal
      isOpen={isModalOpen}
      header={header}
      width="slim"
      height="auto"
      onClose={closeModal}
      onCloseAnimationEnd={onClose}
    >
      {renderingReceipt && (
        <Checkout
          shippingPrices={renderingReceipt.shippingPrices}
          totalPrice={renderingReceipt.totalAmount}
          tipAmount={renderingReceipt.tipAmount}
          invoice={renderingReceipt.invoice}
          checkoutInfo={checkoutInfo}
          title={renderingReceipt.title}
          description={renderingReceipt.description}
          photo={renderingReceipt.photo}
        />
      )}
    </Modal>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const { receipt } = selectTabState(global).payment;

    return {
      receipt,
    };
  },
)(ReceiptModal));

function getCheckoutInfo(paymentMethod?: string,
  info?: {
    phone?: string;
    email?: string;
    name?: string;
    shippingAddress?: ApiShippingAddress;
  },
  shippingMethod?: string) {
  if (!info) {
    return { paymentMethod };
  }
  const { shippingAddress } = info;
  const fullAddress = shippingAddress?.streetLine1
    ? `${shippingAddress.streetLine1}, ${shippingAddress.city}, ${shippingAddress.countryIso2}`
    : undefined;
  const { phone, email, name } = info;
  return {
    paymentMethod,
    shippingAddress: fullAddress,
    name,
    email,
    phone,
    shippingMethod,
  };
}
