import type { MessageList } from '../../types';
import type { GlobalState, TabArgs, TabState } from '../types';

import { getCurrentTabId } from '../../util/establishMultitabRole';
import { generateUniqueNumberId } from '../../util/generateUniqueId';

export function updateTabState<T extends GlobalState>(
  global: T,
  tabStatePartial: Partial<TabState>,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
): T {
  return {
    ...global,
    byTabId: {
      ...global.byTabId,
      [tabId]: {
        ...global.byTabId[tabId],
        ...tabStatePartial,
      },
    },
  };
}

export function updateComposerTargetRequest<T extends GlobalState>(
  global: T, type: 'edit' | 'reply', messageList: MessageList,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
): T {
  return updateTabState(global, {
    composerTargetRequest: { id: generateUniqueNumberId(), type, messageList },
  }, tabId);
}
