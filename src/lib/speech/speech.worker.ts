import type { CancellableCallback } from '../../util/PostMessageConnector';
import type { SpeechEvent, SpeechWord } from '../../util/speech/types';
import { SPEECH_MODEL_LOAD_ERROR } from '../../util/speech/types';

import { createWorkerInterface } from '../../util/createPostMessageInterface';
import asrWasmUrl from './tinyasr.wasm?url';
import asrRelaxedWasmUrl from './tinyasr-relaxed.wasm?url';
import lidWasmUrl from './tinylid.wasm?url';

// Raw wasm ABI: `include/tinyasr.h` and `web/wasm/src/lib.rs` of https://github.com/dkaraush/tinyasr
interface AsrExports {
  memory: WebAssembly.Memory;
  tinyasr_alloc: (length: number) => number;
  tinyasr_dealloc: (pointer: number, length: number) => void;
  tinyasr_clock: () => number;
  tinyasr_version: () => number;
  tinyasr_load: (
    asr: number, asrLength: number, vad: number, vadLength: number, err: number, errLength: number,
  ) => number;
  tinyasr_set_para: (models: number, para: number, paraLength: number, err: number, errLength: number) => number;
  tinyasr_free: (models: number) => void;
  tinyasr_lang_count: (models: number) => number;
  tinyasr_lang: (models: number, index: number) => number;
  tinyasr_session_new: (
    models: number, langs: number, startLang: number, clock: number, beam: number,
    lowCpu: number,
  ) => number;
  tinyasr_session_push: (session: number, pcm: number, length: number) => number;
  tinyasr_session_finish: (session: number) => number;
  tinyasr_session_free: (session: number) => void;
  tinyasr_file_new: (models: number, pcm: number, length: number, langs: number, beam: number) => number;
  tinyasr_file_next: (file: number) => number;
  tinyasr_file_progress: (file: number) => number;
  tinyasr_file_lang: (file: number) => number;
  tinyasr_file_free: (file: number) => void;
}

// `include/tinylid.h` of https://github.com/dkaraush/tinylid
interface LidExports {
  memory: WebAssembly.Memory;
  tinylid_alloc: (length: number) => number;
  tinylid_dealloc: (pointer: number, length: number) => void;
  tinylid_load: (model: number, length: number) => number;
  tinylid_free: (model: number) => void;
  tinylid_num_languages: (model: number) => number;
  tinylid_language: (model: number, index: number) => number;
  tinylid_predict: (
    model: number, audio: number, length: number, sampleRate: number, exact: number, probs: number,
  ) => number;
  tinylid_restrict: (model: number, probs: number, langs: number, out: number) => number;
}

type Heap = {
  memory: WebAssembly.Memory;
  alloc: (length: number) => number;
  dealloc: (pointer: number, length: number) => void;
};

const MODELS_DIRECTORY = 'speech';
const PARTIAL_FILE_SUFFIX = '.part';
const SAMPLE_RATE = 16000;
const ERROR_LENGTH = 256;
// tinyasr reads at most this much per push, so a long replay still yields text in steps
const PUSH_CHUNK_SAMPLES = SAMPLE_RATE * 0.32;
const GZIP_MAGIC = [0x1F, 0x8B];
// Live sessions save CPU on weak devices: greedy refreshes mid-sentence and fewer re-decodes
const IS_LOW_CPU = navigator.hardwareConcurrency <= 4;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

let asrPromise: Promise<AsrExports> | undefined;
let lidPromise: Promise<LidExports> | undefined;
const asrModels = new Map<string, Promise<{ pointer: number; langs: string[] }>>();
const asrSessions = new Map<string, number>();
let lidModel: { fileName: string; promise: Promise<{ pointer: number; langs: string[] }> } | undefined;

async function instantiate<T>(urls: string[], imports: WebAssembly.Imports): Promise<T> {
  for (let i = 0; i < urls.length; i++) {
    try {
      const response = await fetch(urls[i]);
      const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), imports);
      return instance.exports as unknown as T;
    } catch (err) {
      // A build with unsupported features (relaxed SIMD) fails to compile, so the next one is tried
      if (i === urls.length - 1) throw err;
    }
  }

  throw new Error('No wasm build');
}

function retryOnFailure<T>(promise: Promise<T>, clear: NoneToVoidFunction) {
  promise.catch(clear);
  return promise;
}

function getAsr() {
  asrPromise ??= retryOnFailure(instantiate<AsrExports>([asrRelaxedWasmUrl, asrWasmUrl], {
    env: { now: () => performance.now() / 1000 },
  }), () => {
    asrPromise = undefined;
  });
  return asrPromise;
}

function getLid() {
  lidPromise ??= retryOnFailure(instantiate<LidExports>([lidWasmUrl], {}), () => {
    lidPromise = undefined;
  });
  return lidPromise;
}

function asrHeap(asr: AsrExports): Heap {
  return { memory: asr.memory, alloc: asr.tinyasr_alloc, dealloc: asr.tinyasr_dealloc };
}

