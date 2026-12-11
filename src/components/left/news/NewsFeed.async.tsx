import type { OwnProps } from './NewsFeed';

import { Bundles } from '../../../util/moduleLoader';

import useModuleLoader from '../../../hooks/useModuleLoader';

import Loading from '../../ui/Loading';

const NewsFeedAsync = (props: OwnProps) => {
  const NewsFeed = useModuleLoader(Bundles.Extra, 'NewsFeed');

  return NewsFeed ? <NewsFeed {...props} /> : <Loading />;
};

export default NewsFeedAsync;
