import { useEffect } from '../../../../lib/teact/teact';
import { getActions } from '../../../../global';

import type { ApiMessage } from '../../../../api/types';
import type { TranslatedMessage } from '../../../../types';

import { throttle } from '../../../../util/schedulers';
import { setNewsFeedPostLanguage } from '../helpers/newsFeedLanguages';

import useDerivedState from '../../../../hooks/useDerivedState';
import useTextLanguage from '../../../../hooks/useTextLanguage';

// The server limits for one `feed.translatePosts` call
const MAX_POSTS_PER_REQUEST = 20;
const MAX_CHARS_PER_REQUEST = 32000;
const THROTTLE_DELAY = 500;

type PendingPost = { chatId: string; messageId: number; length: number };

const PENDING_BY_LANGUAGE = new Map<string, PendingPost[]>();

export default function useNewsFeedTranslation(
  message: ApiMessage | undefined,
  translation: TranslatedMessage | undefined,
  toLanguageCode?: string,
  doNotTranslateLanguages?: string[],
  languageKey?: string,
) {
  const text = message?.content.text?.text;
  const getLanguage = useTextLanguage(text, !toLanguageCode && !languageKey);
  const language = useDerivedState(getLanguage);

  useEffect(() => {
    if (languageKey) setNewsFeedPostLanguage(languageKey, text, language);
  }, [languageKey, text, language]);

  const shouldTranslate = Boolean(
    message && text && toLanguageCode && language && language !== toLanguageCode
    && !doNotTranslateLanguages?.includes(language),
  );
  // A failed request leaves an empty entry, which is not asked again, while a cleared cache asks anew
  const isRequested = Boolean(translation);

  useEffect(() => {
    if (!shouldTranslate || isRequested) return;

    addPendingPost(toLanguageCode!, { chatId: message!.chatId, messageId: message!.id, length: text!.length });
  }, [shouldTranslate, isRequested, message, toLanguageCode, text]);

  return shouldTranslate ? translation : undefined;
}

function addPendingPost(toLanguageCode: string, post: PendingPost) {
  const posts = PENDING_BY_LANGUAGE.get(toLanguageCode) || [];
  if (posts.some(({ chatId, messageId }) => chatId === post.chatId && messageId === post.messageId)) return;

  PENDING_BY_LANGUAGE.set(toLanguageCode, [...posts, post]);
  throttledProcessPending();
}

const throttledProcessPending = throttle(processPending, THROTTLE_DELAY, false);

function processPending() {
  PENDING_BY_LANGUAGE.forEach((posts, toLanguageCode) => {
    let batch: PendingPost[] = [];
    let batchLength = 0;

    const flush = () => {
      if (!batch.length) return;
      getActions().translateNewsFeedPosts({
        posts: batch.map(({ chatId, messageId }) => ({ chatId, messageId })),
        toLanguageCode,
      });
      batch = [];
      batchLength = 0;
    };

    posts.forEach((post) => {
      if (batch.length === MAX_POSTS_PER_REQUEST || batchLength + post.length > MAX_CHARS_PER_REQUEST) flush();
      batch.push(post);
      batchLength += post.length;
    });
    flush();
  });

  PENDING_BY_LANGUAGE.clear();
}
