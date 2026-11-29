import type { OwnProps } from './GramWithdrawModal';

import { Bundles } from '../../../../util/moduleLoader';

import useModuleLoader from '../../../../hooks/useModuleLoader';

const GramWithdrawModalAsync = (props: OwnProps) => {
  const { modal } = props;
  const GramWithdrawModal = useModuleLoader(Bundles.Stars, 'GramWithdrawModal', !modal);

  return GramWithdrawModal ? <GramWithdrawModal {...props} /> : undefined;
};

export default GramWithdrawModalAsync;
