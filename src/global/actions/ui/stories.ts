import type { StoryPublisherDraft, StoryPublisherSource } from '../../../types';
import type { RegularLangKey } from '../../../types/language';
import type { ActionReturnType } from '../../types';

import { copyTextToClipboard } from '../../../util/clipboard';
import { getCurrentTabId } from '../../../util/establishMultitabRole';
import { omit } from '../../../util/iteratees';
import { clamp } from '../../../util/math';
import { showStoryPostingRefusal } from '../../../util/storyPosting';
import { callApi } from '../../../api/gramjs';
import { addTabStateResetterAction } from '../../helpers/meta';
import { getStoryPostingBlocker, getStoryPostingCheck } from '../../helpers/stories';
import { addActionHandler, getGlobal, setGlobal } from '../../index';
import { addStoriesForPeer, removeStoryFromViewerList } from '../../reducers';
import { updateTabState } from '../../reducers/tabs';
import {
  selectCurrentViewedStory,
  selectPeer,
  selectPeerFirstStoryId,
  selectPeerFirstUnreadStoryId,
  selectPeerStories,
  selectStoryListForViewer,
  selectTabState,
} from '../../selectors';
import { fetchChatByUsername } from '../api/chats';
import { getPeerStarsForMessage } from '../api/messages';

addActionHandler('openStoryViewer', async (global, actions, payload): Promise<void> => {
  const {
    peerId, storyId, isSinglePeer, isSingleStory, isPrivate, isArchive, origin, tabId = getCurrentTabId(),
  } = payload;

  const peer = selectPeer(global, peerId);
  if (!peer) {
    return;
  }

  const tabState = selectTabState(global, tabId);
  const peerStories = selectPeerStories(global, peerId);

  if (storyId && (!peerStories || !peerStories.byId[storyId])) {
    const result = await callApi('fetchPeerStoriesByIds', { peer, ids: [storyId] });

    if (!result) {
      return;
    }
    global = getGlobal();
    global = addStoriesForPeer(global, peerId, result.stories);
  }

  const storyList = tabState.storyViewer.storyList
    || selectStoryListForViewer(global, peerId, storyId, isSingleStory, isSinglePeer, isPrivate, isArchive);

  global = updateTabState(global, {
    storyViewer: {
      ...tabState.storyViewer,
      peerId,
      storyId: storyId || selectPeerFirstUnreadStoryId(global, peerId) || selectPeerFirstStoryId(global, peerId),
      isSinglePeer,
      isPrivate,
      isArchive,
      isSingleStory,
      viewModal: undefined,
      origin,
      storyList,
    },
  }, tabId);
  setGlobal(global);
});

addActionHandler('openStoryViewerByUsername', async (global, actions, payload): Promise<void> => {
  const {
    username, storyId, origin, tabId = getCurrentTabId(),
  } = payload;

  const chat = await fetchChatByUsername(global, username);

  if (!chat) {
    return;
  }

  actions.openStoryViewer({
    peerId: chat.id,
    storyId,
    isSinglePeer: true,
    isSingleStory: true,
    origin,
    tabId,
  });
});

addActionHandler('closeStoryViewer', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  const {
    isMuted, isRibbonShown, isArchivedRibbonShown, storyId,
  } = selectTabState(global, tabId).storyViewer;

  if (!storyId) return global;

  global = updateTabState(global, {
    storyViewer: {
      isMuted,
      isRibbonShown,
      isArchivedRibbonShown,
      lastViewedByPeerId: undefined,
      storyList: undefined,
    },
  }, tabId);

  return global;
});

addActionHandler('setStoryViewerMuted', (global, actions, payload): ActionReturnType => {
  const {
    isMuted,
    tabId = getCurrentTabId(),
  } = payload;

  return updateTabState(global, {
    storyViewer: {
      ...selectTabState(global, tabId).storyViewer,
      isMuted,
    },
  }, tabId);
});

addActionHandler('toggleStoryRibbon', (global, actions, payload): ActionReturnType => {
  const { isShown, isArchived, tabId = getCurrentTabId() } = payload;

  const orderedIds = global.stories.orderedPeerIds[isArchived ? 'archived' : 'active'];
  const hasUploads = !isArchived && Boolean(selectTabState(global, tabId).storyUploads?.length);
  if (!orderedIds?.length && !hasUploads) {
    return global;
  }

  return updateTabState(global, {
    storyViewer: {
      ...selectTabState(global, tabId).storyViewer,
      [isArchived ? 'isArchivedRibbonShown' : 'isRibbonShown']: isShown,
    },
  }, tabId);
});

