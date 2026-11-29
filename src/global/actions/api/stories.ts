import type {
  ApiAttachment, ApiFormattedText, ApiInputPrivacyRules, ApiPeer,
} from '../../../api/types';
import type {
  StoryPrivacyChoice, StoryPublisherRepost, StoryPublisherSource, StoryPublishSettings, StoryUpload,
} from '../../../types';
import type { MediaEditorStoryResult, StoryWidget } from '../../../types/mediaEditor';
import type { ActionReturnType, GlobalState, ReportSection } from '../../types';
import { ApiMediaFormat } from '../../../api/types';
import { LeftColumnContent } from '../../../types';

import {
  DEBUG, JPEG_MIME_TYPE, MESSAGE_ID_REQUIRED_ERROR, VIDEO_MP4_TYPE,
} from '../../../config';
import { areDeepEqual } from '../../../util/areDeepEqual';
import { isValidProtocol } from '../../../util/browser/url';
import { getCurrentTabId } from '../../../util/establishMultitabRole';
import { fetchBlob } from '../../../util/files';
import generateUniqueId from '../../../util/generateUniqueId';
import { buildCollectionByKey, compact } from '../../../util/iteratees';
import * as mediaLoader from '../../../util/mediaLoader';
import { getServerTime } from '../../../util/serverTime';
import {
  deleteStoryDraft, getStoryDraft, getStorySource, saveStorySource,
} from '../../../util/storyDrafts';
import {
  buildStoryPublisherSource, fetchStoryShareMedia, showStoryPostingRefusal,
} from '../../../util/storyPosting';
import {
  cancelStoryUpload, generateStoryRandomId, retryStoryUpload, startStoryUpload, UPLOAD_FAILED_ERROR,
} from '../../../util/storyUploadQueue';
import { callApi } from '../../../api/gramjs';
import {
  buildApiInputPrivacyRules, getPhotoMediaHash, getStoryMediaHash, getVideoMediaHash,
} from '../../helpers';
import { getStoryPostingBlocker, getStoryPostingCheck } from '../../helpers/stories';
import { addActionHandler, getActions, getGlobal, setGlobal } from '../../index';
import {
  addChats,
  addStories,
  addStoriesForPeer,
  addStoryAlbum,
  removePeerStory,
  removeStoryPostingCheck,
  updateChatsToPostStories,
  updateLastReadStoryForPeer,
  updateLastViewedStoryForPeer,
  updatePeer,
  updatePeerProfileStory,
  updatePeerStoriesFullyLoaded,
  updatePeerStoriesHidden,
  updatePeerStory,
  updatePeerStoryViews,
  updatePeersWithStories,
  updateSentStoryReaction,
  updateStealthMode,
  updateStoriesBlocklist,
  updateStoryPostingCheck,
  updateStoryPostSettings,
  updateStoryViews,
  updateStoryViewsLoading,
} from '../../reducers';
import { updateTabState } from '../../reducers/tabs';
import {
  selectCanRepostMessageToStory,
  selectChatMessage,
  selectIsChatListPanelOpen,
  selectIsCurrentUserFrozen,
  selectIsCurrentUserPremium,
  selectPeer, selectPeerStories, selectPeerStory,
  selectPinnedStories, selectStoryRepostChat,
  selectTabState,
} from '../../selectors';
import { selectCurrentLimit } from '../../selectors/limits';
import { selectActiveStoriesCollectionId } from '../../selectors/stories';

const INFINITE_LOOP_MARKER = 100;
const FILE_REFERENCE_ERROR_PREFIX = 'FILE_REFERENCE_';

const pendingPostingCheckPeerIds = new Set<string>();

addActionHandler('loadAllStories', async (global): Promise<void> => {
  let i = 0;

  while (global.stories.hasNext) {
    if (i++ >= INFINITE_LOOP_MARKER) {
      if (DEBUG) {
        // eslint-disable-next-line no-console
        console.error('`actions/loadAllStories`: Infinite loop detected');
      }

      return;
    }

    global = getGlobal();
    const { stateHash, hasNext } = global.stories;
    if (stateHash && !hasNext) {
      return;
    }

    const result = await callApi('fetchAllStories', {
      isFirstRequest: !stateHash,
      stateHash,
    });

    if (!result) {
      return;
    }

    global = getGlobal();
    global.stories.stateHash = result.state;

    if ('peerStories' in result) {
      global = addStories(global, result.peerStories);
      global = updatePeersWithStories(global, result.peerStories);
      global = updateStealthMode(global, result.stealthMode);
      global.stories.hasNext = result.hasMore;
    }

    setGlobal(global);
  }
});

addActionHandler('loadAllHiddenStories', async (global): Promise<void> => {
  let i = 0;

  while (global.stories.hasNextInArchive) {
    if (i++ >= INFINITE_LOOP_MARKER) {
      if (DEBUG) {
        // eslint-disable-next-line no-console
        console.error('`actions/loadAllHiddenStories`: Infinite loop detected');
      }

      return;
    }

    global = getGlobal();
    const { archiveStateHash, hasNextInArchive } = global.stories;
    if (archiveStateHash && !hasNextInArchive) {
      return;
    }

    const result = await callApi('fetchAllStories', {
      isFirstRequest: !archiveStateHash,
      stateHash: archiveStateHash,
      isHidden: true,
    });

    if (!result) {
      return;
    }

    global = getGlobal();
    global.stories.archiveStateHash = result.state;

    if ('peerStories' in result) {
      global = addStories(global, result.peerStories);
      global = updatePeersWithStories(global, result.peerStories);
      global = updateStealthMode(global, result.stealthMode);
      global.stories.hasNextInArchive = result.hasMore;
    }

    setGlobal(global);
  }
});

