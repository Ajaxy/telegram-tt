import { getGlobal } from '../../global';

import type { ApiPeer, ApiTranscriptionModel } from '../../api/types';

import { selectSharedSettings } from '../../global/selectors/sharedState';
import { callApi } from '../../api/gramjs';
import { getKeyboardLanguage } from './keyboardLanguage';
import {
  getAsrModels, getBaseLanguage, getLanguageModel, getLanguageVariants, getModelFile, getModelQuality,
} from './speechModels';

// A recognizer model and the base languages to recognize in, most likely first
export type SpeechRoute = {
  model: ApiTranscriptionModel;
  langs: string[];
};

type RouteOptions = {
  candidates: string[];
  // The user's own live speech, where siblings of a candidate in the same model are not recognized
  isOwnLiveSpeech?: boolean;
};

const ENGLISH = 'en';
const ROUTE_AMONG_MIN_PROBABILITY = 0.1;
const SERVER_LANGUAGES_TIMEOUT = 2000;

const serverLanguagesByPeerId = new Map<string, Promise<string[] | undefined>>();

export function unique(langs: string[]) {
  return [...new Set(langs)];
}

export function getServerLanguages(peer?: ApiPeer) {
  if (!peer) return Promise.resolve(undefined);

  let promise = serverLanguagesByPeerId.get(peer.id);
  if (!promise) {
    promise = callApi('fetchTranscriptionLangs', { peer })
      .then((codes) => codes && unique(codes.map((code) => code.split(/[-_]/)[0].toLowerCase())))
      .catch(() => undefined);
    serverLanguagesByPeerId.set(peer.id, promise);
    // Only an answer is kept, so a failed request is made again next time
    const requested = promise;
    void requested.then((languages) => {
      if (!languages && serverLanguagesByPeerId.get(peer.id) === requested) serverLanguagesByPeerId.delete(peer.id);
    });
  }

  return promise;
}

// The languages likely spoken in the chat, most likely first. For other people's speech only the server knows them.
export async function getSpeechCandidates(peer?: ApiPeer, isOwnSpeech?: boolean) {
  // Offline, a request waits for the connection, so the hints are used only when they come quickly
  const serverLanguages = await Promise.race([
    getServerLanguages(peer),
    new Promise<undefined>((resolve) => {
      setTimeout(resolve, SERVER_LANGUAGES_TIMEOUT);
    }),
  ]);
  if (serverLanguages?.length || !isOwnSpeech) return serverLanguages || [];

  return getOwnSpeechLanguages();
}

// The web has only the current keyboard layout, so the browser's languages and the app language stand in for the rest
export async function getOwnSpeechLanguages() {
  const keyboardLanguage = await getKeyboardLanguage();
  const appLanguage = selectSharedSettings(getGlobal()).language;
  return unique([keyboardLanguage, ...navigator.languages, appLanguage].filter(Boolean).map(getBaseLanguage));
}

function getEnabledLanguages() {
  return selectSharedSettings(getGlobal()).speechLanguages;
}

function hasLanguage(model: ApiTranscriptionModel, base: string) {
  return getModelQuality(model, base) > 0;
}

function isDownloaded(model: ApiTranscriptionModel) {
  return Boolean(getModelFile(model));
}

// A language that only shares a model with a candidate is not recognized in the user's own live speech
function isAllowedOnModel(model: ApiTranscriptionModel, base: string, options: RouteOptions) {
  const { candidates, isOwnLiveSpeech } = options;
  if (!isOwnLiveSpeech || base === ENGLISH || candidates.includes(base)) return true;
  if (getEnabledLanguages()?.includes(base)) return true;

  return !candidates.some((candidate) => candidate !== ENGLISH && hasLanguage(model, candidate));
}

function getModelLanguages(model: ApiTranscriptionModel) {
  return unique(model.languages.map(getBaseLanguage));
}

