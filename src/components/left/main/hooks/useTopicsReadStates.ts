import { useMemo } from '../../../../lib/teact/teact';

import type { GlobalState } from '../../../../global/types';
import type { TopicsInfo } from '../../../../types';

import { selectThreadReadState } from '../../../../global/selectors/threads';
import { buildCollectionByCallback } from '../../../../util/iteratees';

import { useShallowSelector } from '../../../../hooks/data/useSelector';

// Rows without topics share one selector instead of each running its own on every global update
const selectNoReadStates = () => undefined;

export default function useTopicsReadStates(
  chatId: string | undefined, topicsById?: TopicsInfo['topicsById'],
) {
  const selector = useMemo(() => {
    if (!chatId || !topicsById) return selectNoReadStates;

    return (global: GlobalState) => buildCollectionByCallback(Object.values(topicsById), ({ id }) => (
      [id, selectThreadReadState(global, chatId, id)]
    ));
  }, [chatId, topicsById]);

  return useShallowSelector(selector);
}