addActionHandler('loadPeerSkippedStories', async (global, actions, payload): Promise<void> => {
  const { peerId } = payload;
  const peer = selectPeer(global, peerId);
  const peerStories = selectPeerStories(global, peerId);
  if (!peer || !peerStories) {
    return;
  }
  const skippedStoryIds = Object.values(peerStories.byId).reduce((acc, story) => {
    if (!('content' in story)) {
      acc.push(story.id);
    }

    return acc;
  }, [] as number[]);

  if (skippedStoryIds.length === 0) {
    return;
  }

  const result = await callApi('fetchPeerStoriesByIds', {
    peer,
    ids: skippedStoryIds,
  });

  if (!result) {
    return;
  }

  global = getGlobal();
  global = addStoriesForPeer(global, peerId, result.stories, result.pinnedIds);
  setGlobal(global);
});

addActionHandler('viewStory', async (global, actions, payload): Promise<void> => {
  const { peerId, storyId, tabId = getCurrentTabId() } = payload;
  const peer = selectPeer(global, peerId);
  const story = selectPeerStory(global, peerId, storyId);
  if (!peer || !story || !('content' in story)) {
    return;
  }

  global = updateLastViewedStoryForPeer(global, peerId, storyId, tabId);
  setGlobal(global);

  const serverTime = getServerTime();

  if (story.expireDate < serverTime && story.isInProfile) {
    void callApi('viewStory', { peer, storyId });
  }

  const isUnread = (global.stories.byPeerId[peerId].lastReadId || 0) < story.id;
  if (!isUnread) {
    return;
  }

  const result = await callApi('markStoryRead', {
    peer,
    storyId,
  });

  if (!result) {
    return;
  }

  global = getGlobal();
  global = updateLastReadStoryForPeer(global, peerId, storyId);
  setGlobal(global);
});

addActionHandler('deleteStory', async (global, actions, payload): Promise<void> => {
  const { peerId, storyId } = payload;

  const peer = selectPeer(global, peerId);
  if (!peer) {
    return;
  }

  const result = await callApi('deleteStory', { peer, storyId });

  if (!result) {
    return;
  }

  global = getGlobal();
  global = removePeerStory(global, peerId, storyId);
  setGlobal(global);
});

addActionHandler('toggleStoryInProfile', async (global, actions, payload): Promise<void> => {
  const { peerId, storyId, isInProfile } = payload;

  const peer = selectPeer(global, peerId);
  if (!peer) {
    return;
  }

  const story = selectPeerStory(global, peerId, storyId);
  const currentIsPinned = story && 'content' in story ? story.isInProfile : undefined;
  global = updatePeerStory(global, peerId, storyId, { isInProfile });
  global = updatePeerProfileStory(global, peerId, storyId, isInProfile);
  setGlobal(global);

  const result = await callApi('toggleStoryInProfile', { peer, storyId, isInProfile });
  if (!result?.length) {
    global = getGlobal();
    global = updatePeerStory(global, peerId, storyId, { isInProfile: currentIsPinned });
    global = updatePeerProfileStory(global, peerId, storyId, currentIsPinned);
    setGlobal(global);
  }
});

addActionHandler('toggleStoryPinnedToTop', async (global, actions, payload): Promise<void> => {
  const { peerId, storyId } = payload;
  const peer = selectPeer(global, peerId);
  const peerStories = selectPeerStories(global, peerId);
  if (!peer || !peerStories) {
    return;
  }

  const oldPinnedIds = selectPinnedStories(global, peerId)?.map((s) => s.id) || [];
  const isRemoving = oldPinnedIds.includes(storyId);
  const newPinnedIds = isRemoving ? oldPinnedIds.filter((id) => id !== storyId) : [...oldPinnedIds, storyId];

  global = getGlobal();
  global = {
    ...global,
    stories: {
      ...global.stories,
      byPeerId: {
        ...global.stories.byPeerId,
        [peerId]: {
          ...peerStories,
          pinnedIds: newPinnedIds.sort((a, b) => b - a),
        },
      },
    },
  };
  setGlobal(global);
  const result = await callApi('toggleStoryPinnedToTop', { peer, storyIds: newPinnedIds });

  if (!result) {
    global = getGlobal();
    global = {
      ...global,
      stories: {
        ...global.stories,
        byPeerId: {
          ...global.stories.byPeerId,
          [peerId]: {
            ...peerStories,
            pinnedIds: oldPinnedIds,
          },
        },
      },
    };
    setGlobal(global);
  }
});

addActionHandler('loadPeerStories', async (global, actions, payload): Promise<void> => {
  if (selectIsCurrentUserFrozen(global)) return;

  const { peerId } = payload;
  const peer = selectPeer(global, peerId);
  if (!peer) return;

  const result = await callApi('fetchPeerStories', { peer });
  if (!result) {
    return;
  }

  global = getGlobal();
  global = addStoriesForPeer(global, peerId, result.stories);
  if (result.lastReadStoryId) {
    global = updateLastReadStoryForPeer(global, peerId, result.lastReadStoryId);
  }
  setGlobal(global);
});

addActionHandler('loadPeerProfileStories', async (global, actions, payload): Promise<void> => {
  if (selectIsCurrentUserFrozen(global)) return;

  const { peerId, offsetId, tabId = getCurrentTabId() } = payload;
  const peer = selectPeer(global, peerId);
  let peerStories = selectPeerStories(global, peerId);
  if (!peer || peerStories?.isFullyLoaded) {
    return;
  }

  const selectedAlbumId = selectActiveStoriesCollectionId(global, tabId);
  if (selectedAlbumId !== 'all') {
    let albumData = peerStories?.idsByAlbumId?.[selectedAlbumId];
    if (albumData?.isFullyLoaded) {
      return;
    }

    const result = await callApi('fetchAlbumStories', {
      peer,
      albumId: selectedAlbumId,
      offset: offsetId || 0,
    });
    if (!result) {
      return;
    }

    global = getGlobal();
    global = addStoriesForPeer(global, peerId, result.stories, result.pinnedIds, false, selectedAlbumId);
    peerStories = selectPeerStories(global, peerId);

    albumData = peerStories?.idsByAlbumId?.[selectedAlbumId];
    if (Object.values(result.stories).length === 0
      || (albumData?.ids?.length && albumData.ids.length >= result.count)) {
      global = updatePeerStoriesFullyLoaded(global, peerId, true, false, selectedAlbumId);
    }
    setGlobal(global);
    return;
  }

  const result = await callApi('fetchPeerProfileStories', { peer, offsetId });
  if (!result) {
    return;
  }

  global = getGlobal();
  global = addStoriesForPeer(global, peerId, result.stories, result.pinnedIds);
  peerStories = selectPeerStories(global, peerId);
  if (Object.values(result.stories).length === 0
    || (peerStories?.profileIds?.length && peerStories?.profileIds.length >= result.count)) {
    global = updatePeerStoriesFullyLoaded(global, peerId, true);
  }

  setGlobal(global);
});

