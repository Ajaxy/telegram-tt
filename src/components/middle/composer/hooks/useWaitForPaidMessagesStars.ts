import { useEffect, useMemo, useRef } from '../../../../lib/teact/teact';
import { getGlobal, getPromiseActions } from '../../../../global';

import type { GlobalState } from '../../../../global/types';

import { selectIsPeerPaidMessagesStarsUnknown } from '../../../../global/selectors';

import useSelector from '../../../../hooks/data/useSelector';
import useFlag from '../../../../hooks/useFlag';
import useLastCallback from '../../../../hooks/useLastCallback';

export default function useWaitForPaidMessagesStars(peerIds: string[]) {
  const hasUnknownStarsSelector = useMemo(() => (global: GlobalState) => (
    peerIds.some((peerId) => selectIsPeerPaidMessagesStarsUnknown(global, peerId))
  ), [peerIds]);
  const hasUnknownStars = useSelector(hasUnknownStarsSelector);

  const [isWaitingForStars, markWaitingForStars, unmarkWaitingForStars] = useFlag();
  const pendingCallbackRef = useRef<NoneToVoidFunction | undefined>(undefined);

  const cancelWaitingForStars = useLastCallback(() => {
    pendingCallbackRef.current = undefined;
    unmarkWaitingForStars();
  });

  useEffect(() => cancelWaitingForStars, [peerIds]);

  useEffect(() => {
    const callback = pendingCallbackRef.current;
    if (hasUnknownStars || !callback) return;

    cancelWaitingForStars();
    callback();
  }, [hasUnknownStars]);

  const runWithKnownStars = useLastCallback((callback: NoneToVoidFunction) => {
    if (!hasUnknownStars) {
      cancelWaitingForStars();
      callback();
      return;
    }

    pendingCallbackRef.current = callback;
    markWaitingForStars();

    const global = getGlobal();
    const unknownPeerIds = peerIds.filter((peerId) => selectIsPeerPaidMessagesStarsUnknown(global, peerId));
    const { loadFullUser } = getPromiseActions();
    void Promise.all(unknownPeerIds.map((userId) => loadFullUser({ userId }))).then(() => {
      const currentGlobal = getGlobal();
      const isLoadFailed = unknownPeerIds.some((peerId) => selectIsPeerPaidMessagesStarsUnknown(currentGlobal, peerId));
      if (isLoadFailed && pendingCallbackRef.current === callback) {
        cancelWaitingForStars();
      }
    });
  });

  return {
    isWaitingForStars,
    runWithKnownStars,
    cancelWaitingForStars,
  };
}
