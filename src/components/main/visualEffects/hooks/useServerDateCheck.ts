import { onFullyIdle } from '../../../../lib/teact/heavyAnimation';
import { useEffect } from '../../../../lib/teact/teact';

import { MINUTE } from '../../../../util/dates/units';
import { getServerDate } from '../../../../util/serverTime';

import useLastCallback from '../../../../hooks/useLastCallback';
import useBackgroundMode from '../../../../hooks/window/useBackgroundMode';

const MAX_CHECK_DELAY = MINUTE * 1000;

export default function useServerDateCheck(onCheck: (date: Date) => void) {
  const checkDate = useLastCallback(() => onCheck(getServerDate()));

  useEffect(() => {
    let timeout: number | undefined;
    let isCancelled = false;

    function checkAndSchedule() {
      if (isCancelled) return;

      checkDate();
      // Timers stall while the device sleeps, so the wait for midnight is split into short steps
      timeout = window.setTimeout(checkAndSchedule, Math.min(getDelayUntilMidnight(), MAX_CHECK_DELAY));
    }

    onFullyIdle(checkAndSchedule);

    return () => {
      isCancelled = true;
      clearTimeout(timeout);
    };
  }, [checkDate]);

  useBackgroundMode(undefined, checkDate);

  return checkDate;
}

function getDelayUntilMidnight() {
  const now = getServerDate();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime();
}