addActionHandler('loadStoriesArchive', async (global, actions, payload): Promise<void> => {
  if (selectIsCurrentUserFrozen(global)) return;

  const { peerId, offsetId } = payload;
  const peer = selectPeer(global, peerId);
  let peerStories = selectPeerStories(global, peerId);
  if (!peer || peerStories?.isArchiveFullyLoaded) return;

  const result = await callApi('fetchStoriesArchive', { peer, offsetId });
  if (!result) {
    return;
  }

  global = getGlobal();
  global = addStoriesForPeer(global, peerId, result.stories, undefined, true);

  peerStories = selectPeerStories(global, peerId);
  if (Object.values(result.stories).length === 0
    || (peerStories?.archiveIds?.length && peerStories?.archiveIds.length >= result.count)) {
    global = updatePeerStoriesFullyLoaded(global, peerId, true, true);
  }
  setGlobal(global);
});

addActionHandler('loadPeerStoriesByIds', async (global, actions, payload): Promise<void> => {
  const { peerId, storyIds } = payload;
  const peer = selectPeer(global, peerId);
  if (!peer) {
    return;
  }

  const result = await callApi('fetchPeerStoriesByIds', { peer, ids: storyIds });
  if (!result) {
    return;
  }

  global = getGlobal();
  global = addStoriesForPeer(global, peerId, result.stories);
  setGlobal(global);
});

addActionHandler('loadStoryViews', async (global, actions, payload): Promise<void> => {
  const { peerId, storyId } = payload;
  const peer = selectPeer(global, peerId);
  if (!peer) {
    return;
  }

  const result = await callApi('fetchStoriesViews', { peer, storyIds: [storyId] });

  if (!result) {
    return;
  }

  global = getGlobal();
  global = updatePeerStoryViews(global, peerId, storyId, result.views);
  setGlobal(global);
});

addActionHandler('loadStoryViewList', async (global, actions, payload): Promise<void> => {
  const {
    peerId,
    storyId,
    offset,
    areReactionsFirst,
    areJustContacts,
    query,
    limit,
    tabId = getCurrentTabId(),
  } = payload;

  const peer = selectPeer(global, peerId);
  if (!peer) {
    return;
  }

  global = updateStoryViewsLoading(global, true, tabId);
  setGlobal(global);

  const result = await callApi('fetchStoryViewList', {
    peer,
    storyId,
    offset,
    areReactionsFirst,
    areJustContacts,
    limit,
    query,
  });
  if (!result) {
    global = getGlobal();
    global = updateStoryViewsLoading(global, false, tabId);
    setGlobal(global);
    return;
  }

  global = getGlobal();
  global = updateStoryViews(global, storyId, result.views, result.nextOffset, tabId);
  setGlobal(global);
});

addActionHandler('reportStory', async (global, actions, payload): Promise<void> => {
  const {
    peerId,
    storyId,
    description = '',
    option = '',
    tabId = getCurrentTabId(),
  } = payload;
  const peer = selectPeer(global, peerId);
  if (!peer) {
    return;
  }

  const response = await callApi('reportStory', {
    peer,
    storyId,
    description,
    option,
  });

  if (!response) return;

  const { result, error } = response;

  if (error === MESSAGE_ID_REQUIRED_ERROR) {
    actions.showNotification({
      message: {
        key: 'ReportPleaseSelectMessages',
        options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
      },
      tabId,
    });
    actions.closeReportModal({ tabId });
    return;
  }

  if (!result) return;

  if (result.type === 'reported') {
    actions.showNotification({
      message: result
        ? {
          key: 'ReportPeerAlertSuccess',
          options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
        }
        : { key: 'ReportSubmitError' },
      tabId,
    });
    actions.closeReportModal({ tabId });
    return;
  }

  if (result.type === 'selectOption') {
    global = getGlobal();
    const oldSections = selectTabState(global, tabId).reportModal?.sections;
    const latestSection = oldSections?.[oldSections.length - 1];
    const selectedOption = latestSection?.type === 'options'
      ? latestSection.options.find((item) => item.option === option)
      : undefined;
    const newSection = {
      type: 'options',
      title: result.title,
      options: result.options,
      subtitle: selectedOption?.text,
    } satisfies ReportSection;
    global = updateTabState(global, {
      reportModal: {
        messageIds: [storyId],
        subject: 'story',
        peerId,
        description,
        sections: oldSections ? [...oldSections, newSection] : [newSection],
      },
    }, tabId);
    setGlobal(global);
  }

  if (result.type === 'comment') {
    global = getGlobal();
    const oldSections = selectTabState(global, tabId).reportModal?.sections;
    const latestSection = oldSections?.[oldSections.length - 1];
    const selectedOption = latestSection?.type === 'options'
      ? latestSection.options.find((item) => item.option === option)
      : undefined;
    const newSection = {
      type: 'comment',
      isOptional: result.isOptional,
      option: result.option,
      title: selectedOption?.text,
    } satisfies ReportSection;
    global = updateTabState(global, {
      reportModal: {
        messageIds: [storyId],
        description,
        peerId,
        subject: 'story',
        sections: oldSections ? [...oldSections, newSection] : [newSection],
      },
    }, tabId);
    setGlobal(global);
  }
});

