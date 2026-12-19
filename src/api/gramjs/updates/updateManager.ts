import { Api as GramJs, type Update } from '../../../lib/gramjs';
import { FloodWaitError, RPCError } from '../../../lib/gramjs/errors';
import {
  UpdateConnectionState, UpdateServerTimeOffset, UpdateSessionGap,
} from '../../../lib/gramjs/network';
import type { Entity } from '../../../lib/gramjs/types';

import type { ApiChat } from '../../types';
import type { invokeRequest } from '../methods/client';

import { DEBUG } from '../../../config';
import SortedQueue from '../../../util/SortedQueue';
import { buildApiMessage } from '../apiBuilders/messages';
import { buildApiPeerId } from '../apiBuilders/peers';
import { buildInputChannel, buildMtpPeerId } from '../gramjsBuilders';
import { TERMINATED_SESSION_ERRORS } from '../helpers/misc';
import localDb from '../localDb';
import { sendApiUpdate } from './apiUpdateEmitter';
import { sendDialogUpdates } from './dialogUpdates';
import { processAndUpdateEntities } from './entityProcessor';
import { updater } from './mtpUpdateHandler';

import { buildLocalUpdatePts, type UpdatePts } from './UpdatePts';

export type State = {
  seq: number;
  date: number;
  pts: number;
  qts: number;
};
type SeqUpdate = (GramJs.Updates | GramJs.UpdatesCombined) & { _isFromDifference?: true };
type PtsUpdate = ((GramJs.TypeUpdate & { pts: number }) | UpdatePts) & { _isFromDifference?: true };
type ChannelDifferenceReason = 'gapRecovery' | 'shortpoll';
type ChannelScheduler = {
  timeout?: number;
  deadline?: number;
  reason?: ChannelDifferenceReason;
  isInFlight: boolean;
  shortpollTimeoutMs?: number;
  isShortpollEligible?: boolean;
};

const COMMON_BOX_QUEUE_ID = '0';
const STATE_KEYS = ['seq', 'date', 'pts', 'qts'] as const;

const SHORTPOLL_CHANNEL_DIFFERENCE_LIMIT = 100;
const CATCH_UP_CHANNEL_DIFFERENCE_LIMIT = 1000;

const SHORTPOLL_DEFAULT_TIMEOUT_MS = 1000;
const INITIAL_SHORTPOLL_TIMEOUT_MS = 10000;
const DIFFERENCE_RETRY_TIMEOUT_MS = 5000;
const DIFFERENCE_RETRY_BACKOFF_FACTOR = 2;
const MAX_DIFFERENCE_RETRY_TIMEOUT_MS = 60000;
const UPDATE_WAIT_TIMEOUT = 500;

const BAD_REQUEST_ERROR_CODE = 400;
const INVALID_STATE_ERROR_PREFIX = 'PERSISTENT_TIMESTAMP_';

const TERMINAL_CHANNEL_DIFFERENCE_ERRORS = new Set([
  'CHANNEL_INVALID',
  'CHANNEL_PRIVATE',
]);

let invoke: typeof invokeRequest;
let isInited = false;

let seqTimeout: number | undefined;
let isDifferenceInFlight = false;
let isDifferenceOutdated = false;
let failedDifferencesCount = 0;
let floodWaitEndAt = 0;
let stopCount = 0;
let responseWithProcessedEntities: Update | undefined;
const CHANNEL_SCHEDULERS = new Map<string, ChannelScheduler>();
const OPENED_CHANNEL_IDS = new Set<string>();

const SEQ_QUEUE = new SortedQueue<SeqUpdate>(seqComparator);
const PTS_QUEUE = new Map<string, SortedQueue<PtsUpdate>>();

export async function init(invokeReq: typeof invokeRequest) {
  invoke = invokeReq;
  failedDifferencesCount = 0;

  await loadRemoteState();
  isInited = true;

  scheduleGetDifference();
}

function applyState(state: State) {
  localDb.commonBoxState.seq = state.seq;
  localDb.commonBoxState.date = state.date;
  localDb.commonBoxState.pts = state.pts;
  localDb.commonBoxState.qts = state.qts;
}

