import { Api as GramJs } from '../../../lib/gramjs';
import { RPCError } from '../../../lib/gramjs/errors';

import type {
  ApiAttachment,
  ApiAudio,
  ApiError,
  ApiFormattedText,
  ApiInputPrivacyRules,
  ApiInputStoryMediaArea,
  ApiMediaAreaTransform,
  ApiOnProgress,
  ApiPeer,
  ApiPeerStories,
  ApiPhoto,
  ApiReaction,
  ApiStealthMode,
  ApiStory,
  ApiStoryAlbum,
  ApiStoryPostingCheck,
  ApiStoryPostingRefusal,
  ApiTypeStory,
  ApiVideo,
} from '../../types';

import { MESSAGE_ID_REQUIRED_ERROR } from '../../../config';
import { buildCollectionByCallback, compact } from '../../../util/iteratees';
import { getIsMediaAreaVisible, transformMediaAreaCoordinates } from '../../../util/storyMediaAreas';
import { STORY_LIST_LIMIT } from '../../../limits';
import { buildApiChatFromPreview } from '../apiBuilders/chats';
import { buildApiReportResult } from '../apiBuilders/messages';
import { buildApiPeerId, getApiChatIdFromMtpPeer } from '../apiBuilders/peers';
import {
  buildApiMediaAreaCoordinates,
  buildApiPeerStories,
  buildApiStealthMode,
  buildApiStory,
  buildApiStoryAlbum,
  buildApiStoryView,
  buildApiStoryViews,
} from '../apiBuilders/stories';
import {
  buildInputChannelFromLocalDb,
  buildInputDocument,
  buildInputMediaArea,
  buildInputPeer,
  buildInputPhoto,
  buildInputPrivacyRules,
  buildInputReaction,
  buildInputUser,
  buildMediaAreaCoordinates,
  buildMtpMessageEntity,
  DEFAULT_PRIMITIVES,
} from '../gramjsBuilders';
import { addStoryToLocalDb } from '../helpers/localDb';
import { deserializeBytes } from '../helpers/misc';
import { uploadAttachment } from '../helpers/uploadMedia';
import { dispatchErrorUpdate, invokeRequest } from './client';

const BAD_REQUEST_ERROR_CODE = 400;
const SERVER_ERROR_CODE = 500;

export async function fetchAllStories({
  stateHash,
  isFirstRequest = false,
  isHidden = false,
}: {
  isFirstRequest?: boolean;
  stateHash?: string;
  isHidden?: boolean;
}): Promise<
  undefined
  | { state: string; stealthMode: ApiStealthMode }
  | {
    peerStories: Record<string, ApiPeerStories>;
    hasMore?: true;
    state: string;
    stealthMode: ApiStealthMode;
  }> {
  const params: ConstructorParameters<typeof GramJs.stories.GetAllStories>[0] = isFirstRequest
    ? (isHidden ? { hidden: true } : {})
    : { state: stateHash, next: true, ...(isHidden && { hidden: true }) };
  const result = await invokeRequest(new GramJs.stories.GetAllStories(params));

  if (!result) {
    return undefined;
  }

  if (result instanceof GramJs.stories.AllStoriesNotModified) {
    return {
      state: result.state,
      stealthMode: buildApiStealthMode(result.stealthMode),
    };
  }

  const allUserStories = result.peerStories.reduce<Record<string, ApiPeerStories>>((acc, peerStories) => {
    const peerId = getApiChatIdFromMtpPeer(peerStories.peer);
    const stories = buildApiPeerStories(peerStories);
    const { profileIds, orderedIds, lastUpdatedAt } = Object.values(stories).reduce<
      {
        profileIds: number[];
        orderedIds: number[];
        lastUpdatedAt?: number;
      }
    >((dataAcc, story) => {
      if ('isInProfile' in story && story.isInProfile) {
        dataAcc.profileIds.push(story.id);
      }
      if (!('isDeleted' in story)) {
        dataAcc.orderedIds.push(story.id);
        dataAcc.lastUpdatedAt = Math.max(story.date, dataAcc.lastUpdatedAt || 0);
      }

      return dataAcc;
    }, {
      profileIds: [],
      orderedIds: [],
      lastUpdatedAt: undefined,
    });

    if (orderedIds.length === 0) {
      return acc;
    }

    acc[peerId] = {
      byId: stories,
      orderedIds,
      profileIds,
      lastUpdatedAt,
      lastReadId: peerStories.maxReadId,
    };

    return acc;
  }, {});

  // Add after building stories to avoid overwriting repair info
  result.peerStories.forEach((peerStories) => (
    peerStories.stories.forEach((story) => addStoryToLocalDb(story, getApiChatIdFromMtpPeer(peerStories.peer)))
  ));

  return {
    peerStories: allUserStories,
    hasMore: result.hasMore,
    state: result.state,
    stealthMode: buildApiStealthMode(result.stealthMode),
  };
}

