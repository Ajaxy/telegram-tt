import type { OwnProps } from './BotInviteModal';

import { Bundles } from '../../../util/moduleLoader';

import useModuleLoader from '../../../hooks/useModuleLoader';

const BotInviteModalAsync = (props: OwnProps) => {
  const { isOpen } = props;
  const BotInviteModal = useModuleLoader(Bundles.Extra, 'BotInviteModal', !isOpen);

  return BotInviteModal ? <BotInviteModal {...props} /> : undefined;
};

export default BotInviteModalAsync;
