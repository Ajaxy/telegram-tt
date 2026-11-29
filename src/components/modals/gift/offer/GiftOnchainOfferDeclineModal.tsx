import { memo } from '../../../../lib/teact/teact';
import { getActions } from '../../../../global';

import type { TabState } from '../../../../global/types';

import { formatTonTextFromNanos } from '../../../../util/localization/format';

import useCurrentOrPrev from '../../../../hooks/useCurrentOrPrev';
import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';

import ConfirmDialog from '../../../ui/ConfirmDialog';

export type OwnProps = {
  modal: TabState['giftOnchainOfferDeclineModal'];
};

const GiftOnchainOfferDeclineModal = ({ modal }: OwnProps) => {
  const { closeGiftOnchainOfferDeclineModal, declineStarGiftOnchainOffer } = getActions();

  const lang = useLang();
  const renderingModal = useCurrentOrPrev(modal);

  const handleConfirm = useLastCallback(() => {
    closeGiftOnchainOfferDeclineModal();
    declineStarGiftOnchainOffer({ messageId: modal!.messageId });
  });

  if (!renderingModal) return undefined;

  const { gift, amount } = renderingModal;

  return (
    <ConfirmDialog
      isOpen={Boolean(modal)}
      title={lang('GiftOnchainOfferDeclineTitle')}
      textParts={lang('GiftOnchainOfferDeclineText', {
        amount: formatTonTextFromNanos(lang, amount),
        gift: lang('GiftUnique', { title: gift.title, number: gift.number }),
      }, { withNodes: true, withMarkdown: true })}
      confirmLabel={lang('GiftOnchainOfferDecline')}
      confirmIsDestructive
      confirmHandler={handleConfirm}
      onClose={closeGiftOnchainOfferDeclineModal}
    />
  );
};

export default memo(GiftOnchainOfferDeclineModal);
