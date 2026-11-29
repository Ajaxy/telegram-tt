import { useEffect } from '../../../../lib/teact/teact';
import { getActions } from '../../../../global';

import type { TranslatedMessage, TranslationTone } from '../../../../types';

import { getTranslationCacheKey, parseTranslationCacheKey } from '../../../../util/keys/translationKey';
import { throttle } from '../../../../util/schedulers';

const MESSAGE_LIMIT_PER_REQUEST = 20;
const THROTTLE_DELAY = 500;
const PENDING_TRANSLATIONS = new Map<string, Map<string, number[]>>();

/**
 * @param messageTranslation - The entry for `messageId` in the `requestedLanguageCode` and `tone` translations
 */
export default function useMessageTranslation(
  messageTranslation: TranslatedMessage | undefined,
  chatId?: string,
  messageId?: number,
  requestedLanguageCode?: string,
  tone?: TranslationTone,
) {
  const cacheKey = requestedLanguageCode ? getTranslationCacheKey(requestedLanguageCode, tone) : undefined;

  const { isPending, text, richMessage } = (cacheKey && messageId && messageTranslation) || {};

  useEffect(() => {
    if (!chatId || !messageId || !cacheKey || !requestedLanguageCode) return;

    if (!text && !richMessage && isPending === undefined) {
      addPendingTranslation(chatId, messageId, requestedLanguageCode, tone);
    }
  }, [chatId, text, richMessage, isPending, messageId, cacheKey, requestedLanguageCode, tone]);

  if (!chatId || !messageId) {
    return {
      isPending: false,
      translatedText: undefined,
      translatedRichMessage: undefined,
    };
  }

  return {
    isPending,
    translatedText: text,
    translatedRichMessage: richMessage,
  };
}

const throttledProcessPending = throttle(processPending, THROTTLE_DELAY);

function processPending() {
  const { translateMessages } = getActions();
  let hasUnprocessed = false;

  PENDING_TRANSLATIONS.forEach((chats, cacheKey) => {
    const { languageCode, tone } = parseTranslationCacheKey(cacheKey);

    chats.forEach((messageIds, chatId) => {
      const messageIdsToTranslate = messageIds.slice(0, MESSAGE_LIMIT_PER_REQUEST);

      if (messageIdsToTranslate.length < messageIds.length) {
        hasUnprocessed = true;
      }

      translateMessages({ chatId, messageIds: messageIdsToTranslate, toLanguageCode: languageCode, tone });

      removePendingTranslations(chatId, messageIdsToTranslate, cacheKey);
    });
  });

  if (hasUnprocessed) {
    throttledProcessPending();
  }
}

function addPendingTranslation(
  chatId: string,
  messageId: number,
  toLanguageCode: string,
  tone?: TranslationTone,
) {
  const cacheKey = getTranslationCacheKey(toLanguageCode, tone);
  const languageTranslations = PENDING_TRANSLATIONS.get(cacheKey) || new Map<string, number[]>();
  const messageIds = languageTranslations.get(chatId) || [];

  if (messageIds.includes(messageId)) {
    throttledProcessPending();
    return;
  }

  messageIds.push(messageId);
  languageTranslations.set(chatId, messageIds);
  PENDING_TRANSLATIONS.set(cacheKey, languageTranslations);

  getActions().markMessagesTranslationPending({ chatId, messageIds, toLanguageCode, tone });

  throttledProcessPending();
}

function removePendingTranslations(
  chatId: string,
  messageIds: number[],
  cacheKey: string,
) {
  const languageTranslations = PENDING_TRANSLATIONS.get(cacheKey);
  if (!languageTranslations?.size) {
    PENDING_TRANSLATIONS.delete(cacheKey);
    return;
  }

  const oldMessageIds = languageTranslations.get(chatId);
  if (!oldMessageIds?.length) {
    languageTranslations.delete(chatId);
    return;
  }

  const newMessageIds = oldMessageIds.filter((id) => !messageIds.includes(id));

  if (!newMessageIds?.length) {
    languageTranslations.delete(chatId);
    if (!languageTranslations.size) {
      PENDING_TRANSLATIONS.delete(cacheKey);
    }
    return;
  }

  languageTranslations.set(chatId, newMessageIds);
}