export async function fetchPeerStories({
  peer,
}: {
  peer: ApiPeer;
}) {
  const result = await invokeRequest(new GramJs.stories.GetPeerStories({
    peer: buildInputPeer(peer.id, peer.accessHash),
  }));

  if (!result) {
    return undefined;
  }

  const stories = buildCollectionByCallback(result.stories.stories, (story) => (
    [story.id, buildApiStory(peer.id, story)]
  ));

  // Add after building stories to avoid overwriting repair info
  result.stories.stories.forEach((story) => addStoryToLocalDb(story, peer.id));

  return {
    stories,
    lastReadStoryId: result.stories.maxReadId,
  };
}

export function fetchPeerProfileStories({
  peer,
  offsetId = DEFAULT_PRIMITIVES.INT,
}: {
  peer: ApiPeer;
  offsetId?: number;
}) {
  return fetchCommonStoriesRequest({
    method: new GramJs.stories.GetPinnedStories({
      peer: buildInputPeer(peer.id, peer.accessHash),
      offsetId,
      limit: STORY_LIST_LIMIT,
    }),
    peerId: peer.id,
  });
}

export function fetchStoriesArchive({
  peer,
  offsetId = DEFAULT_PRIMITIVES.INT,
}: {
  peer: ApiPeer;
  offsetId?: number;
}) {
  return fetchCommonStoriesRequest({
    method: new GramJs.stories.GetStoriesArchive({
      peer: peer && buildInputPeer(peer.id, peer.accessHash),
      offsetId,
      limit: STORY_LIST_LIMIT,
    }),
    peerId: peer.id,
  });
}

export async function fetchPeerStoriesByIds({ peer, ids }: { peer: ApiPeer; ids: number[] }) {
  const request = new GramJs.stories.GetStoriesByID({
    peer: buildInputPeer(peer.id, peer.accessHash),
    id: ids,
  });
  let result;

  try {
    result = await invokeRequest(request, { shouldThrow: true });
  } catch (err) {
    if (err instanceof RPCError && err.errorMessage === 'CHANNEL_PRIVATE') {
      return {
        stories: buildDeletedStories(peer.id, ids),
      };
    }

    dispatchErrorUpdate(err as Error, request);
    return undefined;
  }

  if (!result) {
    return undefined;
  }

  const stories = ids.reduce<Record<number, ApiTypeStory>>((acc, id) => {
    const story = result.stories.find(({ id: currentId }) => currentId === id);
    if (story) {
      acc[id] = buildApiStory(peer.id, story);
    } else {
      acc[id] = {
        id,
        peerId: peer.id,
        isDeleted: true,
      };
    }

    return acc;
  }, {});

  // Add after building stories to avoid overwriting repair info
  result.stories.forEach((story) => addStoryToLocalDb(story, peer.id));

  return {
    pinnedIds: result.pinnedToTop,
    stories,
  };
}

function buildDeletedStories(peerId: string, ids: number[]): Record<number, ApiTypeStory> {
  return ids.reduce<Record<number, ApiTypeStory>>((acc, id) => {
    acc[id] = {
      id,
      peerId,
      isDeleted: true,
    };

    return acc;
  }, {});
}

export function viewStory({ peer, storyId }: { peer: ApiPeer; storyId: number }) {
  return invokeRequest(new GramJs.stories.IncrementStoryViews({
    peer: buildInputPeer(peer.id, peer.accessHash),
    id: [storyId],
  }));
}

