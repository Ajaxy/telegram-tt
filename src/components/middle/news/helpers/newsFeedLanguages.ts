import { omit } from '../../../../util/iteratees';
import { createSignal } from '../../../../util/signals';

// Short samples are unreliable for detection, and links, tags and mentions are not words
const MIN_LETTERS = 16;
const COMMON_LANGUAGES = ['en', 'ar', 'ru', 'fa', 'uz', 'fr', 'de', 'zh'];
// Limits only the common languages, the chosen and detected ones are always offered
const OFFERED_LANGUAGES = 8;

const [getLanguagesByKey, setLanguagesByKey] = createSignal<Record<string, string>>({});

export const getNewsFeedPostLanguages = getLanguagesByKey;

export function setNewsFeedPostLanguage(key: string, text?: string, language?: string) {
  const shownLanguage = text && !getIsTooShortToDetect(text) ? language : undefined;
  const current = getLanguagesByKey();
  if (current[key] === shownLanguage) return;

  setLanguagesByKey(shownLanguage ? { ...current, [key]: shownLanguage } : omit(current, [key]));
}

export function countForeignLanguages(
  languagesByKey: Record<string, string>, keys: string[], targetLanguage: string, excludedLanguages: string[],
) {
  const counts = new Map<string, number>();
  keys.forEach((key) => {
    const language = languagesByKey[key];
    if (!language || language === targetLanguage || excludedLanguages.includes(language)) return;

    counts.set(language, (counts.get(language) || 0) + 1);
  });

  return counts;
}

// The language posts are translated into is not offered
export function getOfferedLanguages(chosen: string[], feedCounts: Map<string, number>, targetLanguage: string) {
  const languages = [...chosen];
  const add = (language: string) => {
    if (language !== targetLanguage && !languages.includes(language)) languages.push(language);
  };

  [...feedCounts.entries()].sort((a, b) => b[1] - a[1]).forEach(([language]) => add(language));
  for (const language of COMMON_LANGUAGES) {
    if (languages.length >= OFFERED_LANGUAGES) break;
    add(language);
  }

  return languages;
}

function getIsTooShortToDetect(text: string) {
  return text.replace(/https?:\/\/\S+|[#@$]\S+|[^\p{L}]/gu, '').length < MIN_LETTERS;
}
