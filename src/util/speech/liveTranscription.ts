import { getActions, getGlobal } from '../../global';

import type { ApiPeer } from '../../api/types';
import type { SpeechRoute } from './speechRouting';
import type { SpeechError, SpeechEvent, SpeechWord } from './types';

import { selectSharedSettings } from '../../global/selectors/sharedState';
import generateUniqueId from '../generateUniqueId';
import { SAMPLE_RATE, tapAudioTrack } from './speechAudio';
import {
  cutToSpeech, predictSpeechLanguage, prepareLanguageDetection, SWITCH_PROBABILITY,
} from './speechLid';
import { getAsrModels, getBaseLanguage, getLidModel, loadSpeechModels } from './speechModels';
import {
  deleteSpeechModelFiles, ensureSpeechModelFiles, getSpeechEngine, isModelLoadError, SPEECH_BEAM,
} from './speechRecognition';
import {
  getOwnSpeechLanguages, getRouteCodes, getRouteFor, getServerLanguages, getSpeechCandidates, getStartRoute,
  isSameRoute, unique,
} from './speechRouting';
import { acquireAsrWorker } from './speechWorkers';

export type LiveTranscriptionOptions = {
  track: MediaStreamTrack;
  peer?: ApiPeer;
  // The user's own speech, where the browser's languages count and language ID is restricted to usable ones
  isOwnSpeech?: boolean;
  canDownload?: boolean;
  onEvent: (event: SpeechEvent) => void;
  // The transcription has ended by itself
  onError?: (error: SpeechError) => void;
};

export type LiveTranscription = {
  // Recognizes the audio heard so far, then ends
  stop: () => Promise<void>;
  cancel: NoneToVoidFunction;
  // Ignores the audio and resolves once the words heard so far are final. After `resume`, a `reset` drops only the
  // words since then, so the text before can be edited meanwhile.
  pause: () => Promise<void>;
  // A new track replaces one stopped during the pause
  resume: (track?: MediaStreamTrack) => void;
  // A base language to recognize in from now on, hearing the audio since the last resume again; none detects it
  setLanguage: (lang?: string) => void;
};

type LocalSession = {
  id: string;
  route: SpeechRoute;
  connector: ReturnType<typeof acquireAsrWorker>['connector'];
  release: NoneToVoidFunction;
  isStarted?: boolean;
  isClosed?: boolean;
  pushedLength: number;
};

// The whole capture is kept, so that a language switch hears it again
const MAX_CAPTURE_SAMPLES = SAMPLE_RATE * 10 * 60;
const INITIAL_CAPTURE_SAMPLES = SAMPLE_RATE * 10;
const LID_INTERVAL = 700;
const LID_MIN_NEW_SAMPLES = SAMPLE_RATE * 0.5;
// tinylid hears only the first 30 s of speech, so later audio adds nothing
const LID_MAX_SAMPLES = SAMPLE_RATE * 90;
// A pause after new speech: at least this much speech, less than the second value more since the last tick,
// and more than the third since the last answer
const LID_PAUSE_MIN_SPEECH_MS = 1000;
const LID_PAUSE_MAX_NEW_SPEECH_MS = 100;
const LID_PAUSE_MIN_UNHEARD_SPEECH_MS = 100;
const LID_STEPS_MS = [1000, 2000, 5000, 10000];

function getLastLanguage() {
  return selectSharedSettings(getGlobal()).lastSpeechLanguage;
}

function saveLastLanguage(lang: string) {
  if (lang !== getLastLanguage()) getActions().setSharedSettingOption({ lastSpeechLanguage: lang });
}

// Read when needed, as Settings may change them during a session. None is Auto-Detect.
function getPickedLanguages() {
  return selectSharedSettings(getGlobal()).speechLanguages || [];
}

function getStartLanguage(picked: string[]) {
  const lastLanguage = getLastLanguage();
  return lastLanguage && (!picked.length || picked.includes(lastLanguage)) ? lastLanguage : picked[0];
}

// Starts at once and keeps the audio until the recognizer is ready, so the first words are not lost
export function startLiveTranscription(options: LiveTranscriptionOptions): LiveTranscription {
  const engine = getSpeechEngine();
  if (engine === 'local') return startLocalTranscription(options);
  if (engine) return startBrowserTranscription(options, engine === 'browserRemote');

  setTimeout(() => options.onError?.('unavailable'));
  return {
    stop: () => Promise.resolve(),
    cancel: () => undefined,
    pause: () => Promise.resolve(),
    resume: () => undefined,
    setLanguage: () => undefined,
  };
}

