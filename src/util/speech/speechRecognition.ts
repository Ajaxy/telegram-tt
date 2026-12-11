import { getGlobal } from '../../global';

import type { ApiPeer, ApiTranscriptionModel } from '../../api/types';
import type { SpeechRoute } from './speechRouting';
import type { SpeechEngine, SpeechError, SpeechWord } from './types';
import { SPEECH_MODEL_LOAD_ERROR } from './types';

import { selectIsSpeechToTextAvailable } from '../../global/selectors/settings';
import { selectSharedSettings } from '../../global/selectors/sharedState';
import { IS_BROWSER_SPEECH_SUPPORTED, IS_LOCAL_SPEECH_SUPPORTED } from '../browser/windowEnvironment';
import { SAMPLE_RATE } from './speechAudio';
import {
  cutToSpeech, isCatchAll, OTHER_LANGUAGE, predictSpeechLanguage,
} from './speechLid';
import {
  deleteSpeechModelFile, downloadSpeechModel, getBaseLanguage, getModelFile, getParaFileName, getVadFileName,
  loadSpeechModels,
} from './speechModels';
import {
  getRouteAmong, getRouteCodes, getRouteFor, getSpeechCandidates, getStartRoute,
} from './speechRouting';
import { acquireAsrWorker } from './speechWorkers';

export type TranscriptionResult = { lang: string; words: SpeechWord[] } | { error: SpeechError };

// Beam width of the full-context passes: 1 is greedy, the library's default 4 is ~20% slower in wasm
export const SPEECH_BEAM = 2;

// The library copies the samples, so a longer file (about 82 minutes) is not recognized
const MAX_FILE_PCM_BYTES = 300 * 1024 * 1024;
const FILE_LID_SAMPLES = SAMPLE_RATE * 90;
const FILE_MIN_SPEECH_MS = 500;
const FILE_SURE_PROBABILITY = 0.6;

export function getAvailableSpeechEngines() {
  const engines: SpeechEngine[] = [];
  if (IS_LOCAL_SPEECH_SUPPORTED) engines.push('local');
  if (IS_BROWSER_SPEECH_SUPPORTED) engines.push('browserLocal', 'browserRemote');
  return engines;
}

// The engine picked in the settings, else the first one that keeps speech on the device
export function getSpeechEngine(): SpeechEngine | undefined {
  const global = getGlobal();
  if (!selectIsSpeechToTextAvailable(global)) return undefined;

  const engines = getAvailableSpeechEngines();
  const { speechEngine } = selectSharedSettings(global);
  return speechEngine && engines.includes(speechEngine)
    ? speechEngine
    : engines.find((engine) => engine !== 'browserRemote');
}

// No space after a paragraph model's line break
export function joinWords(words: SpeechWord[]) {
  return words.reduce((text, word, i) => (
    i && !word.join && !text.endsWith('\n') ? `${text} ${word.text}` : `${text}${word.text}`
  ), '');
}

export function isModelLoadError(err: unknown) {
  return err instanceof Error && err.message.startsWith(SPEECH_MODEL_LOAD_ERROR);
}

export async function ensureSpeechModelFiles(model: ApiTranscriptionModel, canDownload?: boolean) {
  const isMissing = !getModelFile(model) || !getVadFileName();
  if (isMissing && !(canDownload && await downloadSpeechModel(model))) return undefined;

  const fileName = getModelFile(model)?.fileName;
  const vadFileName = getVadFileName();
  return fileName && vadFileName ? { fileName, vadFileName } : undefined;
}

export async function deleteSpeechModelFiles(fileNames: { fileName: string; vadFileName: string }) {
  await deleteSpeechModelFile(fileNames.fileName);
  await deleteSpeechModelFile(fileNames.vadFileName);
}

export async function detectSpokenLanguage(pcm: Float32Array, restrictTo?: string[]) {
  if (getSpeechEngine() !== 'local') return undefined;

  return predictSpeechLanguage(cutToSpeech(pcm), { restrictTo });
}

// Other people's speech in a file: language ID picks the model, whatever languages are picked in the settings
async function detectFileRoute(pcm: Float32Array, peer?: ApiPeer): Promise<SpeechRoute | SpeechError> {
  const options = { candidates: await getSpeechCandidates(peer) };
  const speech = cutToSpeech(pcm.subarray(0, FILE_LID_SAMPLES));
  const verdict = (speech.length / SAMPLE_RATE) * 1000 >= FILE_MIN_SPEECH_MS
    ? await predictSpeechLanguage(speech, { sureAt: FILE_SURE_PROBABILITY })
    : undefined;

  let route: SpeechRoute | undefined;
  if (!verdict || (isCatchAll(verdict.lang) && verdict.lang !== OTHER_LANGUAGE)) {
    route = getStartRoute(options);
  } else if (verdict.isSure) {
    route = getRouteFor(verdict.lang, undefined, options);
  } else if (verdict.lang !== OTHER_LANGUAGE || verdict.probability < FILE_SURE_PROBABILITY) {
    route = getRouteAmong(verdict.probabilities, undefined, options);
  }

  return route || 'unknownLanguage';
}

// Recognizes recorded 16 kHz audio on the device (see `decodeSpeechAudio`). `onWords` gets each piece as it is ready.
export async function transcribeAudio(pcm: Float32Array, {
  peer, canDownload, signal, onWords,
}: {
  peer?: ApiPeer;
  canDownload?: boolean;
  signal?: AbortSignal;
  onWords?: (words: SpeechWord[], progress: number) => void;
} = {}): Promise<TranscriptionResult> {
  if (!IS_LOCAL_SPEECH_SUPPORTED || !selectIsSpeechToTextAvailable(getGlobal())) return { error: 'unavailable' };
  if (pcm.length * Float32Array.BYTES_PER_ELEMENT >= MAX_FILE_PCM_BYTES) return { error: 'tooLong' };
  if (signal?.aborted) return { error: 'failed' };

  await loadSpeechModels();
  const route = await detectFileRoute(pcm, peer);
  if (typeof route === 'string') return { error: route };
  if (signal?.aborted) return { error: 'failed' };

  const files = await ensureSpeechModelFiles(route.model, canDownload);
  if (!files) return { error: 'modelMissing' };
  if (signal?.aborted) return { error: 'failed' };

  const paraFileName = !selectSharedSettings(getGlobal()).isSpeechParagraphsDisabled
    ? getParaFileName(canDownload)
    : undefined;

  const { connector, release } = acquireAsrWorker(files.fileName);
  const words: SpeechWord[] = [];
  const onPiece = (piece: SpeechWord[], progress: number) => {
    words.push(...piece);
    onWords?.(piece, progress);
  };
  const handleAbort = () => connector.cancelCallback(onPiece);
  signal?.addEventListener('abort', handleAbort);

  try {
    const lang = await connector.request({
      name: 'transcribeAsrFile',
      args: [files.fileName, files.vadFileName, paraFileName, pcm, getRouteCodes(route), SPEECH_BEAM, onPiece],
    });
    if (signal?.aborted) return { error: 'failed' };

    return { lang: getBaseLanguage(lang || route.langs[0]), words };
  } catch (err) {
    if (!isModelLoadError(err)) throw err;

    await deleteSpeechModelFiles(files);
    return { error: 'modelMissing' };
  } finally {
    signal?.removeEventListener('abort', handleAbort);
    release();
  }
}
