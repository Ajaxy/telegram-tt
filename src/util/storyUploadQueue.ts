import { getActions, getGlobal } from '../global';

import type {
  ApiAttachment, ApiAudio, ApiFormattedText, ApiInputPrivacyRules, ApiInputStoryMediaArea, ApiMediaAreaTransform,
  ApiOnProgress, ApiPeer, ApiStory, ApiStoryPostingRefusal,
} from '../api/types';
import type { StoryUploadState } from '../types';
import type { StoryCancelRecord } from './storyDrafts';

import { VIDEO_PROCESSING_PROGRESS_SHARE } from '../config';
import { selectPeer } from '../global/selectors';
import { callApi, cancelApiProgress } from '../api/gramjs';
import { revokeAttachmentUrls } from './attachments';
import { getCurrentTabId } from './establishMultitabRole';
import {
  buildStoryCancelRecord, deleteStoryCancelRecord, getStoryCancelRecords, saveStoryCancelRecord,
} from './storyDrafts';
import { cancelVideoAttachmentProcessing, processVideoAttachment } from './videoProcessingQueue';

type StoryUploadRequest = {
  peer: ApiPeer;
  attachment: ApiAttachment;
  isSilent?: boolean;
  caption?: ApiFormattedText;
  mediaAreas?: ApiInputStoryMediaArea[];
} & ({
  editStoryId?: undefined;
  privacy: ApiInputPrivacyRules;
  period: number;
  isPinned?: boolean;
  isNoForwards?: boolean;
  albumIds?: number[];
  music?: ApiAudio;
} | {
  editStoryId: number;
  retainedAreasTransform?: ApiMediaAreaTransform;
});

type StoryUploadCallbacks = {
  onProgress: (progress: number, state: Exclude<StoryUploadState, 'failed'>) => void;
  onDone: (storyId?: number, mediaId?: string, story?: ApiStory) => void;
  onError: (error: string, refusal?: ApiStoryPostingRefusal) => void;
};

type StoryUploadResult = {
  storyId?: number;
  mediaId?: string;
  story?: ApiStory;
  error?: string;
  refusal?: ApiStoryPostingRefusal;
  isOutcomeUnknown?: true;
};

type Job = {
  request: StoryUploadRequest;
  callbacks: StoryUploadCallbacks;
  // One random id for all attempts, so a repeated request can't publish a duplicate
  randomId: string;
  processedAttachment?: ApiAttachment;
  progressCallback?: ApiOnProgress;
  resultPromise?: Promise<StoryUploadResult | undefined>;
  isRunning?: boolean;
  isCanceled?: boolean;
  hasUnknownOutcome?: boolean;
};

const PREPARE_FAILED_ERROR = 'PREPARE_FAILED';
export const UPLOAD_FAILED_ERROR = 'UPLOAD_FAILED';

const jobs = new Map<string, Job>();

export function startStoryUpload(id: string, request: StoryUploadRequest, callbacks: StoryUploadCallbacks) {
  jobs.set(id, { request, callbacks, randomId: generateStoryRandomId() });
  updateUnloadGuard();
  void runJob(id);
}

export function retryStoryUpload(id: string) {
  const job = jobs.get(id);
  if (!job || job.isRunning || job.isCanceled) return;

  void runJob(id);
}

export function cancelStoryUpload(id: string) {
  const job = jobs.get(id);
  if (!job || job.isCanceled) return;

  stopJob(id, job);
  const isPost = job.request.editStoryId === undefined;
  if (isPost && job.resultPromise) {
    void settleCanceledPost(id, job, job.resultPromise);
    return;
  }

  finishJob(id);
  if (isPost && job.hasUnknownOutcome) notifyCanceledStoryMaybePosted(job.request.peer.id);
}

export function cancelAllStoryUploads() {
  Array.from(jobs).forEach(([id, job]) => {
    stopJob(id, job);
    finishJob(id);
  });
}

export async function reconcileCanceledStoryUploads() {
  for (const { id } of await getStoryCancelRecords()) {
    await navigator.locks.request(buildStoryCancelLockName(id), { ifAvailable: true }, async (lock) => {
      if (!lock) return;

      const record = (await getStoryCancelRecords()).find((item) => item.id === id);
      if (record) await resolveCanceledStory(record);
    });
  }
}