// `invokeRequest` processes the entities of a response as soon as it arrives, so applying the response
// in the same call skips that pass. A response left queued on a seq gap keeps it, since pushed updates
// may overwrite its entities meanwhile.
export function processResponseUpdate(update: Update) {
  responseWithProcessedEntities = update;
  try {
    processUpdate(update);
  } finally {
    responseWithProcessedEntities = undefined;
  }
}

export function processUpdate(update: Update, isFromDifference?: boolean, shouldOnlySave?: boolean) {
  if (update instanceof UpdateConnectionState) {
    if (update.state === UpdateConnectionState.connected) {
      // A retry may be waiting for much longer
      if (isInited && !isDifferenceInFlight && Date.now() >= floodWaitEndAt) clearDifferenceTimeout();
      scheduleGetDifference();
    }

    updater(update);
    return;
  }

  if (update instanceof UpdateServerTimeOffset) {
    updater(update);
    return;
  }

  if (update instanceof UpdateSessionGap || update instanceof GramJs.UpdatesTooLong) {
    scheduleGetDifference();
    return;
  }

  // A frozen session cannot fetch the difference, so its SIM state bypasses update ordering
  if (update instanceof GramJs.UpdateSimBindState) {
    updater(update);
    return;
  }
  if (update instanceof GramJs.UpdateShort && update.update instanceof GramJs.UpdateSimBindState) {
    updater(update.update);
    return;
  }
  if (update instanceof GramJs.Updates || update instanceof GramJs.UpdatesCombined) {
    update.updates.forEach((nested) => {
      if (nested instanceof GramJs.UpdateSimBindState) updater(nested);
    });
  }

  if (localDb.commonBoxState.seq === undefined) {
    // Drop updates received before first sync
    return;
  }

  if (update instanceof GramJs.Updates || update instanceof GramJs.UpdatesCombined) {
    if (isFromDifference) {
      (update as SeqUpdate)._isFromDifference = true;
    }

    saveSeqUpdate(update, shouldOnlySave);
    return;
  }

  if ('pts' in update) {
    if (update instanceof GramJs.UpdateChannelTooLong) {
      scheduleChannelDifference(getUpdateChannelId(update), 'gapRecovery', 0);
      return;
    }
    if (isFromDifference) {
      (update as PtsUpdate)._isFromDifference = true;
    }
    savePtsUpdate(update, shouldOnlySave);
    return;
  }

  updater(update);
}

export function updateChannelState(channelId: string, pts: number) {
  const channel = localDb.chats[channelId];
  if (!(channel instanceof GramJs.Channel)) {
    if (DEBUG) {
      // eslint-disable-next-line no-console
      console.error(`[UpdateManager] Channel ${channelId} not found in localDb`);
    }
    return;
  }

  const currentState = localDb.channelPtsById[channelId];

  if (currentState && currentState < pts) {
    scheduleGetChannelDifference(channelId);
    return;
  }

  localDb.channelPtsById[channelId] = pts;
}

export function checkCommonBoxPts(pts: number) {
  // Updates counted in `pts` may still be on their way
  self.setTimeout(() => {
    if (localDb.commonBoxState.pts < pts) scheduleGetDifference();
  }, UPDATE_WAIT_TIMEOUT);
}

function applyUpdate(updateObject: SeqUpdate | PtsUpdate) {
  if ('seq' in updateObject && updateObject.seq) {
    localDb.commonBoxState.seq = updateObject.seq;
    localDb.commonBoxState.date = updateObject.date;
  }

  if ('qts' in updateObject) {
    localDb.commonBoxState.qts = updateObject.qts;
  }

  if ('pts' in updateObject) {
    const channelId = getUpdateChannelId(updateObject);
    if (channelId !== COMMON_BOX_QUEUE_ID) {
      localDb.channelPtsById[channelId] = updateObject.pts;
    } else {
      localDb.commonBoxState.pts = updateObject.pts;
    }
  }

  if (updateObject instanceof GramJs.UpdatesCombined || updateObject instanceof GramJs.Updates) {
    if (updateObject !== responseWithProcessedEntities) {
      // An older queued update applied first overwrites the entities of the response, which then needs its pass
      responseWithProcessedEntities = undefined;
      processAndUpdateEntities(updateObject);
    }
    const entities = (updateObject.users as Entity[]).concat(updateObject.chats);

    updateObject.updates.forEach((update) => {
      if (entities) {
        (update as any)._entities = entities;
      }

      processUpdate(update);
    });
  } else {
    updater(updateObject);
  }
}

