import type { ApiAudio, ApiFormattedText } from '../api/types';
import type { MediaEditState, MediaTrim } from '../types/mediaEditor';
import type { StoryVaultBlob, StoryVaultContext, StoryVaultIndex } from './passcode';

import { STORY_DRAFTS_IDB_STORE } from './browser/idb';
import { createCallbackManager } from './callbacks';
import generateUniqueId from './generateUniqueId';
import { compact } from './iteratees';
import { ACCOUNT_SLOT } from './multiaccount';
import {
  loadPasscodeMeta,
  loadWritableStoryVaultContext,
  PasscodeDataCorruptedError,
  readStoryVaultBlob,
  readStoryVaultIndexes,
  removeStoryVaultEntries,
  requestPasscodeStateLock,
  writeStoryVaultBlob,
  writeStoryVaultIndex,
} from './passcode';
import { getServerTime } from './serverTime';

type StoryDraftRecord = {
  id: string;
  kind: 'draft' | 'source';
  peerId: string;
  storyId?: number;
  date: number;
  expiresAt: number;
  media: Blob;
  mimeType: string;
  filename: string;
  editState: MediaEditState;
  caption?: ApiFormattedText;
  period: number;
  thumbnail?: Blob;
  music?: { audio: ApiAudio; trim: MediaTrim; media: Blob };
  // A source is used for editing only while the story still has the media it was made from
  mediaId?: string;
};

export type StoryCancelRecord = {
  id: string;
  kind: 'cancel';
  userId: string;
  peerId: string;
  storyId?: number;
  expiresAt: number;
};

type StoryRecord = StoryDraftRecord | StoryCancelRecord;

type StoryMediaHeader = Omit<StoryDraftRecord, 'media' | 'editState' | 'music'> & {
  music?: Omit<NonNullable<StoryDraftRecord['music']>, 'media'>;
  content: StoryVaultBlob & { mediaSize: number; musicSize?: number };
};

type StoredMediaRecord = StoryDraftRecord | StoryMediaHeader;
type StoredStoryRecord = StoredMediaRecord | StoryCancelRecord;

const DRAFTS_LIMIT = 50;
const DRAFT_LIFETIME = 7 * 24 * 60 * 60; // s
const CANCEL_LIFETIME = 7 * 24 * 60 * 60; // s
const HEADER_LENGTH_BYTES = 4;

const SLOT = ACCOUNT_SLOT || 1;
// Records of every account share one database, so keys start with the account slot
const KEY_PREFIX = `${SLOT}_`;
// Taken before the passcode state lock and never inside it
const RECORDS_LOCK_NAME = `tt-story-records-${SLOT}`;
const channel = new BroadcastChannel(`tt-story-drafts-${SLOT}`);
// A channel doesn't deliver its own messages, so this tab is notified directly
const changeCallbacks = createCallbackManager();
channel.addEventListener('message', () => changeCallbacks.runCallbacks());

export async function getStoryDrafts() {
  const records = await requestPasscodeStateLock(readStoryRecordsNow);
  const now = getServerTime();
  if (records.some(({ expiresAt }) => expiresAt <= now)) void removeStaleStoryRecords().catch(() => undefined);

  return records
    .filter((record): record is StoredMediaRecord => record.kind === 'draft' && record.expiresAt > now)
    .sort((a, b) => b.date - a.date)
    .map(({
      id, date, mimeType, caption, thumbnail,
    }) => ({
      id, date, mimeType, caption, thumbnail,
    }));
}

export async function getStoryDraft(id: string) {
  const now = getServerTime();
  const record = await requestPasscodeStateLock(async () => (await readStoryRecordsNow()).find(
    (item): item is StoredMediaRecord => item.kind === 'draft' && item.id === id && item.expiresAt > now,
  ));

  return record && completeStoryRecord(SLOT, record);
}

export async function saveStoryDraft(draft: Omit<StoryDraftRecord, 'kind' | 'date' | 'expiresAt'>) {
  const date = getServerTime();
  await saveStoryRecord({
    ...draft, kind: 'draft', date, expiresAt: date + DRAFT_LIFETIME,
  });

  notifyStoryDraftsChanged();
}

export async function deleteStoryDraft(id: string) {
  await deleteStoryRecord(id);
  notifyStoryDraftsChanged();
}

export function subscribeToStoryDraftsChanges(callback: NoneToVoidFunction) {
  return changeCallbacks.addCallback(callback);
}

function notifyStoryDraftsChanged() {
  channel.postMessage('changed');
  changeCallbacks.runCallbacks();
}

export async function getStorySource(peerId: string, storyId: number, mediaId?: string) {
  const now = getServerTime();
  const [record] = await requestPasscodeStateLock(async () => (await readStoryRecordsNow())
    .filter((item): item is StoredMediaRecord => (
      item.kind === 'source' && item.peerId === peerId && item.storyId === storyId && item.expiresAt > now
    ))
    .sort((a, b) => b.date - a.date));

  return record && record.mediaId === mediaId ? completeStoryRecord(SLOT, record) : undefined;
}

