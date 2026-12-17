import { getActions, getGlobal } from '../global';

import type { StoryPostingRefusal } from '../global/helpers/stories';
import type { StoryPublisherSource } from '../types';

import { GIF_MIME_TYPE, SUPPORTED_PHOTO_CONTENT_TYPES, SUPPORTED_VIDEO_CONTENT_TYPES } from '../config';
import { getStoryPostingBlocker } from '../global/helpers/stories';
import { Bundles, loadModule } from './moduleLoader';
import { openSystemFilesDialog } from './systemFilesDialog';

const STORY_CONTENT_TYPES = new Set(
  [...SUPPORTED_PHOTO_CONTENT_TYPES, ...SUPPORTED_VIDEO_CONTENT_TYPES].filter((type) => type !== GIF_MIME_TYPE),
);
const STORY_CONTENT_ACCEPT = Array.from(STORY_CONTENT_TYPES).join(',');
const STORY_SHARE_MAX_SIZE = 100 * 1024 * 1024;

// The file dialog opens only right from a click, so the server check runs alongside it
export function openStoryMediaPicker(peerId: string) {
  const blocker = getStoryPostingBlocker(getGlobal(), peerId);
  if (blocker) {
    showStoryPostingRefusal(blocker, peerId);
    return;
  }

  openSystemFilesDialog(STORY_CONTENT_ACCEPT, (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (file) startStoryPosting(peerId, file);
  }, true);
  void loadModule(Bundles.Extra);
  getActions().checkCanPostStory({ peerId });
}

// The type of a dragged file is known before the drop, so other drags are not accepted at all
export function getIsStoryDragAcceptable({ items }: DataTransfer) {
  return items.length === 1 && items[0].kind === 'file' && STORY_CONTENT_TYPES.has(items[0].type);
}

export function startStoryPosting(peerId: string, file: File) {
  const blocker = getStoryPostingBlocker(getGlobal(), peerId);
  if (blocker) {
    showStoryPostingRefusal(blocker, peerId);
    return;
  }

  const source = buildStoryPublisherSource(file);
  if (!source) {
    getActions().showNotification({ message: { key: 'StoryInvalidFile' } });
    return;
  }

  getActions().openStoryPublisher({ peerId, source });
}

export function buildStoryPublisherSource(file: File): StoryPublisherSource | undefined {
  if (!STORY_CONTENT_TYPES.has(file.type)) return undefined;

  return {
    blobUrl: URL.createObjectURL(file),
    mimeType: file.type,
    filename: file.name,
    size: file.size,
  };
}

// A mini app gives a link, and the browser reads it only from https servers that allow CORS
export async function fetchStoryShareMedia(url: string) {
  if (new URL(url).protocol !== 'https:') return undefined;

  const response = await fetch(url);
  const size = Number(response.headers.get('Content-Length'));
  if (!response.ok || !response.body || size > STORY_SHARE_MAX_SIZE) return undefined;

  const reader = response.body.getReader();
  const chunks: BlobPart[] = [];
  let loadedSize = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    loadedSize += value.length;
    if (loadedSize > STORY_SHARE_MAX_SIZE) {
      void reader.cancel();
      return undefined;
    }
    chunks.push(new Uint8Array(value));
  }

  const type = response.headers.get('Content-Type')?.split(';')[0] || '';
  const filename = new URL(url).pathname.split('/').pop() || 'story';
  return new File(chunks, filename, { type });
}

export function showStoryPostingRefusal(refusal: StoryPostingRefusal, peerId: string, tabId?: number) {
  const {
    openFrozenAccountModal, openPremiumModal, openLimitReachedModal, openBoostModal, showNotification,
  } = getActions();

  switch (refusal.type) {
    case 'frozen':
      openFrozenAccountModal({ tabId });
      break;
    case 'premiumRequired':
      openPremiumModal({ initialSection: 'stories', tabId });
      break;
    case 'countLimit':
      openLimitReachedModal({ limit: 'storiesExpiring', tabId });
      break;
    case 'weeklyLimit':
      openLimitReachedModal({ limit: 'storiesWeekly', tabId });
      break;
    case 'monthlyLimit':
      openLimitReachedModal({ limit: 'storiesMonthly', tabId });
      break;
    case 'boostsRequired':
      showNotification({ message: { key: 'StoryBoostsRequired' }, tabId });
      openBoostModal({ chatId: peerId, tabId });
      break;
    case 'liveAlready':
      showNotification({ message: { key: 'StoryLiveAlready' }, tabId });
      break;
    case 'error':
      showNotification({
        message: refusal.error
          ? { key: 'StoryUploadFailedWithReason', variables: { error: refusal.error } }
          : { key: 'StoryUploadFailed' },
        tabId,
      });
      break;
  }
}
