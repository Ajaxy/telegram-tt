// Sandbox worker: trusted glue around one Nova engine (invariants 1 and 5).
//
// Everything evaluated inside the engine — widget scripts, the DOM library, our
// shim — is untrusted. It gets exactly ONE capability: the `__host(kind,
// payload)` function below, which takes and returns strings. No
// fetch/XHR/WebSocket or any other browser API is exposed to it.
//
// On native clients this file corresponds to the thread that owns the engine;
// `waitQuery` blocks on a semaphore there. Here the widget's code waits for the
// host's answer without knowing (nova.ts), so the page needs no cross-origin
// isolation (local patch, NOTICE.md): a task is a generator that yields where
// code runs in the engine, and what arrives meanwhile waits for it.

import sandboxBundle from 'virtual:sandbox-bundle';
import { CpuBudget, DEFERRABLE, MAX_DEFERRED_LIFECYCLE, MAX_DEFERRED_STATE, opsCostMs, queryLimitHit as queryLimitOf, queryLimitReason } from './cpu-budget';
import { Nova, type HostArg, type HostValue, type NovaError, type NovaResult } from './nova';
import { LIMIT_DEFAULTS, MOVE_EVENTS, STATE_EVENTS, dropMovesOf, eventToDrop, isInput, takeHoversOf, type NodeId, type WidgetEvent, MAX_ANIM_BATCH_BYTES, MAX_TIMER_DELAY_MS, WASM_BOOT_BYTES, WASM_INITIAL_PAGES, WASM_PAGE_BYTES, type HostToWorker, type SandboxConfig, type Stats, type WorkerToHost } from '../shared/protocol';

import { STORAGE_QUOTA_BYTES } from '../shared/sdk-policy';
import { formatIntl } from '../shared/intl';

const post = (msg: WorkerToHost) => (self as unknown as Worker).postMessage(msg);

const QUERY_TIMEOUT_MS = 3000;
/**
 * Wasm shadow stack the engine's JavaScript calls may use before a RangeError. V8's own stack (about 1 MB, the same
 * under JSPI) holds the wasm frames and fills first on recursion through builtins: in Node 26 it overflowed at twice
 * this (a dead engine instead of a RangeError), and `[].map` recursion gets about 130 deep. Native clients allow far more.
 */
const NOVA_STACK_LIMIT = 192 * 1024;
const MAX_LOG = 4000;
/**
 * What one task may send the page to validate and render (`ops`, `anim`, `listen`, `pd`), in characters: the page pays
 * for it on its main thread before anything is charged, and the widget's own code chooses when to flush (local patch).
 */
const MAX_TASK_HOST_CHARS = 4 * 1024 * 1024;
/** Two full areas of the quota at 12 JSON characters per byte (`\uXXXX` escapes plus the quotes, colon and comma of tiny pairs): a longer commit cannot be within the quota. */
const MAX_STORAGE_COMMIT_CHARS = 2 * 12 * STORAGE_QUOTA_BYTES + 64;

let nova: Nova;
let wasmMemory: WebAssembly.Memory;
let config: SandboxConfig;

/** A task's work: yields the promise of a call into the engine, and goes on with what it settles to. */
type Steps<T = void> = Generator<Promise<unknown>, T, unknown>;

/** The features this runtime implements; the rest of what a host asks for is dropped (Swift: `runtimeFeatures`). */
const WEB_FEATURES = new Set(['webAnimations', 'noInPlaceText', 'noAttrFast', 'noCanvasRect']);
const withWebFeatures = (c: SandboxConfig): SandboxConfig => ({ ...c, features: (c.features ?? []).filter((f) => WEB_FEATURES.has(f)) });
/** The memory limit the wasm Memory was sized for in `warm`; `start` cannot exceed it. */
let warmedMemoryLimitBytes = 0;
/**
 * The engine heap the sandbox bundle holds once it is in: the widget's limit counts on top of it. Our shim takes
 * ~5.4 MB on Nova (1.9 MB on QuickJS, for which the 8 MB limit was set), which left a widget ~2.6 MB.
 */
let shimHeapBytes = 0;
let dead = false;
let interrupted = false;
let deadline = 0;
/** Wall time this task's layout queries have blocked for, and whether that passed the task's query budget (docs/decisions.md, Runtime limits). */
let taskQueryMs = 0;
let taskQueries = 0;
/** Modelled main-thread cost of the ops this task sent (cpu-budget.ts `opsCostMs`). */
let taskOpsCostMs = 0;
let taskHostChars = 0;
/** Messages for the page's main thread it has not reported its time on yet (`hostCost`), and a task waits for that. */
let unreportedHostWork = 0;
let isWaitingForHost = false;
let queryLimitHit: 'count' | 'time' | null = null;
/** Slice given to the running task (for the kill message); the boot task gets cpuLimitMs. */
let currentSliceMs = 0;
let currentKind = 'boot';
let budget: CpuBudget;
/** The main-thread window (`mainThreadQuotaMs`): layout queries and the cost of the ops, apart from the JS quota. */
let mainBudget: CpuBudget;
// All of the page's time is paid back, as the JS quota's: it is measured (`hostCost`), not modelled (local patch)
const newMainBudget = (c: SandboxConfig) => new CpuBudget({ cpuLimitMs: c.cpuLimitMs, cpuQuotaMs: c.mainThreadQuotaMs ?? LIMIT_DEFAULTS.mainThreadQuotaMs, cpuQuotaWindowMs: c.cpuQuotaWindowMs, cpuKillAfterMs: 0 }, Infinity);
/** JS time of the current task that is ours, not the widget's (evaluating the sandbox bundle). */
let excludeMs = 0;
let lastThrottleDiag = -Infinity;
const throttledSinceDiag: Record<string, number> = {};
let lastBinary: Uint8Array | null = null;
/** A task is running or waiting for a host call's answer; what comes meanwhile waits in `afterTask`, in order. */
let busy = false;
const afterTask: (() => void)[] = [];
/** When the waiting query was asked, and what settles its answer (the host's `answer` with its number, or a timeout). */
let askedAt = 0;
let querySeq = 0;
let answerWaiter: ((answer: Extract<HostToWorker, { type: 'answer' }> | undefined) => void) | null = null;
/** When the current task started: what its scripts have spent so far counts against the quota (local patch, NOTICE.md). */
let taskStartedAt = 0;
/** Inline scripts wait for the quota; `loaded` waits for them (local patch, NOTICE.md). */
let scriptsPending = false;
let loadedPending = false;
const queue: HostToWorker[] = [];