export function saveStorySource(source: Omit<StoryDraftRecord, 'id' | 'kind'> & { storyId: number }) {
  return saveStoryRecord({ ...source, id: generateUniqueId(), kind: 'source' });
}

export function buildStoryCancelRecord(randomId: string, userId: string, peerId: string): StoryCancelRecord {
  return {
    id: `cancel_${randomId}`, kind: 'cancel', userId, peerId, expiresAt: getServerTime() + CANCEL_LIFETIME,
  };
}

export async function getStoryCancelRecords() {
  const now = getServerTime();
  const records = await requestPasscodeStateLock(readStoryRecordsNow).catch((): StoredStoryRecord[] => []);

  return records.filter((record): record is StoryCancelRecord => record.kind === 'cancel' && record.expiresAt > now);
}

export function saveStoryCancelRecord(record: StoryCancelRecord) {
  return saveStoryRecord(record).catch(() => undefined);
}

export function deleteStoryCancelRecord(id: string) {
  return deleteStoryRecord(id).catch(() => undefined);
}

export async function clearStoryRecords() {
  await requestRecordsLock(() => requestPasscodeStateLock(async () => {
    const keys = await STORY_DRAFTS_IDB_STORE.keys();
    const slotKeys = keys.filter((key): key is string => typeof key === 'string' && key.startsWith(KEY_PREFIX));
    if (slotKeys.length) await STORY_DRAFTS_IDB_STORE.delMany(slotKeys);
    await removeStoryVaultEntries(({ slot }) => slot === SLOT);
  }));

  notifyStoryDraftsChanged();
}

// Called with the passcode state lock held before the passcode is created
export async function stageStoryRecords() {
  const now = getServerTime();
  const indexes: StoryVaultIndex[] = [];

  for (const key of await STORY_DRAFTS_IDB_STORE.keys()) {
    if (typeof key !== 'string') continue;

    const slot = Number(key.split('_')[0]);
    const record = slot > 0 ? await STORY_DRAFTS_IDB_STORE.get<StoryRecord>(key) : undefined;
    if (!record || record.expiresAt <= now) continue;

    try {
      const header = await buildStoryVaultHeader(slot, record, generateUniqueId());
      indexes.push({ slot, recordKey: record.id, data: await encodeStoryRecordHeader(header) });
    } catch (err) {
      // Unreadable media is lost anyway and mustn't block the passcode
      if (err instanceof DOMException && err.name === 'NotReadableError') continue;
      throw err;
    }
  }

  return indexes;
}

// Called with the passcode state lock held before the passcode is removed
export async function restoreStoryRecordsFromPasscode() {
  const now = getServerTime();

  for (const { slot, data } of await readStoryVaultIndexes()) {
    const header = decodeStoryRecordHeader(data);
    if (!header || header.expiresAt <= now) continue;

    let record: StoryRecord;
    try {
      record = header.kind === 'cancel' ? header : await completeStoryRecord(slot, header);
    } catch (err) {
      if (err instanceof PasscodeDataCorruptedError) continue;
      throw err;
    }

    await STORY_DRAFTS_IDB_STORE.set(`${slot}_${record.id}`, record);
  }
}

export function clearPlaintextStoryRecords() {
  return STORY_DRAFTS_IDB_STORE.clear();
}

function saveStoryRecord(record: StoryRecord) {
  return requestRecordsLock(async () => {
    const context = await requestPasscodeStateLock(async () => {
      const vaultContext = await loadWritableStoryVaultContext();
      if (!vaultContext) {
        await STORY_DRAFTS_IDB_STORE.set(`${KEY_PREFIX}${record.id}`, record);
        await removeStaleStoryRecordsNow(record).catch(() => undefined);
      }

      return vaultContext;
    });

    if (context) await saveStoryVaultRecord(record, context);
  });
}

async function saveStoryVaultRecord(record: StoryRecord, context: StoryVaultContext) {
  const blobId = generateUniqueId();

  try {
    const data = await encodeStoryRecordHeader(await buildStoryVaultHeader(SLOT, record, blobId));
    await requestPasscodeStateLock(async () => {
      await writeStoryVaultIndex(SLOT, record.id, data, context);
      await removeStaleStoryRecordsNow(record).catch(() => undefined);
    });
  } catch (err) {
    await removeStoryVaultEntries((entry) => entry.blobId === blobId).catch(() => undefined);
    throw err;
  }
}

function deleteStoryRecord(id: string) {
  return requestRecordsLock(() => requestPasscodeStateLock(async () => {
    if (await loadPasscodeMeta()) {
      await removeStoryVaultEntries(({ slot, recordKey }) => slot === SLOT && recordKey === id);
    } else {
      await STORY_DRAFTS_IDB_STORE.del(`${KEY_PREFIX}${id}`);
    }
  }));
}

function removeStaleStoryRecords() {
  return requestRecordsLock(() => requestPasscodeStateLock(() => removeStaleStoryRecordsNow()));
}