addActionHandler('editStoryPrivacy', (global, actions, payload): ActionReturnType => {
  const {
    peerId,
    storyId,
    privacy,
  } = payload;

  const peer = selectPeer(global, peerId);
  if (!peer) {
    return;
  }

  const allowedIds = [...privacy.allowUserIds, ...privacy.allowChatIds];
  const blockedIds = [...privacy.blockUserIds, ...privacy.blockChatIds];
  const isNobody = privacy.visibility === 'nobody';

  const inputPrivacy = buildApiInputPrivacyRules(global, {
    visibility: privacy.visibility,
    // Story rules never include `DisallowAll`; with nobody selected, only the author sees the story
    isUnspecified: isNobody || undefined,
    allowedIds: isNobody ? (allowedIds.length ? allowedIds : [global.currentUserId!]) : [],
    blockedIds,
    botsPrivacy: 'none',
  });

  void callApi('editStoryPrivacy', {
    peer,
    id: storyId,
    privacy: inputPrivacy,
  });
});

addActionHandler('toggleStoriesHidden', async (global, actions, payload): Promise<void> => {
  const { peerId, isHidden } = payload;
  const peer = selectPeer(global, peerId);
  if (!peer) return;

  const result = await callApi('toggleStoriesHidden', { peer, isHidden });
  if (!result) return;

  global = getGlobal();
  global = updatePeerStoriesHidden(global, peerId, isHidden);
  setGlobal(global);
});

addActionHandler('loadStoriesMaxIds', async (global, actions, payload): Promise<void> => {
  const { peerIds } = payload;
  const peers = peerIds.map((peerId) => selectPeer(global, peerId)).filter(Boolean);
  if (!peers.length) return;

  const result = await callApi('fetchStoriesMaxIds', { peers });
  if (!result) return;

  const peerIdsToLoad: string[] = [];

  global = getGlobal();
  result.forEach((maxId, i) => {
    const peerId = peers[i].id;
    const hasStories = Boolean(maxId.maxId);
    const peer = selectPeer(global, peerId);
    if (peer && (peer.maxStoryId !== maxId.maxId || peer.hasStories !== hasStories)) {
      global = updatePeer(global, peerId, {
        maxStoryId: maxId.maxId,
        hasStories,
      });
    }

    if (maxId.maxId && maxId.maxId > 0) {
      peerIdsToLoad.push(peerId);
    }
  });
  setGlobal(global);

  peerIdsToLoad?.forEach((peerId) => actions.loadPeerStories({ peerId }));
});

addActionHandler('sendStoryReaction', async (global, actions, payload): Promise<void> => {
  const {
    peerId, storyId, containerId, reaction, shouldAddToRecent, tabId = getCurrentTabId(),
  } = payload;
  const peer = selectPeer(global, peerId);
  if (!peer) return;

  const story = selectPeerStory(global, peerId, storyId);
  if (!story || !('content' in story)) return;

  const previousReaction = story.sentReaction;
  global = updateSentStoryReaction(global, peerId, storyId, reaction);
  setGlobal(global);

  if (reaction) {
    actions.startActiveReaction({ containerId, reaction, tabId });
  } else {
    actions.stopActiveReaction({ containerId, tabId });
  }

  const result = await callApi('sendStoryReaction', {
    peer, storyId, reaction, shouldAddToRecent,
  });

  global = getGlobal();
  if (!result) {
    global = updateSentStoryReaction(global, peerId, storyId, previousReaction);
  }
  setGlobal(global);
});

addActionHandler('activateStealthMode', (global, actions, payload): ActionReturnType => {
  const { isForPast = true, isForFuture = true } = payload || {};

  callApi('activateStealthMode', { isForPast: isForPast || true, isForFuture: isForFuture || true });
});

addActionHandler('loadStoryAlbums', async (global, actions, payload): Promise<void> => {
  const { peerId } = payload;
  const peer = selectPeer(global, peerId);
  if (!peer) return;

  const albums = await callApi('fetchAlbums', { peer });
  if (!albums) return;

  global = getGlobal();
  global = {
    ...global,
    stories: {
      ...global.stories,
      albumsByPeerId: {
        ...global.stories.albumsByPeerId,
        [peerId]: albums,
      },
    },
  };
  setGlobal(global);
});

addActionHandler('selectStoryAlbum', (global, actions, payload): ActionReturnType => {
  const { peerId, albumId, tabId = getCurrentTabId() } = payload;

  if (albumId && peerId) {
    global = updatePeerStoriesFullyLoaded(global, peerId, false);
  }

  global = updateTabState(global, {
    selectedStoryAlbumId: albumId || undefined,
  }, tabId);

  setGlobal(global);

  actions.loadPeerProfileStories({ peerId, tabId });
});

addActionHandler('loadAlbumStories', async (global, actions, payload): Promise<void> => {
  const { peerId, albumId, offsetId } = payload;
  const peer = selectPeer(global, peerId);
  if (!peer) return;

  const result = await callApi('fetchAlbumStories', {
    peer,
    albumId,
    offset: offsetId || 0,
  });
  if (!result) return;

  global = getGlobal();
  global = addStoriesForPeer(global, peerId, result.stories, result.pinnedIds);
  setGlobal(global);
});

addActionHandler('resetSelectedStoryAlbum', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  return updateTabState(global, {
    selectedStoryAlbumId: undefined,
  }, tabId);
});

