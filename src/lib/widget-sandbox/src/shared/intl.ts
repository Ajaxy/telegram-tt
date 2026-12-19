// The `intl` host capability on V8 (the web worker, the Node harness): Intl is delegated to the
// host's ICU, QuickJS has none. The request is what the shim sends (`{kind, locale, opts, value,
// method, unit, a, b}`, src/sandbox/globals.ts); the native copies (IntlBridge.swift,
// IntlBridge.kt, intl.cpp) are checked against these answers in tests/fixtures/intl-cases.json.
// Pure computation, no I/O.

import { DEFAULT_LOCALE } from './sdk-policy';

// ICU's collation is quadratic on combining marks: 32 K units took 0.9 s and 400 K 143 s; 4 K is 15 ms at worst
export const MAX_COMPARE_STRING = 4096;
// As the iOS runtime: a long locale list is quadratic too (40,000 tags took 21 s)
export const MAX_LOCALE_LIST = 128;
export const MAX_LOCALE_TAG = 157;

/** The RangeError message for a request past the limits above, or undefined. The shim throws it; the worker refuses */
export function intlLimitError(req: any): string | undefined {
  const locales = Array.isArray(req.locale) ? req.locale : [req.locale];
  if (locales.length > MAX_LOCALE_LIST) return `Intl: more than ${MAX_LOCALE_LIST} locales`;
  if (locales.some((l: unknown) => typeof l === 'string' && l.length > MAX_LOCALE_TAG)) {
    return `Intl: a locale tag is longer than ${MAX_LOCALE_TAG} characters`;
  }
  if (req.kind === 'compare' && (String(req.a).length > MAX_COMPARE_STRING || String(req.b).length > MAX_COMPARE_STRING)) {
    return `Intl: a compared string is longer than ${MAX_COMPARE_STRING} characters`;
  }
  return undefined;
}

export function formatIntl(req: any): string {
  if (intlLimitError(req)) return '';
  // Never the runtime's default, which is the browser's language: an unsupported tag falls through to the last one
  const requested = typeof req.locale === 'string' || Array.isArray(req.locale) ? req.locale : [];
  const locale = [...([] as unknown[]).concat(requested), DEFAULT_LOCALE];
  const opts = req.opts && typeof req.opts === 'object' ? req.opts : undefined;
  const tryLocale = <T>(f: (l: any) => T): T => {
    try { return f(locale); } catch { return f(DEFAULT_LOCALE); }
  };
  switch (req.kind) {
    case 'number': return tryLocale((l) => new Intl.NumberFormat(l, opts).format(Number(req.value)));
    case 'numberParts': return JSON.stringify(tryLocale((l) => new Intl.NumberFormat(l, opts).formatToParts(Number(req.value))));
    case 'numberOptions': return JSON.stringify(tryLocale((l) => new Intl.NumberFormat(l, opts).resolvedOptions()));
    case 'date': return tryLocale((l) => new Intl.DateTimeFormat(l, opts).format(new Date(Number(req.value))));
    case 'dateMethod': {
      const d = new Date(Number(req.value));
      return tryLocale((l) => (req.method === 'toLocaleDateString' ? d.toLocaleDateString(l, opts) : req.method === 'toLocaleTimeString' ? d.toLocaleTimeString(l, opts) : d.toLocaleString(l, opts)));
    }
    case 'dateParts': return JSON.stringify(tryLocale((l) => new Intl.DateTimeFormat(l, opts).formatToParts(new Date(Number(req.value)))));
    case 'dateOptions': return JSON.stringify(tryLocale((l) => new Intl.DateTimeFormat(l, opts).resolvedOptions()));
    case 'plural': return tryLocale((l) => new Intl.PluralRules(l, opts).select(Number(req.value)));
    case 'relative': return tryLocale((l) => new Intl.RelativeTimeFormat(l, opts).format(Number(req.value), req.unit));
    case 'list': return tryLocale((l) => new Intl.ListFormat(l, opts).format((req.value as unknown[]).map(String)));
    case 'compare': return String(tryLocale((l) => new Intl.Collator(l, opts).compare(String(req.a), String(req.b))));
    case 'upper': return tryLocale((l) => String(req.value).toLocaleUpperCase(l));
    case 'lower': return tryLocale((l) => String(req.value).toLocaleLowerCase(l));
    default: return '';
  }
}
