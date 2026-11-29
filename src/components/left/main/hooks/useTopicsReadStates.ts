import { useMemo } from '../../../../lib/teact/teact';

import type { GlobalState } from '../../../../global/types';

import { selectThreadReadState } from '../../../../global/selectors/threads';
import { buildCollectionByCallback } from '../../../../util/iteratees';

import { useShallowSelector } from '../../../../hooks/data/useSelector';

// Rows without topics share one selector instead of each running its own on every global update
const selectNoReadStates = () => undefined;

export default function useTopicsReadStates(chatId: string | undefined, topicIds?: number[]) {
  const selector = useMemo(() => {
    if (!chatId || !topicIds) return selectNoReadStates;

    return (global: GlobalState) => buildCollectionByCallback(topicIds, (topicId) => (
      [topicId, selectThreadReadState(global, chatId, topicId)]
    ));
  }, [chatId, topicIds]);

  return useShallowSelector(selector);
}
