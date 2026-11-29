import type { OwnProps } from './ReactionPicker';

import { Bundles } from '../../../../util/moduleLoader';
import { createSignal } from '../../../../util/signals';

import useCurrentOrPrev from '../../../../hooks/useCurrentOrPrev';
import useDerivedState from '../../../../hooks/useDerivedState';
import useModuleLoader from '../../../../hooks/useModuleLoader';

const [getIsPrewarmed, setIsPrewarmed] = createSignal(false);

const ReactionPickerAsync = (props: OwnProps) => {
  const { isOpen } = props;
  const isPrewarmed = useDerivedState(getIsPrewarmed);
  const ReactionPicker = useModuleLoader(Bundles.Extra, 'ReactionPicker', !isOpen && !isPrewarmed);
  // The closed picker keeps every emoji set mounted, so it mounts only once a message menu with reactions is shown
  const shouldRender = useCurrentOrPrev(isOpen || isPrewarmed || undefined, true);

  return ReactionPicker && shouldRender ? <ReactionPicker {...props} /> : undefined;
};

export function prewarmReactionPicker() {
  setIsPrewarmed(true);
}

export default ReactionPickerAsync;
