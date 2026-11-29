import type { OwnProps } from './GiftOnchainOfferDeclineModal';

import { Bundles } from '../../../../util/moduleLoader';

import useModuleLoader from '../../../../hooks/useModuleLoader';

const GiftOnchainOfferDeclineModalAsync = (props: OwnProps) => {
  const { modal } = props;
  const GiftOnchainOfferDeclineModal = useModuleLoader(Bundles.Stars, 'GiftOnchainOfferDeclineModal', !modal);

  return GiftOnchainOfferDeclineModal ? <GiftOnchainOfferDeclineModal {...props} /> : undefined;
};

export default GiftOnchainOfferDeclineModalAsync;
