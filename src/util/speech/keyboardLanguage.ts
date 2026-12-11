const CYRILLIC_ALPHABETS: [lang: string, alphabet: string, distinctive: string][] = [
  ['uk', 'абвгґдеєжзиіїйклмнопрстуфхцчшщьюя', 'ї'],
  ['be', 'абвгдеёжзійклмнопрстуўфхцчшыьэюя', 'ў'],
  ['ru', 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя', 'ы'],
];

// The language a keyboard layout is made for, by what its keys type. A layout shared by several languages, as US
// English is, gives none.
export function getLayoutLanguage(layout: ReadonlyMap<string, string>) {
  const keys = new Set([...layout.values()].map((key) => key.toLowerCase()));
  const cyrillic = [...keys].filter((key) => /\p{Script=Cyrillic}/u.test(key));
  if (cyrillic.length) {
    return CYRILLIC_ALPHABETS.find(([, alphabet, distinctive]) => (
      keys.has(distinctive) && cyrillic.every((key) => alphabet.includes(key))
    ))?.[0];
  }

  if (layout.get('KeyQ') === 'a' && layout.get('KeyW') === 'z') return 'fr';
  if (layout.get('KeyY') === 'z' && ['ä', 'ö', 'ü'].every((key) => keys.has(key))) return 'de';
  if (keys.has('ñ')) return 'es';
  return undefined;
}

// The current layout's language, in Chromium on desktop, which needs no permission for it
export async function getKeyboardLanguage() {
  try {
    const layout = await navigator.keyboard?.getLayoutMap();
    return layout && getLayoutLanguage(layout);
  } catch {
    return undefined;
  }
}
