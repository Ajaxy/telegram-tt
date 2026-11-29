import { memo } from '../../../lib/teact/teact';

import { Bundles } from '../../../util/moduleLoader';

import useModuleLoader from '../../../hooks/useModuleLoader';

type OwnProps = {
  isOpen?: boolean;
};

const StoryDraftsModalAsync = ({ isOpen }: OwnProps) => {
  const StoryDraftsModal = useModuleLoader(Bundles.Stories, 'StoryDraftsModal', !isOpen);

  return StoryDraftsModal ? <StoryDraftsModal isOpen={isOpen} /> : undefined;
};

export default memo(StoryDraftsModalAsync);
