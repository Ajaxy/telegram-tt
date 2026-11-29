import type { ApiAiComposeStyle, ApiInputAiComposeTone } from '../../../api/types';
import type { ActionReturnType, AiEditorResult, GlobalState } from '../../types';

import { areAiChatStylesEqual, compareAiTones, getToneCacheKey } from '../../../util/aiComposeTones';
import { getCurrentTabId } from '../../../util/establishMultitabRole';
import { callApi } from '../../../api/gramjs';
import { hasAiEditorContent } from '../../helpers/aiMessageEditor';
import { addActionHandler, getGlobal, setGlobal } from '../../index';
import { updateAiChatStyle } from '../../reducers';
import { updateTabState } from '../../reducers/tabs';
import { selectAiChatStyle, selectChat, selectTabState } from '../../selectors';
import { selectCurrentLimit } from '../../selectors/limits';
import { selectIsCurrentUserPremium } from '../../selectors/users';

const aiChatStyleSaveQueue = new Map<string, { style?: ApiAiComposeStyle } | undefined>();

let aiChatStyleChangeCount = 0;
const aiChatStyleChangeCountByChatId = new Map<string, number>();

export function getAiChatStyleChangeCount() {
  return aiChatStyleChangeCount;
}

export function getIsAiChatStyleChangedSince(chatId: string, changeCount: number) {
  return aiChatStyleSaveQueue.has(chatId) || (aiChatStyleChangeCountByChatId.get(chatId) || 0) > changeCount;
}

export function showToneLimitNotification<T extends GlobalState>(
  global: T,
  actions: { showNotification: AnyFunction },
  tabId: number,
): boolean {
  const isPremium = selectIsCurrentUserPremium(global);
  const limit = selectCurrentLimit(global, 'aiComposeToneSaved');

  const customToneCount = (global.aiComposeTones?.tones || []).filter((t) => 'id' in t).length;
  if (customToneCount < limit) return false;

  if (isPremium) {
    actions.showNotification({
      message: { key: 'AiToneLimitReachedPremium', variables: { limit: limit.toString() } },
      tabId,
    });
  } else {
    actions.showNotification({
      message: { key: 'AiToneLimitReached' },
      action: { action: 'openPremiumModal', payload: { tabId } },
      actionText: { key: 'PremiumMore' },
      tabId,
    });
  }

  return true;
}

function buildStyleCacheKey(tone?: ApiInputAiComposeTone, emojify?: boolean) {
  return `${tone ? getToneCacheKey(tone) : ''}_${emojify ? '1' : '0'}`;
}

function buildTranslateCacheKey(
  lang?: string, tone?: ApiInputAiComposeTone, emojify?: boolean,
) {
  return `${lang || ''}_${tone ? getToneCacheKey(tone) : ''}_${emojify ? '1' : '0'}`;
}

let nextComposeRequestId = 0;

addActionHandler('composeWithAiMessageEditor', async (global, actions, payload): Promise<void> => {
  const {
    shouldProofread, isEmojify, translateToLang, tone,
    tabId = getCurrentTabId(),
  } = payload;

  let modal = selectTabState(global, tabId).aiMessageEditorModal;
  if (!modal) return;
  const hasSource = hasAiEditorContent(modal.content);
  if (!hasSource && (shouldProofread || translateToLang || tone?.type !== 'singleUse')) return;
  if (tone?.type === 'singleUse' && !tone.customPrompt.trim()) return;

  const tabKey = shouldProofread ? 'fixTab' : translateToLang ? 'translateTab' : 'styleTab';
  if (modal[tabKey]?.isLoading && tone?.type !== 'singleUse') return;
  const cacheKey = translateToLang
    ? buildTranslateCacheKey(translateToLang, tone, isEmojify) : buildStyleCacheKey(tone, isEmojify);
  const cachedResult = shouldProofread ? modal.fixTab?.cache
    : tabKey === 'translateTab' ? modal.translateTab?.cache?.[cacheKey] : modal.styleTab?.cache?.[cacheKey];
  const requestId = ++nextComposeRequestId;
  const shouldUseCache = Boolean(cachedResult && tone?.type !== 'singleUse');

  global = updateTabState(global, {
    aiMessageEditorModal: {
      ...modal,
      [tabKey]: {
        ...modal[tabKey],
        requestId,
        result: shouldUseCache ? cachedResult : undefined,
        error: undefined,
        isLoading: !shouldUseCache,
      },
    },
  }, tabId);
  setGlobal(global);
  if (shouldUseCache) return;

  const options = { shouldProofread, isEmojify, translateToLang, tone };
  let response: { result?: AiEditorResult; error?: 'floodPremium' | 'aiError' | 'generic' } | undefined;
  if (modal.content.type === 'rich') {
    const richResponse = await callApi('composeRichMessageWithAI', {
      ...options,
      text: hasSource ? modal.content.richMessage : undefined,
    });
    const richMessage = richResponse?.result;
    response = {
      result: richMessage ? { type: 'rich', richMessage } : undefined,
      error: richResponse?.error,
    };
  } else {
    const textResponse = await callApi('composeMessageWithAI', { ...options, text: modal.content.text });
    response = {
      result: textResponse?.result ? {
        type: 'text', text: textResponse.result.resultText, diffText: textResponse.result.diffText,
      } : undefined,
      error: textResponse?.error === 'toneInvalid' ? 'generic' : textResponse?.error,
    };
  }

  global = getGlobal();
  modal = selectTabState(global, tabId).aiMessageEditorModal;
  if (!modal || modal[tabKey]?.requestId !== requestId) return;

  const currentTabState = modal[tabKey];
  const result = response?.result;
  const cache = result && tone?.type !== 'singleUse'
    ? shouldProofread ? result : { ...currentTabState.cache, [cacheKey]: result }
    : currentTabState.cache;
  global = updateTabState(global, {
    aiMessageEditorModal: {
      ...modal,
      [tabKey]: {
        ...currentTabState,
        isLoading: false,
        result,
        error: result ? undefined : response?.error || 'generic',
        cache,
      },
    },
  }, tabId);
  setGlobal(global);
});

