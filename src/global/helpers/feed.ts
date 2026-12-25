import type {
  ApiChat, ApiFeedPosition, ApiFeedSettings, ApiFeedSurface, ApiMessage, ApiSponsoredMessage, ApiWebPage,
} from '../../api/types';
import type {
  NewsFeedAds, NewsFeedPage, NewsFeedPageType, TabState,
} from '../types';

import { NEWS_FEED_RELOAD_AFTER } from '../../config';
import { getRawPeerId, isChannelId, isUserId } from '../../util/entities/ids';
import {
  getSearchResultKey, parseSearchResultKey, type SearchResultKey,
} from '../../util/keys/searchResultKey';
import { isChatChannel } from './chats';

export function getIsNewsFeedAddedChannel(chat?: ApiChat) {
  return Boolean(chat && isChatChannel(chat) && (!chat.isNotJoined || chat.isInNews));
}

// The sources decide which posts Added holds
export function areFeedSourcesEqual(settings: ApiFeedSettings, other: ApiFeedSettings) {
  return Boolean(settings.shouldExcludeArchive) === Boolean(other.shouldExcludeArchive)
    && settings.filterIds.length === other.filterIds.length
    && settings.filterIds.every((id) => other.filterIds.includes(id));
}

export function getIsNewsFeedPageExpired(page: NewsFeedPage) {
  return page.leftAt !== undefined && Date.now() - page.leftAt >= NEWS_FEED_RELOAD_AFTER;
}

export function buildFeedPositionFromMessage(message: ApiMessage): ApiFeedPosition {
  return {
    date: message.date,
    chatId: message.chatId,
    messageId: message.id,
  };
}

// Posts of one second order by peer, as raw ids within a peer type, then by message id
export function isFeedPositionGreater(position: ApiFeedPosition, other?: ApiFeedPosition) {
  if (!other) return true;
  if (position.date !== other.date) return position.date > other.date;
  if (position.chatId !== other.chatId) {
    const type = getPeerTypeOrder(position.chatId);
    const otherType = getPeerTypeOrder(other.chatId);

    return type !== otherType ? type > otherType : getRawPeerId(position.chatId) > getRawPeerId(other.chatId);
  }

  return position.messageId > other.messageId;
}

function getPeerTypeOrder(peerId: string) {
  return isUserId(peerId) ? 0 : isChannelId(peerId) ? 2 : 1;
}

