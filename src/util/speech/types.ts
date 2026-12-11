export type SpeechEngine = 'local' | 'browserLocal' | 'browserRemote';

export type SpeechError =
  // No engine, or the engine cannot do this (browser engines hear live audio only)
  | 'unavailable'
  // The model is not on the device and may not be downloaded now
  | 'modelMissing'
  // The language has no model. Recognizing it in another one gives nonsense.
  | 'unknownLanguage'
  | 'tooLong'
  | 'failed';

// Thrown by the worker for a model file the library rejects, so that it is downloaded again
export const SPEECH_MODEL_LOAD_ERROR = 'SPEECH_MODEL_LOAD_FAILED';

// A timed unit: a word, a Khmer syllable or a Chinese character. `join` means no space before it.
// Browser engines give no timings.
export type SpeechWord = {
  text: string;
  start?: number;
  end?: number;
  join?: boolean;
};

export type SpeechEvent =
  // Final words, appended to the text
  | { type: 'commit'; words: SpeechWord[] }
  // Words not final yet, replacing the previous partial. `open` is more reliable than `tail`.
  | { type: 'partial'; open: SpeechWord[]; tail: SpeechWord[] }
  // The recognizer switched to this language code
  | { type: 'language'; lang: string }
  // End of turn at a pause, `p > 0.5` means the sentence ended
  | { type: 'eou'; at: number; p: number }
  // The audio since the last segment end is heard again in another language: drop the text received since then
  | { type: 'reset' }
  // The words before are final: a pause has finished them, and a later reset keeps them
  | { type: 'segmentEnd' };
