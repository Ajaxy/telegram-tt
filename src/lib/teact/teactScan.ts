export type ScanCategory = 'Render' | 'Action' | 'Containers' | 'Selector' | 'Scheduler' | 'DOM' | 'Memo';

export interface ScanOperation {
  category: ScanCategory;
  name: string;
}

export interface ScanSample extends ScanOperation {
  start: number;
  duration: number;
  self: number;
  parentId?: number;
  id: number;
  instanceId?: number;
  reason?: string[];
  actionIds?: number[];
}

export interface ScanToken extends ScanSample {
  childTime: number;
}

const MAX_SAMPLES = 50000;
const MAX_PENDING_HIGHLIGHTS = 300;
const MAX_SLOW_FRAMES = 300;
const SLOW_FRAME_MS = 16.7;

let isRecording = false;
let isHighlighting = false;
let nextId = 0;
let samples: ScanSample[] = [];
let sampleCursor = 0;
let droppedSamples = 0;
let stoppedAt: number | undefined;
let frameId = 0;
let previousFrame: number | undefined;
let slowFrames: { start: number; duration: number }[] = [];
let scopedActionIds: number[] = [];
const pendingActionIds = new Set<number>();
const renderActionIds = new WeakMap<object, number[]>();
const stack: ScanToken[] = [];
let reasons = new WeakMap<object, { reasons: string[]; actionIds: number[] }>();
const highlights = new Map<number, () => Element[]>();
let onHighlight: VoidFunction | undefined;

export function getIsScanRecording() {
  return isRecording;
}

export function setScanRecording(value: boolean) {
  if (isRecording === value) return;
  isRecording = value;
  if (value) {
    stoppedAt = undefined;
    previousFrame = undefined;
    document.addEventListener('visibilitychange', resetScanFrame);
    frameId = requestAnimationFrame(trackScanFrame);
  } else {
    stoppedAt = performance.now();
    cancelAnimationFrame(frameId);
    document.removeEventListener('visibilitychange', resetScanFrame);
    highlights.clear();
    reasons = new WeakMap();
    pendingActionIds.clear();
  }
}

function resetScanFrame() {
  previousFrame = undefined;
}

function trackScanFrame(time: number) {
  if (!isRecording) return;
  if (!document.hidden && previousFrame !== undefined && time - previousFrame > SLOW_FRAME_MS) {
    slowFrames.push({ start: previousFrame, duration: time - previousFrame });
    if (slowFrames.length > MAX_SLOW_FRAMES) slowFrames.shift();
  }
  previousFrame = document.hidden ? undefined : time;
  frameId = requestAnimationFrame(trackScanFrame);
}

export function getScanFrames(period: number) {
  const cutoff = (stoppedAt ?? performance.now()) - period;
  return slowFrames.filter(({ start }) => start >= cutoff);
}

export function getScanActionIds() {
  if (!isRecording) return [];
  return stack.filter(({ category }) => category === 'Action').map(({ id }) => id);
}

export function queueScanActions() {
  for (const id of getScanActionIds()) pendingActionIds.add(id);
}

export function takeScanActions() {
  const ids = Array.from(pendingActionIds);
  pendingActionIds.clear();
  return ids;
}

export function withScanActions(ids: number[], callback: VoidFunction) {
  const previous = scopedActionIds;
  scopedActionIds = [...new Set([...previous, ...ids])];
  try {
    callback();
  } finally {
    scopedActionIds = previous;
  }
}

export function enterScanActions(ids: number[]) {
  const previous = scopedActionIds;
  scopedActionIds = [...new Set([...previous, ...ids])];
  return previous;
}

export function restoreScanActions(previous: number[]) {
  scopedActionIds = previous;
}

export function getScanRenderActions(instance: object) {
  return renderActionIds.get(instance) || [];
}

export function setScanHighlighting(value: boolean, callback?: VoidFunction) {
  isHighlighting = value;
  onHighlight = callback;
  if (!value) highlights.clear();
}

