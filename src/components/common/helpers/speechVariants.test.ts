import { describe, expect, it } from 'vitest';

import type { LangFn } from '../../../util/localization';

import { getSpeechVariantName } from './speechVariants';

const lang = Object.assign((key: string, vars?: Record<string, string>) => (
  key === 'SpeechLanguageVariant' ? `${vars!.language} (${vars!.variant})` : 'Latin with Russian Words'
), { code: 'en' }) as unknown as LangFn;

describe('getSpeechVariantName', () => {
  it('names a variant by its script, region or the subtags as written', () => {
    expect(getSpeechVariantName(lang, 'en')).toBe('English');
    expect(getSpeechVariantName(lang, 'uz-Cyrl')).toBe('Uzbek (Cyrillic)');
    expect(getSpeechVariantName(lang, 'pt-BR')).toBe('Portuguese (Brazil)');
    expect(getSpeechVariantName(lang, 'uz-Latin-Russian')).toBe('Uzbek (Latin with Russian Words)');
    expect(getSpeechVariantName(lang, 'uz-latn-foo')).toBe('Uzbek (Latn, Foo)');
  });
});
