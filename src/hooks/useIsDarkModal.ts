import { useRef } from '../lib/teact/teact';

import { getIsDarkModalScope } from '../util/darkModalScope';

// The theme is taken when the modal opens, so a modal under a later dark layer keeps its own
export default function useIsDarkModal(isOpen?: boolean) {
  const isDarkRef = useRef(false);
  const wasOpenRef = useRef(false);

  if (isOpen && !wasOpenRef.current) {
    isDarkRef.current = getIsDarkModalScope();
  }
  wasOpenRef.current = Boolean(isOpen);

  return isDarkRef.current;
}
