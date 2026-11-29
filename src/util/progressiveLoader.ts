import { ApiMediaFormat } from '../api/types';

import { callApi } from '../api/gramjs';

const MB = 1024 * 1024;
const DEFAULT_PART_SIZE = 0.25 * MB;
const MAX_END_TO_CACHE = 5 * MB - 1; // We only cache the first 5 MB of each file
// Fits the stories the ribbon preloads, 5 per peer at 2 MB each, for about 20 peers
const MAX_CACHE_BYTES = 200 * MB;

// Iterates from the least recently used chunk
const bufferCache = new Map<string, ArrayBuffer>();
let bufferCacheBytes = 0;
const sizeCache = new Map<string, number>();
const pendingRequests = new Map<string, Promise<{ arrayBuffer?: ArrayBuffer; fullSize?: number } | undefined>>();

export async function* makeProgressiveLoader(
  url: string,
  start = 0,
  chunkSize = DEFAULT_PART_SIZE,
): AsyncGenerator<ArrayBuffer, void, undefined> {
  const match = url.match(/fileSize=(\d+)/);
  let fileSize;
  if (match) {
    fileSize = match && Number(match[1]);
  } else {
    fileSize = sizeCache.get(url);
  }

  while (true) {
    if (fileSize && start >= fileSize) return;

    let end = start + chunkSize - 1;
    if (fileSize && end > fileSize) {
      end = fileSize - 1;
    }

    // Check if we have the chunk in memory
    const cacheKey = `${url}:${start}-${end}`;
    let arrayBuffer = getCachedChunk(cacheKey);

    if (!arrayBuffer) {
      let request = pendingRequests.get(cacheKey);
      if (!request) {
        request = callApi('downloadMedia', {
          mediaFormat: ApiMediaFormat.Progressive,
          url,
          start,
          end,
        });

        pendingRequests.set(cacheKey, request);
      }

      const result = await request.finally(() => {
        pendingRequests.delete(cacheKey);
      });

      if (!result?.arrayBuffer) return;

      // If fileSize is not yet defined, retrieve it from the first chunk's response
      if (result.fullSize && !fileSize) {
        fileSize = result.fullSize;
        sizeCache.set(url, result.fullSize);
      }

      // Store the chunk in memory
      arrayBuffer = result.arrayBuffer;

      if (end <= MAX_END_TO_CACHE) {
        cacheChunk(cacheKey, result.arrayBuffer);
      }
    }

    // Yield the chunk data
    yield arrayBuffer;

    start = end + 1;
  }
}

function getCachedChunk(cacheKey: string) {
  const arrayBuffer = bufferCache.get(cacheKey);
  if (arrayBuffer) {
    // Moves the chunk to the most recently used end
    bufferCache.delete(cacheKey);
    bufferCache.set(cacheKey, arrayBuffer);
  }

  return arrayBuffer;
}

function cacheChunk(cacheKey: string, arrayBuffer: ArrayBuffer) {
  const previous = bufferCache.get(cacheKey);
  if (previous) {
    bufferCache.delete(cacheKey);
    bufferCacheBytes -= previous.byteLength;
  }

  bufferCache.set(cacheKey, arrayBuffer);
  bufferCacheBytes += arrayBuffer.byteLength;

  for (const [key, buffer] of bufferCache) {
    if (bufferCacheBytes <= MAX_CACHE_BYTES) break;

    bufferCache.delete(key);
    bufferCacheBytes -= buffer.byteLength;
  }
}