export function markStoryRead({ peer, storyId }: { peer: ApiPeer; storyId: number }) {
  return invokeRequest(new GramJs.stories.ReadStories({
    peer: buildInputPeer(peer.id, peer.accessHash),
    maxId: storyId,
  }));
}

export function deleteStory({ peer, storyId }: { peer: ApiPeer; storyId: number }) {
  return invokeRequest(new GramJs.stories.DeleteStories({
    peer: buildInputPeer(peer.id, peer.accessHash),
    id: [storyId],
  }));
}

// `undefined` when no answer came, so the delete can be tried again
export async function deleteCanceledStory({ peer, storyId }: { peer: ApiPeer; storyId: number }) {
  try {
    const result = await invokeRequest(new GramJs.stories.DeleteStories({
      peer: buildInputPeer(peer.id, peer.accessHash),
      id: [storyId],
    }), { shouldThrow: true });
    if (!result) return undefined;

    return { isDeleted: result.includes(storyId) };
  } catch (err) {
    return getIsRefusedByServer(err) ? { isDeleted: false } : undefined;
  }
}

export function toggleStoryInProfile({
  peer, storyId, isInProfile,
}: {
  peer: ApiPeer; storyId: number; isInProfile?: boolean;
}) {
  return invokeRequest(new GramJs.stories.TogglePinned({
    peer: buildInputPeer(peer.id, peer.accessHash),
    id: [storyId],
    pinned: Boolean(isInProfile),
  }));
}

export function toggleStoryPinnedToTop({
  peer, storyIds,
}: {
  peer: ApiPeer; storyIds: number[];
}) {
  return invokeRequest(new GramJs.stories.TogglePinnedToTop({
    peer: buildInputPeer(peer.id, peer.accessHash),
    id: storyIds,
  }));
}

export async function fetchStoryViewList({
  peer,
  storyId,
  areJustContacts,
  query,
  areReactionsFirst,
  limit = STORY_LIST_LIMIT,
  offset = DEFAULT_PRIMITIVES.STRING,
}: {
  peer: ApiPeer;
  storyId: number;
  areJustContacts?: true;
  areReactionsFirst?: true;
  query?: string;
  limit?: number;
  offset?: string;
}) {
  const result = await invokeRequest(new GramJs.stories.GetStoryViewsList({
    peer: buildInputPeer(peer.id, peer.accessHash),
    id: storyId,
    justContacts: areJustContacts,
    q: query,
    reactionsFirst: areReactionsFirst,
    limit,
    offset,
  }));

  if (!result) {
    return undefined;
  }

  const views = result.views.map(buildApiStoryView).filter(Boolean);

  return {
    views,
    nextOffset: result.nextOffset,
    reactionsCount: result.reactionsCount,
    viewsCount: result.count,
  };
}

export async function fetchStoriesViews({
  peer,
  storyIds,
}: {
  peer: ApiPeer;
  storyIds: number[];
}) {
  const result = await invokeRequest(new GramJs.stories.GetStoriesViews({
    peer: buildInputPeer(peer.id, peer.accessHash),
    id: storyIds,
  }));

  if (!result?.views[0]) {
    return undefined;
  }

  const views = buildApiStoryViews(result.views[0]);

  return {
    views,
  };
}

export async function fetchStoryLink({ peer, storyId }: { peer: ApiPeer; storyId: number }) {
  const result = await invokeRequest(new GramJs.stories.ExportStoryLink({
    peer: buildInputPeer(peer.id, peer.accessHash),
    id: storyId,
  }));

  if (!result) {
    return undefined;
  }

  return result.link;
}

export async function reportStory({
  peer,
  storyId,
  description,
  option,
}: {
  peer: ApiPeer; storyId: number; description: string; option: string;
}) {
  try {
    const result = await invokeRequest(new GramJs.stories.Report({
      peer: buildInputPeer(peer.id, peer.accessHash),
      id: [storyId],
      option: deserializeBytes(option),
      message: description,
    }), { shouldThrow: true });

    if (!result) return undefined;

    return { result: buildApiReportResult(result), error: undefined };
  } catch (err: any) {
    const errorMessage = (err as ApiError).message;

    if (errorMessage === MESSAGE_ID_REQUIRED_ERROR) {
      return {
        result: undefined,
        error: errorMessage,
      };
    }

    throw err;
  }
}

