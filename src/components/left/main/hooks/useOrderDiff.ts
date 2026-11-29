import { useEffect, useMemo, useRef } from '../../../../lib/teact/teact';

import { requestNextMutation } from '../../../../lib/fasterdom/fasterdom';
import { useChatAnimationType } from './useChatAnimationType';

import useForceUpdate from '../../../../hooks/useForceUpdate';
import useLastCallback from '../../../../hooks/useLastCallback';
import usePreviousDeprecated from '../../../../hooks/usePreviousDeprecated';
import useSyncEffect from '../../../../hooks/useSyncEffect';

const EMPTY_ORDER_DIFF = {};

export default function useOrderDiff(orderedIds: (string | number)[] | undefined, topOffset: number, key?: string) {
  const orderById = useMemo(() => {
    if (!orderedIds) {
      return undefined;
    }

    return orderedIds.reduce((acc, id, i) => {
      acc[id] = i;
      return acc;
    }, {} as Record<string, number>);
  }, [orderedIds]);

  const prevOrderById = usePreviousDeprecated(orderById);
  const prevChatId = usePreviousDeprecated(key);
  const prevTopOffset = usePreviousDeprecated(topOffset);
  const isInitialRenderRef = useRef(true);

  useEffect(() => {
    requestNextMutation(() => {
      isInitialRenderRef.current = false;
    });
  }, []);

  const orderDiffByIdRef = useRef<Record<string | number, number>>(EMPTY_ORDER_DIFF);
  const forceUpdate = useForceUpdate();

  const onReorderAnimationEnd = useLastCallback(() => {
    if (orderDiffByIdRef.current === EMPTY_ORDER_DIFF) return;

    orderDiffByIdRef.current = EMPTY_ORDER_DIFF;
    forceUpdate();
  });

  const shiftDiff = prevTopOffset !== undefined ? topOffset - prevTopOffset : 0;
  const isReorderJustDiffedRef = useRef(false);

  useSyncEffect(() => {
    const isReorderJustDiffed = isReorderJustDiffedRef.current;
    isReorderJustDiffedRef.current = false;

    if (!orderById || !prevOrderById || key !== prevChatId) {
      orderDiffByIdRef.current = EMPTY_ORDER_DIFF;
      return;
    }

    if (prevOrderById === orderById) {
      // Keep the reorder through one pane resize right after it, so moved rows also animate the shift
      if (!isReorderJustDiffed || topOffset === prevTopOffset) orderDiffByIdRef.current = EMPTY_ORDER_DIFF;
      return;
    }

    // Unmoved ids stay out so their rows keep `orderDiff` undefined and skip re-rendering
    const diff: Record<string, number> = {};
    for (const [id, order] of Object.entries(orderById)) {
      const prevOrder = prevOrderById[id];
      if (prevOrder === order) continue;

      diff[id] = prevOrder !== undefined ? order - prevOrder : -Infinity;
    }

    orderDiffByIdRef.current = Object.keys(diff).length ? diff : EMPTY_ORDER_DIFF;
    isReorderJustDiffedRef.current = true;
  }, [key, orderById, prevChatId, prevOrderById, topOffset, prevTopOffset]);

  const getAnimationType = useChatAnimationType(
    orderDiffByIdRef.current,
    isInitialRenderRef.current,
    Boolean(shiftDiff),
  );

  return {
    orderDiffById: orderDiffByIdRef.current,
    shiftDiff,
    getAnimationType,
    onReorderAnimationEnd,
  };
}