function saveSeqUpdate(update: GramJs.Updates | GramJs.UpdatesCombined, shouldOnlySave?: boolean) {
  SEQ_QUEUE.add(update);

  if (!shouldOnlySave) popSeqQueue();
}

function savePtsUpdate(update: PtsUpdate, shouldOnlySave?: boolean) {
  const channelId = getUpdateChannelId(update);

  const ptsQueue = PTS_QUEUE.get(channelId) || new SortedQueue<PtsUpdate>(ptsComparator);
  ptsQueue.add(update);

  PTS_QUEUE.set(channelId, ptsQueue);

  if (!shouldOnlySave) popPtsQueue(channelId);
}

function popSeqQueue() {
  if (!SEQ_QUEUE.size) return;

  const update = SEQ_QUEUE.pop()!;
  const localSeq = localDb.commonBoxState.seq;
  const seqStart = 'seqStart' in update ? update.seqStart : update.seq;

  if (seqStart === 0 || seqStart === localSeq + 1 || (update._isFromDifference && seqStart > localSeq + 1)) {
    applyUpdate(update);
  } else if (seqStart > localSeq + 1) {
    SEQ_QUEUE.add(update); // Return update to queue
    scheduleGetDifference();
    return; // Prevent endless loop
  }

  popSeqQueue();
}

function popPtsQueue(channelId: string) {
  const ptsQueue = PTS_QUEUE.get(channelId);
  if (!ptsQueue?.size) return;

  const update = ptsQueue.pop()!;
  const localPts = channelId === COMMON_BOX_QUEUE_ID ? localDb.commonBoxState.pts : localDb.channelPtsById[channelId];
  const pts = update.pts;
  const ptsCount = getPtsCount(update);

  // Sometimes server sends updates for channels that are opened in other clients. We ignore them
  if (localPts === undefined) {
    if (DEBUG) {
      // Uncomment to debug missing updates

      // console.error('[UpdateManager] Got pts update without local state', channelId);
    }
    return;
  }

  if (update._isFromDifference && pts >= localPts + ptsCount) {
    applyUpdate(update);
  } else if (pts === localPts + ptsCount) {
    clearScheduledChannelDifference(channelId, 'gapRecovery');
    scheduleShortpollFromNow(channelId);

    applyUpdate(update);
  } else if (pts > localPts + ptsCount) {
    ptsQueue.add(update); // Return update to queue
    if (channelId === COMMON_BOX_QUEUE_ID) {
      scheduleGetDifference();
    } else {
      scheduleGetChannelDifference(channelId);
    }
    return; // Prevent endless loop
  }

  popPtsQueue(channelId);
}

export function scheduleGetChannelDifference(channelId: string) {
  scheduleChannelDifference(channelId, 'gapRecovery', UPDATE_WAIT_TIMEOUT);
}

export function requestChannelDifference(channelId: string) {
  scheduleChannelDifference(channelId, 'gapRecovery', 0);
}

export function setOpenedChannelIds(channelIds: string[]) {
  const nextOpenedChannelIds = new Set(channelIds);

  OPENED_CHANNEL_IDS.forEach((channelId) => {
    if (nextOpenedChannelIds.has(channelId)) {
      return;
    }

    getOrCreateChannelScheduler(channelId).isShortpollEligible = false;
    clearScheduledChannelDifference(channelId, 'shortpoll');
  });

  channelIds.forEach((channelId) => {
    const scheduler = getOrCreateChannelScheduler(channelId);
    const wasOpened = OPENED_CHANNEL_IDS.has(channelId);

    scheduler.isShortpollEligible = true;

    if (!wasOpened) {
      if (scheduler.shortpollTimeoutMs !== undefined) {
        restartShortpollFromNow(channelId);
      } else {
        scheduleChannelDifference(channelId, 'shortpoll', INITIAL_SHORTPOLL_TIMEOUT_MS);
      }
    }
  });

  OPENED_CHANNEL_IDS.clear();
  channelIds.forEach((channelId) => {
    OPENED_CHANNEL_IDS.add(channelId);
  });
}