addActionHandler('checkCanPostStory', async (global, actions, payload): Promise<void> => {
  const { peerId, force, tabId = getCurrentTabId() } = payload;
  // A frozen account learns the reason from its own window, not from a failed request
  if (pendingPostingCheckPeerIds.has(peerId) || selectIsCurrentUserFrozen(global)) return;

  const cachedCheck = getStoryPostingCheck(global, peerId);
  if (cachedCheck && cachedCheck.type !== 'error' && !force) {
    advanceStoryPublisher(peerId, tabId);
    return;
  }

  const peer = selectPeer(global, peerId);
  if (!peer) return;

  // A failed or forced check is asked again, and whoever waits for the answer must not take the old one
  if (cachedCheck) {
    global = removeStoryPostingCheck(global, peerId);
    setGlobal(global);
  }

  pendingPostingCheckPeerIds.add(peerId);
  const check = await callApi('fetchCanPostStory', { peer }) ?? { type: 'error' as const };
  pendingPostingCheckPeerIds.delete(peerId);

  global = getGlobal();
  global = updateStoryPostingCheck(global, peerId, check, getServerTime());
  setGlobal(global);

  // Other tabs can wait for the same answer
  Object.values(global.byTabId).forEach(({ id }) => advanceStoryPublisher(peerId, id));
});

function advanceStoryPublisher(peerId: string, tabId: number) {
  const global = getGlobal();
  const publisher = selectTabState(global, tabId).storyPublisher;
  if (publisher?.step !== 'loading' || publisher.edit || publisher.peerId !== peerId) return;

  const check = getStoryPostingCheck(global, peerId);
  if (!check) return;

  if (check.type === 'allowed') {
    if (!publisher.source && !publisher.repost) return;

    getActions().setStoryPublisherStep({ step: publisher.repost ? 'settings' : 'editor', tabId });
    return;
  }

  getActions().closeStoryPublisher({ tabId });
  showStoryPostingRefusal(check, peerId, tabId);
}

addActionHandler('postStory', (global, actions, payload): ActionReturnType => {
  const { result, settings, tabId = getCurrentTabId() } = payload;
  const { storyPublisher, storyUploads, leftColumn } = selectTabState(global, tabId);
  const peer = selectPeer(global, settings.peerId);
  if (!storyPublisher?.source || !peer) return undefined;

  const id = generateUniqueId();
  const { draft } = storyPublisher;
  const source = storyPublisher.source;
  const attachment = buildStoryAttachment(result, source, id);
  // A blob URL is resolved when the request starts, so closing the publisher can't revoke it under the request
  const sourceMediaPromise = fetchBlob(source.blobUrl).catch(() => undefined);
  const caption = prepareStoryCaption(global, result.caption);

  global = updateTabState(global, {
    storyUploads: [...(storyUploads || []), {
      id, peerId: peer.id, state: 'preparing', progress: 0,
    }],
  }, tabId);
  if (peer.id === global.currentUserId) {
    const { peerId, albumIds, ...postSettings } = settings;
    global = updateStoryPostSettings(global, postSettings);
  }
  setGlobal(global);

  actions.closeStoryPublisher({ shouldKeepSource: result.processing ? true : undefined, tabId });
  if (leftColumn.contentKey === LeftColumnContent.ChatList && !selectIsChatListPanelOpen(global, tabId)) {
    actions.toggleStoryRibbon({ isShown: true, tabId });
  }

  startStoryUpload(id, {
    peer,
    attachment,
    isSilent: result.isSilent,
    caption,
    mediaAreas: result.mediaAreas,
    privacy: buildStoryPrivacyRules(global, peer.id, settings.privacy),
    period: settings.period,
    isPinned: settings.isPinned,
    isNoForwards: settings.isNoForwards,
    albumIds: settings.albumIds,
    music: storyPublisher.music,
  }, {
    onProgress: (progress, state) => {
      setStoryUpload(id, tabId, (upload) => ({ ...upload, progress, state }));
    },
    onDone: (storyId, mediaId, story) => {
      if (story) getActions().apiUpdate({ '@type': 'updateStory', peerId: story.peerId, story });
      setStoryUpload(id, tabId, () => undefined);
      if (storyId && !result.processing?.audio) {
        keepStorySource({
          peerId: peer.id,
          storyId,
          mediaId,
          source,
          mediaPromise: sourceMediaPromise,
          result,
          period: settings.period,
        });
      }
      if (draft) void deleteStoryDraft(draft.id);
      getActions().showNotification({ message: { key: 'StoryPosted' }, tabId });
      getActions().checkCanPostStory({ peerId: peer.id, force: true, tabId });
    },
    onError: (error, refusal) => {
      setStoryUpload(id, tabId, (upload) => ({ ...upload, state: 'failed' }));

      if (refusal && refusal.type !== 'error') {
        global = getGlobal();
        global = updateStoryPostingCheck(global, peer.id, refusal, getServerTime());
        setGlobal(global);
        showStoryPostingRefusal(refusal, peer.id, tabId);
        return;
      }

      getActions().showNotification({
        message: { key: 'StoryUploadFailedWithReason', variables: { error } },
        tabId,
      });
      getActions().checkCanPostStory({ peerId: peer.id, force: true, tabId });
    },
  });

  return undefined;
});

addActionHandler('openStoryEditor', async (global, actions, payload): Promise<void> => {
  const { peerId, storyId, tabId = getCurrentTabId() } = payload;
  const story = selectPeerStory(global, peerId, storyId);
  if (!story || !('content' in story)) return;

  const { text: caption, photo, video } = story.content;
  // The source from this browser keeps the layers while the story still has the media it was made from
  const record = await getStorySource(peerId, storyId, (photo ?? video)?.id).catch(() => undefined);
  if (record) {
    actions.openStoryPublisher({
      peerId,
      source: {
        blobUrl: URL.createObjectURL(record.media),
        mimeType: record.mimeType,
        filename: record.filename,
        size: record.media.size,
      },
      edit: { storyId, editState: record.editState, caption },
      tabId,
    });
    return;
  }

  const loadingId = generateUniqueId();
  actions.openStoryPublisher({
    peerId, edit: { storyId, caption, retainedAreas: story.mediaAreas }, loadingId, tabId,
  });
  const mediaUrl = await mediaLoader.fetch(getStoryMediaHash(story, 'download'), ApiMediaFormat.BlobUrl);
  const media = mediaUrl ? await fetchBlob(mediaUrl).catch(() => undefined) : undefined;
  if (!media) {
    failStoryMediaLoading('StoryEditLoadFailed', loadingId, tabId);
    return;
  }

  actions.setStoryPublisherSource({
    loadingId,
    // The publisher revokes its source, so the cached media gets a URL of its own
    source: {
      blobUrl: URL.createObjectURL(media),
      mimeType: video ? VIDEO_MP4_TYPE : JPEG_MIME_TYPE,
      filename: `story.${video ? 'mp4' : 'jpg'}`,
      size: media.size,
    },
    tabId,
  });
});