// ───────────────────────── visibility and the deferred-task queue ─────────────────────────
//
// Hidden widget (host said `visibility {visible: false}`): no frames are
// requested from the renderer (one is requested on return if the shim asked),
// timers fire at most once per second, batched into one wake-up, and the shim
// gets `visibilitychange`. Deferred tasks keep their order; one `fire` per
// timer id, one frame at most.

let visible = true;
let frameWanted = false;
/** `budget`: the quota's kind when it is not `kind` (an event that is no input waits as `lifecycle`). */
interface Deferred { kind: string; arg: unknown; budget?: string }
const deferred: Deferred[] = [];
/** The `lifecycle` events in `deferred` that `MAX_DEFERRED_LIFECYCLE` counts: all but the elements' states. */
let waitingLifecycle = 0;
/** The state event (protocol.ts `STATE_EVENTS`) that waits in `deferred` for each element, oldest first. */
const waitingState = new Map<NodeId, Deferred>();
let lifecycleDropped = 0;
let lastLifecycleDiag = -Infinity;
let wakeTimer: ReturnType<typeof setTimeout> | null = null;
let wakeAt = Infinity;
/** Next 1 Hz boundary at which hidden timers fire (0 = none scheduled). */
let hiddenTickAt = 0;

function defer(kind: string, arg: unknown, budgetKind = kind) {
  if (kind === 'frame') {
    const f = deferred.find((d) => d.kind === 'frame');
    if (f) { f.arg = arg; return; }
  } else if (kind === 'timer' && deferred.some((d) => d.kind === 'timer' && d.arg === arg)) {
    return; // intervals do not accumulate missed ticks
  } else if (kind === 'scripts' && deferred.some((d) => d.kind === 'scripts')) {
    return;
  } else if (budgetKind === 'lifecycle') {
    // A move that waits right after another of its pointer's takes its place, the movement of both summed
    const ev = arg as WidgetEvent, last = deferred[deferred.length - 1];
    if (MOVE_EVENTS.has(ev.type) && last?.budget === 'lifecycle') {
      const was = last.arg as WidgetEvent;
      if (was.type === ev.type && was.pointerId === ev.pointerId) {
        last.arg = { ...ev, movementX: (was.movementX ?? 0) + (ev.movementX ?? 0), movementY: (was.movementY ?? 0) + (ev.movementY ?? 0) };
        return;
      }
    }
    if (STATE_EVENTS.has(ev.type)) {
      // An element's newest state takes the place of the one that waits (protocol.ts `STATE_EVENTS`), behind what came
      // before it, as HTML queues a coalesced `toggle` anew. Past MAX_DEFERRED_STATE elements the oldest goes, most
      // likely a removed element's: ids are never reused.
      const waiting = waitingState.get(ev.targetId);
      if (waiting) {
        waitingState.delete(ev.targetId);
        deferred.splice(deferred.indexOf(waiting), 1);
      } else if (waitingState.size >= MAX_DEFERRED_STATE) {
        const [id, oldest] = waitingState.entries().next().value!;
        waitingState.delete(id);
        deferred.splice(deferred.indexOf(oldest), 1);
        noteLifecycleDropped();
      }
      const item = { kind, arg, budget: budgetKind };
      waitingState.set(ev.targetId, item);
      deferred.push(item);
      return;
    }
    // A thousand animations ending each frame pile up while the widget is throttled: at most MAX_DEFERRED_LIFECYCLE wait
    const isState = (d: Deferred) => STATE_EVENTS.has((d.arg as WidgetEvent).type);
    const drop = waitingLifecycle < MAX_DEFERRED_LIFECYCLE ? null
      : eventToDrop(deferred, (d) => (d.budget === 'lifecycle' && !isState(d) ? (d.arg as WidgetEvent).type : undefined), ev.type);
    if (drop !== null) {
      if (drop >= 0) {
        deferred.splice(drop, 1);
        waitingLifecycle--;
      }
      noteLifecycleDropped();
      if (drop < 0) return;
    }
    waitingLifecycle++;
  }
  deferred.push(budgetKind === kind ? { kind, arg } : { kind, arg, budget: budgetKind });
}

