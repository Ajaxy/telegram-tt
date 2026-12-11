import { useRef } from '../lib/teact/teact';

import { LoadMoreDirection } from '../types';

import { areSortedArraysEqual } from '../util/iteratees';
import useForceUpdate from './useForceUpdate';
import useLastCallback from './useLastCallback';
import usePreviousDeprecated from './usePreviousDeprecated';

type GetMore = (args: { direction: LoadMoreDirection; noScroll?: boolean; isGrowing?: boolean }) => void;
// Returning `false` tells that no load started, so the window is not moved for it later
type LoadMoreBackwards = (args: { offsetId?: string | number }) => boolean | void;

const DEFAULT_LIST_SLICE = 30;

const useInfiniteScroll = <ListId extends string | number>(
  loadMoreBackwards?: LoadMoreBackwards,
  listIds?: ListId[],
  isDisabled = false,
  listSlice = DEFAULT_LIST_SLICE,
  initialOffsetId?: ListId,
): [ListId[]?, GetMore?, number?] => {
  const requestParamsRef = useRef<{
    direction?: LoadMoreDirection;
    offsetId?: ListId;
  }>();

  const currentStateRef = useRef<{ viewportIds: ListId[]; isOnTop: boolean; offset: number } | undefined>();
  if (!currentStateRef.current && listIds && !isDisabled) {
    const {
      newViewportIds,
      newIsOnTop,
      fromOffset,
    } = getViewportSlice(
      listIds,
      LoadMoreDirection.Forwards,
      listSlice,
      initialOffsetId !== undefined && listIds.includes(initialOffsetId) ? initialOffsetId : listIds[0],
    );
    currentStateRef.current = { viewportIds: newViewportIds, isOnTop: newIsOnTop, offset: fromOffset };
  }

  const forceUpdate = useForceUpdate();

  if (isDisabled) {
    requestParamsRef.current = {};
  }

  const prevListIds = usePreviousDeprecated(listIds);
  const prevIsDisabled = usePreviousDeprecated(isDisabled);
  const prevInitialOffsetId = usePreviousDeprecated(initialOffsetId);
  const hasInitialOffsetChanged = initialOffsetId !== prevInitialOffsetId;
  if (listIds && !isDisabled && (
    listIds !== prevListIds || isDisabled !== prevIsDisabled || hasInitialOffsetChanged
  )) {
    const { viewportIds, isOnTop } = currentStateRef.current || {};
    const shouldAnchorToInitial = initialOffsetId !== undefined && listIds.includes(initialOffsetId)
      && (hasInitialOffsetChanged || isDisabled !== prevIsDisabled);
    const currentMiddleId = viewportIds && !isOnTop ? findMiddleId(viewportIds, listIds) : undefined;
    const defaultOffsetId = shouldAnchorToInitial
      ? initialOffsetId
      : currentMiddleId ?? listIds[0];
    const { offsetId = defaultOffsetId, direction = LoadMoreDirection.Forwards } = shouldAnchorToInitial
      ? {} : requestParamsRef.current || {};
    const currentSlice = viewportIds && direction === LoadMoreDirection.Forwards && offsetId === listIds[0]
      ? Math.max(listSlice, viewportIds.length)
      : listSlice;
    const { newViewportIds, newIsOnTop, fromOffset } = getViewportSlice(listIds, direction, currentSlice, offsetId);

    requestParamsRef.current = {};

    // Rows removed above keep the same ids in view but move the window, so its place is always updated
    currentStateRef.current = {
      viewportIds: viewportIds && areSortedArraysEqual(viewportIds, newViewportIds) ? viewportIds : newViewportIds,
      isOnTop: newIsOnTop,
      offset: fromOffset,
    };
  } else if (!listIds) {
    currentStateRef.current = undefined;
  }

  const getMore: GetMore = useLastCallback(({
    direction,
    noScroll,
    isGrowing,
  }: { direction: LoadMoreDirection; noScroll?: boolean; isGrowing?: boolean }) => {
    const { viewportIds } = currentStateRef.current || {};
    if (!noScroll) {
      // A newer move of the window supersedes the one a pending load was asked for
      requestParamsRef.current = {};
    }

    const offsetId = viewportIds
      ? direction === LoadMoreDirection.Backwards ? viewportIds[viewportIds.length - 1] : viewportIds[0]
      : undefined;

    if (!listIds) {
      if (loadMoreBackwards) {
        loadMoreBackwards({ offsetId });
      }

      return;
    }

    // A window that fits its viewport has no scroll to move it, so it grows from its first row
    if (isGrowing && viewportIds?.length) {
      const growFrom = listIds.indexOf(viewportIds[0]);
      const grownIds = listIds.slice(growFrom, growFrom + viewportIds.length + listSlice);
      if (growFrom >= 0 && grownIds.length > viewportIds.length) {
        currentStateRef.current = { viewportIds: grownIds, isOnTop: growFrom === 0, offset: growFrom };
        forceUpdate();
        return;
      }
    }

    // The head has nothing above, so the window there keeps its length instead of dropping the rows below
    const isAtHead = direction === LoadMoreDirection.Forwards && viewportIds?.[0] === listIds[0];
    const slice = isAtHead ? Math.max(listSlice, viewportIds.length) : listSlice;
    const {
      newViewportIds, areSomeLocal, areAllLocal, newIsOnTop, fromOffset,
    } = getViewportSlice(listIds, direction, slice, offsetId);

    if (areSomeLocal && !(viewportIds && areSortedArraysEqual(viewportIds, newViewportIds))) {
      currentStateRef.current = { viewportIds: newViewportIds, isOnTop: newIsOnTop, offset: fromOffset };
      forceUpdate();
    }

    if (!areAllLocal && loadMoreBackwards) {
      if (!noScroll) {
        requestParamsRef.current = { direction, offsetId };
      }

      if (loadMoreBackwards({ offsetId }) === false && !noScroll) {
        requestParamsRef.current = {};
      }
    }
  });

  return isDisabled ? [listIds] : [currentStateRef.current?.viewportIds, getMore, currentStateRef.current?.offset];
};

