import { memo } from '../../lib/teact/teact';

import { Bundles } from '../../util/moduleLoader';

import useModuleLoader from '../../hooks/useModuleLoader';

interface OwnProps {
  isOpen: boolean;
}

const StoryViewerAsync = ({ isOpen }: OwnProps) => {
  const StoryViewer = useModuleLoader(Bundles.Stories, 'StoryViewer', !isOpen);

  return StoryViewer ? <StoryViewer /> : undefined;
};

export default memo(StoryViewerAsync);
