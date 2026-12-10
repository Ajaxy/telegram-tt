import type { OwnProps } from './ArchivedChats';

import buildClassName from '../../util/buildClassName';
import { Bundles } from '../../util/moduleLoader';
import { getIsRetroSidebarCollapsed } from '../retro/retroSidebar';

import useAppLayout from '../../hooks/useAppLayout';
import useDerivedState from '../../hooks/useDerivedState';
import useModuleLoader from '../../hooks/useModuleLoader';

import RetroChatListSkeleton from '../retro/RetroChatListSkeleton';

const ArchivedChatsAsync = (props: OwnProps) => {
  const ArchivedChats = useModuleLoader(Bundles.Extra, 'ArchivedChats');

  return ArchivedChats ? <ArchivedChats {...props} /> : <ArchivedChatsLoading />;
};

// The archive's own frame while its bundle loads, so the collapsed sidebar keeps the rail width and the list shows the
// Retro loading rows instead of a round spinner
function ArchivedChatsLoading() {
  const { isDesktop } = useAppLayout();
  const isRetroRail = useDerivedState(getIsRetroSidebarCollapsed) && isDesktop;

  return (
    <div className={buildClassName('ArchivedChats', isRetroRail && 'retro-rail')}>
      <div className="left-header" />
      <RetroChatListSkeleton />
    </div>
  );
}

export default ArchivedChatsAsync;
