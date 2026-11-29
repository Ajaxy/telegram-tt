import type { Size } from '../render/transform';

const AVC_CODECS = ['avc1.640028', 'avc1.4d4028', 'avc1.42001f'];
const PROBE_BITRATE = 2_000_000;
const PROBE_FRAME_RATE = 30;
// Music is mixed into the story as AAC, the format of the video processing worker
const AAC_CODEC = 'mp4a.40.2';
const AAC_PROBE_SAMPLE_RATE = 48_000;
const AAC_PROBE_CHANNELS = 2;
const AAC_PROBE_BITRATE = 128_000;

const cache = new Map<string, Promise<boolean>>();
let canEncodeAacPromise: Promise<boolean> | undefined;

export function checkCanEncodeVideo(size: Size) {
  const key = `${size.width}x${size.height}`;
  let result = cache.get(key);
  if (!result) {
    result = detectCanEncodeVideo(size);
    cache.set(key, result);
  }

  return result;
}

async function detectCanEncodeVideo({ width, height }: Size) {
  if (typeof VideoEncoder === 'undefined' || typeof OffscreenCanvas === 'undefined') return false;

  for (const codec of AVC_CODECS) {
    try {
      const { supported } = await VideoEncoder.isConfigSupported({
        codec, width, height, bitrate: PROBE_BITRATE, framerate: PROBE_FRAME_RATE,
      });
      if (supported) return true;
    } catch {
      // Unsupported configuration throws in some browsers
    }
  }

  return false;
}

export function checkCanEncodeAac() {
  canEncodeAacPromise ??= detectCanEncodeAac();
  return canEncodeAacPromise;
}

async function detectCanEncodeAac() {
  if (typeof AudioEncoder === 'undefined') return false;

  try {
    const { supported } = await AudioEncoder.isConfigSupported({
      codec: AAC_CODEC,
      sampleRate: AAC_PROBE_SAMPLE_RATE,
      numberOfChannels: AAC_PROBE_CHANNELS,
      bitrate: AAC_PROBE_BITRATE,
    });
    return Boolean(supported);
  } catch {
    return false;
  }
}