function startLocalTranscription({
  track, peer, isOwnSpeech, canDownload, onEvent, onError,
}: LiveTranscriptionOptions): LiveTranscription {
  let capture = new Float32Array(INITIAL_CAPTURE_SAMPLES);
  let captureLength = 0;
  let session: LocalSession | undefined;
  let route: SpeechRoute | undefined;
  // Where the audio no session has finished yet starts: after the last pause, or at 0 when nothing was finished
  let segmentStart = 0;
  let openGeneration = 0;
  // From the start: the setup before the first session counts as opening it
  let isOpening = true;
  // A pause during `openSession` resolves once that session has finished the words heard so far
  let pauseWaiters: NoneToVoidFunction[] = [];
  // Events in the order of the audio, so a finishing segment's last words come before the next segment's. A pause or
  // stop waits for it.
  let delivery = Promise.resolve();
  let isCancelled = false;
  let pushPromise: Promise<void> | undefined;
  let isEnded = false;
  let isPaused = false;
  let routeOptions: Parameters<typeof getRouteFor>[2] | undefined;
  let confirmedLang: string | undefined;
  let lidGeneration = 0;
  let lidStep = 0;
  let lidCheckedLength = 0;
  let lidTickSpeechMs = 0;
  let lidAnswerSpeechMs = 0;
  let isLidRunning = false;
  let lidInterval: number | undefined;
  let stopTap: NoneToVoidFunction | undefined;
  let tapGeneration = 0;
  let pausing: Promise<void> | undefined;
  // A language picked before the setup was done; none for Auto-Detect
  let pick: { lang?: string } | undefined;
  let shouldDetect = false;

  tap(track);

  function tap(tapped: MediaStreamTrack) {
    stopTap?.();
    stopTap = undefined;
    const generation = ++tapGeneration;
    tapAudioTrack(tapped, (pcm) => {
      if (generation === tapGeneration) capturePcm(pcm);
    }).then((stopCapture) => {
      if (isEnded || generation !== tapGeneration) stopCapture();
      else stopTap = stopCapture;
    }, () => fail('failed'));
  }

  function capturePcm(pcm: Float32Array) {
    if (isEnded || isPaused) return;
    if (captureLength + pcm.length > MAX_CAPTURE_SAMPLES) {
      // The text so far is kept, and the caller learns why nothing more is heard
      void stop().then(() => onError?.('tooLong'));
      return;
    }

    if (captureLength + pcm.length > capture.length) {
      const grown = new Float32Array(Math.min(MAX_CAPTURE_SAMPLES, capture.length * 2));
      grown.set(capture.subarray(0, captureLength));
      capture = grown;
    }
    capture.set(pcm, captureLength);
    captureLength += pcm.length;
    pump();
  }

  (async () => {
    const [ownLanguages] = await Promise.all([isOwnSpeech ? getOwnSpeechLanguages() : [], loadSpeechModels()]);
    if (isEnded) return;

    // The chat's languages may wait for the connection, so they join later
    routeOptions = { candidates: ownLanguages, isOwnLiveSpeech: isOwnSpeech };
    const pickedLang = pick?.lang;
    // Several picked languages may be on different models, so language ID picks among them
    shouldDetect = pick ? !pickedLang : !isOwnSpeech || getPickedLanguages().length !== 1;
    const startRoute = (pickedLang && getRouteFor(pickedLang, undefined, { candidates: [pickedLang] }))
      || getInitialRoute(routeOptions);
    if (!startRoute) {
      fail(getAsrModels().length ? 'unknownLanguage' : 'unavailable');
      return;
    }

    if (shouldDetect) startDetection();
    const opening = openSession(startRoute);
    void addChatLanguages(openGeneration);
    await opening;
  })().catch(() => fail('failed'));

  function getInitialRoute(options: NonNullable<typeof routeOptions>) {
    const startLanguage = isOwnSpeech && shouldDetect ? getStartLanguage(getPickedLanguages()) : undefined;
    return (startLanguage && getRouteFor(startLanguage, undefined, options)) || getStartRoute(options);
  }

  async function addChatLanguages(startGeneration: number) {
    const languages = await getServerLanguages(peer);
    if (isEnded || !languages?.length || !routeOptions) return;

    routeOptions = { ...routeOptions, candidates: unique([...languages, ...routeOptions.candidates]) };
    // Only the start route is picked again: one from language ID or the user stays
    if (isPaused || confirmedLang || openGeneration !== startGeneration) return;
    const next = getInitialRoute(routeOptions);
    if (next && route && !isSameRoute(route, next)) void openSession(next);
  }

  function deliver(events: Promise<SpeechEvent[]>) {
    delivery = Promise.all([delivery, events]).then(([, list]) => {
      if (!isCancelled) list.forEach(onEvent);
    });
    return delivery;
  }

  function startDetection() {
    if (!getLidModel()) return;

    clearInterval(lidInterval);
    lidGeneration++;
    lidStep = 0;
    lidCheckedLength = 0;
    lidTickSpeechMs = 0;
    lidAnswerSpeechMs = 0;
    void prepareLanguageDetection().catch(() => undefined);
    confirmedLang = undefined;
    lidInterval = window.setInterval(detectLanguage, LID_INTERVAL);
  }

  function settlePause() {
    const waiters = pauseWaiters;
    pauseWaiters = [];
    void delivery.then(() => waiters.forEach((resolve) => resolve()));
  }

  async function openSession(nextRoute: SpeechRoute) {
    const generation = ++openGeneration;
    route = nextRoute;
    isOpening = true;
    // Before a download, so it can be told which language it is for
    onEvent({ type: 'language', lang: nextRoute.langs[0] });

    await openRoute(nextRoute, () => !isEnded && generation === openGeneration);
    if (generation !== openGeneration) return;

    isOpening = false;
    settlePause();
    // Resumed while the opening finished its session, so the new audio needs one
    if (!isEnded && !isPaused && route && !session) void openSession(route);
  }

  // When paused meanwhile, the new session finishes at once, so the words heard before the pause become final
  async function openRoute(nextRoute: SpeechRoute, isCurrent: () => boolean) {
    const files = await ensureSpeechModelFiles(nextRoute.model, canDownload);
    if (!isCurrent()) return;
    if (!files) {
      fail('modelMissing');
      return;
    }
    if (isPaused && segmentStart >= captureLength) return;

    const { connector, release } = acquireAsrWorker(files.fileName);
    const next: LocalSession = {
      id: generateUniqueId(), route: nextRoute, connector, release, pushedLength: segmentStart,
    };
    const previous = session;
    session = next;
    if (previous) {
      closeSession(previous);
      void deliver(Promise.resolve([{ type: 'reset' }]));
    }

    const codes = getRouteCodes(nextRoute);
    try {
      await connector.request({
        name: 'startAsrSession',
        args: [next.id, files.fileName, files.vadFileName, codes, codes.split(',')[0], SPEECH_BEAM],
      });
    } catch (err) {
      if (isModelLoadError(err)) await deleteSpeechModelFiles(files);
      if (session === next) fail(isModelLoadError(err) ? 'modelMissing' : 'failed');
      return;
    }

    // Closed while starting, so the worker has the session only now. Its worker lease was released already.
    if (session !== next) {
      void connector.request({ name: 'cancelAsrSession', args: [next.id] });
      return;
    }

    next.isStarted = true;
    if (isPaused) {
      await finishSession();
    } else {
      pump();
    }
  }

  // One push at a time, each with all the audio since the previous one, so a slow device catches up in bigger steps
  function pump() {
    const current = session;
    if (!current?.isStarted || pushPromise || current.pushedLength >= captureLength) return;

    const pcm = capture.slice(current.pushedLength, captureLength);
    current.pushedLength = captureLength;
    // A session finishing its segment after a pause still counts
    const request = current.connector.request({
      name: 'pushAsrSession', args: [current.id, pcm], transferables: [pcm.buffer],
    }).then((events) => {
      return !current.isClosed ? events : [];
    }, () => {
      if (!current.isClosed) fail('failed');
      return [];
    });
    void deliver(request);
    pushPromise = request.then(() => undefined).finally(() => {
      pushPromise = undefined;
      if (!isEnded) pump();
    });
  }

  async function detectLanguage() {
    const audioLength = Math.min(captureLength, LID_MAX_SAMPLES);
    if (isLidRunning || audioLength - lidCheckedLength < LID_MIN_NEW_SAMPLES) return;
    lidCheckedLength = audioLength;

    const speech = cutToSpeech(capture.subarray(0, audioLength));
    const speechMs = (speech.length / SAMPLE_RATE) * 1000;
    const isStep = lidStep < LID_STEPS_MS.length && speechMs >= LID_STEPS_MS[lidStep];
    const isPause = speechMs >= LID_PAUSE_MIN_SPEECH_MS
      && speechMs - lidTickSpeechMs < LID_PAUSE_MAX_NEW_SPEECH_MS
      && speechMs - lidAnswerSpeechMs > LID_PAUSE_MIN_UNHEARD_SPEECH_MS;
    lidTickSpeechMs = speechMs;
    if (!isStep && !isPause) return;

    while (lidStep < LID_STEPS_MS.length && speechMs >= LID_STEPS_MS[lidStep]) lidStep++;
    lidAnswerSpeechMs = speechMs;

    const generation = lidGeneration;
    isLidRunning = true;
    const verdict = await predictSpeechLanguage(speech, { restrictTo: isOwnSpeech ? getUsableLanguages() : undefined })
      .catch(() => undefined);
    isLidRunning = false;

    if (isEnded || generation !== lidGeneration || !verdict?.isSure || !routeOptions) return;
    if (confirmedLang && verdict.lang !== confirmedLang && verdict.probability < SWITCH_PROBABILITY) return;

    confirmedLang = verdict.lang;
    if (isOwnSpeech) saveLastLanguage(verdict.lang);

    const next = getRouteFor(verdict.lang, route, routeOptions);
    if (!next || (route && isSameRoute(route, next))) return;
    // A new session would replace the one finishing the words of the pause, so the next segment starts on it instead
    if (isPaused && !isOpening) {
      route = next;
    } else {
      void openSession(next);
    }
  }

  // The picked languages, else every language a route exists for, so other speech lands on a close usable one
  function getUsableLanguages() {
    const picked = getPickedLanguages();
    if (picked.length) return picked;

    const bases = getAsrModels().flatMap((model) => model.languages.map(getBaseLanguage));
    return [...new Set([...routeOptions!.candidates, ...bases])]
      .filter((base) => routeOptions!.candidates.includes(base) || getRouteFor(base, route, routeOptions!));
  }

  function closeSession(closed: LocalSession) {
    closed.isClosed = true;
    if (closed.isStarted) void closed.connector.request({ name: 'cancelAsrSession', args: [closed.id] });
    closed.release();
  }

  function closeCurrentSession() {
    if (session) closeSession(session);
    session = undefined;
  }

  function end() {
    isEnded = true;
    stopTap?.();
    clearInterval(lidInterval);
    settlePause();
  }

  function cancel() {
    if (isEnded) return;

    isCancelled = true;
    end();
    closeCurrentSession();
  }

  function fail(error: SpeechError) {
    if (isEnded) return;

    cancel();
    onError?.(error);
  }

  // shortcut: the language is not checked once more over the whole capture, as Android does before finishing
  // The segment ends at once where the audio heard so far ends, so a session opened meanwhile, as after a resume in
  // another language, starts after it. This one hears the rest of the segment first.
  function finishSession() {
    const current = session;
    if (!current?.isStarted) return delivery;

    session = undefined;
    const segmentEnd = captureLength;
    segmentStart = segmentEnd;
    const pushInFlight = pushPromise;
    const request = (async () => {
      await pushInFlight;
      const events: SpeechEvent[] = [];
      if (current.pushedLength < segmentEnd) {
        const pcm = capture.slice(current.pushedLength, segmentEnd);
        current.pushedLength = segmentEnd;
        events.push(...await current.connector.request({
          name: 'pushAsrSession', args: [current.id, pcm], transferables: [pcm.buffer],
        }));
      }
      events.push(...await current.connector.request({ name: 'finishAsrSession', args: [current.id] }));
      return events;
    })()
      .catch((): SpeechEvent[] => [])
      .then((events): SpeechEvent[] => [...events, { type: 'segmentEnd' }]);
    return deliver(request).finally(current.release);
  }

  async function stop() {
    if (isEnded) return;

    end();
    if (!session?.isStarted) {
      closeCurrentSession();
      // A session finished by a pause may still be delivering its words
      await delivery;
      return;
    }

    await finishSession();
  }

  function pause() {
    if (isEnded) return Promise.resolve();
    if (isPaused) return pausing || Promise.resolve();

    isPaused = true;
    pausing = isOpening
      ? new Promise<void>((resolve) => {
        pauseWaiters.push(resolve);
      })
      : finishSession();
    return pausing;
  }

  function resume(nextTrack?: MediaStreamTrack) {
    if (isEnded || !isPaused) return;

    isPaused = false;
    pausing = undefined;
    if (nextTrack) tap(nextTrack);
    // A session still opening goes on with the new audio
    if (route && !isOpening) void openSession(route);
  }

  function setLanguage(lang?: string) {
    if (isEnded) return;
    if (!routeOptions) {
      pick = { lang };
      return;
    }

    lidGeneration++;
    shouldDetect = !lang;
    if (!lang) {
      startDetection();
      return;
    }

    clearInterval(lidInterval);
    lidInterval = undefined;
    const next = getRouteFor(lang, undefined, { candidates: [lang] });
    if (!next) return;

    if (isPaused && !isOpening) {
      route = next;
    } else {
      void openSession(next);
    }
  }

  return {
    stop, cancel, pause, resume, setLanguage,
  };
}

