// Nova (TelegramMessenger/nova-safe, built from ../../nova) in the worker: the engine the native clients run, as one
// wasm instance per worker. The widget's code waits for a host call's answer without knowing: with JavaScript
// Promise Integration the host call import is `WebAssembly.Suspending` and the exports that run code are
// `WebAssembly.promising`, so the page needs no cross-origin isolation for a SharedArrayBuffer.

import wasmUrl from '../../nova/prebuilt/nova.wasm?url';

const W = WebAssembly as typeof WebAssembly & {
  Suspending?: new (fn: (...args: any[]) => unknown) => unknown;
  promising?: (fn: Function) => (...args: unknown[]) => Promise<number>;
};

/** What a host function gets: strings and numbers; anything else is `undefined`. */
export type HostArg = string | number | undefined;
/** What it returns; a promise only where `canWait()`. */
export type HostValue = string | number | ArrayBuffer | null | undefined;

export interface NovaHost {
  /** `__host` (id 0) or `__hostBinary` (id 1). */
  call(id: number, args: HostArg[]): HostValue | Promise<HostValue>;
  /** Polled while scripts run: true ends the script (`interrupted`). */
  shouldInterrupt(): boolean;
}

export type NovaError = 'exception' | 'notAFunction' | 'interrupted' | 'outOfMemory' | 'dead' | 'invalid';
export type NovaResult = { error?: undefined; value: string | number | undefined } | { error: NovaError; text: string };

/** The binding's statuses (nova/src/lib.rs). */
const ERRORS: Record<number, NovaError> = { [-1]: 'exception', [-2]: 'notAFunction', [-3]: 'interrupted', [-4]: 'outOfMemory', [-5]: 'dead', [-6]: 'invalid' };
const STATUS_STRING = 1;
const STATUS_NUMBER = 2;
const ARG_STRING = 1;
const ARG_NUMBER = 2;
const RETURN_UNDEFINED = 0;
const RETURN_NULL = 1;
const RETURN_STRING = 2;
const RETURN_NUMBER = 3;
const RETURN_ARRAY_BUFFER = 4;

interface Exports {
  input(len: number): number;
  host_return(len: number): number;
  host_return_number(n: number): void;
  output_ptr(): number;
  output_len(): number;
  output_number(): number;
  create(memoryLimit: number, stackLimit: number): number;
  evaluate(asModule: number): number;
  evaluate_bundle(): number;
  capture(): number;
  call(nameLen: number, firstLen: number): number;
  run_job(): number;
  has_pending_job(): number;
  memory_used(): number;
  set_memory_limit(bytes: number): number;
}

let compiled: Promise<WebAssembly.Module> | undefined;

/**
 * The engine's module, compiled once per thread. Chrome keeps the code of a streamed compile for later loads, and V8
 * shares a live module's code, tiered up, with every worker that compiles the same bytes: the page holds one
 * (widget-host.ts), so a widget's worker does not start from cold code.
 */