addActionHandler('createAiTone', async (global, actions, payload): Promise<void> => {
  const {
    title, emojiId, prompt, shouldDisplayAuthor,
    tabId = getCurrentTabId(),
  } = payload;

  if (showToneLimitNotification(global, actions, tabId)) return;

  const result = await callApi('createAiTone', {
    title, emojiId, prompt, shouldDisplayAuthor,
  });

  if (!result) return;

  actions.closeAiToneEditorModal({ tabId });
  actions.loadAiComposeTones();
  actions.showNotification({
    title: { key: 'AiToneCreated', variables: { title } },
    message: { key: 'AiToneCreatedHint' },
    customEmojiIconId: emojiId,
    tabId,
  });
});

addActionHandler('deleteAiTone', async (global, actions, payload): Promise<void> => {
  const { tone, tabId = getCurrentTabId() } = payload;

  const result = await callApi('deleteAiTone', { tone });

  if (!result) {
    actions.showNotification({ message: { key: 'ErrorUnspecified' }, tabId });
    return;
  }

  actions.loadAiComposeTones();
});

addActionHandler('updateAiTone', async (global, actions, payload): Promise<void> => {
  const {
    tone, title, emojiId, prompt, shouldDisplayAuthor,
    tabId = getCurrentTabId(),
  } = payload;

  const updatedTone = await callApi('updateAiTone', {
    tone, title, emojiId, prompt, shouldDisplayAuthor,
  });

  if (!updatedTone) return;

  global = getGlobal();
  const currentTones = global.aiComposeTones?.tones || [];
  const updatedTones = 'id' in updatedTone
    ? currentTones.map((t) => ('id' in t && t.id === updatedTone.id ? updatedTone : t))
    : currentTones;

  global = {
    ...global,
    aiComposeTones: {
      ...global.aiComposeTones,
      tones: updatedTones,
      hash: global.aiComposeTones?.hash || '',
    },
  };
  setGlobal(global);

  actions.closeAiToneEditorModal({ tabId });
  actions.loadAiComposeTones();
});

addActionHandler('openAiTonePreview', async (global, actions, payload): Promise<void> => {
  const { slug, tabId = getCurrentTabId() } = payload;

  const result = await callApi('fetchAiTone', {
    tone: { type: 'slug', slug },
  });

  if (!result?.tones.length) {
    actions.showNotification({ message: { key: 'ErrorUnspecified' }, tabId });
    return;
  }

  const tone = result.tones[0];
  if (!('id' in tone)) return;

  const example = await callApi('fetchAiToneExample', {
    tone: { type: 'slug', slug },
    num: 0,
  });

  global = getGlobal();
  const currentTones = global.aiComposeTones?.tones || [];
  const isAlreadyAdded = tone.isCreator || currentTones.some((t) => 'id' in t && t.id === tone.id);
  global = updateTabState(global, {
    aiTonePreviewModal: {
      slug,
      tone,
      isAlreadyAdded,
      example,
    },
  }, tabId);
  setGlobal(global);
});

addActionHandler('closeAiTonePreview', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  return updateTabState(global, {
    aiTonePreviewModal: undefined,
  }, tabId);
});

addActionHandler('saveAiTone', async (global, actions, payload): Promise<void> => {
  const { tone, unsave, tabId = getCurrentTabId() } = payload;

  if (!unsave && showToneLimitNotification(global, actions, tabId)) return;

  const result = await callApi('saveAiTone', { tone, unsave });
  if (!result) return;

  actions.loadAiComposeTones();
  actions.closeAiTonePreview({ tabId });

  if (!unsave) {
    actions.showNotification({
      message: { key: 'AiTonePreviewStyleAdded' },
      tabId,
    });
  }
});

