import { DEBUG } from '../config';
import { clamp } from './math';

import Deferred from './Deferred';

const MAX_CONCURRENT_CONNECTIONS = 3;
const MAX_CONCURRENT_CONNECTIONS_PREMIUM = 6;

const MAX_ACTIVE_REQUEST_SIZE = 9 * 1024 * 1024;
const MAX_ACTIVE_REQUEST_SIZE_PREMIUM = 20 * 1024 * 1024;

const FOREMAN_MAX_HEAP_SIZE = MAX_ACTIVE_REQUEST_SIZE_PREMIUM / MAX_CONCURRENT_CONNECTIONS_PREMIUM;

// Telegram Desktop keeps 1 MB in flight per upload session; an upload connection starts with it
const MIN_UPLOAD_SIZE_PER_CONNECTION = 1024 * 1024;
const MAX_UPLOAD_SIZE_PER_CONNECTION = 4 * 1024 * 1024;
// Above the round trip of high-latency connections, so their heaps can grow, and far below the upload timeouts
const UPLOAD_HEAP_DURATION = 3000;

interface Delivery {
  time: number;
  size: number;
}

interface QueuedRequest {
  deferred: Deferred<number>;
  requestSize: number;
}

interface BandwidthLimits {
  maxActiveSize: number;
  maxActiveSizePremium: number;
  foremanHeapSize: number;
  maxForemanHeapSize?: number;
}

const DOWNLOAD_LIMITS: BandwidthLimits = {
  maxActiveSize: MAX_ACTIVE_REQUEST_SIZE,
  maxActiveSizePremium: MAX_ACTIVE_REQUEST_SIZE_PREMIUM,
  foremanHeapSize: FOREMAN_MAX_HEAP_SIZE,
};

const UPLOAD_LIMITS: BandwidthLimits = {
  maxActiveSize: MAX_CONCURRENT_CONNECTIONS * MAX_UPLOAD_SIZE_PER_CONNECTION,
  maxActiveSizePremium: MAX_CONCURRENT_CONNECTIONS_PREMIUM * MAX_UPLOAD_SIZE_PER_CONNECTION,
  foremanHeapSize: MIN_UPLOAD_SIZE_PER_CONNECTION,
  maxForemanHeapSize: MAX_UPLOAD_SIZE_PER_CONNECTION,
};

const dcManagers: Record<number, DcBandwidthManager> = {};
const dcUploadManagers: Record<number, DcBandwidthManager> = {};

export function getDcBandwidthManager(dcId: number, isPremium: boolean): DcBandwidthManager {
  return getManager(dcManagers, DOWNLOAD_LIMITS, dcId, isPremium);
}

export function getDcUploadBandwidthManager(dcId: number, isPremium: boolean): DcBandwidthManager {
  return getManager(dcUploadManagers, UPLOAD_LIMITS, dcId, isPremium);
}

function getManager(
  managers: Record<number, DcBandwidthManager>, limits: BandwidthLimits, dcId: number, isPremium: boolean,
) {
  managers[dcId] ??= new DcBandwidthManager(limits);
  const dcManager = managers[dcId];
  dcManager.updateIsPremium(isPremium);
  return dcManager;
}

if (DEBUG) {
  (globalThis as any).getDcManagers = () => ({ download: dcManagers, upload: dcUploadManagers });
}

class Foreman {
  activeRequestHeapSize = 0;

  private maxRequestHeapSize: number;

  private deliveries: Delivery[] = [];

  private deliveredSize = 0;

  constructor(private minHeapSize: number, private maxHeapSize = minHeapSize) {
    this.maxRequestHeapSize = minHeapSize;
  }

  canAccept(requestSize: number) {
    return this.activeRequestHeapSize + requestSize <= this.maxRequestHeapSize;
  }

  resetHeapSize() {
    this.maxRequestHeapSize = this.minHeapSize;
    this.deliveries = [];
    this.deliveredSize = 0;
  }