function getOrCreateChannelScheduler(channelId: string) {
  const current = CHANNEL_SCHEDULERS.get(channelId);
  if (current) {
    return current;
  }

  const scheduler: ChannelScheduler = {
    isInFlight: false,
  };
  CHANNEL_SCHEDULERS.set(channelId, scheduler);
  return scheduler;
}

function scheduleChannelDifference(channelId: string, reason: ChannelDifferenceReason, timeoutMs: number) {
  const scheduler = getOrCreateChannelScheduler(channelId);
  const deadline = Date.now() + timeoutMs;
  if (scheduler.deadline !== undefined && scheduler.deadline <= deadline) {
    return;
  }

  clearScheduledChannelDifference(channelId);

  scheduler.reason = reason;
  scheduler.deadline = deadline;
  scheduler.timeout = self.setTimeout(() => {
    scheduler.timeout = undefined;
    scheduler.deadline = undefined;
    if (scheduler.isInFlight) {
      scheduleChannelDifference(channelId, reason, UPDATE_WAIT_TIMEOUT);
      return;
    }

    void runChannelDifference(channelId, reason);
  }, timeoutMs);
}

function clearScheduledChannelDifference(channelId: string, reason?: ChannelDifferenceReason) {
  const scheduler = CHANNEL_SCHEDULERS.get(channelId);
  if (!scheduler?.timeout || (reason && scheduler.reason !== reason)) {
    return;
  }

  clearTimeout(scheduler.timeout);
  scheduler.timeout = undefined;
  scheduler.deadline = undefined;
  scheduler.reason = undefined;
}

function scheduleShortpollFromNow(channelId: string) {
  const scheduler = CHANNEL_SCHEDULERS.get(channelId);
  if (!scheduler?.isShortpollEligible || scheduler.shortpollTimeoutMs === undefined) {
    return;
  }

  scheduleChannelDifference(channelId, 'shortpoll', scheduler.shortpollTimeoutMs);
}

function restartShortpollFromNow(channelId: string) {
  const scheduler = CHANNEL_SCHEDULERS.get(channelId);
  if (!scheduler?.isShortpollEligible || scheduler.shortpollTimeoutMs === undefined || scheduler.isInFlight) {
    return;
  }

  if (scheduler.reason === 'shortpoll') {
    clearScheduledChannelDifference(channelId);
  }

  scheduleChannelDifference(channelId, 'shortpoll', scheduler.shortpollTimeoutMs);
}

export function scheduleGetDifference(timeoutMs = UPDATE_WAIT_TIMEOUT) {
  if (!isInited) return;

  if (seqTimeout) {
    isDifferenceOutdated = true;
    return;
  }

  const timeout = self.setTimeout(async () => {
    const getIsCurrent = () => seqTimeout === timeout;
    let nextTimeoutMs: number | undefined;

    isDifferenceInFlight = true;

    try {
      nextTimeoutMs = await getDifference(getIsCurrent);
    } finally {
      if (getIsCurrent()) {
        clearDifferenceTimeout();
        if (nextTimeoutMs !== undefined) scheduleGetDifference(nextTimeoutMs);
      }
    }
  }, timeoutMs);
  seqTimeout = timeout;
}

function clearDifferenceTimeout() {
  clearTimeout(seqTimeout);
  seqTimeout = undefined;
  isDifferenceInFlight = false;
}

function getRetryTimeout(err?: unknown) {
  const timeoutMs = Math.min(
    DIFFERENCE_RETRY_TIMEOUT_MS * DIFFERENCE_RETRY_BACKOFF_FACTOR ** failedDifferencesCount,
    MAX_DIFFERENCE_RETRY_TIMEOUT_MS,
  );
  failedDifferencesCount++;

  if (!(err instanceof FloodWaitError)) return timeoutMs;

  const floodWaitMs = err.seconds * 1000;
  floodWaitEndAt = Date.now() + floodWaitMs;
  return Math.max(timeoutMs, floodWaitMs);
}