function noteLifecycleDropped() {
  lifecycleDropped++;
  const now = performance.now();
  if (now - lastLifecycleDiag >= 1000) {
    lastLifecycleDiag = now;
    post({ type: 'diag', kind: 'lifecycle-dropped', detail: `${lifecycleDropped} page events (load, toggle, animation, transition, a pointer's hover or move) dropped: at most ${MAX_DEFERRED_LIFECYCLE} wait for the CPU quota, and the states of ${MAX_DEFERRED_STATE} elements` });
    lifecycleDropped = 0;
  }
}

/** `item` left `deferred` to run, or was taken out of it. */
function leftDeferred(item: Deferred) {
  if (item.budget !== 'lifecycle') return;
  const ev = item.arg as WidgetEvent;
  if (waitingState.get(ev.targetId) === item) waitingState.delete(ev.targetId);
  else waitingLifecycle--;
}

function scheduleWake(at: number) {
  if (wakeTimer && at >= wakeAt) return;
  if (wakeTimer) clearTimeout(wakeTimer);
  wakeAt = at;
  wakeTimer = setTimeout(wake, Math.max(0, at - performance.now()));
}

function wake() {
  wakeTimer = null;
  wakeAt = Infinity;
  hiddenTickAt = 0;
  runDeferred();
}

/**
 * Runs deferred tasks in order; stops if one is deferred again, which goes back ahead of the rest. They stay in
 * `deferred` until each runs, so what comes meanwhile goes behind them.
 */
function runDeferred() {
  while (deferred.length) {
    if (dead) return;
    // the one before is waiting for an answer
    if (busy) { afterTask.push(runDeferred); return; }
    const item = deferred.shift()!;
    if (!dispatch(item.kind, item.arg, 0, item.budget ?? item.kind, false)) {
      deferred.unshift(item);
      return;
    }
    leftDeferred(item);
  }
}

function onTimerFired(id: number) {
  timers.delete(id);
  exclusive(() => {
    if (!visible) {
      defer('timer', id);
      if (!hiddenTickAt) hiddenTickAt = performance.now() + 1000;
      scheduleWake(hiddenTickAt);
      return;
    }
    dispatch('timer', id);
  });
}

function setVisible(v: boolean) {
  if (visible === v) return;
  visible = v;
  dispatch('visibility', { visible: v });
  if (visible) {
    if (frameWanted) { frameWanted = false; post({ type: 'raf' }); }
    if (deferred.length) wake();
  }
}

const stats: Stats = { jsMs: 0, tasks: 0, memoryBytes: 0, ops: 0, queries: 0, queryMs: 0, queryCacheHits: 0, missedMutations: 0, throttledTasks: 0, cpuWindowMs: 0 };
let lastStatsPost = 0;
let lastMemCheck = 0;

const timers = new Map<number, ReturnType<typeof setTimeout>>();
let timerLimitReported = false;

/** Runs `fn` now, or after the running task. */
function exclusive(fn: () => void) {
  if (busy) afterTask.push(fn);
  else fn();
}

/** Runs `steps` one after another, each once the task the one before started is done, ahead of what waits meanwhile. */
function inOrder(steps: (() => void)[]) {
  const next = () => {
    while (steps.length && !dead) {
      if (busy) { afterTask.unshift(next); return; }
      steps.shift()!();
    }
  };
  next();
}

// ───────────────────────── waiting query bridge ─────────────────────────

/** The time a query waited is not widget CPU time. */
function queryDone(t0: number) {
  const dt = performance.now() - t0;
  deadline += dt;
  stats.queries++;
  stats.queryMs += dt;
  taskQueryMs += dt;
  taskQueries++;
  queryLimitHit = queryLimitOf(taskQueries, taskQueryMs);
  if (queryLimitHit) {
    // The host answered every query, but this task has asked too many or held the renderer too long: interrupt it at the next poll.
    deadline = -Infinity;
  }
}

/**
 * The host's renderer answers. The script waits for the promise (nova.ts); a host that does not answer in
 * QUERY_TIMEOUT_MS gets the widget an error, as the SAB's wait did.
 */
function waitQuery(queryJson: string): string | Promise<string> {
  let query: unknown;
  try { query = JSON.parse(queryJson); } catch { return '{"error":"bad query"}'; }
  if (queryLimitHit) return '{"error":"query budget exceeded"}';
  // Outside a call that runs code (capturing the dispatcher): no layout, nothing asked
  if (!nova.canWait()) return '{"error":"no layout here"}';
  askedAt = performance.now();
  const seq = ++querySeq;
  const answered = new Promise<Extract<HostToWorker, { type: 'answer' }> | undefined>((resolve) => {
    const timer = setTimeout(() => settle(undefined), QUERY_TIMEOUT_MS);
    const settle = (answer: Extract<HostToWorker, { type: 'answer' }> | undefined) => {
      clearTimeout(timer);
      answerWaiter = null;
      resolve(answer);
    };
    answerWaiter = (answer) => { if (answer?.seq === seq) settle(answer); };
  });
  post({ type: 'query', query, seq });
  return answered.then((answer) => {
    queryDone(askedAt);
    lastBinary = answer?.binary ? new Uint8Array(answer.binary) : null;
    return answer ? answer.json : '{"error":"timeout"}';
  });
}

// ───────────────────────── the single host capability ─────────────────────────