export function mergeNewsFeedMessages(
  page: NewsFeedPage,
  messages: ApiMessage[],
  getMessage: (key: SearchResultKey) => ApiMessage | undefined,
  isPrepend?: boolean,
  groupIdByKey?: Record<SearchResultKey, string>,
) {
  const items = page.items.slice();
  const newItems: NewsFeedPage['items'] = [];
  const groupKeysByKey: Record<SearchResultKey, SearchResultKey[]> = { ...page.groupKeysByKey };
  const knownKeys = new Set<SearchResultKey>();
  const mainKeyByGroup: Record<string, SearchResultKey> = {};

  items.forEach((item) => {
    if (item === 'interests') return;

    knownKeys.add(item);
    const message = getMessage(item);
    if (message?.groupedId) {
      mainKeyByGroup[`${message.chatId}_${message.groupedId}`] = item;
    }
  });
  const mainKeyByKey: Record<SearchResultKey, SearchResultKey> = {};
  Object.entries(groupKeysByKey).forEach(([mainKey, keys]) => keys.forEach((key) => {
    knownKeys.add(key);
    mainKeyByKey[key] = mainKey as SearchResultKey;
  }));

  // A server group has no `groupedId` to find its card by, so its repeated members name the card for the new ones.
  // Cards it spans become one, in place of the first
  const knownKeysByGroup: Record<string, SearchResultKey[]> = {};
  messages.forEach((message) => {
    const key = getSearchResultKey(message);
    const groupId = groupIdByKey?.[key];
    if (groupId && knownKeys.has(key)) (knownKeysByGroup[groupId] ??= []).push(key);
  });
  Object.entries(knownKeysByGroup).forEach(([groupId, keys]) => {
    const mainKeys = Array.from(new Set(keys.map((key) => mainKeyByKey[key] ?? key)))
      .filter((key) => items.includes(key))
      .sort((a, b) => items.indexOf(a) - items.indexOf(b));
    if (!mainKeys.length) return;

    let [mainKey] = mainKeys;
    if (mainKeys.length > 1) {
      const groupKeys = mainKeys.flatMap((key) => groupKeysByKey[key] || [key])
        .sort((a, b) => parseSearchResultKey(a)[1] - parseSearchResultKey(b)[1]);
      const newMainKey = getNewsFeedGroupMainKey(groupKeys, getMessage);

      mainKeys.forEach((key) => delete groupKeysByKey[key]);
      groupKeysByKey[newMainKey] = groupKeys;
      // Later slots go first, as the new main key can be one of them
      mainKeys.slice(1).forEach((key) => items.splice(items.indexOf(key), 1));
      items[items.indexOf(mainKey)] = newMainKey;
      groupKeys.forEach((key) => {
        mainKeyByKey[key] = newMainKey;
      });
      Object.keys(mainKeyByGroup).forEach((id) => {
        if (mainKeys.includes(mainKeyByGroup[id])) mainKeyByGroup[id] = newMainKey;
      });
      mainKey = newMainKey;
    }
    mainKeyByGroup[groupId] = mainKey;
  });

  let addedCount = 0;

  messages.forEach((message) => {
    const key = getSearchResultKey(message);
    if (knownKeys.has(key)) return;

    knownKeys.add(key);
    addedCount++;

    const groupId = groupIdByKey?.[key] || getNewsFeedGroupId(message);
    const mainKey = groupId ? mainKeyByGroup[groupId] : undefined;
    if (!groupId || !mainKey) {
      newItems.push(key);
      if (groupId) mainKeyByGroup[groupId] = key;
      return;
    }

    const groupKeys = [...(groupKeysByKey[mainKey] || [mainKey]), key]
      .sort((a, b) => parseSearchResultKey(a)[1] - parseSearchResultKey(b)[1]);
    const newMainKey = getNewsFeedGroupMainKey(groupKeys, getMessage);

    delete groupKeysByKey[mainKey];
    groupKeysByKey[newMainKey] = groupKeys;
    // Other server groups of the card name it by its main key too
    Object.keys(mainKeyByGroup).forEach((id) => {
      if (mainKeyByGroup[id] === mainKey) mainKeyByGroup[id] = newMainKey;
    });
    mainKeyByGroup[groupId] = newMainKey;

    if (newMainKey !== mainKey) {
      const list = items.includes(mainKey) ? items : newItems;
      list[list.indexOf(mainKey)] = newMainKey;
    }
  });

  return {
    items: isPrepend ? [...newItems, ...items] : [...items, ...newItems],
    groupKeysByKey,
    addedCount,
  };
}

export function removeNewsFeedKeys(
  page: NewsFeedPage,
  shouldRemove: (key: SearchResultKey) => boolean,
  getMessage: (key: SearchResultKey) => ApiMessage | undefined,
) {
  const groupKeysByKey: Record<SearchResultKey, SearchResultKey[]> = { ...page.groupKeysByKey };
  let isChanged = false;

  const items = page.items.flatMap((item) => {
    if (item === 'interests') return [item];

    const groupKeys = groupKeysByKey[item] || [item];
    const keys = groupKeys.filter((key) => !shouldRemove(key));
    if (keys.length === groupKeys.length) return [item];

    isChanged = true;
    delete groupKeysByKey[item];
    if (!keys.length) return [];

    const mainKey = getNewsFeedGroupMainKey(keys, getMessage);
    if (keys.length > 1) groupKeysByKey[mainKey] = keys;

    return [mainKey];
  });

  return isChanged ? { items, groupKeysByKey } : undefined;
}

function getNewsFeedGroupId(message: ApiMessage) {
  return message.groupedId ? `${message.chatId}_${message.groupedId}` : undefined;
}

