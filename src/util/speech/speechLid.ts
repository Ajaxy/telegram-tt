import { SAMPLE_RATE } from './speechAudio';
import {
  downloadSpeechModel, getLidModel, getModelFile, loadSpeechModels,
} from './speechModels';
import { runOnLidWorker } from './speechWorkers';

export type LanguageVerdict = {
  lang: string;
  probability: number;
  isSure: boolean;
  probabilities: Record<string, number>;
  speechMs: number;
};

// Catch-all classes, never a language
export const OTHER_LANGUAGE = 'other';
const NO_SPEECH = 'nospeech';

const FRAME_SAMPLES = SAMPLE_RATE * 0.03;
const THRESHOLD_PERCENTILE = 0.1;
const THRESHOLD_ABOVE_DB = 12;
const MIN_THRESHOLD_DB = -55;
const SPEECH_PADDING_FRAMES = 7;
// Once one language was sure, another one needs this much
export const SWITCH_PROBABILITY = 0.8;
const LID_WAIT_TIMEOUT = 30 * 1000;

// Sure at this probability once this much speech (ms) was heard
const SURE_THRESHOLDS: [number, number][] = [[10000, 0.5], [5000, 0.6], [2000, 0.75], [1000, 0.85]];

export function getSureThreshold(speechMs: number) {
  return SURE_THRESHOLDS.find(([ms]) => speechMs >= ms)?.[1];
}

// The speech of 16 kHz audio without pauses and room noise: frames louder than the quiet ones, with some padding
export function cutToSpeech(pcm: Float32Array) {
  const frameCount = Math.floor(pcm.length / FRAME_SAMPLES);
  if (!frameCount) return pcm.subarray(0, 0);

  const energies = new Float32Array(frameCount);
  for (let frame = 0; frame < frameCount; frame++) {
    let sum = 0;
    for (let i = frame * FRAME_SAMPLES; i < (frame + 1) * FRAME_SAMPLES; i++) sum += pcm[i] * pcm[i];
    energies[frame] = 10 * Math.log10(sum / FRAME_SAMPLES + 1e-12);
  }

  const sorted = energies.slice().sort();
  const threshold = Math.max(
    MIN_THRESHOLD_DB, sorted[Math.floor(frameCount * THRESHOLD_PERCENTILE)] + THRESHOLD_ABOVE_DB,
  );

  const isKept = new Uint8Array(frameCount);
  energies.forEach((energy, frame) => {
    if (energy <= threshold) return;
    isKept.fill(1, Math.max(0, frame - SPEECH_PADDING_FRAMES), frame + SPEECH_PADDING_FRAMES + 1);
  });

  const speech = new Float32Array(isKept.reduce((sum, kept) => sum + kept, 0) * FRAME_SAMPLES);
  let offset = 0;
  isKept.forEach((kept, frame) => {
    if (!kept) return;
    speech.set(pcm.subarray(frame * FRAME_SAMPLES, (frame + 1) * FRAME_SAMPLES), offset);
    offset += FRAME_SAMPLES;
  });

  return speech;
}

// tinylid knows the languages of everything, so a newer file is downloaded on any network and waited for a while
async function getLidFileName() {
  await loadSpeechModels();
  const lid = getLidModel();
  if (!lid) return undefined;

  const file = getModelFile(lid);
  if (!file || file.isOutdated) {
    const download = downloadSpeechModel(lid);
    const timeout = new Promise((resolve) => {
      setTimeout(resolve, LID_WAIT_TIMEOUT);
    });
    // A first download that takes longer gives no verdict this time, and the caller takes its fallback
    await Promise.race([download, timeout]);
  }

  return getModelFile(lid)?.fileName;
}

export async function prepareLanguageDetection() {
  const fileName = await getLidFileName();
  if (!fileName) return;

  await runOnLidWorker((connector) => connector.request({ name: 'preloadLid', args: [fileName] }));
}

// Speech only (see `cutToSpeech`). `restrictTo` folds the languages the user has no use for onto close usable ones.
// `sureAt` replaces the probability the amount of speech asks for.
export async function predictSpeechLanguage(
  speech: Float32Array, { restrictTo, sureAt }: { restrictTo?: string[]; sureAt?: number } = {},
): Promise<LanguageVerdict | undefined> {
  const fileName = await getLidFileName();
  if (!fileName) return undefined;

  const probabilities: Record<string, number> | undefined = await runOnLidWorker((connector) => connector.request({
    name: 'predictLanguage', args: [fileName, speech, restrictTo?.join(',')],
  }));
  if (!probabilities) return undefined;

  const [lang, probability] = Object.entries(probabilities).sort(([, a], [, b]) => b - a)[0];
  const speechMs = (speech.length / SAMPLE_RATE) * 1000;
  const threshold = sureAt ?? getSureThreshold(speechMs);
  const isSure = threshold !== undefined && probability >= threshold && !isCatchAll(lang);

  return {
    lang, probability, isSure, probabilities, speechMs,
  };
}

export function isCatchAll(lang: string) {
  return lang === OTHER_LANGUAGE || lang === NO_SPEECH;
}