export function compileNova(): Promise<WebAssembly.Module> {
  compiled ??= fetch(wasmUrl).then(async (response) => {
    if (!response.ok) throw new Error(`Nova: HTTP ${response.status}`);
    // Streaming takes the bare application/wasm only (no parameters; V8 also refuses other cases, which the spec
    // allows): any other type gets the same response compiled whole
    if (response.headers.get('content-type')?.trim() === 'application/wasm') {
      return WebAssembly.compileStreaming(response);
    }
    return WebAssembly.compile(await response.arrayBuffer());
  });
  compiled.catch(() => { compiled = undefined; });
  return compiled;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export class Nova {
  private exports!: Exports;
  private readonly promisingFns = new Map<string, (...args: unknown[]) => Promise<number>>();
  /** Inside a promising call: a host function may wait. */
  private running = false;
  private waiting = false;
  /** The instance trapped (a panic, a stack overflow, its Memory's maximum): it never runs again. */
  private fault: string | null = null;

  private constructor(readonly memory: WebAssembly.Memory, private readonly host: NovaHost) {}

  /** Nova in `memory`, with an engine of these limits whose host functions are `host`. */
  static async create(memory: WebAssembly.Memory, host: NovaHost, memoryLimit: number, stackLimit: number): Promise<Nova> {
    const nova = new Nova(memory, host);
    const imports = {
      env: { memory },
      nova: {
        host_call: new W.Suspending!((id: number, ptr: number, len: number) => nova.hostCall(id, ptr, len)),
        should_interrupt: () => (host.shouldInterrupt() ? 1 : 0),
        now_ms: () => Date.now(),
        random_u32: () => crypto.getRandomValues(new Uint32Array(1))[0],
        time_zone_offset: (epochSeconds: number) => -new Date(epochSeconds * 1000).getTimezoneOffset() * 60,
      },
    };
    const instance = await WebAssembly.instantiate(await compileNova(), imports as WebAssembly.Imports);
    nova.exports = instance.exports as unknown as Exports;
    const created = nova.exports.create(memoryLimit, stackLimit);
    if (created < 0) throw new Error(`Nova: ${nova.output()}`);
    return nova;
  }

  /** Whether a host function called now can wait: inside a call that runs code, with no wait pending. */
  canWait(): boolean {
    return this.running && !this.waiting;
  }

  evaluate(source: string, asModule = false): Promise<NovaResult> {
    this.input(encoder.encode(source));
    return this.run('evaluate', [asModule ? 1 : 0]);
  }

  /** Evaluates our own bundle, compiled apart from the engine: its code does not count against the memory limit. */
  evaluateBundle(source: string): Promise<NovaResult> {
    this.input(encoder.encode(source));
    return this.run('evaluate_bundle', []);
  }

  /** Keeps the global function `name` for `call`, even after the global is deleted; false when it is not one. */
  capture(name: string): boolean {
    this.input(encoder.encode(name));
    const r = this.result(this.exports.capture());
    return !r.error && r.value === 1;
  }

  /** Calls the captured function `name` with two strings. */
  call(name: string, first: string, second: string): Promise<NovaResult> {
    const n = encoder.encode(name);
    const a = encoder.encode(first);
    const b = encoder.encode(second);
    const bytes = new Uint8Array(n.length + a.length + b.length);
    bytes.set(n);
    bytes.set(a, n.length);
    bytes.set(b, n.length + a.length);
    this.input(bytes);
    return this.run('call', [n.length, a.length]);
  }

  /** Runs one promise job: value 1 when one ran, 0 when none was queued. */
  runJob(): Promise<NovaResult> {
    return this.run('run_job', []);
  }

  hasPendingJob(): boolean {
    return !this.fault && this.exports.has_pending_job() !== 0;
  }

  /** Bytes the engine's allocations hold. */
  memoryUsed(): number {
    return this.fault ? 0 : this.exports.memory_used();
  }

  setMemoryLimit(bytes: number) {
    if (!this.fault) this.exports.set_memory_limit(bytes);
  }

  private async run(name: keyof Exports, args: number[]): Promise<NovaResult> {
    if (this.fault) return { error: 'dead', text: this.fault };
    let promising = this.promisingFns.get(name);
    if (!promising) this.promisingFns.set(name, promising = W.promising!(this.exports[name]));
    this.running = true;
    try {
      return this.result(await promising(...args));
    } catch (e) {
      this.fault = `the engine stopped: ${(e as Error)?.message ?? e}`;
      return { error: 'dead', text: this.fault };
    } finally {
      this.running = false;
    }
  }

  private result(status: number): NovaResult {
    if (status === STATUS_STRING) return { value: this.output() };
    if (status === STATUS_NUMBER) return { value: this.exports.output_number() };
    if (status >= 0) return { value: undefined };
    return { error: ERRORS[status] ?? 'invalid', text: this.output() };
  }

  private output(): string {
    return decoder.decode(new Uint8Array(this.memory.buffer, this.exports.output_ptr(), this.exports.output_len()));
  }

  private input(bytes: Uint8Array) {
    // the buffer is taken after the call: allocating may grow the Memory
    const ptr = this.exports.input(bytes.length);
    new Uint8Array(this.memory.buffer, ptr, bytes.length).set(bytes);
  }

  /** The `host_call` import: what the function returns, or the promise of it while a wait is allowed. */
  private hostCall(id: number, ptr: number, len: number): number | Promise<number> {
    const args = this.decodeArgs(ptr, len);
    const value = this.host.call(id, args);
    if (!(value instanceof Promise)) return this.hostReturn(value);
    this.waiting = true;
    const answered = (v: HostValue) => {
      this.waiting = false;
      return this.hostReturn(v);
    };
    return value.then(answered, () => answered(undefined));
  }

  /** Each argument: a tag byte, then a string's u32 length and bytes or a number's f64, little-endian. */
  private decodeArgs(ptr: number, len: number): HostArg[] {
    const view = new DataView(this.memory.buffer, ptr, len);
    const args: HostArg[] = [];
    for (let at = 0; at < len;) {
      const tag = view.getUint8(at++);
      if (tag === ARG_STRING) {
        const n = view.getUint32(at, true);
        args.push(decoder.decode(new Uint8Array(this.memory.buffer, ptr + at + 4, n)));
        at += 4 + n;
      } else if (tag === ARG_NUMBER) {
        args.push(view.getFloat64(at, true));
        at += 8;
      } else {
        args.push(undefined);
      }
    }
    return args;
  }

  private hostReturn(value: HostValue): number {
    if (value === undefined) return RETURN_UNDEFINED;
    if (value === null) return RETURN_NULL;
    if (typeof value === 'number') {
      this.exports.host_return_number(value);
      return RETURN_NUMBER;
    }
    const bytes = typeof value === 'string' ? encoder.encode(value) : new Uint8Array(value);
    const at = this.exports.host_return(bytes.length);
    new Uint8Array(this.memory.buffer, at, bytes.length).set(bytes);
    return typeof value === 'string' ? RETURN_STRING : RETURN_ARRAY_BUFFER;
  }
}