export function getStartRoute(options: RouteOptions): SpeechRoute | undefined {
  const models = getAsrModels();
  if (!models.length) return undefined;

  // The languages picked in the settings are for the user's own speech only
  const enabled = options.isOwnLiveSpeech ? getEnabledLanguages() : undefined;
  const { candidates } = options;
  const preferred = enabled?.length
    ? unique([...candidates.filter((lang) => enabled.includes(lang)), ...enabled])
    : candidates;
  const lang = preferred.find((base) => models.some((model) => hasLanguage(model, base)));

  if (!lang) {
    const model = models.find(isDownloaded) || models[0];
    return { model, langs: getModelLanguages(model).filter((base) => isAllowedOnModel(model, base, options)) };
  }

  const scoreModel = (model: ApiTranscriptionModel) => (
    1000 * getModelQuality(model, lang)
    + 10 * preferred.filter((other) => other !== lang && hasLanguage(model, other)).length
    + (isDownloaded(model) ? 1 : 0)
  );
  const model = models.filter((item) => hasLanguage(item, lang))
    .reduce((best, item) => (scoreModel(item) > scoreModel(best) ? item : best));

  return { model, langs: preferred.filter((base) => base === lang || hasLanguage(model, base)) };
}

// Language ID is sure of the language: the current model, a downloaded one or the language's own model to download
export function getRouteFor(lang: string, current: SpeechRoute | undefined, options: RouteOptions) {
  const canUse = (model?: ApiTranscriptionModel) => (
    model && hasLanguage(model, lang) && isAllowedOnModel(model, lang, options)
  );
  const models = getAsrModels();
  const model = [current?.model, ...models.filter(isDownloaded), getLanguageModel(lang, models)].find(canUse);

  return model ? { model, langs: [lang] } : undefined;
}

// Language ID is not sure: the model holding most of the likely languages, recognizing in each of them
export function getRouteAmong(
  probabilities: Record<string, number>, current: SpeechRoute | undefined, options: RouteOptions,
): SpeechRoute | undefined {
  const likely = Object.entries(probabilities)
    .filter(([, probability]) => probability >= ROUTE_AMONG_MIN_PROBABILITY)
    .sort(([, a], [, b]) => b - a)
    .map(([lang]) => lang);
  // A model that is not on the device counts only for a candidate
  const canTake = (model: ApiTranscriptionModel, lang: string) => (
    hasLanguage(model, lang) && (isDownloaded(model) || options.candidates.includes(lang))
  );

  let best: ApiTranscriptionModel | undefined;
  let bestMass = 0;
  getAsrModels().forEach((model) => {
    const mass = likely.reduce((sum, lang) => sum + (canTake(model, lang) ? probabilities[lang] : 0), 0);
    if (mass > bestMass) {
      best = model;
      bestMass = mass;
    }
  });
  if (!best) return undefined;

  const model = best;
  const langs = likely.filter((lang) => canTake(model, lang));
  const currentLang = current?.langs[0];
  if (currentLang && hasLanguage(model, currentLang)) langs.push(currentLang);

  return { model, langs: unique(langs) };
}

export function isSameRoute(a: SpeechRoute, b: SpeechRoute) {
  return a.model === b.model && a.langs.join(',') === b.langs.join(',');
}

// The model's code for a base language: the variant picked in the settings, else the one in the language's usual
// script, `uz` → `uz-Latn`, else the plain code, else the first code of that base
export function getLanguageVariant(model: ApiTranscriptionModel, base: string) {
  const codes = getLanguageVariants(model, base);
  const picked = selectSharedSettings(getGlobal()).speechVariants?.[base]?.toLowerCase();
  const script = getLikelyScript(base)?.toLowerCase();
  return codes.find((code) => code.toLowerCase() === picked)
    || codes.find((code) => code.toLowerCase() === `${base}-${script}`)
    || codes.find((code) => code.toLowerCase() === base)
    || codes[0]
    || base;
}

export function getRouteCodes(route: SpeechRoute) {
  return route.langs.map((base) => getLanguageVariant(route.model, base)).join(',');
}

function getLikelyScript(base: string) {
  try {
    return new Intl.Locale(base).maximize().script;
  } catch {
    return undefined;
  }
}