/** Counts what a task sends the page against MAX_TASK_HOST_CHARS; past it the widget stops and nothing more is sent. */
function takeHostChars(chars: number) {
  taskHostChars += chars;
  if (dead) return false;
  if (taskHostChars <= MAX_TASK_HOST_CHARS) return true;
  kill(`Main-thread limit exceeded: one ${currentKind} task sent the page more than ${MAX_TASK_HOST_CHARS / 1048576} M characters`);
  return false;
}

function postHostWork(msg: WorkerToHost) {
  unreportedHostWork++;
  post(msg);
}

function hostCall(kind: string, arg: string): string | number | undefined | Promise<string> {
  switch (kind) {
    case 'ops': {
      if (!takeHostChars(arg.length)) return;
      let ops: unknown;
      try { ops = JSON.parse(arg); } catch { return; }
      if (Array.isArray(ops)) {
        stats.ops += ops.length;
        let commands = 0;
        for (const op of ops) if (op && op.op === 'canvas' && Array.isArray(op.cmds)) commands += op.cmds.length;
        taskOpsCostMs += opsCostMs(ops.length, commands);
      }
      postHostWork({ type: 'ops', ops });
      return;
    }
    case 'query':
      return waitQuery(arg);
    case 'now':
      return coarseNowMs(performance.now());
    case 'timer': {
      const [id, delay] = JSON.parse(arg) as [number, number];
      if (typeof id !== 'number') return;
      // An id that has a timer replaces it: the old one, left running, was past maxTimers and outlived destroy().
      const replaced = timers.get(id);
      if (replaced !== undefined) clearTimeout(replaced);
      else if (timers.size >= config.maxTimers) {
        // Backstop: the shim should have thrown RangeError before asking. Reaching this means a shim bug (or a tampered shim).
        if (!timerLimitReported) { timerLimitReported = true; post({ type: 'diag', kind: 'timer-limit-enforced', detail: `glue refused a timer beyond maxTimers=${config.maxTimers}; the shim did not stop it` }); }
        return;
      }
      let ms = Math.min(Math.max(Number(delay) || 0, 0), MAX_TIMER_DELAY_MS);
      // Hidden: 1 Hz, like a background tab. The timers keep the order of their own delays: all at 1 s, the
      // event loop's order by deadline would run the ones set first first (setTimeout 20, 10, 0 → 20, 10, 0).
      if (!visible) ms = Math.max(ms, 1000 + ms / 10);
      timers.set(id, setTimeout(() => onTimerFired(id), ms));
      return;
    }
    case 'clearTimer': {
      const id = Number(arg);
      const t = timers.get(id);
      if (t !== undefined) { clearTimeout(t); timers.delete(id); }
      return;
    }
    case 'raf':
      if (!visible) { frameWanted = true; return; } // one frame is requested when the widget becomes visible again
      post({ type: 'raf' });
      return;
    case 'log': {
      const i = arg.indexOf(':');
      post({ type: 'log', level: arg.slice(0, i), text: arg.slice(i + 1, i + 1 + MAX_LOG) });
      return;
    }
    case 'diag': {
      const i = arg.indexOf(':');
      post({ type: 'diag', kind: arg.slice(0, i).slice(0, 64), detail: arg.slice(i + 1, i + 1 + MAX_LOG) });
      return;
    }
    case 'listen':
      if (!takeHostChars(arg.length)) return;
      try { postHostWork({ type: 'listen', types: JSON.parse(arg) }); } catch {}
      return;
    case 'pd':
      if (!takeHostChars(arg.length)) return;
      try { postHostWork({ type: 'pd', keys: JSON.parse(arg) }); } catch {}
      return;
    case 'anim':
      if (arg.length > MAX_ANIM_BATCH_BYTES || !config.features?.includes('webAnimations') || !takeHostChars(arg.length)) return;
      try { postHostWork({ type: 'anim', anims: JSON.parse(arg), now: performance.now() }); } catch {}
      return;
    case 'bridge':
      try {
        const [method, args] = JSON.parse(arg);
        post(activeGesture ? { type: 'bridge', method: String(method).slice(0, 64), args, gesture: activeGesture } : { type: 'bridge', method: String(method).slice(0, 64), args });
      } catch {}
      return;
    case 'storage':
      // The full areas a task changed; WidgetHost checks them against the quota (sdk-policy.ts). Anything longer cannot be within it.
      if (arg.length > MAX_STORAGE_COMMIT_CHARS) { post({ type: 'diag', kind: 'storage-rejected', detail: `commit of ${arg.length} characters` }); return; }
      try { post({ type: 'storage', commit: JSON.parse(arg) }); } catch {}
      return;
    case 'intl':
      try { return formatIntl(JSON.parse(arg)); } catch { return ''; }
    case 'random': {
      const n = Math.min(Math.max(Number(arg) | 0, 0), 65536);
      return JSON.stringify(Array.from(crypto.getRandomValues(new Uint8Array(n))));
    }
    case 'stat': {
      // Counters maintained by the shim (advisory, shown in diagnostics only).
      try {
        const s = JSON.parse(arg);
        stats.queryCacheHits = Number(s.cacheHits) || 0;
        stats.missedMutations = Number(s.missed) || 0;
      } catch {}
      return;
    }
  }
}

// ───────────────────────── running code in the VM ─────────────────────────

function kill(reason: string) {
  if (dead) return;
  dead = true;
  // a task waiting for an answer stops at its next interrupt poll once it has it
  deadline = -Infinity;
  for (const t of timers.values()) clearTimeout(t);
  timers.clear();
  deferred.length = 0;
  waitingLifecycle = 0;
  waitingState.clear();
  if (wakeTimer) { clearTimeout(wakeTimer); wakeTimer = null; }
  post({ type: 'dead', reason });
}

