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
export type NovaResult = {
    error?: undefined;
    value: string | number | undefined;
} | {
    error: NovaError;
    text: string;
};
/**
 * The engine's module, compiled once per thread. Chrome keeps the code of a streamed compile for later loads, and V8
 * shares a live module's code, tiered up, with every worker that compiles the same bytes: the page holds one
 * (widget-host.ts), so a widget's worker does not start from cold code.
 */
export declare function compileNova(): Promise<WebAssembly.Module>;
export declare class Nova {
    readonly memory: WebAssembly.Memory;
    private readonly host;
    private exports;
    private readonly promisingFns;
    /** Inside a promising call: a host function may wait. */
    private running;
    private waiting;
    /** The instance trapped (a panic, a stack overflow, its Memory's maximum): it never runs again. */
    private fault;
    private constructor();
    /** Nova in `memory`, with an engine of these limits whose host functions are `host`. */
    static create(memory: WebAssembly.Memory, host: NovaHost, memoryLimit: number, stackLimit: number): Promise<Nova>;
    /** Whether a host function called now can wait: inside a call that runs code, with no wait pending. */
    canWait(): boolean;
    evaluate(source: string, asModule?: boolean): Promise<NovaResult>;
    /** Evaluates our own bundle, compiled apart from the engine: its code does not count against the memory limit. */
    evaluateBundle(source: string): Promise<NovaResult>;
    /** Keeps the global function `name` for `call`, even after the global is deleted; false when it is not one. */
    capture(name: string): boolean;
    /** Calls the captured function `name` with two strings. */
    call(name: string, first: string, second: string): Promise<NovaResult>;
    /** Runs one promise job: value 1 when one ran, 0 when none was queued. */
    runJob(): Promise<NovaResult>;
    hasPendingJob(): boolean;
    /** Bytes the engine's allocations hold. */
    memoryUsed(): number;
    setMemoryLimit(bytes: number): void;
    private run;
    private result;
    private output;
    private input;
    /** The `host_call` import: what the function returns, or the promise of it while a wait is allowed. */
    private hostCall;
    /** Each argument: a tag byte, then a string's u32 length and bytes or a number's f64, little-endian. */
    private decodeArgs;
    private hostReturn;
}