// Expired records, other sources of the kept record's story, drafts past the limit and blobs no record uses
async function removeStaleStoryRecordsNow(keep?: StoryRecord) {
  const records = await readStoryRecordsNow();
  const now = getServerTime();
  const extraDraftIds = new Set(records
    .filter((record): record is StoredMediaRecord => record.kind === 'draft' && record.expiresAt > now)
    .sort((a, b) => b.date - a.date)
    .slice(DRAFTS_LIMIT)
    .map(({ id }) => id));
  const staleIds = new Set(records.filter((record) => record.id !== keep?.id && (
    record.expiresAt <= now
    || extraDraftIds.has(record.id)
    || (keep?.kind === 'source' && record.kind === 'source'
      && record.peerId === keep.peerId && record.storyId === keep.storyId)
  )).map(({ id }) => id));

  if (!await loadPasscodeMeta()) {
    if (staleIds.size) await STORY_DRAFTS_IDB_STORE.delMany([...staleIds].map((id) => `${KEY_PREFIX}${id}`));
    return;
  }

  const blobIds = new Set(records.map((record) => (
    'content' in record && !staleIds.has(record.id) ? record.content.id : undefined
  )));
  await removeStoryVaultEntries(({ slot, recordKey, blobId }) => slot === SLOT && (
    staleIds.has(recordKey) || (blobId !== undefined && !blobIds.has(blobId))
  ));
}

// Called with the passcode state lock held. With a passcode, media records come without their blobs, which
// `completeStoryRecord` reads.
async function readStoryRecordsNow(): Promise<StoredStoryRecord[]> {
  if (!await loadPasscodeMeta()) {
    const entries = await STORY_DRAFTS_IDB_STORE.entries();
    return entries
      .filter(([key]) => typeof key === 'string' && key.startsWith(KEY_PREFIX))
      .map(([, record]) => record as StoryRecord);
  }

  return compact((await readStoryVaultIndexes(SLOT)).map(({ data }) => decodeStoryRecordHeader(data)));
}

async function completeStoryRecord(slot: number, record: StoredMediaRecord): Promise<StoryDraftRecord> {
  if (!('content' in record)) return record;

  const { content, music, ...rest } = record;
  const blob = await readStoryVaultBlob(slot, record.id, content);
  const musicEnd = content.mediaSize + (content.musicSize ?? 0);

  return {
    ...rest,
    media: blob.slice(0, content.mediaSize, record.mimeType),
    editState: JSON.parse(await blob.slice(musicEnd).text()) as MediaEditState,
    music: music && { ...music, media: blob.slice(content.mediaSize, musicEnd, music.audio.mimeType) },
  };
}

async function buildStoryVaultHeader(slot: number, record: StoryRecord, blobId: string) {
  if (record.kind === 'cancel') return record;

  const {
    media, editState, music, ...rest
  } = record;
  const blob = await writeStoryVaultBlob(slot, record.id, blobId, new Blob(compact([
    media, music?.media, JSON.stringify(editState),
  ])));

  return {
    ...rest,
    music: music && { audio: music.audio, trim: music.trim },
    content: { ...blob, mediaSize: media.size, musicSize: music?.media.size },
  } satisfies StoryMediaHeader;
}

// The header length, the header as JSON and the thumbnail, which JSON can't hold
async function encodeStoryRecordHeader(header: StoryCancelRecord | StoryMediaHeader) {
  const thumbnail = header.kind === 'cancel' ? undefined : header.thumbnail;
  const json = new TextEncoder().encode(JSON.stringify({
    ...header, thumbnail: undefined, thumbnailType: thumbnail?.type,
  }));
  const thumbnailData = thumbnail ? new Uint8Array(await thumbnail.arrayBuffer()) : new Uint8Array();
  const data = new Uint8Array(HEADER_LENGTH_BYTES + json.length + thumbnailData.length);
  new DataView(data.buffer).setUint32(0, json.length);
  data.set(json, HEADER_LENGTH_BYTES);
  data.set(thumbnailData, HEADER_LENGTH_BYTES + json.length);
  return data.buffer;
}

function decodeStoryRecordHeader(data: ArrayBuffer): StoryCancelRecord | StoryMediaHeader | undefined {
  try {
    const jsonLength = new DataView(data).getUint32(0);
    const { thumbnailType, ...header } = JSON.parse(new TextDecoder().decode(
      new Uint8Array(data, HEADER_LENGTH_BYTES, jsonLength),
    )) as (StoryCancelRecord | StoryMediaHeader) & { thumbnailType?: string };
    if (header.kind === 'cancel' || thumbnailType === undefined) return header;

    return {
      ...header,
      thumbnail: new Blob([data.slice(HEADER_LENGTH_BYTES + jsonLength)], { type: thumbnailType }),
    };
  } catch (err) {
    return undefined;
  }
}

function requestRecordsLock<T>(callback: () => Promise<T>) {
  return navigator.locks.request(RECORDS_LOCK_NAME, callback);
}