function getUpdateChannelId(update: Update) {
  if ('channelId' in update && 'pts' in update) {
    return buildApiPeerId(update.channelId, 'channel');
  }

  if (update instanceof GramJs.UpdateNewChannelMessage || update instanceof GramJs.UpdateEditChannelMessage) {
    const peer = update.message.peerId as GramJs.PeerChannel;
    return buildApiPeerId(peer.channelId, 'channel');
  }

  return COMMON_BOX_QUEUE_ID;
}

// Returns the timeout of the next request if it is needed
async function getDifference(getIsCurrent: () => boolean) {
  if (!localDb.commonBoxState?.date) {
    forceSync();
    return undefined;
  }

  sendApiUpdate({
    '@type': 'updateFetchingDifference',
    isFetching: true,
  });

  try {
    return await requestDifference(getIsCurrent);
  } finally {
    sendApiUpdate({
      '@type': 'updateFetchingDifference',
      isFetching: false,
    });
  }
}

async function requestDifference(getIsCurrent: () => boolean): Promise<number | undefined> {
  const requestState = { ...localDb.commonBoxState };
  let response: GramJs.updates.TypeDifference;

  isDifferenceOutdated = false;

  try {
    const result = await invoke(new GramJs.updates.GetDifference({
      pts: requestState.pts,
      date: requestState.date,
      qts: requestState.qts,
    }), {
      shouldThrow: true,
    });
    if (!result || !getIsCurrent()) return undefined;

    response = result;
  } catch (err) {
    return getIsCurrent() ? handleDifferenceError(err) : undefined;
  }

  if (response instanceof GramJs.updates.DifferenceTooLong) {
    forceSync();
    return undefined;
  }

  // Updates that went missing after the request was sent may not be in the response
  const isResponseOutdated = isDifferenceOutdated;
  isDifferenceOutdated = false;

  if (response instanceof GramJs.updates.DifferenceEmpty) {
    applyDifferenceState(requestState, { seq: response.seq, date: response.date });
  } else {
    const state = response instanceof GramJs.updates.DifferenceSlice ? response.intermediateState : response.state;
    const { pts } = localDb.commonBoxState;
    // Newer live updates have already delivered these messages, and possibly their edits and deletions
    if (pts !== requestState.pts && pts > state.pts) response.newMessages = [];

    processDifference(response);
    applyDifferenceState(requestState, state);
  }

  // Continue processing updates in queue
  popSeqQueue();
  popPtsQueue(COMMON_BOX_QUEUE_ID);

  if (response instanceof GramJs.updates.DifferenceSlice) {
    return requestDifference(getIsCurrent);
  }

  // The server has not filled the gap yet
  if (isDifferenceOutdated && !isResponseOutdated) return getRetryTimeout();

  failedDifferencesCount = 0;
  return isResponseOutdated ? UPDATE_WAIT_TIMEOUT : undefined;
}

function applyDifferenceState(requestState: Partial<State>, state: Partial<State>) {
  const { commonBoxState } = localDb;

  STATE_KEYS.forEach((key) => {
    const value = state[key];
    if (value === undefined) return;

    // Live updates applied during the request may be newer than the response
    commonBoxState[key] = commonBoxState[key] === requestState[key] ? value : Math.max(commonBoxState[key], value);
  });
}

function handleDifferenceError(err: unknown) {
  if (DEBUG) {
    // eslint-disable-next-line no-console
    console.warn('[UpdatesManager] Failed to get Difference', err);
  }

  if (checkTerminatedSession(err)) return undefined;

  // The server rejects the local state, so the same request cannot succeed
  if (
    err instanceof RPCError && err.code === BAD_REQUEST_ERROR_CODE
    && err.errorMessage.startsWith(INVALID_STATE_ERROR_PREFIX)
  ) {
    forceSync();
    return undefined;
  }

  return getRetryTimeout(err);
}

function checkTerminatedSession(err: unknown) {
  if (!(err instanceof RPCError) || !TERMINATED_SESSION_ERRORS.has(err.errorMessage)) return false;

  sendApiUpdate({
    '@type': 'updateConnectionState',
    connectionState: 'connectionStateBroken',
  });
  return true;
}

