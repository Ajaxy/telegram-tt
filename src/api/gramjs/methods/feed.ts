import { Api as GramJs } from '../../../lib/gramjs';
import { RPCError } from '../../../lib/gramjs/errors';
import { generateRandomBytes, readBigIntFromBuffer } from '../../../lib/gramjs/Helpers';

import type {
  ApiChat, ApiFeedAttribution, ApiFeedEvent, ApiFeedEventVia, ApiFeedPosition, ApiFeedSourcesSettings,
  ApiPeer,
} from '../../types';

import { buildApiFormattedText } from '../apiBuilders/common';
import {
  buildApiFeedItem, buildApiFeedPosition, buildApiFeedSettings, buildApiInterestCategory,
} from '../apiBuilders/feed';
import { buildApiMessage, buildApiSponsoredMessage } from '../apiBuilders/messages';
import { getApiChatIdFromMtpPeer } from '../apiBuilders/peers';
import {
  buildInputChannel, buildInputChannelFromLocalDb, buildInputFeedPosition, buildInputPeer, buildInputPeerFromLocalDb,
  buildMtpPeerId, DEFAULT_PRIMITIVES,
} from '../gramjsBuilders';
import { invokeRequest } from './client';

export async function fetchFeed({
  offsetPosition,
  limit,
  sources,
}: {
  offsetPosition?: ApiFeedPosition;
  limit: number;
  // Saves the sources of Added
  sources?: ApiFeedSourcesSettings;
}) {
  const result = await invokeRequest(new GramJs.feed.GetFeed({
    // The saved `filter_ids` replace it
    filterId: 0,
    settings: sources && new GramJs.FeedSourcesSettings({
      excludeArchive: sources.shouldExcludeArchive || undefined,
      filterIds: sources.filterIds,
    }),
    offsetPosition: offsetPosition && buildInputFeedPosition(offsetPosition),
    addOffset: DEFAULT_PRIMITIVES.INT,
    limit,
    hash: DEFAULT_PRIMITIVES.BIGINT,
  }));

  if (!result) return undefined;

  const settings = buildApiFeedSettings(result.settings);
  if (result instanceof GramJs.feed.FeedMessagesNotModified) {
    return { settings, messages: [] };
  }

  return {
    settings,
    messages: result.messages.map(buildApiMessage).filter(Boolean),
    minPosition: result.minPosition && buildApiFeedPosition(result.minPosition),
    readMaxPosition: result.readMaxPosition && buildApiFeedPosition(result.readMaxPosition),
  };
}

// A left channel is in News while the server still lists the user in it. Undefined when the server can't tell
export async function fetchIsChannelInNews({ chat }: { chat: ApiChat }) {
  try {
    const result = await invokeRequest(new GramJs.channels.GetParticipant({
      channel: buildInputChannel(chat.id, chat.accessHash),
      participant: new GramJs.InputPeerSelf(),
    }), {
      shouldThrow: true,
    });

    return result ? true : undefined;
  } catch (err) {
    if (err instanceof RPCError && err.errorMessage === 'USER_NOT_PARTICIPANT') return false;
    return undefined;
  }
}

export function readFeed({ maxPosition }: { maxPosition: ApiFeedPosition }) {
  return invokeRequest(new GramJs.feed.ReadFeed({
    filterId: 0,
    maxPosition: buildInputFeedPosition(maxPosition),
  }), {
    shouldReturnTrue: true,
  });
}

export async function fetchForYouFeed({
  limit, query, isRefresh,
}: { limit: number; query?: string; isRefresh?: boolean }) {
  const result = await invokeRequest(new GramJs.feed.GetForYou({ limit, query, refresh: isRefresh || undefined }));

  if (!result) {
    return undefined;
  }

  return {
    items: result.items.map(buildApiFeedItem).filter(Boolean),
    recommendationId: result.recommendationId?.toString(),
  };
}

export async function fetchFeedSponsoredMessages({ isForYou }: { isForYou?: boolean }) {
  const result = await invokeRequest(new GramJs.feed.GetSponsoredMessages({ forYou: isForYou || undefined }));
  if (!result || result instanceof GramJs.messages.SponsoredMessagesEmpty) return undefined;

  return {
    messages: result.messages.map((message) => buildApiSponsoredMessage(message, '')).filter(Boolean),
    firstAfterPosts: result.firstAfterPosts,
    postsBetween: result.postsBetween,
  };
}

export async function fetchInterestCategories() {
  const result = await invokeRequest(new GramJs.feed.GetInterestCategories({
    hash: DEFAULT_PRIMITIVES.BIGINT,
  }));

  if (!result || result instanceof GramJs.feed.InterestCategoriesNotModified) {
    return undefined;
  }

  return {
    categories: result.categories.map(buildApiInterestCategory),
    selectedIds: result.selected,
  };
}

