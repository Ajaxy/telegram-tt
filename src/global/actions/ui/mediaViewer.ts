import type { ApiMessage } from '../../../api/types';
import type { PlaybackMediaType } from '../../../types';
import type { ActionReturnType } from '../../types';
import { MAIN_THREAD_ID } from '../../../api/types';
import { MediaViewerOrigin } from '../../../types';

import { getCurrentTabId } from '../../../util/establishMultitabRole';
import { omit } from '../../../util/iteratees';
import { getFeedMediaKind } from '../../helpers/feed';
import { getMessageReplyInfo } from '../../helpers/replies';
import { addActionHandler } from '../../index';
import { updateTabState } from '../../reducers/tabs';
import {
  selectChatMessage, selectChatMessageOrEphemeral, selectFullWebPageFromMessage, selectReplyMessage, selectTabState,
} from '../../selectors';
import { selectTimestampableMedia } from '../../selectors/media';

addActionHandler('openMediaViewer', (global, actions, payload): ActionReturnType => {
  const {
    chatId, threadId = MAIN_THREAD_ID, messageId, timestamp, mediaIndex, isAvatarView, isSponsoredMessage, origin,
    isNewsFeedPost, withDynamicLoading, standaloneMedia, pageMedia, tabId = getCurrentTabId(),
  } = payload;

  const tabState = selectTabState(global, tabId);

  const message = chatId && messageId && (origin === MediaViewerOrigin.Inline || origin === MediaViewerOrigin.Album)
    ? selectChatMessage(global, chatId, messageId) : undefined;
  const mediaKind = message && getFeedMediaKind(message, selectFullWebPageFromMessage(global, message));
  if (message && mediaKind) {
    actions.reportFeedMessageEvent({
      chatId: message.chatId,
      threadId: payload.threadId,
      messageId: message.id,
      action: 'open_media',
      kind: mediaKind,
      tabId,
    });
  }

  return updateTabState(global, {
    mediaViewer: {
      ...tabState.mediaViewer,
      chatId,
      threadId,
      messageId,
      mediaIndex: mediaIndex || 0,
      isAvatarView,
      isSponsoredMessage,
      isNewsFeedPost,
      origin,
      standaloneMedia,
      pageMedia,
      isHidden: false,
      withDynamicLoading,
      timestamp,
      shouldLandInMediaEditor: undefined,
    },
    forwardMessages: {},
    isShareMessageModalShown: false,
  }, tabId);
});

addActionHandler('closeMediaViewer', (global, actions, payload): ActionReturnType => {
  const { shouldLandInMediaEditor, tabId = getCurrentTabId() } = payload || {};
  const {
    volume, isMuted, playbackRate, isHidden,
  } = selectTabState(global, tabId).mediaViewer;

  return updateTabState(global, {
    mediaViewer: {
      volume,
      isMuted,
      isHidden,
      playbackRate,
      shouldLandInMediaEditor,
    },
  }, tabId);
});