  // Sets the heap to the size delivered during the last `duration`
  reportDelivery(size: number, duration: number) {
    const now = performance.now();
    this.deliveries.push({ time: now, size });
    this.deliveredSize += size;
    while (this.deliveries[0].time < now - duration) {
      this.deliveredSize -= this.deliveries.shift()!.size;
    }
    this.maxRequestHeapSize = clamp(this.deliveredSize, this.minHeapSize, this.maxHeapSize);
  }
}

class DcBandwidthManager {
  private foremans: Foreman[] = [];

  private maxConnections: number = MAX_CONCURRENT_CONNECTIONS;
  private maxActiveSize: number;

  private queuedRequests: QueuedRequest[] = [];

  private priorityQueuedRequests: QueuedRequest[] = [];

  activeRequestSize = 0;

  constructor(private limits: BandwidthLimits) {
    const maxForemans = Math.max(MAX_CONCURRENT_CONNECTIONS, MAX_CONCURRENT_CONNECTIONS_PREMIUM);

    this.maxActiveSize = limits.maxActiveSize;
    this.foremans = Array(maxForemans)
      .fill(undefined)
      .map(() => new Foreman(limits.foremanHeapSize, limits.maxForemanHeapSize));
  }

  updateIsPremium(isPremium: boolean) {
    this.maxConnections = isPremium ? MAX_CONCURRENT_CONNECTIONS_PREMIUM : MAX_CONCURRENT_CONNECTIONS;
    this.maxActiveSize = isPremium ? this.limits.maxActiveSizePremium : this.limits.maxActiveSize;
  }

  // A request waits for any connection that can take it, so a stalled connection does not hold the queue
  requestWorker(isPriority: boolean, requestSize: number): Promise<number> {
    const foremanIndex = this.reserveForeman(requestSize);
    if (foremanIndex !== undefined) return Promise.resolve(foremanIndex);

    const deferred = new Deferred<number>();
    (isPriority ? this.priorityQueuedRequests : this.queuedRequests).push({ deferred, requestSize });
    return deferred.promise;
  }

  releaseWorker(foremanIndex: number, requestSize: number) {
    this.activeRequestSize -= requestSize;
    this.foremans[foremanIndex].activeRequestHeapSize -= requestSize;

    this.processQueue();

    // The network may change before the next request, so it starts again from the initial heap sizes
    if (!this.activeRequestSize) {
      this.foremans.forEach((foreman) => foreman.resetHeapSize());
    }
  }

  // An upload connection keeps in flight the size answered on it during the last `UPLOAD_HEAP_DURATION`, so a request
  // is answered in about that time. Responses that arrive together cannot grow the heap beyond what was in flight.
  reportResponse(foremanIndex: number, requestSize: number) {
    this.foremans[foremanIndex].reportDelivery(requestSize, UPLOAD_HEAP_DURATION);
    this.processQueue();
  }

  private processQueue() {
    while (true) {
      const queuedRequest = this.priorityQueuedRequests[0] || this.queuedRequests[0];
      if (!queuedRequest) return;

      const foremanIndex = this.reserveForeman(queuedRequest.requestSize);
      if (foremanIndex === undefined) return;

      (this.priorityQueuedRequests.shift() || this.queuedRequests.shift())!.deferred.resolve(foremanIndex);
    }
  }

  private reserveForeman(requestSize: number) {
    if (this.activeRequestSize + requestSize > this.maxActiveSize) return undefined;

    // Prefer filling up free foremans to avoid unnecessary connections
    const foremanIndex = this.foremans.findIndex((foreman, i) => (
      i < this.maxConnections && foreman.canAccept(requestSize)
    ));
    if (foremanIndex === -1) return undefined;

    this.foremans[foremanIndex].activeRequestHeapSize += requestSize;
    this.activeRequestSize += requestSize;
    return foremanIndex;
  }

  getForeman(index: number): Foreman {
    return this.foremans[index];
  }

  get queueLength() {
    return this.queuedRequests.length + this.priorityQueuedRequests.length;
  }
}
