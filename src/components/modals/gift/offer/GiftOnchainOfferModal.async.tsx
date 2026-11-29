import type { OwnProps } from './GiftOnchainOfferModal';

import { Bundles } from '../../../../util/moduleLoader';

import useModuleLoader from '../../../../hooks/useModuleLoader';

const GiftOnchainOfferModalAsync = (props: OwnProps) => {
  const { modal } = props;
  const GiftOnchainOfferModal = useModuleLoader(Bundles.Stars, 'GiftOnchainOfferModal', !modal);

  return GiftOnchainOfferModal ? <GiftOnchainOfferModal {...props} /> : undefined;
};

export default GiftOnchainOfferModalAsync;