addActionHandler('openPreviousStory', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  const tabState = selectTabState(global, tabId);
  const {
    peerId, storyId, isSinglePeer, isSingleStory, storyList,
  } = tabState.storyViewer;

  if (isSingleStory || !storyList) {
    actions.closeStoryViewer({ tabId });
    return undefined;
  }

  if (!peerId || !storyId) {
    return undefined;
  }

  const peer = selectPeer(global, peerId);
  const peerStories = selectPeerStories(global, peerId);
  if (!peerStories || !peer) {
    return undefined;
  }

  const { peerIds: orderedPeerIds, storyIdsByPeerId } = storyList;
  const peerStoryIds = storyIdsByPeerId[peerId] ?? [];
  const currentStoryIndex = peerStoryIds.indexOf(storyId);
  let previousStoryIndex: number;
  let previousPeerId: string;

  if (currentStoryIndex > 0) {
    previousStoryIndex = currentStoryIndex - 1;
    previousPeerId = peerId;
  } else {
    const previousPeerIdIndex = orderedPeerIds.indexOf(peerId) - 1;
    if (isSinglePeer || previousPeerIdIndex < 0) {
      return undefined;
    }

    previousPeerId = orderedPeerIds[previousPeerIdIndex];
    previousStoryIndex = (storyIdsByPeerId?.[previousPeerId]?.length || 1) - 1;
  }

  const previousStoryId = storyIdsByPeerId?.[previousPeerId]?.[previousStoryIndex];
  if (!previousStoryId) {
    return undefined;
  }

  return updateTabState(global, {
    storyViewer: {
      ...tabState.storyViewer,
      peerId: previousPeerId,
      storyId: previousStoryId,
    },
  }, tabId);
});

addActionHandler('openNextStory', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  const tabState = selectTabState(global, tabId);
  const {
    peerId, storyId, isSinglePeer, isSingleStory, storyList,
  } = tabState.storyViewer;
  if (isSingleStory || !storyList) {
    actions.closeStoryViewer({ tabId });
    return undefined;
  }

  if (!peerId || !storyId) {
    return undefined;
  }

  const peer = selectPeer(global, peerId);
  const peerStories = selectPeerStories(global, peerId);
  if (!peerStories || !peer) {
    return undefined;
  }

  const { peerIds: orderedPeerIds, storyIdsByPeerId } = storyList;
  const peerStoryIds = storyIdsByPeerId[peerId] ?? [];
  const currentStoryIndex = peerStoryIds.indexOf(storyId);
  let nextStoryIndex: number;
  let nextPeerId: string;

  if (currentStoryIndex < peerStoryIds.length - 1) {
    nextStoryIndex = currentStoryIndex + 1;
    nextPeerId = peerId;
  } else {
    const nextPeerIdIndex = orderedPeerIds.indexOf(peerId) + 1;
    if (isSinglePeer || nextPeerIdIndex > orderedPeerIds.length - 1) {
      actions.closeStoryViewer({ tabId });
      return undefined;
    }

    nextPeerId = orderedPeerIds[nextPeerIdIndex];
    nextStoryIndex = 0;
  }

  const nextStoryId = storyIdsByPeerId?.[nextPeerId]?.[nextStoryIndex];
  if (!nextStoryId) {
    return undefined;
  }

  return updateTabState(global, {
    storyViewer: {
      ...tabState.storyViewer,
      peerId: nextPeerId,
      storyId: nextStoryId,
    },
  }, tabId);
});

addActionHandler('removeStoryFromViewer', (global, actions, payload): ActionReturnType => {
  const { peerId, storyId, tabId = getCurrentTabId() } = payload;
  const { storyViewer } = selectTabState(global, tabId);
  const { isSinglePeer, isSingleStory, storyList } = storyViewer;

  if (storyViewer.peerId !== peerId || storyViewer.storyId !== storyId) {
    return removeStoryFromViewerList(global, peerId, storyId, tabId);
  }

  if (isSingleStory || !storyList) {
    actions.closeStoryViewer({ tabId });
    return undefined;
  }

  const { peerIds, storyIdsByPeerId } = storyList;
  const storyIds = storyIdsByPeerId[peerId] ?? [];
  const restStoryIds = storyIds.filter((id) => id !== storyId);
  let nextPeerId: string | undefined = peerId;
  let nextStoryId: number | undefined;

  if (restStoryIds.length) {
    nextStoryId = restStoryIds[clamp(storyIds.indexOf(storyId), 0, restStoryIds.length - 1)];
  } else if (!isSinglePeer) {
    nextPeerId = peerIds[peerIds.indexOf(peerId) + 1];
    nextStoryId = nextPeerId ? storyIdsByPeerId[nextPeerId]?.[0] : undefined;
  }

  if (!nextPeerId || !nextStoryId) {
    actions.closeStoryViewer({ tabId });
    return undefined;
  }

  global = removeStoryFromViewerList(global, peerId, storyId, tabId);

  return updateTabState(global, {
    storyViewer: {
      ...selectTabState(global, tabId).storyViewer,
      peerId: nextPeerId,
      storyId: nextStoryId,
    },
  }, tabId);
});

