import { gunzipSync, gzipSync } from 'fflate';

import { bufferFromUtf8, bufferToUtf8, readUint32LE } from '../../../util/encoding/buffer';

// Match tgcalls' inflated signaling limit
const MAX_MESSAGE_BYTES = 2 * 1024 * 1024;
const GZIP_MAGIC = [0x1F, 0x8B];
const GZIP_FOOTER_BYTES = 8;
const GZIP_SIZE_BYTES = 4;

export function encodeSignalingMessage(message: unknown) {
  return gzipSync(bufferFromUtf8(JSON.stringify(message)));
}

export function decodeSignalingMessage(payload: Uint8Array): unknown {
  try {
    return JSON.parse(bufferToUtf8(inflate(payload)));
  } catch {
    return undefined;
  }
}

function inflate(payload: Uint8Array) {
  if (payload[0] !== GZIP_MAGIC[0] || payload[1] !== GZIP_MAGIC[1]) {
    if (payload.length > MAX_MESSAGE_BYTES) throw new Error('Signaling message is too large');
    return payload;
  }

  if (payload.length < GZIP_FOOTER_BYTES) throw new Error('Signaling message is truncated');

  const size = readUint32LE(payload, payload.length - GZIP_SIZE_BYTES);
  if (!size || size > MAX_MESSAGE_BYTES) throw new Error('Signaling message is too large');

  // The extra byte detects output exceeding the declared size even when the fixed buffer truncates it
  const inflated = gunzipSync(payload, { out: new Uint8Array(size + 1) });
  if (inflated.length !== size) throw new Error('Signaling message size mismatch');

  return inflated;
}
