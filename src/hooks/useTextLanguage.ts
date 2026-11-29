import { useEffect, useRef, useSignal } from '../lib/teact/teact';

import type { Signal } from '../util/signals';

import { DEBUG } from '../config';
import { detectLanguage } from '../util/languageDetection';
import LimitedMap from '../util/primitives/LimitedMap';

const MAX_CACHED_TEXTS = 500;

// Remounted messages reuse the detected language instead of detecting it again. Failed detections are not cached
const LANGUAGE_BY_TEXT = new LimitedMap<string, string | undefined>(MAX_CACHED_TEXTS);

// A signal, so that a detected language re-renders only the components that read it
export default function useTextLanguage(text?: string, isDisabled?: boolean, getIsReady?: Signal<boolean>) {
  const [getLanguage, setLanguage] = useSignal<string | undefined>();
  const lastTextRef = useRef<string>();

  useEffect(() => {
    if (isDisabled || (getIsReady && !getIsReady()) || lastTextRef.current === text) return;

    let isCancelled = false;

    if (!text) {
      setLanguage(undefined);
      lastTextRef.current = undefined;
      return;
    }

    if (LANGUAGE_BY_TEXT.has(text)) {
      setLanguage(LANGUAGE_BY_TEXT.get(text));
      lastTextRef.current = text;
      return;
    }

    detectLanguage(text).then((lang) => {
      LANGUAGE_BY_TEXT.set(text, lang);

      if (isCancelled) {
        return;
      }

      setLanguage(lang);
    }).catch((error) => {
      // eslint-disable-next-line no-console
      if (DEBUG) console.error('Failed to detect language: ', error);
    }).finally(() => {
      if (isCancelled) {
        return;
      }

      lastTextRef.current = text;
    });

    return () => {
      isCancelled = true;
    };
  }, [isDisabled, text, getIsReady, setLanguage]);

  return getLanguage;
}