// The server's message group is one card even when its messages carry no album id of their own
export function buildNewsFeedGroupIds(groups: ApiMessage[][]) {
  const groupIdByKey: Record<SearchResultKey, string> = {};
  groups.forEach((messages) => {
    if (messages.length < 2) return;

    const keys = messages.map(getSearchResultKey);
    // Groups that share a post are one group, under the id the earlier one got
    const overlappingIds = new Set(keys.map((key) => groupIdByKey[key]).filter(Boolean));
    const groupId = overlappingIds.values().next().value
      || messages.map(getNewsFeedGroupId).find(Boolean) || `feed_${keys[0]}`;
    Object.entries(groupIdByKey).forEach(([key, id]) => {
      if (overlappingIds.has(id)) groupIdByKey[key as SearchResultKey] = groupId;
    });
    keys.forEach((key) => {
      groupIdByKey[key] = groupId;
    });
  });

  return groupIdByKey;
}

function getNewsFeedGroupMainKey(
  groupKeys: SearchResultKey[], getMessage: (key: SearchResultKey) => ApiMessage | undefined,
) {
  return groupKeys.find((key) => getMessage(key)?.content.text?.text) || groupKeys[0];
}

export function getNewsFeedMessageKeys(newsFeed: TabState['newsFeed']) {
  return [newsFeed.forYou, newsFeed.added, newsFeed.search].flatMap(({ items, groupKeysByKey }) => (
    items.flatMap((item) => (item === 'interests' ? [] : groupKeysByKey?.[item] || [item]))
  ));
}

export const NEWS_FEED_SURFACES: Record<NewsFeedPageType, ApiFeedSurface> = {
  forYou: 'feed',
  added: 'added',
  search: 'search',
};

export function getFeedMediaKind(message: ApiMessage, webPage?: ApiWebPage) {
  const {
    photo, video, voice, audio, document, sticker,
  } = message.content;
  if (sticker) return undefined;
  if (voice) return 'voice';

  const fullWebPage = webPage?.webpageType === 'full' ? webPage : undefined;
  const anyVideo = video || fullWebPage?.video;
  if (anyVideo) return anyVideo.isRound ? 'round' : anyVideo.isGif ? 'gif' : 'video';
  if (photo || fullWebPage?.photo) return 'photo';
  if (audio || document || fullWebPage?.audio || fullWebPage?.document) return 'document';

  return undefined;
}

export function placeNewsFeedAds(posts: SearchResultKey[], ads: NewsFeedAds) {
  const { messages, anchorByRandomId = {} } = ads;
  const indexByKey = new Map(posts.map((key, index) => [key, index]));
  const adByIndex = new Map<number, ApiSponsoredMessage>();
  const seen = messages.filter(({ randomId }) => anchorByRandomId[randomId]);

  seen.forEach((ad) => {
    const index = indexByKey.get(anchorByRandomId[ad.randomId].key);
    if (index !== undefined && !adByIndex.has(index)) adByIndex.set(index, ad);
  });
  seen.forEach((ad) => {
    const { key, keyAbove } = anchorByRandomId[ad.randomId];
    const index = !indexByKey.has(key) && keyAbove ? indexByKey.get(keyAbove) : undefined;
    if (index !== undefined && !adByIndex.has(index)) adByIndex.set(index, ad);
  });

  const between = ads.postsBetween !== undefined ? Math.max(1, ads.postsBetween) : undefined;
  const first = ads.firstAfterPosts ?? between;
  if (first === undefined) return adByIndex;

  const seenIndices = Array.from(adByIndex.keys());
  // A seen ad whose posts are both gone, as after a pull that replaces them, takes a slot again
  const placed = new Set(Array.from(adByIndex.values()));
  const pending = messages.filter((ad) => !placed.has(ad));
  for (let slot = Math.max(1, first) - 1; slot < posts.length && pending.length; slot += between) {
    const isFarFromSeen = between
      ? seenIndices.every((index) => Math.abs(index - slot) >= between) : !seenIndices.length;
    if (!adByIndex.has(slot) && isFarFromSeen) adByIndex.set(slot, pending.shift()!);
    if (!between) break;
  }

  return adByIndex;
}