async function runChannelDifference(channelId: string, reason: ChannelDifferenceReason) {
  const scheduler = getOrCreateChannelScheduler(channelId);
  if (scheduler.isInFlight) {
    return;
  }

  scheduler.isInFlight = true;
  scheduler.reason = reason;

  try {
    await requestChannelDifferenceInternal(channelId, reason);
  } finally {
    scheduler.isInFlight = false;
  }
}

async function requestChannelDifferenceInternal(channelId: string, reason: ChannelDifferenceReason): Promise<void> {
  const channel = localDb.chats[channelId];
  if (
    !channel
    || !(channel instanceof GramJs.Channel)
    || !channel.accessHash
    || localDb.channelPtsById[channelId] === undefined
  ) {
    if (DEBUG) {
      // eslint-disable-next-line no-console
      console.error('[UpdateManager] Channel for difference not found', channelId, channel);
    }
    return;
  }

  const limit = reason === 'shortpoll' ? SHORTPOLL_CHANNEL_DIFFERENCE_LIMIT : CATCH_UP_CHANNEL_DIFFERENCE_LIMIT;
  let response: GramJs.updates.TypeChannelDifference;

  try {
    const result = await invoke(new GramJs.updates.GetChannelDifference({
      channel: buildInputChannel(channelId, channel.accessHash.toString()),
      pts: localDb.channelPtsById[channelId],
      filter: new GramJs.ChannelMessagesFilterEmpty(),
      limit,
    }), {
      shouldThrow: true,
    });
    if (!result) {
      return;
    }

    response = result;
  } catch (err) {
    handleChannelDifferenceError(channelId, reason, err);
    return;
  }

  let pts: number;
  if (response instanceof GramJs.updates.ChannelDifferenceTooLong) {
    // Like other clients, skip the gap and continue from the dialog state instead of resyncing everything
    const dialog = response.dialog instanceof GramJs.Dialog ? response.dialog : undefined;
    if (!dialog?.pts) {
      forceSync();
      return;
    }
    pts = dialog.pts;
    updateSkippedChannel(channelId, response, dialog);
  } else {
    // Apply `otherUpdates` against the old pts, so they are not dropped as already applied
    if (response instanceof GramJs.updates.ChannelDifference) processDifference(response);
    pts = response.pts;
  }

  // Queued live updates may have been applied past `pts` while processing the difference
  localDb.channelPtsById[channelId] = Math.max(localDb.channelPtsById[channelId], pts);
  updateChannelShortpollTimeout(channelId, response);
  popPtsQueue(channelId); // Continue processing updates in queue

  if (!response.final) {
    await requestChannelDifferenceInternal(channelId, 'gapRecovery');
    return;
  }

  scheduleShortpollIfEligible(channelId);
}

function updateSkippedChannel(
  channelId: string, response: GramJs.updates.ChannelDifferenceTooLong, dialog: GramJs.Dialog,
) {
  // The skipped range is not delivered. The message lists are compared with the state before the new dialog.
  sendApiUpdate({ '@type': 'requestChatSync', chatId: channelId });

  const lastMessage = response.messages.find(({ id }) => id === dialog.topMessage);
  sendDialogUpdates(dialog, lastMessage && buildApiMessage(lastMessage));
}

function updateChannelShortpollTimeout(channelId: string, response: GramJs.updates.TypeChannelDifference) {
  const scheduler = getOrCreateChannelScheduler(channelId);
  scheduler.shortpollTimeoutMs = ('timeout' in response && response.timeout)
    ? response.timeout * 1000
    : SHORTPOLL_DEFAULT_TIMEOUT_MS;
}

function scheduleShortpollIfEligible(channelId: string) {
  const scheduler = getOrCreateChannelScheduler(channelId);
  if (!scheduler.isShortpollEligible) {
    return;
  }

  scheduleShortpollFromNow(channelId);
}

function handleChannelDifferenceError(channelId: string, reason: ChannelDifferenceReason, err: unknown) {
  if (DEBUG) {
    // eslint-disable-next-line no-console
    console.warn('[UpdatesManager] Failed to get ChannelDifference', channelId, err);
  }

  const scheduler = getOrCreateChannelScheduler(channelId);
  const errorMessage = err instanceof RPCError ? err.errorMessage : undefined;

  if (errorMessage && TERMINAL_CHANNEL_DIFFERENCE_ERRORS.has(errorMessage)) {
    scheduler.isShortpollEligible = false;
    clearScheduledChannelDifference(channelId);
    return;
  }

  scheduleChannelDifference(channelId, reason, DIFFERENCE_RETRY_TIMEOUT_MS);
}

