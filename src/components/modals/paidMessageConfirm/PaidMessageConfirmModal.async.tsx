import type { OwnProps } from './PaidMessageConfirmModal';

import { Bundles } from '../../../util/moduleLoader';

import useModuleLoader from '../../../hooks/useModuleLoader';

const PaidMessageConfirmModalAsync = (props: OwnProps) => {
  const { isOpen } = props;
  const PaidMessageConfirmModal = useModuleLoader(Bundles.Stars, 'PaidMessageConfirmModal', !isOpen);

  return PaidMessageConfirmModal ? <PaidMessageConfirmModal {...props} /> : undefined;
};

export default PaidMessageConfirmModalAsync;
