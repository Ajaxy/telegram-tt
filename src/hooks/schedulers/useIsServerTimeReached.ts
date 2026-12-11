import { getServerTime } from '../../util/serverTime';
import useForceUpdate from '../useForceUpdate';
import useTimeout from './useTimeout';

const MS_IN_SECOND = 1000;

// Tells whether the server clock has reached `time`, in Unix seconds, and renders again once it does
export default function useIsServerTimeReached(time?: number) {
  const forceUpdate = useForceUpdate();

  const secondsLeft = time !== undefined ? time - getServerTime() : undefined;
  const isReached = secondsLeft !== undefined && secondsLeft <= 0;

  useTimeout(forceUpdate, secondsLeft !== undefined && !isReached ? secondsLeft * MS_IN_SECOND : undefined);

  return isReached;
}