function forceSync() {
  reset();

  sendApiUpdate({
    '@type': 'requestSync',
  });

  void reloadRemoteState();
}

export function reset() {
  stop();

  PTS_QUEUE.clear();
  SEQ_QUEUE.clear();

  CHANNEL_SCHEDULERS.forEach(({ timeout }) => {
    if (!timeout) {
      return;
    }

    clearTimeout(timeout);
  });
  CHANNEL_SCHEDULERS.clear();
  OPENED_CHANNEL_IDS.clear();

  localDb.commonBoxState = {};

  Object.keys(localDb.channelPtsById).forEach((channelId) => {
    localDb.channelPtsById[channelId] = 0;
  });
}

export function stop() {
  clearDifferenceTimeout();

  isInited = false;
  stopCount++;
}

export function processAffectedHistory(
  chat: ApiChat, affected: GramJs.messages.AffectedMessages | GramJs.messages.AffectedHistory,
) {
  const isChannel = chat.type === 'chatTypeChannel' || chat.type === 'chatTypeSuperGroup';
  const channeId = isChannel ? buildMtpPeerId(chat.id, 'channel') : undefined;
  const update = buildLocalUpdatePts(affected.pts, affected.ptsCount, channeId);

  processUpdate(update);
}

async function loadRemoteState() {
  const remoteState = await invoke(new GramJs.updates.GetState());
  if (!remoteState) return;

  applyState(remoteState);
}

async function reloadRemoteState(isRetry?: boolean) {
  const currentStopCount = stopCount;
  let remoteState: GramJs.updates.State | undefined;
  let error: unknown;

  try {
    remoteState = await invoke(new GramJs.updates.GetState(), { shouldThrow: true });
  } catch (err) {
    error = err;
  }

  if (currentStopCount !== stopCount || checkTerminatedSession(error)) return;

  if (!remoteState) {
    seqTimeout = self.setTimeout(() => {
      seqTimeout = undefined;
      void reloadRemoteState(true);
    }, getRetryTimeout(error));
    return;
  }

  failedDifferencesCount = 0;
  applyState(remoteState);
  isInited = true;

  // Updates received after the lists were loaded and before the state was known are dropped
  if (isRetry) sendApiUpdate({ '@type': 'requestSync' });
}

function processDifference(
  difference: GramJs.updates.Difference | GramJs.updates.DifferenceSlice | GramJs.updates.ChannelDifference,
) {
  difference.newMessages.forEach((message) => {
    updater(new GramJs.UpdateNewMessage({
      message,
      pts: 0,
      ptsCount: 0,
    }));
  });

  processAndUpdateEntities(difference);

  // Ignore `pts`/`seq` holes when applying updates from difference
  // BUT, if we got an `UpdateChannelTooLong`, make sure to process other updates after receiving `ChannelDifference`
  const channelTooLongIds = new Set<string>();

  difference.otherUpdates.forEach((update) => {
    const updateChannelId = getUpdateChannelId(update);

    if (update instanceof GramJs.UpdateChannelTooLong) {
      channelTooLongIds.add(getUpdateChannelId(update));
    }

    const shouldApplyImmediately = !channelTooLongIds.has(updateChannelId);
    processUpdate(update, shouldApplyImmediately, !shouldApplyImmediately);
  });
}

function getPtsCount(update: PtsUpdate) {
  return 'ptsCount' in update ? update.ptsCount : 0;
}

function seqComparator(a: SeqUpdate, b: SeqUpdate) {
  const seqA = 'seqStart' in a ? a.seqStart : a.seq;
  const seqB = 'seqStart' in b ? b.seqStart : b.seq;

  return seqA - seqB;
}

function ptsComparator(a: PtsUpdate, b: PtsUpdate) {
  const diff = a.pts - b.pts;
  if (diff !== 0) {
    return diff;
  }

  return getPtsCount(b) - getPtsCount(a);
}