export function clearScan() {
  samples = [];
  sampleCursor = 0;
  droppedSamples = 0;
  slowFrames = [];
  previousFrame = undefined;
  if (!isRecording) stoppedAt = performance.now();
  highlights.clear();
  reasons = new WeakMap();
}

export function startScanOperation(category: ScanCategory, name: string): ScanToken | undefined {
  if (!isRecording) return undefined;

  const token: ScanToken = {
    category, name, id: ++nextId, parentId: stack[stack.length - 1]?.id,
    start: performance.now(), duration: 0, self: 0, childTime: 0,
  };
  stack.push(token);
  return token;
}

export function endScanOperation(token: ScanToken | undefined) {
  if (!token) return;

  const duration = performance.now() - token.start;
  stack.pop();
  const parent = stack[stack.length - 1];
  if (parent) parent.childTime += duration;

  const sample: ScanSample = {
    category: token.category, name: token.name, id: token.id, parentId: token.parentId,
    start: token.start, duration, self: Math.max(0, duration - token.childTime),
    instanceId: token.instanceId, reason: token.reason, actionIds: token.actionIds,
  };
  if (samples.length < MAX_SAMPLES) {
    samples.push(sample);
  } else {
    samples[sampleCursor] = sample;
    droppedSamples++;
    sampleCursor = (sampleCursor + 1) % MAX_SAMPLES;
  }
}

export function markScanReason(instance: object, reason: string) {
  if (!isRecording) return;

  const entry = reasons.get(instance) || { reasons: [], actionIds: [] };
  if (!entry.reasons.includes(reason)) entry.reasons.push(reason);
  for (const id of [...getScanActionIds(), ...scopedActionIds]) {
    if (!entry.actionIds.includes(id)) entry.actionIds.push(id);
  }
  reasons.set(instance, entry);
}

export function recordScanRender(
  token: ScanToken | undefined, instance: object, id: number, getElements: () => Element[],
) {
  if (!token) return;

  const entry = reasons.get(instance);
  reasons.delete(instance);
  token.instanceId = id;
  token.reason = entry?.reasons || [];
  token.actionIds = [...new Set([...(entry?.actionIds || []), ...scopedActionIds, ...getScanActionIds()])];
  renderActionIds.set(instance, token.actionIds);
  if (isHighlighting && highlights.size < MAX_PENDING_HIGHLIGHTS) {
    highlights.set(id, getElements);
    onHighlight?.();
  }
}

export function takeScanHighlights() {
  const result = Array.from(highlights.values());
  highlights.clear();
  return result;
}

export function getScanDroppedSamples() {
  return droppedSamples;
}

export function getScanSamples(period: number) {
  const cutoff = (stoppedAt ?? performance.now()) - period;
  const ordered = sampleCursor ? [...samples.slice(sampleCursor), ...samples.slice(0, sampleCursor)] : samples;
  return ordered.filter(({ start }) => start >= cutoff);
}

export function getScanReport(period: number) {
  const groups = new Map<string, ScanOperation & {
    calls: number; total: number; self: number; max: number; durations: number[];
  }>();
  for (const sample of getScanSamples(period)) {
    const key = `${sample.category}:${sample.name}`;
    let group = groups.get(key);
    if (!group) {
      group = { category: sample.category, name: sample.name, calls: 0, total: 0, self: 0, max: 0, durations: [] };
      groups.set(key, group);
    }
    group.calls++;
    group.total += sample.duration;
    group.self += sample.self;
    group.max = Math.max(group.max, sample.duration);
    group.durations.push(sample.duration);
  }

  return Array.from(groups.values(), ({ durations, ...group }) => {
    durations.sort((a, b) => a - b);
    const percentile = (fraction: number) => durations[Math.ceil(durations.length * fraction) - 1];
    return { ...group, average: group.total / group.calls, p50: percentile(0.5), p95: percentile(0.95),
      p99: percentile(0.99) };
  });
}

if (import.meta.env.DEV && typeof document !== 'undefined') {
  void import('./teactScanPanel').then(({ mountTeactScanPanel }) => mountTeactScanPanel());
}