async function runJob(id: string) {
  const job = jobs.get(id)!;
  const { request, callbacks } = job;
  const { attachment } = request;
  const hasProcessing = Boolean(attachment.videoProcessing);

  job.isRunning = true;

  try {
    if (hasProcessing && !job.processedAttachment) {
      callbacks.onProgress(0, 'preparing');
      const processedAttachment = await processVideoAttachment(id, attachment, (progress) => {
        callbacks.onProgress(progress * VIDEO_PROCESSING_PROGRESS_SHARE, 'preparing');
      });
      if (job.isCanceled) return;
      if (!processedAttachment) throw new Error(PREPARE_FAILED_ERROR);

      job.processedAttachment = processedAttachment;
    }

    const startProgress = hasProcessing ? VIDEO_PROCESSING_PROGRESS_SHARE : 0;
    const progressCallback: ApiOnProgress = (progress) => {
      callbacks.onProgress(startProgress + (1 - startProgress) * progress, 'uploading');
    };
    job.progressCallback = progressCallback;
    callbacks.onProgress(startProgress, 'uploading');

    const media = {
      type: 'upload' as const, attachment: job.processedAttachment ?? attachment, isSilent: request.isSilent,
    };
    let resultPromise: Promise<StoryUploadResult | undefined>;
    if (request.editStoryId !== undefined) {
      resultPromise = callApi('editStory', {
        peer: request.peer,
        storyId: request.editStoryId,
        media,
        mediaAreas: request.mediaAreas,
        retainedAreasTransform: request.retainedAreasTransform,
        caption: request.caption ?? { text: '' },
      }, progressCallback);
    } else {
      resultPromise = callApi('postStory', {
        peer: request.peer,
        media,
        mediaAreas: request.mediaAreas,
        caption: request.caption,
        privacy: request.privacy,
        period: request.period,
        isPinned: request.isPinned,
        isNoForwards: request.isNoForwards,
        albumIds: request.albumIds,
        music: request.music,
        randomId: job.randomId,
      }, progressCallback);
    }
    job.resultPromise = resultPromise;
    const result = await resultPromise;

    if (job.isCanceled) return;

    if (!result || result.error) {
      if (!result || result.isOutcomeUnknown) job.hasUnknownOutcome = true;
      callbacks.onError(result?.error || UPLOAD_FAILED_ERROR, result?.refusal);
      return;
    }

    finishJob(id);
    callbacks.onDone(result.storyId ?? result.story?.id, result.mediaId, result.story);
  } catch (err) {
    if (job.isCanceled) return;

    if (job.resultPromise) job.hasUnknownOutcome = true;
    callbacks.onError(hasProcessing && !job.processedAttachment ? PREPARE_FAILED_ERROR : (err as Error).message);
  } finally {
    job.isRunning = false;
    job.resultPromise = undefined;
  }
}

function stopJob(id: string, job: Job) {
  job.isCanceled = true;
  cancelVideoAttachmentProcessing(id);
  if (job.progressCallback) cancelApiProgress(job.progressCallback);
}

// The server may publish a post canceled during its request, so the job waits for the answer
async function settleCanceledPost(id: string, job: Job, resultPromise: Promise<StoryUploadResult | undefined>) {
  const record = buildStoryCancelRecord(job.randomId, getGlobal().currentUserId!, job.request.peer.id);

  try {
    await navigator.locks.request(buildStoryCancelLockName(record.id), async () => {
      await saveStoryCancelRecord(record);
      const result = await resultPromise.catch(() => undefined);
      if (jobs.get(id) !== job) return;

      if (result?.error && !result.isOutcomeUnknown && !job.hasUnknownOutcome) {
        await deleteStoryCancelRecord(record.id);
        return;
      }

      const settledRecord = { ...record, storyId: result?.error ? undefined : result?.storyId };
      if (settledRecord.storyId !== undefined) await saveStoryCancelRecord(settledRecord);
      await resolveCanceledStory(settledRecord);
    });
  } finally {
    finishJob(id);
  }
}

// Deletes only the id the server bound to the post's random id
async function resolveCanceledStory(record: StoryCancelRecord) {
  const global = getGlobal();
  if (global.passcode.isScreenLocked || !global.currentUserId) return;

  if (record.userId !== global.currentUserId) {
    await deleteStoryCancelRecord(record.id);
    return;
  }

  if (record.storyId === undefined) {
    notifyCanceledStoryMaybePosted(record.peerId);
    await deleteStoryCancelRecord(record.id);
    return;
  }

  const peer = selectPeer(global, record.peerId);
  if (!peer) return;

  const result = await callApi('deleteCanceledStory', { peer, storyId: record.storyId });
  if (!result) return;

  if (result.isDeleted) {
    getActions().apiUpdate({ '@type': 'deleteStory', peerId: record.peerId, storyId: record.storyId });
  } else {
    notifyCanceledStoryMaybePosted(record.peerId);
  }
  await deleteStoryCancelRecord(record.id);
}

function notifyCanceledStoryMaybePosted(peerId: string) {
  getActions().loadPeerStories({ peerId });
  getActions().showNotification({ message: { key: 'StoryCanceledMaybePosted' }, tabId: getCurrentTabId() });
}

function buildStoryCancelLockName(id: string) {
  return `tt-story-${id}`;
}

function finishJob(id: string) {
  const job = jobs.get(id);
  if (!job) return;

  jobs.delete(id);
  revokeAttachmentUrls(job.processedAttachment);
  revokeAttachmentUrls(job.request.attachment);
  updateUnloadGuard();
}

function updateUnloadGuard() {
  if (jobs.size) {
    window.addEventListener('beforeunload', handleBeforeUnload);
  } else {
    window.removeEventListener('beforeunload', handleBeforeUnload);
  }
}

function handleBeforeUnload(e: BeforeUnloadEvent) {
  e.preventDefault();
}

export function generateStoryRandomId() {
  return crypto.getRandomValues(new BigInt64Array(1))[0].toString();
}
