import { Api as GramJs } from '../../../lib/gramjs';
import { generateRandomBytes, readBigIntFromBuffer } from '../../../lib/gramjs/Helpers';

import type {
  ApiChat, ApiFeedAttribution, ApiFeedEvent, ApiFeedEventVia, ApiFeedPosition, ApiPeer,
} from '../../types';

import { buildApiFeedItem, buildApiFeedPosition, buildApiInterestCategory } from '../apiBuilders/feed';
import { buildApiMessage, buildApiSponsoredMessage } from '../apiBuilders/messages';
import {
  buildInputFeedPosition, buildInputPeer, buildInputPeerFromLocalDb, buildMtpPeerId, DEFAULT_PRIMITIVES,
} from '../gramjsBuilders';
import { invokeRequest } from './client';

export async function fetchFeed({
  offsetPosition,
  limit,
}: {
  offsetPosition?: ApiFeedPosition;
  limit: number;
}) {
  const result = await invokeRequest(new GramJs.feed.GetFeed({
    filterId: 0,
    offsetPosition: offsetPosition && buildInputFeedPosition(offsetPosition),
    addOffset: DEFAULT_PRIMITIVES.INT,
    limit,
    hash: DEFAULT_PRIMITIVES.BIGINT,
  }));

  if (!result || result instanceof GramJs.feed.FeedMessagesNotModified) {
    return undefined;
  }

  return {
    messages: result.messages.map(buildApiMessage).filter(Boolean),
    minPosition: result.minPosition && buildApiFeedPosition(result.minPosition),
    readMaxPosition: result.readMaxPosition && buildApiFeedPosition(result.readMaxPosition),
  };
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
