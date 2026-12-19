import { Bundles } from '../../util/moduleLoader';

import useModuleLoader from '../../hooks/useModuleLoader';

const SimBindScreenAsync = () => {
  const SimBindScreen = useModuleLoader(Bundles.Main, 'SimBindScreen');

  return SimBindScreen ? <SimBindScreen /> : undefined;
};

export default SimBindScreenAsync;