export function editStoryPrivacy({
  peer,
  id,
  privacy,
}: {
  peer: ApiPeer;
  id: number;
  privacy: ApiInputPrivacyRules;
}) {
  return invokeRequest(new GramJs.stories.EditStory({
    peer: buildInputPeer(peer.id, peer.accessHash),
    id,
    privacyRules: buildInputPrivacyRules(privacy),
  }), {
    shouldReturnTrue: true,
  });
}

export function toggleStoriesHidden({
  peer,
  isHidden,
}: {
  peer: ApiPeer;
  isHidden: boolean;
}) {
  return invokeRequest(new GramJs.stories.TogglePeerStoriesHidden({
    peer: buildInputPeer(peer.id, peer.accessHash),
    hidden: isHidden,
  }));
}

export function fetchStoriesMaxIds({
  peers,
}: {
  peers: ApiPeer[];
}) {
  return invokeRequest(new GramJs.stories.GetPeerMaxIDs({
    id: peers.map((peer) => buildInputPeer(peer.id, peer.accessHash)),
  }), { shouldIgnoreErrors: true });
}

async function fetchCommonStoriesRequest({ method, peerId }: {
  method: GramJs.stories.GetPinnedStories | GramJs.stories.GetStoriesArchive;
  peerId: string;
}) {
  const result = await invokeRequest(method);

  if (!result) {
    return undefined;
  }

  const stories = buildCollectionByCallback(result.stories, (story) => (
    [story.id, buildApiStory(peerId, story)]
  ));

  // Add after building stories to avoid overwriting repair info
  result.stories.forEach((story) => addStoryToLocalDb(story, peerId));

  return {
    count: result.count,
    stories,
    pinnedIds: result.pinnedToTop,
  };
}

export function sendStoryReaction({
  peer, storyId, reaction, shouldAddToRecent,
}: {
  peer: ApiPeer;
  storyId: number;
  reaction?: ApiReaction;
  shouldAddToRecent?: boolean;
}) {
  return invokeRequest(new GramJs.stories.SendReaction({
    reaction: reaction ? buildInputReaction(reaction) : new GramJs.ReactionEmpty(),
    peer: buildInputPeer(peer.id, peer.accessHash),
    storyId,
    ...(shouldAddToRecent && { addToRecent: true }),
  }), {
    shouldReturnTrue: true,
  });
}

export function activateStealthMode({
  isForPast,
  isForFuture,
}: {
  isForPast?: true;
  isForFuture?: true;
}) {
  return invokeRequest(new GramJs.stories.ActivateStealthMode({
    past: isForPast,
    future: isForFuture,
  }), {
    shouldReturnTrue: true,
  });
}

export async function createStoryAlbum({ peer, title }: { peer: ApiPeer; title: string }) {
  const result = await invokeRequest(new GramJs.stories.CreateAlbum({
    peer: buildInputPeer(peer.id, peer.accessHash),
    title,
    stories: [],
  }));

  return result && buildApiStoryAlbum(result);
}

export async function fetchAlbums({
  peer,
}: {
  peer: ApiPeer;
}): Promise<ApiStoryAlbum[] | undefined> {
  const result = await invokeRequest(new GramJs.stories.GetAlbums({
    peer: buildInputPeer(peer.id, peer.accessHash),
    hash: DEFAULT_PRIMITIVES.BIGINT,
  }));

  if (!result || result instanceof GramJs.stories.AlbumsNotModified) {
    return undefined;
  }

  return result.albums.map(buildApiStoryAlbum);
}