addActionHandler('editStory', (global, actions, payload): ActionReturnType => {
  const { result, tabId = getCurrentTabId() } = payload;
  const { storyPublisher, storyUploads } = selectTabState(global, tabId);
  const edit = storyPublisher?.edit;
  const peer = storyPublisher && selectPeer(global, storyPublisher.peerId);
  const story = edit && peer && selectPeerStory(global, peer.id, edit.storyId);
  if (!storyPublisher || !edit || !peer || !story || !('content' in story)) return undefined;

  const caption = prepareStoryCaption(global, result.caption);
  const oldCaption = story.content.text;
  const isCaptionChanged = (caption?.text || '') !== (oldCaption?.text || '')
    || !areDeepEqual(caption?.entities || [], oldCaption?.entities || []);

  if (!result.isMediaChanged) {
    actions.closeStoryPublisher({ tabId });
    if (!isCaptionChanged) return undefined;

    void callApi('editStory', { peer, storyId: edit.storyId, caption: caption ?? { text: '' } }).then((response) => {
      showStoryEditResult(response ? response.error : UPLOAD_FAILED_ERROR, tabId);
    });
    return undefined;
  }

  const id = generateUniqueId();
  const source = storyPublisher.source!;
  const attachment = buildStoryAttachment(result, source, id);
  // A blob URL is resolved when the request starts, so closing the publisher can't revoke it under the request
  const sourceMediaPromise = fetchBlob(source.blobUrl).catch(() => undefined);

  global = updateTabState(global, {
    storyUploads: [...(storyUploads || []), {
      id, peerId: peer.id, state: 'preparing', progress: 0,
    }],
  }, tabId);
  setGlobal(global);

  actions.closeStoryPublisher({ shouldKeepSource: result.processing ? true : undefined, tabId });

  startStoryUpload(id, {
    peer,
    attachment,
    isSilent: result.isSilent,
    caption,
    // Widgets made in this browser are fully known, so removing the last one clears the areas of the story
    mediaAreas: result.mediaAreas ?? (edit.editState ? [] : undefined),
    retainedAreasTransform: result.retainedAreasTransform,
    editStoryId: edit.storyId,
  }, {
    onProgress: (progress, state) => {
      setStoryUpload(id, tabId, (upload) => ({ ...upload, progress, state }));
    },
    onDone: (storyId, mediaId) => {
      setStoryUpload(id, tabId, () => undefined);
      showStoryEditResult(undefined, tabId);
      if (edit.retainedAreas?.length) return;

      keepStorySource({
        peerId: peer.id,
        storyId: edit.storyId,
        mediaId,
        source,
        mediaPromise: sourceMediaPromise,
        result,
        period: story.expireDate - getServerTime(),
      });
    },
    onError: (error) => {
      setStoryUpload(id, tabId, (upload) => ({ ...upload, state: 'failed' }));
      showStoryEditResult(error, tabId);
    },
  });

  return undefined;
});

addActionHandler('openStoryDraft', async (global, actions, payload): Promise<void> => {
  const { id, tabId = getCurrentTabId() } = payload;
  const record = await getStoryDraft(id).catch(() => undefined);
  if (!record) {
    actions.showNotification({ message: { key: 'StoryDraftLost' }, tabId });
    return;
  }

  actions.closeStoryDrafts({ tabId });
  global = getGlobal();
  const blocker = getStoryPostingBlocker(global, record.peerId);
  if (blocker) {
    showStoryPostingRefusal(blocker, record.peerId, tabId);
    return;
  }

  actions.openStoryPublisher({
    peerId: record.peerId,
    source: {
      blobUrl: URL.createObjectURL(record.media),
      mimeType: record.mimeType,
      filename: record.filename,
      size: record.media.size,
    },
    draft: {
      id,
      editState: record.editState,
      caption: record.caption,
      period: record.period,
      music: record.music && {
        audioId: record.music.audio.id,
        trim: record.music.trim,
        blobUrl: URL.createObjectURL(record.music.media),
      },
    },
    music: record.music?.audio,
    tabId,
  });
});

addActionHandler('repostStory', async (global, actions, payload): Promise<void> => {
  const { settings, tabId = getCurrentTabId() } = payload;
  const repost = selectTabState(global, tabId).storyPublisher?.repost;
  const peer = selectPeer(global, settings.peerId);
  if (!repost || !peer) return;

  actions.closeStoryPublisher({ tabId });

  const privacy = buildStoryPrivacyRules(global, peer.id, settings.privacy);
  const randomId = generateStoryRandomId();
  let result = await sendStoryRepost(peer, repost, settings, privacy, randomId);
  // A stale file reference is refreshed once, as the story may have been loaded long ago
  if (result?.error?.startsWith(FILE_REFERENCE_ERROR_PREFIX)) {
    global = getGlobal();
    const fromPeer = selectPeer(global, repost.peerId);
    const stories = fromPeer && await callApi('fetchPeerStoriesByIds', { peer: fromPeer, ids: [repost.storyId] });
    if (stories) {
      global = getGlobal();
      global = addStoriesForPeer(global, repost.peerId, stories.stories);
      setGlobal(global);
      result = await sendStoryRepost(peer, repost, settings, privacy, randomId);
    }
  }

  if (result?.refusal && result.refusal.type !== 'error') {
    global = getGlobal();
    global = updateStoryPostingCheck(global, peer.id, result.refusal, getServerTime());
    setGlobal(global);
    showStoryPostingRefusal(result.refusal, peer.id, tabId);
    return;
  }

  if (result?.isOutcomeUnknown) {
    actions.loadPeerStories({ peerId: peer.id });
    actions.showNotification({ message: { key: 'StoryMaybePosted' }, tabId });
  } else {
    actions.showNotification({
      message: !result || result.error
        ? { key: 'StoryUploadFailedWithReason', variables: { error: result?.error || UPLOAD_FAILED_ERROR } }
        : { key: 'StoryPosted' },
      tabId,
    });
  }
  actions.checkCanPostStory({ peerId: peer.id, force: true, tabId });
});

