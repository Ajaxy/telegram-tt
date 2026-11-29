import { memo } from '../../../lib/teact/teact';

import { Bundles } from '../../../util/moduleLoader';

import useModuleLoader from '../../../hooks/useModuleLoader';

type OwnProps = {
  isOpen: boolean;
};

const StoryPublisherAsync = ({ isOpen }: OwnProps) => {
  const StoryPublisher = useModuleLoader(Bundles.Stories, 'StoryPublisher', !isOpen);

  return StoryPublisher ? <StoryPublisher /> : undefined;
};

export default memo(StoryPublisherAsync);