addActionHandler('openStoryViewModal', (global, actions, payload): ActionReturnType => {
  const { storyId, tabId = getCurrentTabId() } = payload;
  const tabState = selectTabState(global, tabId);

  return updateTabState(global, {
    storyViewer: {
      ...tabState.storyViewer,
      viewModal: {
        storyId,
        nextOffset: '',
        isLoading: true,
      },
    },
  }, tabId);
});

addActionHandler('closeStoryViewModal', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  const tabState = selectTabState(global, tabId);

  return updateTabState(global, {
    storyViewer: omit(tabState.storyViewer, ['viewModal']),
  }, tabId);
});

addActionHandler('copyStoryLink', async (global, actions, payload): Promise<void> => {
  const { peerId, storyId, tabId = getCurrentTabId() } = payload;

  const peer = selectPeer(global, peerId);
  if (!peer) {
    return;
  }

  const link = await callApi('fetchStoryLink', { peer, storyId });
  if (!link) {
    return;
  }

  copyTextToClipboard(link);
  actions.showNotification({
    message: {
      key: 'LinkCopied',
      options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
    },
    tabId,
  });
});

addActionHandler('sendMessage', async (global, actions, payload): Promise<void> => {
  const { storyReplyInfo, noCurrentStoryReply, tabId = getCurrentTabId() } = payload;
  const { storyId, peerId } = selectCurrentViewedStory(global, tabId);
  const storyPeerId = storyReplyInfo?.peerId || (storyId && !noCurrentStoryReply ? peerId : undefined);

  if (!storyPeerId) {
    return;
  }
  const messagePriceInStars = await getPeerStarsForMessage(global, storyPeerId);
  if (messagePriceInStars === undefined) return;
  if (messagePriceInStars > (payload.confirmedStars || 0)) return;

  const { gif, sticker, isReaction } = payload;

  let message: RegularLangKey;
  if (gif) {
    message = 'StoryTooltipGifSent';
  } else if (sticker) {
    message = 'StoryTooltipStickerSent';
  } else if (isReaction) {
    message = 'StoryTooltipReactionSent';
  } else {
    message = 'StoryTooltipMessageSent';
  }

  actions.showNotification({
    message: {
      key: message,
      options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
    },
    actionText: { key: 'StoryToastViewInChat' },
    action: [{
      action: 'closeStoryViewer',
      payload: undefined,
    }, {
      action: 'openChat',
      payload: { id: storyPeerId },
    }],
    tabId,
  });
});

addActionHandler('openStoryPrivacyEditor', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  const tabState = selectTabState(global, tabId);

  return updateTabState(global, {
    storyViewer: {
      ...tabState.storyViewer,
      isPrivacyModalOpen: true,
    },
  }, tabId);
});

addActionHandler('closeStoryPrivacyEditor', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  const tabState = selectTabState(global, tabId);

  return updateTabState(global, {
    storyViewer: {
      ...tabState.storyViewer,
      isPrivacyModalOpen: false,
    },
  }, tabId);
});

addActionHandler('openStealthModal', (global, actions, payload): ActionReturnType => {
  const { targetPeerId, tabId = getCurrentTabId() } = payload;

  return updateTabState(global, {
    storyStealthModal: {
      targetPeerId,
    },
  }, tabId);
});

addTabStateResetterAction('closeStealthModal', 'storyStealthModal');

addActionHandler('clearStoryViews', (global, actions, payload): ActionReturnType => {
  const { isLoading, tabId = getCurrentTabId() } = payload || {};

  const tabState = selectTabState(global, tabId);

  if (!tabState.storyViewer.viewModal) return global;

  return updateTabState(global, {
    storyViewer: {
      ...tabState.storyViewer,
      viewModal: {
        ...tabState.storyViewer.viewModal,
        views: undefined,
        isLoading,
        nextOffset: '',
      },
    },
  }, tabId);
});

addActionHandler('updateStoryView', (global, actions, payload): ActionReturnType => {
  const {
    userId, isUserBlocked, areStoriesBlocked, tabId = getCurrentTabId(),
  } = payload;

  const tabState = selectTabState(global, tabId);
  const { viewModal } = tabState.storyViewer;
  if (!viewModal?.storyId) return undefined;

  const updatedViews = viewModal?.views?.map((view) => {
    if (view.peerId === userId) {
      return {
        ...view,
        isUserBlocked: isUserBlocked || undefined,
        areStoriesBlocked: areStoriesBlocked || undefined,
      };
    }

    return view;
  });

  return updateTabState(global, {
    storyViewer: {
      ...tabState.storyViewer,
      viewModal: {
        ...viewModal,
        views: updatedViews,
      },
    },
  }, tabId);
});