addActionHandler('createStoryAlbum', async (global, actions, payload): Promise<void> => {
  const { peerId, title, onSuccess, onError } = payload;
  const peer = selectPeer(global, peerId);
  if (!peer) return;

  const album = await callApi('createStoryAlbum', { peer, title });
  if (!album) {
    onError?.();
    return;
  }

  global = getGlobal();
  global = addStoryAlbum(global, peerId, album);
  setGlobal(global);
  onSuccess?.(album.albumId);
});

addActionHandler('shareStoryFromWebApp', async (global, actions, payload): Promise<void> => {
  const {
    mediaUrl, text, widgetLink, tabId = getCurrentTabId(),
  } = payload;
  if (selectTabState(global, tabId).storyPublisher) return;

  const peerId = global.currentUserId!;
  const blocker = getStoryPostingBlocker(global, peerId);
  if (blocker) {
    showStoryPostingRefusal(blocker, peerId, tabId);
    return;
  }

  // A link widget is a Premium feature and takes only https links
  const widget: StoryWidget | undefined = widgetLink && selectIsCurrentUserPremium(global)
    && isValidProtocol(widgetLink.url, ['https'])
    ? { type: 'link', url: widgetLink.url, name: widgetLink.name }
    : undefined;

  const loadingId = generateUniqueId();
  actions.openStoryPublisher({
    peerId, caption: text ? { text } : undefined, widget, loadingId, tabId,
  });

  const file = await fetchStoryShareMedia(mediaUrl).catch(() => undefined);
  const source = file && buildStoryPublisherSource(file);
  if (!source) {
    failStoryMediaLoading('StoryShareFailed', loadingId, tabId);
    return;
  }

  actions.setStoryPublisherSource({ source, loadingId, tabId });
});

addActionHandler('openMessageStoryPublisher', async (global, actions, payload): Promise<void> => {
  const { chatId, messageId, tabId = getCurrentTabId() } = payload;
  const message = selectChatMessage(global, chatId, messageId);
  if (!message || !selectCanRepostMessageToStory(global, message)) return;

  const chat = selectStoryRepostChat(global, message)!;
  const postId = chat.id === chatId ? messageId : message.forwardInfo!.fromMessageId!;

  if (selectTabState(global, tabId).storyPublisher) return;

  const peerId = global.currentUserId!;
  const blocker = getStoryPostingBlocker(global, peerId);
  if (blocker) {
    showStoryPostingRefusal(blocker, peerId, tabId);
    return;
  }

  const loadingId = generateUniqueId();
  actions.openStoryPublisher({
    peerId,
    widget: {
      type: 'channelPost', chatId: chat.id, accessHash: chat.accessHash, messageId: postId, title: chat.title,
    },
    loadingId,
    tabId,
  });

  // The post media is put on the frame as a photo; a video gives its preview frame
  const { photo, video } = message.content;
  const hash = photo ? getPhotoMediaHash(photo, 'full') : getVideoMediaHash(video!, 'preview');
  const mediaUrl = hash && await mediaLoader.fetch(hash, ApiMediaFormat.BlobUrl);
  const media = mediaUrl ? await fetchBlob(mediaUrl).catch(() => undefined) : undefined;
  if (!media) {
    failStoryMediaLoading('StoryShareFailed', loadingId, tabId);
    return;
  }

  actions.setStoryPublisherSource({
    loadingId,
    source: {
      blobUrl: URL.createObjectURL(media),
      mimeType: JPEG_MIME_TYPE,
      filename: 'post.jpg',
      size: media.size,
    },
    tabId,
  });
});

addActionHandler('loadChatsToPostStories', async (): Promise<void> => {
  const chats = await callApi('fetchChatsToPostStories');
  if (!chats) return;

  let global = getGlobal();
  global = addChats(global, buildCollectionByKey(chats, 'id'));
  global = updateChatsToPostStories(global, chats.map(({ id }) => id));
  setGlobal(global);
});

// `contacts.setBlocked` replaces the whole list, so every page is loaded before the list can be edited
addActionHandler('loadStoriesBlocklist', async (): Promise<void> => {
  const blockedIds: string[] = [];
  let totalCount = Infinity;

  while (blockedIds.length < totalCount) {
    const result = await callApi('fetchBlockedUsers', { isOnlyStories: true, offset: blockedIds.length });
    if (!result) return;
    if (!result.blockedIds.length) break;

    blockedIds.push(...result.blockedIds);
    totalCount = result.totalCount;
  }

  let global = getGlobal();
  global = updateStoriesBlocklist(global, blockedIds);
  setGlobal(global);
});

addActionHandler('saveStoriesBlocklist', async (global, actions, payload): Promise<void> => {
  const { userIds } = payload;
  const previousIds = global.stories.blockedIds || [];
  const peers = userIds.map((id) => selectPeer(global, id)).filter(Boolean);

  const result = await callApi('setStoriesBlocklist', {
    peers,
    limit: Math.max(previousIds.length, peers.length),
  });
  if (!result) return;

  global = getGlobal();
  global = updateStoriesBlocklist(global, userIds);
  setGlobal(global);
});