// The id nearest to the middle that is still listed, so removing a row does not reset a scrolled window
function findMiddleId<ListId extends string | number>(viewportIds: ListId[], listIds: ListId[]) {
  const middle = Math.round(viewportIds.length / 2);
  for (let shift = 0; shift <= middle; shift++) {
    for (const index of [middle + shift, middle - shift]) {
      const id = viewportIds[index];
      if (id !== undefined && listIds.includes(id)) return id;
    }
  }

  return undefined;
}

function getViewportSlice<ListId extends string | number>(
  sourceIds: ListId[],
  direction: LoadMoreDirection,
  listSlice: number,
  offsetId?: ListId,
) {
  const { length } = sourceIds;
  const index = offsetId ? sourceIds.indexOf(offsetId) : 0;
  const isForwards = direction === LoadMoreDirection.Forwards;
  const indexForDirection = isForwards ? index : (index + 1) || length;
  const from = Math.max(0, indexForDirection - listSlice);
  const to = indexForDirection + listSlice - 1;
  const newViewportIds = sourceIds.slice(Math.max(0, from), to + 1);

  let areSomeLocal;
  let areAllLocal;
  switch (direction) {
    case LoadMoreDirection.Forwards:
      areSomeLocal = indexForDirection >= 0;
      areAllLocal = from >= 0;
      break;
    case LoadMoreDirection.Backwards:
      areSomeLocal = indexForDirection < length;
      areAllLocal = to <= length - 1;
      break;
  }

  return {
    newViewportIds,
    areSomeLocal,
    areAllLocal,
    newIsOnTop: newViewportIds[0] === sourceIds[0],
    fromOffset: from,
  };
}

export default useInfiniteScroll;
