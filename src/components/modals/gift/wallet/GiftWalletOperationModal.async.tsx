import type { OwnProps } from './GiftWalletOperationModal';

import { Bundles } from '../../../../util/moduleLoader';

import useModuleLoader from '../../../../hooks/useModuleLoader';

const GiftWalletOperationModalAsync = (props: OwnProps) => {
  const { modal } = props;
  const GiftWalletOperationModal = useModuleLoader(Bundles.Stars, 'GiftWalletOperationModal', !modal);

  return GiftWalletOperationModal ? <GiftWalletOperationModal {...props} /> : undefined;
};

export default GiftWalletOperationModalAsync;