export async function fetchAlbumStories({
  peer,
  albumId,
  offset = 0,
  limit = STORY_LIST_LIMIT,
}: {
  peer: ApiPeer;
  albumId: number;
  offset?: number;
  limit?: number;
}): Promise<{
  stories: Record<number, ApiTypeStory>;
  pinnedIds?: number[];
  count: number;
} | undefined> {
  const result = await invokeRequest(new GramJs.stories.GetAlbumStories({
    peer: buildInputPeer(peer.id, peer.accessHash),
    albumId,
    offset,
    limit,
  }));

  if (!result) {
    return undefined;
  }

  const stories = buildCollectionByCallback(result.stories, (story) => (
    [story.id, buildApiStory(peer.id, story)]
  ));

  result.stories.forEach((story) => {
    if (story && story instanceof GramJs.StoryItem) {
      addStoryToLocalDb(story, peer.id);
    }
  });

  return {
    stories,
    pinnedIds: result.pinnedToTop,
    count: result.count,
  };
}

const STORY_FLOOD_WEEKLY_ERROR_PREFIX = 'STORY_SEND_FLOOD_WEEKLY_';
const STORY_FLOOD_MONTHLY_ERROR_PREFIX = 'STORY_SEND_FLOOD_MONTHLY_';
const STORY_LIVE_ALREADY_ERROR_PREFIX = 'STORY_LIVE_ALREADY_';

type StoryMediaInput = {
  type: 'upload';
  attachment: ApiAttachment;
  isSilent?: boolean;
} | {
  type: 'repost';
  photo?: ApiPhoto;
  video?: ApiVideo;
};

export async function fetchCanPostStory({ peer }: { peer: ApiPeer }): Promise<ApiStoryPostingCheck | undefined> {
  try {
    const result = await invokeRequest(new GramJs.stories.CanSendStory({
      peer: buildInputPeer(peer.id, peer.accessHash),
    }), { shouldThrow: true });
    if (!result) return undefined;

    return result.countRemains > 0 ? { type: 'allowed' } : { type: 'countLimit' };
  } catch (err) {
    return buildStoryPostingCheckFromError(getErrorMessage(err));
  }
}

// Replaces the whole list, so `limit` covers both the old and the new list
export function setStoriesBlocklist({ peers, limit }: { peers: ApiPeer[]; limit: number }) {
  return invokeRequest(new GramJs.contacts.SetBlocked({
    myStoriesFrom: true,
    id: peers.map((peer) => buildInputPeer(peer.id, peer.accessHash)),
    limit,
  }));
}

// The weather bot answers an inline query at a point with the emoji as the title and degrees Celsius as the text
export async function fetchStoryWeather({ botUsername, latitude, longitude }: {
  botUsername: string;
  latitude: number;
  longitude: number;
}) {
  const resolved = await invokeRequest(new GramJs.contacts.ResolveUsername({ username: botUsername }));
  const bot = resolved?.users[0];
  if (!(bot instanceof GramJs.User) || !bot.botInlineGeo) return undefined;

  const result = await invokeRequest(new GramJs.messages.GetInlineBotResults({
    bot: buildInputUser(bot.id.toString(), bot.accessHash?.toString()),
    peer: new GramJs.InputPeerEmpty(),
    geoPoint: new GramJs.InputGeoPoint({ lat: latitude, long: longitude }),
    query: '',
    offset: '',
  }));
  const first = result?.results[0];
  const temperatureC = Number(first?.description);
  if (!first?.title || !first.description || Number.isNaN(temperatureC)) return undefined;

  return { emoji: first.title, temperatureC };
}

export async function fetchChatsToPostStories() {
  const result = await invokeRequest(new GramJs.stories.GetChatsToSend());
  if (!result) return undefined;

  return result.chats.map((chat) => buildApiChatFromPreview(chat)).filter(Boolean);
}

