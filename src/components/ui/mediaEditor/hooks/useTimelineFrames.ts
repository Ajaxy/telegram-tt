import {
  useEffect, useRef, useState, useUnmountCleanup,
} from '@teact';

import type { CancellableCallback } from '../../../../util/PostMessageConnector';
import type { Size } from '../render/transform';

import { compact } from '../../../../util/iteratees';
import { cancelVideoProcessing, requestVideoProcessing } from '../../../../util/launchVideoProcessingWorker';

type Options = {
  blob?: Blob;
  blobUrl?: string;
  count: number;
  frameSize: Size;
  canDecodeVideo: boolean;
  start: number;
  duration: number;
};

type Bitmaps = (ImageBitmap | undefined)[];

export type FrameSet = {
  start: number;
  duration: number;
  frames: Bitmaps;
};

const NO_FRAME_SETS: FrameSet[] = [];

// Returns the frame sets to draw bottom to top: a new set shows up over the last complete one frame by frame
export default function useTimelineFrames({
  blob,
  blobUrl,
  count,
  frameSize,
  canDecodeVideo,
  start,
  duration,
}: Options) {
  const [frameSets, setFrameSets] = useState(NO_FRAME_SETS);
  const baseSetRef = useRef<FrameSet>();
  const topSetRef = useRef<FrameSet>();
  const isTopCompleteRef = useRef(false);
  const replacedBitmapsRef = useRef<Bitmaps>([]);
  const { width, height } = frameSize;

  useEffect(() => {
    if (!blob || !blobUrl || !count || !width || !height || !duration) return undefined;

    const frameSet: FrameSet = { start, duration, frames: new Array(count).fill(undefined) };
    let isCancelled = false;

    const handleFrame: CancellableCallback = (index: number, bitmap: ImageBitmap) => {
      if (isCancelled) {
        bitmap.close();
        return;
      }

      frameSet.frames[index] = bitmap;
      if (topSetRef.current !== frameSet) {
        const replacedSet = isTopCompleteRef.current ? baseSetRef.current : topSetRef.current;
        if (isTopCompleteRef.current) baseSetRef.current = topSetRef.current;
        replacedBitmapsRef.current.push(...replacedSet?.frames || []);
        topSetRef.current = frameSet;
        isTopCompleteRef.current = false;
      }
      setFrameSets(compact([baseSetRef.current, frameSet]));
    };

    const request = canDecodeVideo ? requestVideoProcessing({
      name: 'getTimelineFrames',
      args: [blob, {
        count, width, height, start, duration,
      }, handleFrame],
    }) : extractFramesWithVideo(blobUrl, count, { width, height }, start, duration, handleFrame, () => isCancelled);

    void request.then(() => {
      if (!isCancelled && topSetRef.current === frameSet) isTopCompleteRef.current = true;
    }, () => undefined);

    return () => {
      isCancelled = true;
      if (canDecodeVideo) cancelVideoProcessing(handleFrame);
    };
  }, [blob, blobUrl, count, width, height, canDecodeVideo, start, duration]);

  useEffect(() => {
    closeBitmaps(replacedBitmapsRef.current);
    replacedBitmapsRef.current = [];
  }, [frameSets]);

  useUnmountCleanup(() => {
    closeBitmaps(replacedBitmapsRef.current);
    closeBitmaps(baseSetRef.current?.frames || []);
    closeBitmaps(topSetRef.current?.frames || []);
  });

  return frameSets;
}

function closeBitmaps(bitmaps: Bitmaps) {
  bitmaps.forEach((bitmap) => bitmap?.close());
}

async function extractFramesWithVideo(
  blobUrl: string,
  count: number,
  frameSize: Size,
  start: number,
  duration: number,
  onFrame: (index: number, bitmap: ImageBitmap) => void,
  getIsCancelled: () => boolean,
) {
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  video.src = blobUrl;

  try {
    await new Promise((resolve, reject) => {
      video.addEventListener('loadeddata', resolve, { once: true });
      video.addEventListener('error', reject, { once: true });
    });

    const canvas = new OffscreenCanvas(frameSize.width, frameSize.height);
    const ctx = canvas.getContext('2d')!;
    const step = duration / count;

    for (let i = 0; i < count; i++) {
      if (getIsCancelled()) return;
      video.currentTime = start + step * (i + 0.5);
      await new Promise((resolve) => {
        video.addEventListener('seeked', resolve, { once: true });
      });
      drawCover(ctx, video, frameSize);
      onFrame(i, await createImageBitmap(canvas));
    }
  } finally {
    video.removeAttribute('src');
    video.load();
  }
}

function drawCover(ctx: OffscreenCanvasRenderingContext2D, video: HTMLVideoElement, size: Size) {
  const scale = Math.max(size.width / video.videoWidth, size.height / video.videoHeight);
  const width = video.videoWidth * scale;
  const height = video.videoHeight * scale;
  ctx.drawImage(video, (size.width - width) / 2, (size.height - height) / 2, width, height);
}
