import { addCallback } from '../../../lib/teact/teactn';

import type { ApiFeedAttribution, ApiFeedEvent, ApiFeedSurface } from '../../../api/types';
import type { ActionReturnType, GlobalState, NewsFeedPageType } from '../../types';
import { MAIN_THREAD_ID } from '../../../api/types';

import { getCurrentTabId } from '../../../util/establishMultitabRole';
import { buildSearchResultKey } from '../../../util/keys/searchResultKey';
import { getServerTime } from '../../../util/serverTime';
import { callApi } from '../../../api/gramjs';
import { isChatChannel, selectTabBrowserState } from '../../helpers';
import { NEWS_FEED_SURFACES } from '../../helpers/feed';
import { addActionHandler, getGlobal, setGlobal } from '../../index';
import { updateNewsFeed } from '../../reducers';
import {
  selectChat,
  selectChatMessage,
  selectCurrentMessageList,
  selectFeedPlace,
  selectFeedPostTarget,
  selectFeedVisitAttribution,
  selectNewsFeedRecommendation,
  selectTabState,
} from '../../selectors';

type TimedActionCover = 'away' | 'viewer' | 'player' | 'browser' | 'chat';

type FeedEventDraft = Omit<ApiFeedEvent, 'eventTime'>;

type TimedAction = {
  event: FeedEventDraft;
  eventTime: number;
  startedAt: number;
  cover: TimedActionCover;
  tabId: number;
  chatId: string;
  messageId: number;
  tapChatId?: string;
  isInNewsFeed?: boolean;
  isSeen?: boolean;
};

type NewsFeedPostClick = {
  page: NewsFeedPageType;
  chatId: string;
  messageId: number;
  messageIds: number[];
  at: number;
};

const TIMED_ACTION_LIMIT = 60 * 60 * 1000;
const UNTIMED_TOUCH_DELAY = 1000;
const VISIT_BACKGROUND_LIMIT = 5 * 60 * 1000;
const NEWS_FEED_POST_CLICK_LIMIT = 1000;

let timedAction: TimedAction | undefined;
let timedActionTimeout: number | undefined;
let hiddenAt: number | undefined;
// An expanded News post's bubble reports its actions as a chat would, so they are told apart by the click
let newsFeedPostClick: NewsFeedPostClick | undefined;

addActionHandler('reportNewsFeedEvent', (global, actions, payload): ActionReturnType => {
  const {
    page, chatId, messageId, action, kind, tabId = getCurrentTabId(),
  } = payload;

  const chat = selectChat(global, chatId);
  endTimedAction();
  if (!chat) return;

  sendFeedEvent({
    chat,
    messageId,
    action,
    kind,
    surface: NEWS_FEED_SURFACES[page],
    attribution: selectNewsFeedPostAttribution(global, page, chatId, messageId, tabId),
  });
});

addActionHandler('markNewsFeedPostClick', (global, actions, payload): ActionReturnType => {
  newsFeedPostClick = { ...payload, at: Date.now() };
});

addActionHandler('reportFeedMessageEvent', (global, actions, payload): ActionReturnType => {
  const {
    chatId, messageId, action, kind, isPlayback, tabId = getCurrentTabId(),
  } = payload;
  const currentMessageList = selectCurrentMessageList(global, tabId);
  const threadId = payload.threadId
    ?? (currentMessageList?.chatId === chatId ? currentMessageList.threadId : MAIN_THREAD_ID);
  const post = takeNewsFeedPostClick(chatId, messageId);
  const place = post ? NEWS_FEED_SURFACES[post.page] : selectFeedPlace(global, chatId, threadId);
  if (!place) return;

  const attribution = post ? selectNewsFeedPostAttribution(global, post.page, post.chatId, post.messageId, tabId)
    : place === 'channel' ? selectFeedVisitAttribution(global, chatId, messageId, tabId) : undefined;

  if (action === 'open_channel') {
    reportForwardHeaderOpen(global, chatId, threadId, messageId, place, attribution);
    return;
  }

  const postChat = post && selectChat(global, post.chatId);
  const target = post
    ? postChat && { chat: postChat, messageId: post.messageId }
    : selectFeedPostTarget(global, chatId, messageId, place);
  if (!target) return;
  // `handleMediaClick` may open the viewer twice for one tap
  if (timedAction?.chatId === chatId && timedAction.messageId === messageId && timedAction.event.action === action) {
    return;
  }

  beginTimedAction({
    event: {
      ...target, action, kind, surface: place, attribution,
    },
    cover: action === 'open_iv' ? 'browser'
      : action === 'open_media' ? (isPlayback ? 'player' : 'viewer')
        : kind === 'in_app' ? 'chat' : 'away',
    tabId,
    chatId,
    messageId,
    tapChatId: currentMessageList?.chatId,
    isInNewsFeed: Boolean(post),
  });
});

addActionHandler('reportFeedChannelRecommendationOpen', (global, actions, payload): ActionReturnType => {
  const chat = selectChat(global, payload.chatId);
  endTimedAction();
  if (!chat) return;

  sendFeedEvent({
    chat,
    messageId: 0,
    action: 'open_channel',
    surface: 'channel_rec',
  });
});

addActionHandler('reportFeedListView', (global, actions, payload): ActionReturnType => {
  const {
    chatId, messageId, durationMs, eventTime,
  } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) return;

  sendFeedEvent({
    chat,
    messageId,
    action: 'list_view',
    surface: 'chat_list',
    durationMs,
  }, eventTime);
});