addActionHandler('openMediaFromTimestamp', (global, actions, payload): ActionReturnType => {
  const {
    chatId, messageId, threadId, timestamp, tabId = getCurrentTabId(),
  } = payload;

  const message = selectChatMessageOrEphemeral(global, chatId, messageId);
  if (!message) return;

  const replyInfo = getMessageReplyInfo(message);
  const replyMessage = selectReplyMessage(global, message);

  const messageMedia = selectTimestampableMedia(global, message);
  const maxMessageDuration = messageMedia?.duration;
  if (maxMessageDuration) {
    if (maxMessageDuration <= timestamp) return;

    if (messageMedia.mediaType === 'video') {
      actions.openMediaViewer({
        chatId,
        messageId,
        threadId,
        origin: message.isEphemeral ? MediaViewerOrigin.Ephemeral : MediaViewerOrigin.Inline,
        timestamp,
        tabId,
      });
      return;
    }

    actions.openAudioPlayer({
      item: {
        type: 'message', chatId, threadId: threadId ?? MAIN_THREAD_ID, messageId,
      },
      source: {
        type: 'chat', chatId, threadId: threadId ?? MAIN_THREAD_ID, mediaType: getPlaybackMediaType(message),
      },
      timestamp,
      tabId,
    });
    return;
  }

  const replyMessageMedia = replyMessage ? selectTimestampableMedia(global, replyMessage) : undefined;
  const maxReplyMessageDuration = replyMessageMedia?.duration;
  if (!maxReplyMessageDuration || maxReplyMessageDuration <= timestamp) return;

  if (replyMessageMedia.mediaType === 'video') {
    actions.openMediaViewer({
      chatId: replyMessage!.chatId,
      messageId: replyMessage!.id,
      threadId: replyInfo?.replyToTopId,
      origin: MediaViewerOrigin.Inline,
      timestamp,
      tabId,
    });
    return;
  }

  actions.openAudioPlayer({
    item: {
      type: 'message',
      chatId: replyMessage!.chatId,
      threadId: replyInfo?.replyToTopId ?? MAIN_THREAD_ID,
      messageId: replyMessage!.id,
    },
    source: {
      type: 'chat',
      chatId: replyMessage!.chatId,
      threadId: replyInfo?.replyToTopId ?? MAIN_THREAD_ID,
      mediaType: getPlaybackMediaType(replyMessage!),
    },
    timestamp,
    tabId,
  });
});

addActionHandler('updateLastPlaybackTimestamp', (global, actions, payload): ActionReturnType => {
  const { chatId, messageId, timestamp } = payload;

  const currentChatPlaybacks = global.messages.playbackByChatId[chatId]?.byId || {};

  if (!timestamp) {
    return {
      ...global,
      messages: {
        ...global.messages,
        playbackByChatId: {
          ...global.messages.playbackByChatId,
          [chatId]: {
            byId: omit(currentChatPlaybacks, [messageId]),
          },
        },
      },
    };
  }

  return {
    ...global,
    messages: {
      ...global.messages,
      playbackByChatId: {
        ...global.messages.playbackByChatId,
        [chatId]: {
          byId: {
            ...currentChatPlaybacks,
            [messageId]: timestamp,
          },
        },
      },
    },
  };
});

addActionHandler('setMediaViewerVolume', (global, actions, payload): ActionReturnType => {
  const {
    volume,
    tabId = getCurrentTabId(),
  } = payload;

  return updateTabState(global, {
    mediaViewer: {
      ...selectTabState(global, tabId).mediaViewer,
      volume,
      isMuted: false,
    },
  }, tabId);
});

addActionHandler('setMediaViewerPlaybackRate', (global, actions, payload): ActionReturnType => {
  const {
    playbackRate,
    tabId = getCurrentTabId(),
  } = payload;

  global = {
    ...global,
    mediaViewer: {
      ...global.mediaViewer,
      lastPlaybackRate: playbackRate,
    },
  };

  return updateTabState(global, {
    mediaViewer: {
      ...selectTabState(global, tabId).mediaViewer,
      playbackRate,
    },
  }, tabId);
});

addActionHandler('setMediaViewerMuted', (global, actions, payload): ActionReturnType => {
  const {
    isMuted,
    tabId = getCurrentTabId(),
  } = payload;

  return updateTabState(global, {
    mediaViewer: {
      ...selectTabState(global, tabId).mediaViewer,
      isMuted,
    },
  }, tabId);
});

addActionHandler('setMediaViewerHidden', (global, actions, payload): ActionReturnType => {
  const { isHidden, tabId = getCurrentTabId() } = payload;

  return updateTabState(global, {
    mediaViewer: {
      ...selectTabState(global, tabId).mediaViewer,
      isHidden,
    },
  }, tabId);
});

function getPlaybackMediaType(message: ApiMessage): PlaybackMediaType {
  const { voice, video } = message.content;

  return voice || video?.isRound ? 'voice' : 'audio';
}
