import type { LangFn } from '../../../util/localization';

import { getBaseLanguage } from '../../../util/speech/speechModels';

const LATIN_RUSSIAN = 'uz-latin-russian';

// "Uzbek (Cyrillic)": the language with its variant, as the other clients name it
export function getSpeechVariantName(lang: LangFn, code: string) {
  const base = getBaseLanguage(code);
  const language = new Intl.DisplayNames([lang.code], { type: 'language' }).of(base) || base;
  const subtags = code.split('-').slice(1);
  if (!subtags.length) return language;

  const variant = code.toLowerCase() === LATIN_RUSSIAN
    ? lang('SpeechVariantLatinRussian')
    : getSubtagsName(lang.code, subtags);
  return lang('SpeechLanguageVariant', { language, variant });
}

// The browser's script and region names when it knows each subtag, else the subtags as written
function getSubtagsName(locale: string, subtags: string[]) {
  const scripts = new Intl.DisplayNames([locale], { type: 'script', fallback: 'none' });
  const regions = new Intl.DisplayNames([locale], { type: 'region', fallback: 'none' });
  const names = subtags.map((subtag) => {
    try {
      if (/^[a-z]{4}$/i.test(subtag)) return scripts.of(subtag);
      if (/^([a-z]{2}|\d{3})$/i.test(subtag)) return regions.of(subtag);
    } catch {
      // Not a code the browser takes
    }
    return undefined;
  });
  const isKnown = names.every(Boolean);
  return (isKnown ? names as string[] : subtags).map((name) => (
    `${name.charAt(0).toLocaleUpperCase(locale)}${isKnown ? name.slice(1) : name.slice(1).toLowerCase()}`
  )).join(', ');
}