function toWords(transcript: string): SpeechWord[] {
  return transcript.trim().split(/\s+/).filter(Boolean).map((text) => ({ text }));
}

// The service may know a language only with its region
function toServiceLanguage(base: string) {
  return navigator.languages.find((code) => getBaseLanguage(code) === base) || base;
}

const browserAvailability = new Map<string, Promise<SpeechRecognitionAvailability>>();

// The service lists no languages, so each one is asked about. One it may download counts.
export async function getBrowserSpeechLanguages(bases: string[], isRemote: boolean) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition?.available) return bases;

  const statuses = await Promise.all(bases.map((base) => {
    const code = toServiceLanguage(base);
    const key = `${isRemote ? 'remote' : 'local'}:${code}`;
    let status = browserAvailability.get(key);
    if (!status) {
      status = Recognition.available({ langs: [code], processLocally: !isRemote })
        .catch(() => 'unavailable' as const);
      browserAvailability.set(key, status);
    }
    return status;
  }));
  return bases.filter((_, index) => statuses[index] !== 'unavailable');
}

// shortcut: the language changes only by hand. Language ID could restart the service in another language, when
// browser engines get used for more than a fallback.
function startBrowserTranscription({
  track, peer, isOwnSpeech, canDownload, onEvent, onError,
}: LiveTranscriptionOptions, isRemote: boolean): LiveTranscription {
  const Recognition = (window.SpeechRecognition || window.webkitSpeechRecognition)!;
  let recognition: SpeechRecognition | undefined;
  let lang: string | undefined;
  // The language pack is installed, so the service may start
  let isReady = false;
  let isEnded = false;
  let isPaused = false;
  let isCancelled = false;
  let pausing: Promise<void> | undefined;
  let stopWaiters: NoneToVoidFunction[] = [];
  let currentTrack = track;
  // The language Auto-Detect goes back to, once the setup is done
  let startLang: string | undefined;
  // A language picked before the setup was done; none for Auto-Detect
  let pick: { lang?: string } | undefined;
  let languageGeneration = 0;

  (async () => {
    // The speaker's own languages come at once, and the chat's would not tell which of them is spoken
    const candidates = isOwnSpeech ? await getOwnSpeechLanguages() : await getSpeechCandidates(peer);
    if (isEnded) return;

    const picked = isOwnSpeech ? getPickedLanguages() : [];
    const preferred = unique([
      isOwnSpeech ? getStartLanguage(picked) : undefined, ...candidates, getBaseLanguage(navigator.language),
    ].filter(Boolean));
    // A language picked by hand is kept, and fails if the browser lacks it. Otherwise the first one it can do.
    const supported = picked.length ? preferred : await getBrowserSpeechLanguages(preferred, isRemote);
    if (isEnded) return;

    startLang = toServiceLanguage(supported[0] || preferred[0]);
    await switchLanguage(pick?.lang ? toServiceLanguage(pick.lang) : startLang);
  })().catch(() => fail('failed'));

  // A language that cannot be used keeps the one in use, if there is one
  async function switchLanguage(next: string) {
    const generation = ++languageGeneration;
    const previous = isReady ? lang : undefined;
    isReady = false;
    onEvent({ type: 'language', lang: next });
    // It ends with the last results in the old language
    recognition?.stop();

    const error = !isRemote ? await installLanguage(next) : undefined;
    if (isEnded || generation !== languageGeneration) return;
    if (error) {
      if (!previous) {
        fail(error);
        return;
      }
      onEvent({ type: 'language', lang: previous });
    } else {
      lang = next;
    }

    isReady = true;
    if (!isPaused && !recognition) start();
  }

  async function installLanguage(code: string): Promise<SpeechError | undefined> {
    const langOptions = { langs: [code], processLocally: true };
    const availability = await Recognition.available(langOptions).catch(() => 'unavailable' as const);
    if (availability === 'unavailable') return 'unknownLanguage';
    if (availability !== 'available' && !(canDownload && await Recognition.install(langOptions).catch(() => false))) {
      return 'modelMissing';
    }
    return undefined;
  }

  function start() {
    recognition = new Recognition();
    recognition.lang = lang!;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.processLocally = !isRemote;

    // The words not final yet, as the service may end without making them final
    let pending: SpeechWord[] = [];

    recognition.onresult = (e) => {
      // Results before `resultIndex` did not change, so only the new final ones are committed, but the partial
      // replaces the previous one and has to hold every result that is not final yet
      const interim: string[] = [];
      for (let i = 0; i < e.results.length; i++) {
        const result = e.results[i];
        if (!result.isFinal) {
          interim.push(result[0].transcript);
        } else if (i >= e.resultIndex) {
          onEvent({ type: 'commit', words: toWords(result[0].transcript) });
        }
      }
      pending = toWords(interim.join(' '));
      onEvent({ type: 'partial', open: [], tail: pending });
    };
    recognition.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      fail(e.error === 'language-not-supported' ? 'unknownLanguage' : 'failed');
    };
    // The service ends by itself after a pause, so it is started again until stopped
    recognition.onend = () => {
      recognition = undefined;
      // What it heard last stays as it was shown, before a pause or a stop is done
      if (pending.length && !isCancelled) {
        onEvent({ type: 'commit', words: pending });
        onEvent({ type: 'partial', open: [], tail: [] });
      }
      pending = [];
      const waiters = stopWaiters;
      stopWaiters = [];
      waiters.forEach((resolve) => resolve());
      if (!isEnded && !isPaused && isReady) start();
    };

    recognition.start(currentTrack);
  }

  function cancel() {
    if (isEnded) return;

    isEnded = true;
    isCancelled = true;
    recognition?.abort();
  }

  function fail(error: SpeechError) {
    if (isEnded) return;

    cancel();
    onError?.(error);
  }

  function stopRecognition() {
    const stopped = recognition;
    if (!stopped) return Promise.resolve();

    return new Promise<void>((resolve) => {
      stopWaiters.push(resolve);
      stopped.stop();
    });
  }

  function stop() {
    if (isEnded) return Promise.resolve();

    isEnded = true;
    return stopRecognition();
  }

  function pause() {
    if (isEnded) return Promise.resolve();
    if (isPaused) return pausing || Promise.resolve();

    isPaused = true;
    pausing = stopRecognition();
    return pausing;
  }

  function resume(nextTrack?: MediaStreamTrack) {
    if (isEnded || !isPaused) return;

    isPaused = false;
    pausing = undefined;
    if (nextTrack) currentTrack = nextTrack;
    if (isReady && !recognition) start();
  }

  // shortcut: the words heard before stay as they are, since the service cannot hear them again.
  // The service detects no language, so Auto-Detect goes back to the start language.
  function setLanguage(base?: string) {
    if (isEnded) return;
    if (!startLang) {
      pick = { lang: base };
      return;
    }

    void switchLanguage(base ? toServiceLanguage(base) : startLang).catch(() => fail('failed'));
  }

  return {
    stop, cancel, pause, resume, setLanguage,
  };
}