addActionHandler('closeBoostModal', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  return updateTabState(global, {
    boostModal: undefined,
  }, tabId);
});

addActionHandler('closeBoostStatistics', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  return updateTabState(global, {
    boostStatistics: undefined,
  }, tabId);
});

addActionHandler('openStoryPublisher', (global, actions, payload): ActionReturnType => {
  const {
    peerId, source, edit, draft, repost, caption, widget, music, loadingId, tabId = getCurrentTabId(),
  } = payload;

  // Media that arrives late while another story is being prepared is dropped
  if (selectTabState(global, tabId).storyPublisher) {
    revokePublisherUrls(source, draft);
    return undefined;
  }

  // A published story is edited without the posting check
  if (edit) {
    return updateTabState(global, {
      storyPublisher: {
        peerId, source, loadingId, edit, step: source ? 'editor' : 'loading',
      },
    }, tabId);
  }

  const blocker = getStoryPostingBlocker(global, peerId);
  if (blocker) {
    revokePublisherUrls(source, draft);
    showStoryPostingRefusal(blocker, peerId, tabId);
    return undefined;
  }

  // A failed check is never trusted later, so it is asked again
  const isAllowed = getStoryPostingCheck(global, peerId)?.type === 'allowed';
  if (!isAllowed) actions.checkCanPostStory({ peerId, tabId });
  // A refused repost shows its modal over the dark story, so the viewer closes only when the publisher opens
  if (repost) actions.closeStoryViewer({ tabId });

  const isReady = isAllowed && Boolean(source || repost);
  return updateTabState(global, {
    storyPublisher: {
      peerId,
      source,
      loadingId,
      draft,
      repost,
      caption,
      widget,
      music,
      step: isReady ? (repost ? 'settings' : 'editor') : 'loading',
    },
  }, tabId);
});

addActionHandler('openStoryDrafts', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  return updateTabState(global, { isStoryDraftsOpen: true }, tabId);
});

addActionHandler('closeStoryDrafts', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  return updateTabState(global, { isStoryDraftsOpen: undefined }, tabId);
});

addActionHandler('setStoryPublisherStep', (global, actions, payload): ActionReturnType => {
  const { step, tabId = getCurrentTabId() } = payload;
  const { storyPublisher } = selectTabState(global, tabId);
  if (!storyPublisher) return undefined;

  return updateTabState(global, {
    storyPublisher: { ...storyPublisher, step },
  }, tabId);
});

addActionHandler('setStoryPublisherMusic', (global, actions, payload): ActionReturnType => {
  const { music, tabId = getCurrentTabId() } = payload;
  const { storyPublisher } = selectTabState(global, tabId);
  if (!storyPublisher) return undefined;

  return updateTabState(global, {
    storyPublisher: { ...storyPublisher, music },
  }, tabId);
});

addActionHandler('setStoryPublisherSource', (global, actions, payload): ActionReturnType => {
  const { source, loadingId, tabId = getCurrentTabId() } = payload;
  const { storyPublisher } = selectTabState(global, tabId);
  // The publisher can be closed, or replaced by another one, while its media loads
  if (storyPublisher?.loadingId !== loadingId) {
    URL.revokeObjectURL(source.blobUrl);
    return undefined;
  }

  const { peerId, edit } = storyPublisher;
  const check = edit ? undefined : getStoryPostingCheck(global, peerId);
  // The check can expire while large media loads, then it is asked again and opens the editor itself
  if (!edit && !check) actions.checkCanPostStory({ peerId, tabId });

  const isReady = edit || check?.type === 'allowed';
  return updateTabState(global, {
    storyPublisher: {
      ...storyPublisher, source, loadingId: undefined, step: isReady ? 'editor' : storyPublisher.step,
    },
  }, tabId);
});

addActionHandler('closeStoryPublisher', (global, actions, payload): ActionReturnType => {
  const { shouldKeepSource, tabId = getCurrentTabId() } = payload || {};
  const { storyPublisher } = selectTabState(global, tabId);
  if (!storyPublisher) return undefined;

  if (!shouldKeepSource && storyPublisher.source) URL.revokeObjectURL(storyPublisher.source.blobUrl);
  if (storyPublisher.draft?.music) URL.revokeObjectURL(storyPublisher.draft.music.blobUrl);

  return updateTabState(global, {
    storyPublisher: undefined,
  }, tabId);
});

function revokePublisherUrls(source?: StoryPublisherSource, draft?: StoryPublisherDraft) {
  if (source) URL.revokeObjectURL(source.blobUrl);
  if (draft?.music) URL.revokeObjectURL(draft.music.blobUrl);
}