addActionHandler('loadAiTonePreviewExample', async (global, actions, payload): Promise<void> => {
  const { tone, num, tabId = getCurrentTabId() } = payload;

  // Clear current example to trigger loading state
  const currentModal = selectTabState(global, tabId).aiTonePreviewModal;
  if (currentModal) {
    global = updateTabState(global, {
      aiTonePreviewModal: { ...currentModal, example: undefined, hasExampleError: undefined },
    }, tabId);
    setGlobal(global);
  }

  const example = await callApi('fetchAiToneExample', { tone, num });

  global = getGlobal();
  const previewModal = selectTabState(global, tabId).aiTonePreviewModal;
  if (!previewModal) return;

  const openModalTone: ApiInputAiComposeTone = { type: 'slug', slug: previewModal.slug };
  if (!compareAiTones(openModalTone, tone)) return;

  global = updateTabState(global, {
    aiTonePreviewModal: {
      ...previewModal,
      example,
      hasExampleError: !example,
    },
  }, tabId);
  setGlobal(global);
});

addActionHandler('loadAiComposeTones', async (global): Promise<void> => {
  const hash = global.aiComposeTones?.hash;
  const result = await callApi('fetchAiComposeTones', { hash });
  if (!result) return;

  global = getGlobal();
  global = {
    ...global,
    aiComposeTones: {
      tones: result.tones,
      hash: result.hash,
    },
  };
  setGlobal(global);
});

addActionHandler('setAiChatStyle', async (global, actions, payload): Promise<void> => {
  const { chatId, style } = payload;

  const chat = selectChat(global, chatId);
  if (!chat) return;

  const prevStyle = selectAiChatStyle(global, chatId);
  if (areAiChatStylesEqual(prevStyle, style)) return;

  global = updateAiChatStyle(global, chatId, style);
  setGlobal(global);
  aiChatStyleChangeCountByChatId.set(chatId, ++aiChatStyleChangeCount);

  if (aiChatStyleSaveQueue.has(chatId)) {
    aiChatStyleSaveQueue.set(chatId, { style });
    return;
  }

  let confirmedStyle = prevStyle;
  let styleToSave = style;
  let isSaved = false;
  let queued: { style?: ApiAiComposeStyle } | undefined = { style };

  while (queued) {
    styleToSave = queued.style;
    aiChatStyleSaveQueue.set(chatId, undefined);

    isSaved = Boolean(await callApi('setAiChatStyle', { peer: chat, style: styleToSave }));
    if (isSaved) confirmedStyle = styleToSave;

    queued = aiChatStyleSaveQueue.get(chatId);
  }

  aiChatStyleSaveQueue.delete(chatId);
  aiChatStyleChangeCountByChatId.set(chatId, ++aiChatStyleChangeCount);

  if (isSaved) return;

  global = getGlobal();
  if (!areAiChatStylesEqual(selectAiChatStyle(global, chatId), styleToSave)) return;

  global = updateAiChatStyle(global, chatId, confirmedStyle);
  setGlobal(global);
});

addActionHandler('rewriteMessageOnSend', async (global, actions, payload): Promise<void> => {
  const {
    chatId, threadId, messageListType, route, text, isSilent, scheduledAt, scheduleRepeatPeriod, confirmedStars,
    tabId = getCurrentTabId(),
  } = payload;

  const style = selectAiChatStyle(global, chatId);
  if (!style) return;

  const requestId = ++nextComposeRequestId;
  global = updateTabState(global, {
    aiRewriteOnSend: {
      chatId,
      threadId,
      messageListType,
      route,
      requestId,
      status: 'loading',
      source: text,
      style,
      isSilent,
      scheduledAt,
      scheduleRepeatPeriod,
      confirmedStars,
    },
  }, tabId);
  setGlobal(global);

  const response = await callApi('composeMessageWithAI', {
    text,
    tone: style.tone,
    translateToLang: style.translateToLang,
    isEmojify: style.isEmojify,
    shouldProofread: style.shouldProofread,
  });

  global = getGlobal();
  const aiRewriteOnSend = selectTabState(global, tabId).aiRewriteOnSend;
  if (aiRewriteOnSend?.requestId !== requestId) return;

  const resultText = response?.result?.resultText;
  if (resultText?.text.trim()) {
    global = updateTabState(global, {
      aiRewriteOnSend: { ...aiRewriteOnSend, status: 'applying', result: resultText },
    }, tabId);
    setGlobal(global);
    return;
  }

  global = updateTabState(global, {
    aiRewriteOnSend: { ...aiRewriteOnSend, status: 'failed' },
  }, tabId);
  setGlobal(global);

  const error = response?.error;
  if (error === 'toneInvalid' && areAiChatStylesEqual(selectAiChatStyle(global, chatId), style)) {
    actions.setAiChatStyle({ chatId, style: undefined });
    actions.showNotification({ message: { key: 'AiAlwaysUseErrorNoStyle' }, tabId });
    return;
  }

  if (error === 'floodPremium' && !selectIsCurrentUserPremium(global)) {
    actions.showNotification({
      message: { key: 'AiAlwaysUseErrorLimit' },
      action: { action: 'openPremiumModal', payload: { initialSection: 'ai_compose', tabId } },
      actionText: { key: 'PremiumMore' },
      tabId,
    });
    return;
  }

  actions.showNotification({
    message: { key: error === 'floodPremium' ? 'AiAlwaysUseErrorLimit' : 'AiAlwaysUseErrorGeneric' },
    tabId,
  });
});