/** Memory the instance holds once the sandbox bundle is in (protocol.ts). */
const BOOTED_BYTES = WASM_INITIAL_PAGES * WASM_PAGE_BYTES + WASM_BOOT_BYTES;
/** What the Memory may grow to: the engine's own count stops scripts at the limit, the rest is the allocator's slack. */
const memoryCapBytes = (limit: number) => BOOTED_BYTES + 2 * limit;

function handleError({ error, text }: { error: NovaError; text: string }, where: string) {
  if (interrupted && queryLimitHit) {
    return kill(`${queryLimitReason(queryLimitHit, currentKind)} (${where})`);
  }
  if (interrupted) {
    return kill(`CPU limit exceeded: more than ${wallSliceMs(currentSliceMs).toFixed(0)} ms of continuous execution (${where})`);
  }
  // A trap past the limit's worth of Memory: the allocator found no more room (Rust aborts on that)
  const memoryTrap = error === 'dead' && wasmMemory.buffer.byteLength > BOOTED_BYTES + config.memoryLimitBytes;
  if (error === 'outOfMemory' || memoryTrap) return kill(`Memory limit exceeded (${config.memoryLimitBytes >> 20} MB)`);
  if (error === 'dead') return kill(`sandbox engine fault: ${text} (${where})`);
  post({ type: 'log', level: 'error', text: `Uncaught ${text}`.slice(0, MAX_LOG) });
}

/** The engine's result once the call (and any wait inside it) is done. */
function* run(call: Promise<NovaResult>): Steps<NovaResult> {
  return (yield call) as NovaResult;
}

/**
 * Between engine calls, past the task's deadline: stopped as a long script is. The engine polls inside a call only, so
 * a chain of short jobs or ticks, each its own call, would never be stopped.
 */
function pastDeadline(where: string): boolean {
  if (performance.now() <= deadline) return false;
  interrupted = true;
  handleError({ error: 'interrupted', text: '' }, where);
  return true;
}

/** Every pending job, one a call: a task's promise work all runs in it, as the page's microtasks do. */
function* drainJobs(): Steps {
  while (!dead && !pastDeadline('promise job')) {
    const r = yield* run(nova.runJob());
    if (dead) return;
    if (r.error) {
      handleError(r, 'promise job');
      continue;
    }
    if (r.value === 0) break;
  }
}

function* callTw(kind: string, arg: string): Steps<string | null> {
  const r = yield* run(nova.call('__twDispatch', kind, arg));
  if (r.error) {
    handleError(r, kind);
    return null;
  }
  return typeof r.value === 'string' ? r.value : null;
}

/** End of a task: microtasks, flush mutations, observers; repeat until quiescent. */
function* settle(): Steps {
  while (!dead && !pastDeadline('end of task')) {
    yield* drainJobs();
    if (dead) return;
    const more = yield* callTw('endTick', '');
    if (dead) return;
    if (more !== '1' && !nova.hasPendingJob()) break;
  }
}

function* evalScript(code: string, filename: string, type: 'global' | 'module' | 'bundle'): Steps<boolean> {
  const r = yield* run(type === 'bundle' ? nova.evaluateBundle(code) : nova.evaluate(code, type === 'module'));
  if (r.error) {
    handleError(r, filename);
    return false;
  }
  return true;
}

/** Run scripts queued by the shim (initial inline scripts, later dynamically inserted ones). */
/** The rest of the scripts go in a later task (local patch, NOTICE.md). */
function deferScripts() {
  scriptsPending = true;
  setTimeout(() => exclusive(() => dispatch('scripts', null)), 0);
}

/** `loaded` comes once the scripts have run, or after one later task of them at the latest (local patch, NOTICE.md). */
function fireLoadedOnce() {
  if (!loadedPending) return;
  loadedPending = false;
  setTimeout(() => exclusive(fireLoaded), 0);
}

function* pumpScripts(): Steps {
  for (let i = 0; !dead; i++) {
    // Each script has its own slice, but together they keep to the quota: past it, or past 1000 in one task, the rest
    // wait for a later task (local patch, NOTICE.md)
    if (i >= 1000 || (i > 0 && budget.used(performance.now()) + performance.now() - taskStartedAt - excludeMs - taskQueryMs >= config.cpuQuotaMs)) {
      // Only a script that waits defers the rest: after the last one, `loaded` does not wait for the quota
      const more = yield* callTw('scriptsQueued', '');
      if (dead) return;
      if (more) {
        deferScripts();
      } else {
        scriptsPending = false;
        fireLoadedOnce();
      }
      break;
    }
    const next = yield* callTw('nextScript', '');
    if (dead) return;
    if (!next) {
      scriptsPending = false;
      fireLoadedOnce();
      break;
    }
    const s = JSON.parse(next) as { id: number; type: 'global' | 'module'; code?: string; src?: string };
    let ok = true;
    resetDeadline();
    if (s.src !== undefined) {
      // Nothing is fetched and nothing is bundled (profile 1: no libraries): an external script never runs.
      ok = false;
      post({ type: 'diag', kind: 'script-skipped', detail: `external script not available: ${String(s.src).slice(0, 200)}` });
    } else if (s.code !== undefined) {
      yield* evalScript(s.code, `inline-script-${s.id}.js`, s.type);
    }
    if (dead) return;
    yield* settle();
    if (dead) return;
    yield* callTw('scriptDone', JSON.stringify([s.id, ok]));
    yield* settle();
  }
}