function reportForwardHeaderOpen<T extends GlobalState>(
  global: T,
  chatId: string,
  threadId: number | string,
  messageId: number,
  place: ApiFeedSurface,
  attribution?: ApiFeedAttribution,
) {
  if (place === 'saved') return;
  // Opening the thread's top post only scrolls to it
  if (place === 'discussion' && messageId === threadId) return;

  const { fromId: sourceId, channelPostId } = selectChatMessage(global, chatId, messageId)?.forwardInfo || {};
  if (!sourceId || sourceId === chatId) return;

  const source = selectChat(global, sourceId);
  if (!source || !isChatChannel(source)) return;

  const chat = selectChat(global, chatId);
  endTimedAction();
  sendFeedEvent({
    chat: source,
    messageId: channelPostId || 0,
    action: 'open_channel',
    surface: place,
    attribution,
    via: chat && { peer: chat, messageId },
  });
}

function selectNewsFeedPostAttribution<T extends GlobalState>(
  global: T, page: NewsFeedPageType, chatId: string, messageId: number, tabId: number,
): ApiFeedAttribution | undefined {
  const recommendation = selectNewsFeedRecommendation(global, page, buildSearchResultKey(chatId, messageId), tabId);

  return recommendation && { recommendation, role: 'preview' };
}

function takeNewsFeedPostClick(chatId: string, messageId: number) {
  const click = newsFeedPostClick;
  newsFeedPostClick = undefined;
  if (!click || Date.now() - click.at > NEWS_FEED_POST_CLICK_LIMIT) return undefined;

  return click.chatId === chatId && click.messageIds.includes(messageId) ? click : undefined;
}

function sendFeedEvent(event: FeedEventDraft, eventTime = getServerTime()) {
  void callApi('reportFeedEvent', { event: { ...event, eventTime } });
}

function beginTimedAction(action: Omit<TimedAction, 'eventTime' | 'startedAt'>) {
  endTimedAction();

  timedAction = { ...action, eventTime: getServerTime(), startedAt: Date.now() };
  timedActionTimeout = window.setTimeout(() => {
    timedAction!.isSeen = true;
    endTimedAction();
  }, TIMED_ACTION_LIMIT);
}

function endTimedAction() {
  if (!timedAction) return;

  const {
    event, eventTime, startedAt, isSeen,
  } = timedAction;
  timedAction = undefined;
  window.clearTimeout(timedActionTimeout);

  const durationMs = isSeen ? Math.min(Date.now() - startedAt, TIMED_ACTION_LIMIT) : undefined;
  sendFeedEvent({ ...event, durationMs }, eventTime);
}

function checkTimedAction<T extends GlobalState>(global: T) {
  if (!timedAction) return;

  if (getIsTimedActionCovered(global, timedAction)) {
    timedAction.isSeen = true;
    return;
  }

  if (timedAction.isSeen || !getIsTapPlaceShown(global, timedAction)) {
    endTimedAction();
  }
}

function getIsTapPlaceShown<T extends GlobalState>(global: T, { tabId, tapChatId, isInNewsFeed }: TimedAction) {
  const tabState = selectTabState(global, tabId);
  if (isInNewsFeed && !tabState.newsFeed.isOpen) return false;

  return selectCurrentMessageList(global, tabId)?.chatId === tapChatId;
}

function getIsTimedActionCovered<T extends GlobalState>(global: T, action: TimedAction) {
  const {
    cover, tabId, chatId, messageId,
  } = action;
  const tabState = selectTabState(global, tabId);

  switch (cover) {
    case 'viewer':
      return Boolean(tabState.mediaViewer.chatId);
    case 'player': {
      // shortcut: a paused play still counts until the player closes, track the playback state if that skews durations
      const { activeItem } = tabState.audioPlayer;
      return activeItem?.type === 'message' && activeItem.chatId === chatId && activeItem.messageId === messageId;
    }
    case 'browser': {
      const { isModalOpen, modalState } = selectTabBrowserState(tabState);
      return isModalOpen && modalState !== 'minimized';
    }
    case 'chat':
      // The reader does not come back to a closed feed, so the chat covers nothing anymore
      if (action.isInNewsFeed && !tabState.newsFeed.isOpen) return false;
      return getIsWindowAway() || !getIsTapPlaceShown(global, action);
    default:
      return getIsWindowAway();
  }
}

function getIsWindowAway() {
  return document.hidden || !document.hasFocus();
}

function handleWindowChange() {
  const global = getGlobal();
  checkTimedAction(global);
}

function handleVisibilityChange() {
  handleWindowChange();

  if (document.hidden) {
    hiddenAt = Date.now();
    return;
  }

  const isLongAway = hiddenAt !== undefined && Date.now() - hiddenAt > VISIT_BACKGROUND_LIMIT;
  hiddenAt = undefined;

  let global = getGlobal();
  const tabId = getCurrentTabId();
  if (isLongAway && selectTabState(global, tabId).newsFeed.visit) {
    global = updateNewsFeed(global, { visit: undefined }, tabId);
    setGlobal(global);
  }
}

function handlePointerDown() {
  if (!timedAction || timedAction.isSeen || Date.now() - timedAction.startedAt < UNTIMED_TOUCH_DELAY) return;
  const global = getGlobal();
  // Confirming the link in `SafeLinkModal` is part of the action
  if (selectTabState(global, timedAction.tabId).safeLinkModalUrl) return;

  endTimedAction();
}

window.addEventListener('focus', handleWindowChange);
window.addEventListener('blur', handleWindowChange);
document.addEventListener('visibilitychange', handleVisibilityChange);
document.addEventListener('pointerdown', handlePointerDown, { capture: true });

addCallback(checkTimedAction);
