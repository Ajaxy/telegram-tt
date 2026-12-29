let RE_WORD: RegExp;

try {
  RE_WORD = /[\p{L}\p{M}]+|\p{Nd}+/gu;
} catch (e) {
  // Support for older versions of firefox
  RE_WORD = /[a-z_а-яёґєії]+|\d+/gi;
}

export default function searchWords(haystack: string, needle: string | string[]) {
  if (!haystack || !needle) {
    return false;
  }

  const needleWords = typeof needle === 'string' ? getSearchWords(needle.toLowerCase()) : needle;
  const haystackLower = haystack.toLowerCase();

  // @optimization
  if (needleWords.length === 1 && !haystackLower.includes(needleWords[0])) {
    return false;
  }

  let haystackWords: string[];

  return needleWords.every((needleWord) => {
    if (!haystackLower.includes(needleWord)) {
      return false;
    }

    if (!haystackWords) {
      haystackWords = getSearchWords(haystackLower);
    }

    return haystackWords.some((haystackWord) => haystackWord.startsWith(needleWord));
  });
}

export function prepareSearchWordsForNeedle(needle: string) {
  const needleWords = getSearchWords(needle.toLowerCase());

  return (haystack: string) => searchWords(haystack, needleWords);
}

function getSearchWords(text: string) {
  return text.match(RE_WORD) || [];
}