/**
 * Desktop measures a task's slice in its JS thread's CPU time, with wall-clock time a backstop only (10× the slice), so a
 * busy machine does not kill widgets. A worker has no CPU clock: its slice is that backstop, 5 s for the default 500 ms
 * (LIMIT_DEFAULTS); the sandbox bundle's own boot has its allowance apart (`warm`). The quota is charged all of a
 * task's time, however long: a handler and the inline scripts it adds each have a slice (`pumpScripts`).
 */
const wallSliceMs = (sliceMs: number) => sliceMs * 10;

function resetDeadline() {
  interrupted = false;
  deadline = performance.now() + wallSliceMs(currentSliceMs);
}

/** Runs a task's steps: at once while no host call waits, else across the waits. */
function drive(steps: Steps, done: () => void) {
  const next = (value?: unknown, error?: unknown) => {
    let r: IteratorResult<Promise<unknown>, void>;
    try {
      r = error !== undefined ? steps.throw(error) : steps.next(value);
    } catch (e) {
      kill('sandbox glue error: ' + (e as Error).message);
      return done();
    }
    if (r.done) return done();
    r.value.then((v) => next(v), (e) => next(undefined, e ?? new Error('rejected')));
  };
  next();
}

/**
 * One task of `kind` with `sliceMs` of continuous execution; its JS time is recorded against the quota. `gesture`:
 * the host's number for the trusted press an event task runs for. `then` runs once it is done (maybe later, after a
 * wait), before what came meanwhile.
 */
function task(kind: string, sliceMs: number, body: () => Steps<unknown>, then?: () => void, gesture = 0) {
  if (dead) return then?.();
  busy = true;
  activeGesture = gesture;
  taskStartedAt = performance.now();
  currentKind = kind;
  currentSliceMs = sliceMs;
  excludeMs = 0;
  taskQueryMs = 0;
  taskQueries = 0;
  taskOpsCostMs = 0;
  taskHostChars = 0;
  queryLimitHit = null;
  const t0 = performance.now();
  const q0 = stats.queryMs;
  resetDeadline();
  drive((function* () {
    yield* body();
    if (!dead) yield* settle();
    if (!dead) yield* pumpScripts();
    // Past the limit but done before the interrupt landed (a loop that ended on the error answers): stopped all the same.
    if (!dead && queryLimitHit) kill(queryLimitReason(queryLimitHit, kind));
  })(), () => {
    busy = false;
    activeGesture = 0;
    finishTask(kind, t0, q0);
    then?.();
    // inputs that arrived during the task run now, in order, before anything that comes later
    while (afterTask.length && !busy && !dead) afterTask.shift()!();
  });
}

function finishTask(kind: string, t0: number, q0: number) {
  stats.tasks++;
  const now = performance.now();
  const cpuMs = now - t0 - (stats.queryMs - q0) - excludeMs;
  stats.jsMs += cpuMs;
  budget.record(kind, cpuMs, now);
  mainBudget.record(kind, taskQueryMs + taskOpsCostMs, now); // what the task cost the host's main thread
  stats.cpuWindowMs = budget.used(now);
  if (now - lastMemCheck > 1000 && !dead) {
    lastMemCheck = now;
    stats.memoryBytes = Math.max(0, nova.memoryUsed() - shimHeapBytes);
  }
  if (now - lastStatsPost > 200) {
    lastStatsPost = now;
    post({ type: 'stats', stats: { ...stats } });
  }
}

/**
 * Runs one task for an input (event, timer, frame, …) if the CPU quota allows, otherwise defers it (returns false;
 * `requeue` false: the caller puts it back). The user's input and visibility always run.
 */
function dispatch(kind: string, arg: unknown, gesture = 0, budgetKind = kind, requeue = true): boolean {
  if (dead) return true;
  // The page has not caught up with what the last tasks sent: a deferrable task waits for its report (local patch)
  if (unreportedHostWork > 0 && DEFERRABLE.has(budgetKind)) {
    if (requeue) defer(kind, arg, budgetKind);
    isWaitingForHost = true;
    return false;
  }
  const now = performance.now();
  // A deferrable task waits for both windows (the JS quota and the main thread's); the slice is the JS quota's.
  const js = budget.decide(budgetKind, now);
  const main = mainBudget.decide(budgetKind, now);
  // A page event that comes while others wait goes behind them, in order, and they run now
  if (requeue && js.run && main.run && budgetKind === 'lifecycle' && (waitingLifecycle > 0 || waitingState.size > 0)) {
    defer(kind, arg, budgetKind);
    scheduleWake(now);
    return false;
  }
  if (!js.run || !main.run) {
    if (budget.shouldKill(now)) {
      kill(`CPU quota: throttled for ${(budget.throttledFor(now) / 1000).toFixed(1)} s (${config.cpuQuotaMs} ms per ${config.cpuQuotaWindowMs} ms, cpuKillAfterMs=${config.cpuKillAfterMs})`);
      return true;
    }
    if (requeue) defer(kind, arg, budgetKind);
    stats.throttledTasks++;
    throttledSinceDiag[kind] = (throttledSinceDiag[kind] ?? 0) + 1;
    if (now - lastThrottleDiag >= 1000) {
      lastThrottleDiag = now;
      const parts = Object.entries(throttledSinceDiag).map(([k, n]) => `${n} ${k}${n === 1 ? '' : 's'}`);
      for (const k of Object.keys(throttledSinceDiag)) delete throttledSinceDiag[k];
      const window = js.run
        ? `${mainBudget.used(now).toFixed(0)} ms of the ${config.mainThreadQuotaMs ?? LIMIT_DEFAULTS.mainThreadQuotaMs} ms per ${config.cpuQuotaWindowMs} ms main-thread budget used by layout queries and ops`
        : `${budget.used(now).toFixed(0)} ms of the ${config.cpuQuotaMs} ms per ${config.cpuQuotaWindowMs} ms budget used`;
      post({ type: 'diag', kind: 'cpu-throttled', detail: `deferred ${parts.join(', ')}: ${window}` });
    }
    scheduleWake(Math.max(js.run ? 0 : js.retryAt, main.run ? 0 : main.retryAt));
    return false;
  }
  // `scripts`: the inline scripts a task left over, which task() runs after its own work
  // A widget whose scripts keep adding scripts does not hold `loaded` back for more than one such task
  task(kind, js.sliceMs, kind === 'scripts' ? function* () {} : () => callTw(kind, JSON.stringify(arg)),
    kind === 'scripts' ? fireLoadedOnce : undefined, gesture);
  return true;
}