addActionHandler('retryStoryUpload', (global, actions, payload): ActionReturnType => {
  const { id } = payload;
  retryStoryUpload(id);
});

addActionHandler('removeStoryUpload', (global, actions, payload): ActionReturnType => {
  const { id, tabId = getCurrentTabId() } = payload;
  cancelStoryUpload(id);
  setStoryUpload(id, tabId, () => undefined);
});

function setStoryUpload(id: string, tabId: number, update: (upload: StoryUpload) => StoryUpload | undefined) {
  let global = getGlobal();
  const uploads = selectTabState(global, tabId).storyUploads;
  if (!uploads?.some((upload) => upload.id === id)) return;

  const newUploads = compact(uploads.map((upload) => (upload.id === id ? update(upload) : upload)));
  global = updateTabState(global, { storyUploads: newUploads.length ? newUploads : undefined }, tabId);
  setGlobal(global);
}

function buildStoryAttachment(
  result: MediaEditorStoryResult, source: StoryPublisherSource, uniqueId: string,
): ApiAttachment {
  const {
    photo, processing, outputSize, outputDuration, previewBlob, editState, attachedStickers,
  } = result;

  if (photo) {
    return {
      blobUrl: URL.createObjectURL(photo),
      filename: 'story.jpg',
      mimeType: processing ? source.mimeType : 'image/jpeg',
      size: photo.size,
      quick: outputSize,
      sourceBlobUrl: processing ? source.blobUrl : undefined,
      editState: processing ? editState : undefined,
      videoProcessing: processing,
      attachedStickers,
      uniqueId,
    };
  }

  return {
    blobUrl: source.blobUrl,
    filename: source.filename,
    mimeType: source.mimeType,
    size: source.size,
    quick: { ...outputSize, duration: outputDuration },
    previewBlobUrl: previewBlob ? URL.createObjectURL(previewBlob) : undefined,
    editState,
    videoProcessing: processing,
    attachedStickers,
    uniqueId,
  };
}

function sendStoryRepost(
  peer: ApiPeer,
  repost: StoryPublisherRepost,
  settings: StoryPublishSettings,
  privacy: ApiInputPrivacyRules,
  randomId: string,
) {
  const global = getGlobal();
  const fromPeer = selectPeer(global, repost.peerId);
  const story = selectPeerStory(global, repost.peerId, repost.storyId);
  if (!fromPeer || !story || !('content' in story)) return undefined;

  return callApi('postStory', {
    peer,
    media: { type: 'repost', photo: story.content.photo, video: story.content.video },
    privacy,
    period: settings.period,
    isPinned: settings.isPinned,
    isNoForwards: settings.isNoForwards,
    albumIds: settings.albumIds,
    music: story.music,
    fwdFrom: { peer: fromPeer, storyId: repost.storyId },
    randomId,
  });
}

function showStoryEditResult(error: string | undefined, tabId: number) {
  getActions().showNotification({
    message: error ? { key: 'StoryUploadFailedWithReason', variables: { error } } : { key: 'StoryEdited' },
    tabId,
  });
}

function failStoryMediaLoading(key: 'StoryEditLoadFailed' | 'StoryShareFailed', loadingId: string, tabId: number) {
  const global = getGlobal();
  if (selectTabState(global, tabId).storyPublisher?.loadingId !== loadingId) return;

  getActions().closeStoryPublisher({ tabId });
  getActions().showNotification({ message: { key }, tabId });
}

// The source lets the story be edited later with its layers; without free space only that is lost
function keepStorySource({
  peerId, storyId, mediaId, source, mediaPromise, result, period,
}: {
  peerId: string;
  storyId: number;
  mediaId?: string;
  source: StoryPublisherSource;
  mediaPromise: Promise<Blob | undefined>;
  result: MediaEditorStoryResult;
  period: number;
}) {
  const date = getServerTime();

  mediaPromise.then((media) => media && saveStorySource({
    peerId,
    storyId,
    mediaId,
    date,
    expiresAt: date + period,
    media,
    mimeType: source.mimeType,
    filename: source.filename,
    editState: { document: result.editState.document, undoStack: [], redoStack: [] },
    caption: result.caption,
    period,
    thumbnail: result.previewBlob,
  })).catch(() => undefined);
}

function prepareStoryCaption<T extends GlobalState>(global: T, caption?: ApiFormattedText) {
  if (!caption?.text.trim()) return undefined;

  const text = Array.from(caption.text).slice(0, selectCurrentLimit(global, 'storyCaptionLength')).join('');
  const { storiesEntities } = global.appConfig;
  const canFormat = storiesEntities === 'enabled'
    || (storiesEntities === 'premium' && selectIsCurrentUserPremium(global));
  const entities = canFormat
    ? caption.entities?.filter(({ offset }) => offset < text.length).map((entity) => ({
      ...entity,
      length: Math.min(entity.length, text.length - entity.offset),
    }))
    : undefined;

  return { text, entities };
}

function buildStoryPrivacyRules<T extends GlobalState>(global: T, peerId: string, privacy: StoryPrivacyChoice) {
  if (peerId !== global.currentUserId) {
    return buildApiInputPrivacyRules(global, {
      visibility: 'everybody', allowedIds: [], blockedIds: [], botsPrivacy: 'none',
    });
  }

  const { visibility } = privacy;
  return buildApiInputPrivacyRules(global, {
    visibility,
    // Story rules never include `DisallowAll`; with nobody selected, only the author sees the story
    isUnspecified: visibility === 'nobody' || undefined,
    allowedIds: visibility === 'nobody'
      ? (privacy.selectedIds.length ? privacy.selectedIds : [global.currentUserId])
      : [],
    blockedIds: visibility === 'everybody' ? privacy.excludedEveryoneIds
      : visibility === 'contacts' ? privacy.excludedContactIds : [],
    botsPrivacy: 'none',
  });
}