export function setInterestCategories({ categoryIds }: { categoryIds: number[] }) {
  return invokeRequest(new GramJs.feed.SetInterestCategories({ categoryIds }));
}

export async function fetchFeedSettings() {
  const result = await invokeRequest(new GramJs.feed.GetSettings());

  return result && buildApiFeedSettings(result);
}

export async function setFeedSelectedTab({ isAdded }: { isAdded: boolean }) {
  const result = await invokeRequest(new GramJs.feed.SetSelectedTab({ openAdded: isAdded }));

  return result && buildApiFeedSettings(result);
}

export async function setFeedExpandedView({ isExpanded }: { isExpanded: boolean }) {
  const result = await invokeRequest(new GramJs.feed.SetExpandedView({ expandedView: isExpanded }));

  return result && buildApiFeedSettings(result);
}

// Without a target language the translation turns off, while omitted exceptions stay as saved
export async function setFeedForYouSettings({
  translateToLang, doNotTranslateLangs,
}: {
  translateToLang?: string;
  doNotTranslateLangs?: string[];
}) {
  const result = await invokeRequest(new GramJs.feed.SetForYouSettings({ translateToLang, doNotTranslateLangs }));

  return result && buildApiFeedSettings(result);
}

// Results keep the order of `posts`, with an empty text for a post that could not be translated
export async function translateFeedPosts({
  posts, toLanguageCode,
}: {
  posts: { chat: ApiChat; messageId: number }[];
  toLanguageCode: string;
}) {
  const inputPosts = posts.map(({ chat, messageId }) => {
    const peer = buildFeedInputPeer(chat);
    return peer && new GramJs.InputFeedPost({ peer, msgId: messageId });
  }).filter(Boolean);
  if (inputPosts.length !== posts.length) return undefined;

  const result = await invokeRequest(new GramJs.feed.TranslatePosts({ posts: inputPosts, toLang: toLanguageCode }));

  return result?.result.map(buildApiFormattedText);
}

export async function fetchFeedHiddenChannels({ offset, limit }: { offset: string; limit: number }) {
  const result = await invokeRequest(new GramJs.feed.GetHiddenChannels({ offset, limit }));
  if (!result) return undefined;

  return {
    chatIds: result.items.map(({ peer }) => getApiChatIdFromMtpPeer(peer)),
    count: result.count,
    nextOffset: result.nextOffset || undefined,
  };
}

export function setFeedChannelHidden({ chat, isHidden }: { chat: ApiChat; isHidden: boolean }) {
  const channel = chat.accessHash ? buildInputChannel(chat.id, chat.accessHash) : buildInputChannelFromLocalDb(chat.id);
  if (!channel) return undefined;

  return invokeRequest(new GramJs.feed.SetChannelHidden({ channel, hidden: isHidden }));
}

export function rateFeedPost({ chat, messageId, isLike }: { chat: ApiChat; messageId: number; isLike: boolean }) {
  const params = { peer: buildInputPeer(chat.id, chat.accessHash), msgId: messageId };

  return invokeRequest(isLike ? new GramJs.feed.LikePost(params) : new GramJs.feed.DislikePost(params));
}

export function buildFeedInputPeer(chat: ApiChat, via?: ApiFeedEventVia) {
  const peer = buildPeer(chat);
  if (peer || !via) return peer;

  const viaPeer = buildPeer(via.peer);
  if (!viaPeer) return undefined;

  return new GramJs.InputPeerChannelFromMessage({
    peer: viaPeer,
    msgId: via.messageId,
    channelId: buildMtpPeerId(chat.id, 'channel'),
  });
}

function buildPeer({ id, accessHash }: ApiPeer) {
  return accessHash ? buildInputPeer(id, accessHash) : buildInputPeerFromLocalDb(id);
}

// The rank goes only with an answer's id, as rank 0 means a post outside any answer
export function buildFeedAttributionFields(attribution?: ApiFeedAttribution) {
  const id = attribution?.recommendation?.id;

  return {
    recommendationId: id ? BigInt(id) : undefined,
    recommendationRank: id ? attribution.recommendation!.rank : undefined,
    recommendationRole: attribution?.role,
  };
}

export function reportFeedEvent({ event }: { event: ApiFeedEvent }) {
  const peer = buildFeedInputPeer(event.chat, event.via);
  if (!peer) return;

  // No outbox: GramJS resends after a reconnect and waits out floods
  void invokeRequest(new GramJs.messages.ReportFeedEvents({
    events: [new GramJs.InputFeedEvent({
      peer,
      msgId: event.messageId,
      action: event.action,
      surface: event.surface,
      kind: event.kind,
      durationMs: event.durationMs,
      eventTime: event.eventTime,
      // Must be positive, the server dedupes by it
      randomId: readBigIntFromBuffer(generateRandomBytes(7), true, false) + 1n,
      ...buildFeedAttributionFields(event.attribution),
    })],
  }), { shouldIgnoreErrors: true });
}