// ───────────────────────── boot ─────────────────────────

/**
 * Phase 1 (pool `warm`, or the first half of `init`): the engine, the host
 * functions and the sandbox bundle. `config` is provisional here (the pool's
 * limits); the widget and its real config come with `start`.
 */
async function warm(msg: Extract<HostToWorker, { type: 'warm' | 'init' }>) {
  config = withWebFeatures(msg.config);
  visible = config.visible !== false;
  budget = new CpuBudget(config, Infinity);
  mainBudget = newMainBudget(config);

  // The engine counts its allocations (nova_meter) and ends a script past the
  // memory limit, counted on top of the sandbox bundle's own heap (`shimHeapBytes`).
  // The Memory's hard maximum bounds
  // what the allocator's fragmentation adds on top: past it the instance traps
  // and the widget is killed. A pooled worker is warmed with the pool's
  // limits: the maximum is fixed here, so `start` can only lower the limit,
  // never raise it past the warmed cap.
  warmedMemoryLimitBytes = config.memoryLimitBytes;
  wasmMemory = new WebAssembly.Memory({ initial: WASM_INITIAL_PAGES, maximum: Math.ceil(memoryCapBytes(config.memoryLimitBytes) / WASM_PAGE_BYTES) });
  // No module loader: static and dynamic import() of anything fails.
  nova = await Nova.create(wasmMemory, {
    call: hostFunction,
    shouldInterrupt: () => {
      if (performance.now() <= deadline) return false;
      interrupted = true;
      return true;
    },
  // No limit while our own bundle loads (the Memory's maximum still bounds it): its heap is ours, not the widget's
  }, 0, NOVA_STACK_LIMIT);

  let bootMs = 0;
  let booted: () => void;
  const boot = new Promise<void>((resolve) => { booted = resolve; });
  task('boot', config.cpuLimitMs, function* () {
    const t0 = performance.now();
    // Generous one-off budget for evaluating our own bundle; its time is ours, not the widget's.
    deadline = performance.now() + Math.max(config.cpuLimitMs, 5000);
    const loaded = yield* evalScript(sandboxBundle, 'sandbox-bundle.js', 'bundle');
    excludeMs = performance.now() - t0;
    if (dead) return;
    // Fail closed: a runtime whose shim did not load completely (its network
    // stubs and DOM capture may be missing) never runs widget code.
    if (!loaded) return kill('sandbox bundle failed to load');
    if (!nova.capture('__twDispatch')) return kill('sandbox bundle failed to initialise');
    // The bundle holds private references to the host functions; widget code
    // must not reach them, nor the shim's dispatcher, through the global object.
    if (!(yield* evalScript(HIDE_HOST_GLOBALS, 'hide-host.js', 'global'))) return kill('sandbox bundle failed to load');
    shimHeapBytes = nova.memoryUsed();
    nova.setMemoryLimit(shimHeapBytes + config.memoryLimitBytes);
    bootMs = performance.now() - t0;
    post({ type: 'diag', kind: 'boot', detail: `sandbox bundle eval ${bootMs.toFixed(0)} ms; engine heap ${(nova.memoryUsed() / 1048576).toFixed(1)} MB; wasm memory ${(wasmMemory.buffer.byteLength / 1048576).toFixed(1)} MB, cap ${(memoryCapBytes(config.memoryLimitBytes) / 1048576).toFixed(0)} MB` });
  }, () => booted());
  await boot;
  if (!dead) post({ type: 'warmed', bootMs });
}

function fireLoaded() {
  if (dead) return;
  task('boot', config.cpuLimitMs, () => callTw('loaded', ''), () => {
    if (!dead) post({ type: 'loaded' });
  });
}