export async function postStory({
  peer,
  media,
  caption,
  privacy,
  period,
  isPinned,
  isNoForwards,
  albumIds,
  mediaAreas,
  music,
  fwdFrom,
  randomId,
}: {
  peer: ApiPeer;
  media: StoryMediaInput;
  caption?: ApiFormattedText;
  privacy: ApiInputPrivacyRules;
  period: number;
  isPinned?: boolean;
  isNoForwards?: boolean;
  albumIds?: number[];
  mediaAreas?: ApiInputStoryMediaArea[];
  music?: ApiAudio;
  fwdFrom?: { peer: ApiPeer; storyId: number };
  randomId: string;
}, onProgress?: ApiOnProgress): Promise<{
  storyId?: number;
  mediaId?: string;
  story?: ApiStory;
  error?: string;
  refusal?: ApiStoryPostingRefusal;
  isOutcomeUnknown?: true;
} | undefined> {
  let isSubmitted = false;
  try {
    const inputMedia = await buildStoryInputMedia(peer, media, onProgress);
    if (onProgress?.isCanceled) return { error: 'USER_CANCELED' };

    const mtpRandomId = BigInt(randomId);
    const request = new GramJs.stories.SendStory({
      peer: buildInputPeer(peer.id, peer.accessHash),
      media: inputMedia,
      mediaAreas: mediaAreas?.length ? mediaAreas.map(buildInputMediaArea) : undefined,
      caption: caption?.text || undefined,
      entities: caption?.text ? caption.entities?.map(buildMtpMessageEntity) ?? [] : undefined,
      privacyRules: buildInputPrivacyRules(privacy),
      randomId: mtpRandomId,
      period,
      pinned: isPinned || undefined,
      noforwards: isNoForwards || undefined,
      fwdFromId: fwdFrom ? buildInputPeer(fwdFrom.peer.id, fwdFrom.peer.accessHash) : undefined,
      fwdFromStory: fwdFrom?.storyId,
      albums: albumIds?.length ? albumIds : undefined,
      music: music ? buildInputDocument(music) : undefined,
    });
    isSubmitted = true;
    const result = await invokeRequest(request, { shouldThrow: true });
    if (!result) return undefined;

    return getPublishedStory(result, mtpRandomId);
  } catch (err) {
    const error = getErrorMessage(err);
    return {
      error,
      refusal: buildStoryPostingCheckFromError(error),
      isOutcomeUnknown: isSubmitted && !getIsRefusedByServer(err) ? true : undefined,
    };
  }
}

export async function editStory({
  peer,
  storyId,
  media,
  mediaAreas,
  retainedAreasTransform,
  caption,
}: {
  peer: ApiPeer;
  storyId: number;
  media?: StoryMediaInput;
  mediaAreas?: ApiInputStoryMediaArea[];
  retainedAreasTransform?: ApiMediaAreaTransform;
  caption?: ApiFormattedText;
}, onProgress?: ApiOnProgress): Promise<{ mediaId?: string; error?: string } | undefined> {
  try {
    const inputMedia = media ? await buildStoryInputMedia(peer, media, onProgress) : undefined;
    if (onProgress?.isCanceled) return undefined;

    const newMediaAreas = inputMedia ? mediaAreas?.map(buildInputMediaArea) : undefined;
    const retainedMediaAreas = inputMedia && retainedAreasTransform
      ? await fetchRetainedMediaAreas(peer, storyId, retainedAreasTransform)
      : undefined;
    if (onProgress?.isCanceled) return undefined;

    const result = await invokeRequest(new GramJs.stories.EditStory({
      peer: buildInputPeer(peer.id, peer.accessHash),
      id: storyId,
      media: inputMedia,
      mediaAreas: retainedMediaAreas ? [...retainedMediaAreas, ...(newMediaAreas || [])] : newMediaAreas,
      caption: caption ? caption.text : undefined,
      entities: caption ? caption.entities?.map(buildMtpMessageEntity) ?? [] : undefined,
    }), { shouldThrow: true });

    if (!result) return undefined;

    return { mediaId: getPublishedStory(result).mediaId };
  } catch (err) {
    return { error: getErrorMessage(err) };
  }
}

async function fetchRetainedMediaAreas(peer: ApiPeer, storyId: number, transform: ApiMediaAreaTransform) {
  const result = await invokeRequest(new GramJs.stories.GetStoriesByID({
    peer: buildInputPeer(peer.id, peer.accessHash),
    id: [storyId],
  }), { shouldThrow: true });
  const story = result?.stories.find(({ id }) => id === storyId);
  if (!(story instanceof GramJs.StoryItem) || !story.mediaAreas) return [];

  return compact(story.mediaAreas.map((area) => buildRetainedMediaArea(area, transform)));
}

