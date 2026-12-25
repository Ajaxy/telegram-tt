import { useState } from '../../../../lib/teact/teact';

import { getIsHolidaySeason } from '../../../../util/dates/holidaySeason';
import { getServerDate } from '../../../../util/serverTime';
import useServerDateCheck from './useServerDateCheck';

export default function useIsHolidaySeason() {
  const [isHolidaySeason, setIsHolidaySeason] = useState(() => getIsHolidaySeason(getServerDate()));
  useServerDateCheck((date) => setIsHolidaySeason(getIsHolidaySeason(date)));

  return isHolidaySeason;
}