function lidHeap(lid: LidExports): Heap {
  return { memory: lid.memory, alloc: lid.tinylid_alloc, dealloc: lid.tinylid_dealloc };
}

// Views are created on every use, because a growing memory detaches the old ones
function withBytes<T>(heap: Heap, bytes: Uint8Array | Float32Array, callback: (pointer: number) => T) {
  const view = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const pointer = heap.alloc(view.length);
  new Uint8Array(heap.memory.buffer, pointer, view.length).set(view);
  try {
    return callback(pointer);
  } finally {
    heap.dealloc(pointer, view.length);
  }
}

function withString<T>(heap: Heap, value: string | undefined, callback: (pointer: number) => T) {
  if (value === undefined) return callback(0);
  return withBytes(heap, encoder.encode(`${value}\0`), callback);
}

function readString(heap: Heap, pointer: number) {
  if (!pointer) return undefined;

  const memory = new Uint8Array(heap.memory.buffer);
  const end = memory.indexOf(0, pointer);
  return decoder.decode(memory.subarray(pointer, end));
}

function readEvents(heap: Heap, pointer: number): SpeechEvent[] {
  const json = readString(heap, pointer);
  return json ? JSON.parse(json) : [];
}

async function getModelsDirectory() {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(MODELS_DIRECTORY, { create: true });
}

async function readModelFile(fileName: string) {
  const directory = await getModelsDirectory();
  const file = await (await directory.getFileHandle(fileName)).getFile();
  return new Uint8Array(await file.arrayBuffer());
}

// Writes a gzipped (or plain) server file unpacked, under a temporary name until it is complete
async function saveModelFile(fileName: string, blob: Blob) {
  const header = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  const isGzip = header[0] === GZIP_MAGIC[0] && header[1] === GZIP_MAGIC[1];
  const stream = isGzip ? blob.stream().pipeThrough(new DecompressionStream('gzip')) : blob.stream();

  const directory = await getModelsDirectory();
  const handle = await directory.getFileHandle(`${fileName}${PARTIAL_FILE_SUFFIX}`, { create: true });
  const accessHandle = await handle.createSyncAccessHandle();

  try {
    accessHandle.truncate(0);
    const reader = stream.getReader();
    let offset = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const written = accessHandle.write(value, { at: offset });
      // Never published: the file keeps its temporary name
      if (written !== value.length) throw new Error(`Incomplete write of ${fileName}`);
      offset += written;
    }
    accessHandle.flush();
  } finally {
    accessHandle.close();
  }

  await handle.move(fileName);
}

function getAsrVersion() {
  return getAsr().then((asr) => asr.tinyasr_version());
}

// A file that fails to load rejects, so the caller can delete it. With the paragraph model, the text gets line and
// paragraph break words, so it is loaded only for recorded files.
function loadAsrModel(fileName: string, vadFileName: string, paraFileName?: string) {
  // The VAD is copied into the models when they load, so a newer VAD file needs a new load
  const key = [fileName, vadFileName, paraFileName].filter(Boolean).join('+');
  let promise = asrModels.get(key);
  if (promise) return promise;

  promise = (async () => {
    const asr = await getAsr();
    const [model, vad] = await Promise.all([readModelFile(fileName), readModelFile(vadFileName)]).catch((err) => {
      throw new Error(`${SPEECH_MODEL_LOAD_ERROR}: ${err.message}`);
    });
    const para = paraFileName ? await readModelFile(paraFileName).catch(() => undefined) : undefined;
    const heap = asrHeap(asr);
    const errorPointer = asr.tinyasr_alloc(ERROR_LENGTH);
    new Uint8Array(asr.memory.buffer, errorPointer, 1)[0] = 0;

    const pointer = withBytes(heap, model, (modelPointer) => withBytes(heap, vad, (vadPointer) => (
      asr.tinyasr_load(modelPointer, model.length, vadPointer, vad.length, errorPointer, ERROR_LENGTH)
    )));
    const error = readString(heap, errorPointer);
    // Paragraphs are optional: a file the library rejects only leaves the text as one paragraph
    if (pointer && para) {
      withBytes(heap, para, (paraPointer) => (
        asr.tinyasr_set_para(pointer, paraPointer, para.length, errorPointer, ERROR_LENGTH)
      ));
    }
    asr.tinyasr_dealloc(errorPointer, ERROR_LENGTH);
    if (!pointer) throw new Error(`${SPEECH_MODEL_LOAD_ERROR}: ${error || fileName}`);

    const langs = Array.from({ length: asr.tinyasr_lang_count(pointer) }, (_, i) => (
      readString(heap, asr.tinyasr_lang(pointer, i))!
    ));
    return { pointer, langs };
  })();

  promise.catch(() => asrModels.delete(key));
  asrModels.set(key, promise);
  return promise;
}

async function startAsrSession(
  sessionId: string, fileName: string, vadFileName: string, langs: string, startLang: string, beam: number,
) {
  const [asr, model] = await Promise.all([getAsr(), loadAsrModel(fileName, vadFileName)]);
  const heap = asrHeap(asr);
  const session = withString(heap, langs, (langsPointer) => withString(heap, startLang, (startPointer) => (
    asr.tinyasr_session_new(model.pointer, langsPointer, startPointer, asr.tinyasr_clock(), beam, IS_LOW_CPU ? 1 : 0)
  )));
  asrSessions.set(sessionId, session);
}