/** Phase 2 (pool `start`, or the second half of `init`): the widget's HTML and its real config into the warmed VM. */
function start(msg: Extract<HostToWorker, { type: 'start' | 'init' }>) {
  if (dead) return;
  config = withWebFeatures({ ...msg.config, memoryLimitBytes: Math.min(msg.config.memoryLimitBytes, warmedMemoryLimitBytes) });
  visible = config.visible !== false;
  budget = new CpuBudget(config, Infinity);
  mainBudget = newMainBudget(config);
  nova.setMemoryLimit(shimHeapBytes + config.memoryLimitBytes);
  task('boot', config.cpuLimitMs, () => callTw('boot', JSON.stringify({ html: msg.html, config })), () => {
    // `task` has run all scripts by now, unless they used up the quota: then the last of them fires it
    if (scriptsPending) loadedPending = true;
    else fireLoaded();
    post({ type: 'stats', stats: { ...stats } });
    ready = true;
    for (const m of queue.splice(0)) exclusive(() => handle(m));
  });
}

/** `__host(kind, arg)` and `__hostBinary()`, the functions the bundle keeps private references to. */
function hostFunction(id: number, [kind, arg]: HostArg[]): HostValue | Promise<HostValue> {
  if (id === 0) return hostCall(String(kind), arg === undefined ? '' : String(arg));
  if (!lastBinary) return null;
  const copy = lastBinary.buffer.slice(lastBinary.byteOffset, lastBinary.byteOffset + lastBinary.byteLength) as ArrayBuffer;
  lastBinary = null;
  return copy;
}

const HIDE_HOST_GLOBALS = "(function(g){for(const n of ['__host','__hostBinary','__hostCanvas','__hostOps','__twDispatch'])if(!delete g[n])throw new Error(n);})(globalThis);";
/** Widget clocks tick in 100 µs steps (a worker's own performance.now() can be finer in a cross-origin-isolated page), so they cannot time cache or pool effects of other widgets. */
const coarseNowMs = (ms: number) => Math.floor(ms / 0.1) * 0.1;
let ready = false;
let activeGesture = 0;

function handle(msg: HostToWorker) {
  if (dead) return;
  switch (msg.type) {
    case 'event': {
      // The host's gesture number (trusted input only) rides along with bridge
      // calls made in this event's task; the host decides whether to honour them.
      // Only the user's input runs whatever the quota says; every other event waits for it (protocol.ts `isInput`)
      const ev = msg.ev as WidgetEvent;
      const gesture = typeof msg.gesture === 'number' ? msg.gesture : 0;
      if (!isInput(ev)) {
        dispatch('event', ev, gesture, 'lifecycle');
        return;
      }
      const eventOf = (d: Deferred) => (d.budget === 'lifecycle' ? d.arg as WidgetEvent : null);
      // The waiting moves of its pointer would put the pointer back; its waiting crossings run first, in order, as the
      // page fires them before the press: its handler reads the hover state they set
      const waiting = deferred.length;
      dropMovesOf(deferred, eventOf, ev);
      const hovers = takeHoversOf(deferred, eventOf, ev);
      waitingLifecycle -= waiting - deferred.length;
      inOrder([...hovers.map((hover) => () => { dispatch('event', hover, 0, 'event'); }), () => { dispatch('event', ev, gesture, 'event'); }]);
      return;
    }
    case 'frame':
      // A frame that arrives after the widget was hidden is dropped; the shim's callbacks wait for the next visible frame.
      if (!visible) { frameWanted = true; return; }
      dispatch('frame', coarseNowMs(msg.time));
      return;
    case 'viewport': dispatch('viewport', msg.viewport); return;
    case 'resize': dispatch('resize', msg.entries); return;
    case 'theme': dispatch('theme', { theme: msg.theme, themeParams: msg.themeParams }); return;
    case 'safeArea': dispatch('safeArea', msg.inset); return;
    case 'deviceSafeArea': dispatch('deviceSafeArea', msg.inset); return;
    case 'visibility': setVisible(!!msg.visible); return;
    // The bot's data or a request's answer, checked by WidgetHost; deferred under the CPU quota like a theme change, in order.
    case 'bridge': dispatch('bridge', msg.event); return;
  }
}

let warming: Promise<void> | null = null;
const fail = (err: unknown) => kill('failed to start sandbox: ' + (err as Error).message);

self.onmessage = (e: MessageEvent<HostToWorker>) => {
  const msg = e.data;
  // The answer the waiting task's code goes on with: never queued behind it
  if (msg.type === 'answer') {
    answerWaiter?.(msg);
    return;
  }
  // The host's own time on what the tasks sent: the window then defers the next ones, as the model's cost does
  if (msg.type === 'hostCost') {
    const now = performance.now();
    if (mainBudget && Number.isFinite(msg.ms)) mainBudget.record('host', msg.ms, now);
    if (Number.isInteger(msg.messages)) unreportedHostWork = Math.max(0, unreportedHostWork - msg.messages);
    if (!unreportedHostWork && isWaitingForHost) {
      isWaitingForHost = false;
      // A hidden widget's timers still wait for their once-a-second tick
      scheduleWake(Math.max(now, hiddenTickAt));
    }
    return;
  }
  if (msg.type === 'init') {
    warming = warm(msg);
    warming.then(() => start(msg)).catch(fail);
  } else if (msg.type === 'warm') {
    warming = warm(msg);
    warming.catch(fail);
  } else if (msg.type === 'start') {
    // A `start` may arrive while the pool's worker is still warming: it waits for the bundle.
    (warming ?? Promise.reject(new Error('start before warm'))).then(() => start(msg)).catch(fail);
  } else if (!ready) {
    queue.push(msg);
  } else {
    exclusive(() => handle(msg));
  }
};