function buildRetainedMediaArea(area: GramJs.TypeMediaArea, transform: ApiMediaAreaTransform) {
  const apiCoordinates = transformMediaAreaCoordinates(buildApiMediaAreaCoordinates(area.coordinates), transform);
  if (!getIsMediaAreaVisible(apiCoordinates)) return undefined;

  const coordinates = buildMediaAreaCoordinates(apiCoordinates);
  if (!(area instanceof GramJs.MediaAreaChannelPost)) {
    area.coordinates = coordinates;
    return area;
  }

  const channel = buildInputChannelFromLocalDb(buildApiPeerId(area.channelId, 'channel'));
  return channel && new GramJs.InputMediaAreaChannelPost({
    coordinates,
    channel,
    msgId: area.msgId,
  });
}

async function buildStoryInputMedia(peer: ApiPeer, media: StoryMediaInput, onProgress?: ApiOnProgress) {
  if (media.type === 'repost') {
    if (media.photo) return new GramJs.InputMediaPhoto({ id: buildInputPhoto(media.photo)! });
    return new GramJs.InputMediaDocument({ id: buildInputDocument(media.video!)! });
  }

  const inputMedia = await uploadAttachment(peer, media.attachment, onProgress!);
  if (inputMedia instanceof GramJs.InputMediaUploadedDocument) {
    inputMedia.nosoundVideo = media.isSilent || undefined;
  }

  return inputMedia;
}

function getPublishedStory(result: GramJs.TypeUpdates, randomId?: bigint) {
  const updates = result instanceof GramJs.Updates || result instanceof GramJs.UpdatesCombined
    ? result.updates
    : result instanceof GramJs.UpdateShort ? [result.update] : [];

  const storyIdUpdate = randomId !== undefined ? updates.find((update): update is GramJs.UpdateStoryID => (
    update instanceof GramJs.UpdateStoryID && update.randomId === randomId
  )) : undefined;
  const storyUpdate = updates.find((update): update is GramJs.UpdateStory => update instanceof GramJs.UpdateStory);
  const story = storyUpdate?.story;
  const storyItem = story instanceof GramJs.StoryItem ? story : undefined;
  const media = storyItem?.media;
  const mediaId = media instanceof GramJs.MessageMediaPhoto ? media.photo?.id
    : media instanceof GramJs.MessageMediaDocument ? media.document?.id : undefined;

  return {
    storyId: storyIdUpdate?.id,
    mediaId: mediaId?.toString(),
    story: storyItem && buildApiStory(getApiChatIdFromMtpPeer(storyUpdate!.peer), storyItem) as ApiStory,
  };
}

function buildStoryPostingCheckFromError(error: string): ApiStoryPostingRefusal {
  if (error === 'PREMIUM_ACCOUNT_REQUIRED') return { type: 'premiumRequired' };
  if (error.includes('BOOSTS_REQUIRED')) return { type: 'boostsRequired' };
  if (error === 'STORIES_TOO_MUCH') return { type: 'countLimit' };
  if (error.startsWith(STORY_FLOOD_WEEKLY_ERROR_PREFIX)) {
    return { type: 'weeklyLimit', until: Number(error.slice(STORY_FLOOD_WEEKLY_ERROR_PREFIX.length)) || undefined };
  }
  if (error.startsWith(STORY_FLOOD_MONTHLY_ERROR_PREFIX)) {
    return { type: 'monthlyLimit', until: Number(error.slice(STORY_FLOOD_MONTHLY_ERROR_PREFIX.length)) || undefined };
  }
  if (error.startsWith(STORY_LIVE_ALREADY_ERROR_PREFIX)) return { type: 'liveAlready' };

  return { type: 'error', error };
}

function getErrorMessage(err: unknown) {
  if (err instanceof RPCError) return err.errorMessage;

  return err instanceof Error ? err.message : String(err);
}

// A server error, a timeout or a lost connection may come after the request went through
function getIsRefusedByServer(err: unknown) {
  return err instanceof RPCError && err.code >= BAD_REQUEST_ERROR_CODE && err.code < SERVER_ERROR_CODE;
}