async function pushAsrSession(sessionId: string, pcm: Float32Array) {
  const asr = await getAsr();
  const heap = asrHeap(asr);
  const events: SpeechEvent[] = [];

  for (let offset = 0; offset < pcm.length; offset += PUSH_CHUNK_SAMPLES) {
    const session = asrSessions.get(sessionId);
    if (!session) break;

    const chunk = pcm.subarray(offset, offset + PUSH_CHUNK_SAMPLES);
    events.push(...readEvents(heap, withBytes(heap, chunk, (pointer) => (
      asr.tinyasr_session_push(session, pointer, chunk.length)
    ))));
  }

  return events;
}

async function finishAsrSession(sessionId: string) {
  const asr = await getAsr();
  const session = asrSessions.get(sessionId);
  if (!session) return [];

  const events = readEvents(asrHeap(asr), asr.tinyasr_session_finish(session));
  cancelAsrSession(sessionId);
  return events;
}

function cancelAsrSession(sessionId: string) {
  const session = asrSessions.get(sessionId);
  if (!session) return;

  asrSessions.delete(sessionId);
  void getAsr().then((asr) => asr.tinyasr_session_free(session));
}

// Calls `onPiece` with each piece's final words. Yields between pieces, so sessions keep running and a cancel arrives.
async function transcribeAsrFile(
  fileName: string,
  vadFileName: string,
  paraFileName: string | undefined,
  pcm: Float32Array,
  langs: string,
  beam: number,
  onPiece: CancellableCallback,
) {
  const [asr, model] = await Promise.all([getAsr(), loadAsrModel(fileName, vadFileName, paraFileName)]);
  const heap = asrHeap(asr);
  const file = withString(heap, langs, (langsPointer) => withBytes(heap, pcm, (pcmPointer) => (
    asr.tinyasr_file_new(model.pointer, pcmPointer, pcm.length, langsPointer, beam)
  )));

  try {
    for (;;) {
      if (onPiece.isCanceled) return undefined;

      const piece = readString(heap, asr.tinyasr_file_next(file));
      if (piece === undefined) break;

      const words: SpeechWord[] = JSON.parse(piece);
      onPiece(words, asr.tinyasr_file_progress(file));

      await new Promise((resolve) => {
        setTimeout(resolve);
      });
    }

    return readString(heap, asr.tinyasr_file_lang(file));
  } finally {
    asr.tinyasr_file_free(file);
  }
}

function loadLid(fileName: string) {
  if (lidModel?.fileName === fileName) return lidModel.promise;

  const promise = (async () => {
    const [lid, bytes] = await Promise.all([getLid(), readModelFile(fileName)]);
    const heap = lidHeap(lid);
    const pointer = withBytes(heap, bytes, (bytesPointer) => lid.tinylid_load(bytesPointer, bytes.length));
    if (!pointer) throw new Error(`Failed to load ${fileName}`);

    const langs = Array.from({ length: lid.tinylid_num_languages(pointer) }, (_, i) => (
      readString(heap, lid.tinylid_language(pointer, i))!
    ));
    // shortcut: an older model is not freed, since a prediction may still use it; the idle worker is terminated
    // soon, and tinylid updates rarely
    return { pointer, langs };
  })();

  promise.catch(() => {
    if (lidModel?.promise === promise) lidModel = undefined;
  });
  lidModel = { fileName, promise };
  return promise;
}

async function predictLanguage(fileName: string, pcm: Float32Array, restrictTo?: string) {
  const [lid, model] = await Promise.all([getLid(), loadLid(fileName)]);
  const heap = lidHeap(lid);
  const probsLength = model.langs.length * Float32Array.BYTES_PER_ELEMENT;
  const probsPointer = lid.tinylid_alloc(probsLength);

  try {
    const result = withBytes(heap, pcm, (pcmPointer) => (
      lid.tinylid_predict(model.pointer, pcmPointer, pcm.length, SAMPLE_RATE, 0, probsPointer)
    ));
    if (result !== 0) return undefined;

    if (restrictTo) {
      withString(heap, restrictTo, (langsPointer) => (
        lid.tinylid_restrict(model.pointer, probsPointer, langsPointer, probsPointer)
      ));
    }

    const probs = new Float32Array(lid.memory.buffer, probsPointer, model.langs.length);
    return Object.fromEntries(model.langs.map((lang, i) => [lang, probs[i]]));
  } finally {
    lid.tinylid_dealloc(probsPointer, probsLength);
  }
}

async function preloadLid(fileName: string) {
  await loadLid(fileName);
}

const api = {
  saveModelFile,
  preloadLid,
  getAsrVersion,
  loadAsrModel,
  startAsrSession,
  pushAsrSession,
  finishAsrSession,
  cancelAsrSession,
  transcribeAsrFile,
  predictLanguage,
};

createWorkerInterface(api);

export type SpeechWorkerApi = typeof api;
