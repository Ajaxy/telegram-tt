import { useRef } from '../../../../lib/teact/teact';

import useLastCallback from '../../../../hooks/useLastCallback';

// One gate for every dialog a mini app can open: one at a time, at most `limit` per `timespan`.
// Refs, not state, so two events handled in the same frame cannot both pass
export default function usePopupLimit(limit: number, timespan: number) {
  const isOpenRef = useRef(false);
  const openedAtRef = useRef<number[]>([]);

  // `isExclusive: false` is for modals living outside this tab, which never report closing here
  const tryOpenPopup = useLastCallback((isExclusive = true) => {
    if (isOpenRef.current) return false;

    const now = Date.now();
    const openedAt = openedAtRef.current.filter((time) => now - time < timespan);
    if (openedAt.length >= limit) return false;

    openedAtRef.current = [...openedAt, now];
    isOpenRef.current = isExclusive;
    return true;
  });

  const handlePopupClosed = useLastCallback(() => {
    isOpenRef.current = false;
  });

  return { tryOpenPopup, handlePopupClosed };
}
