import { useEffect, useRef } from '../../../lib/teact/teact';

import { LAUNCH_SPIN_DURATION, startSendFlight } from './helpers/sendFlight';

import useLastCallback from '../../../hooks/useLastCallback';
import { useStateRef } from '../../../hooks/useStateRef';

type Options = {
  // The request is in the queue, and the history shows it from now on
  isQueued: boolean;
  isOpen: boolean;
  canFlightLand?: boolean;
  dropCredentials: NoneToVoidFunction;
  resetNavigation: NoneToVoidFunction;
  // Clears the flow and its draft
  onClear: NoneToVoidFunction;
  // Takes the place of the return to the main screen when it returns `true`
  onLeave?: () => boolean;
  onFlightStart: NoneToVoidFunction;
};

// The form is done with a queued request: once the diamond has spun up after the launch, the flow lets go of the
// request, and the user goes back to the main screen, where the diamond lands in the new row
export default function useWalletRequestHandOff({
  isQueued, isOpen, canFlightLand, dropCredentials, resetNavigation, onClear, onLeave, onFlightStart,
}: Options) {
  const launchedAtRef = useRef<number>();
  const isOpenRef = useStateRef(isOpen);

  const clear = useLastCallback(onClear);
  const leave = useLastCallback(() => Boolean(onLeave?.()));

  useEffect(() => {
    if (!isQueued) return undefined;

    const launchedAt = launchedAtRef.current;
    const wait = launchedAt === undefined ? 0 : Math.max(0, launchedAt + LAUNCH_SPIN_DURATION - performance.now());

    const timeout = window.setTimeout(() => {
      clear();
      dropCredentials();

      // The wallet may have been closed while the diamond spun up
      if (!isOpenRef.current || leave()) return;

      if (canFlightLand && startSendFlight()) onFlightStart();
      resetNavigation();
    }, wait);

    return () => window.clearTimeout(timeout);
  }, [isQueued, canFlightLand, dropCredentials, resetNavigation, onFlightStart, isOpenRef, clear, leave]);

  // An animated request spins the diamond up before it leaves
  return useLastCallback((isAnimated?: boolean) => {
    launchedAtRef.current = isAnimated ? performance.now() : undefined;
  });
}
