import type { StoryUpload } from '../../../types';

import { unique } from '../../../util/iteratees';

export function mergeStoryUploadPeerIds(orderedPeerIds: string[], uploads?: StoryUpload[]) {
  if (!uploads?.length) return orderedPeerIds;

  const uploadPeerIds = unique(uploads.map(({ peerId }) => peerId)).filter((id) => !orderedPeerIds.includes(id));
  return uploadPeerIds.length ? [...uploadPeerIds, ...orderedPeerIds] : orderedPeerIds;
}

export function getLastStoryUploadByPeerId(uploads?: StoryUpload[]) {
  return (uploads || []).reduce<Record<string, StoryUpload>>((acc, upload) => {
    acc[upload.peerId] = upload;
    return acc;
  }, {});
}
