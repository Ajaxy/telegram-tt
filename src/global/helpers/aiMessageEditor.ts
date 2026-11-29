import type {
  ApiAiComposeStyle, ApiAiComposeToneType, ApiSavedAiComposeTone,
} from '../../api/types';
import type { LangFn } from '../../util/localization';
import type { AiEditorContent, TabState } from '../types';

import { areAiChatStylesEqual, compareAiTones, getInputTone } from '../../util/aiComposeTones';

type AiMessageEditorModalState = NonNullable<TabState['aiMessageEditorModal']>;

const LETTER_REGEX = /\p{L}/u;

export function hasAiEditorContent(content: AiEditorContent) {
  return content.type === 'text' ? Boolean(content.text.text.trim()) : Boolean(content.richMessage.blocks.length);
}

export function getAiChatStyleMode(style: ApiAiComposeStyle): AiMessageEditorModalState['activeTab'] {
  if (style.shouldProofread) return 'fix';
  if (style.translateToLang) return 'translate';
  return 'style';
}

export function canAiMessageEditorUseChatStyle(modal: AiMessageEditorModalState) {
  return !modal.isEditing && !modal.isFromAttachment && hasAiEditorContent(modal.content);
}

export function getIsAiChatStyleActive(chatStyle: ApiAiComposeStyle | undefined, modal: AiMessageEditorModalState) {
  return Boolean(chatStyle) && canAiMessageEditorUseChatStyle(modal)
    && areAiChatStylesEqual(chatStyle, buildAiChatStyleFromEditor(modal));
}

export function buildAiChatStyleFromEditor(modal: AiMessageEditorModalState): ApiAiComposeStyle | undefined {
  const { activeTab, translateTab, styleTab } = modal;
  if (activeTab === 'fix') return { shouldProofread: true };

  const tabState = activeTab === 'translate' ? translateTab : styleTab;
  const tone = tabState?.selectedTone;
  if (tone?.type === 'singleUse') return undefined;

  const isEmojify = tabState?.shouldEmojify || undefined;

  if (activeTab === 'translate') {
    const translateToLang = translateTab?.selectedLanguage;
    if (!translateToLang) return undefined;
    return { tone, translateToLang, isEmojify };
  }

  if (!tone && !isEmojify) return undefined;
  return { tone, isEmojify };
}

function getSavedAiToneTitle(tone: ApiSavedAiComposeTone, tones?: ApiAiComposeToneType[]) {
  return tones?.find((item) => compareAiTones(getInputTone(item), tone))?.title;
}

export function getAiChatStyleTitle(lang: LangFn, style: ApiAiComposeStyle, tones?: ApiAiComposeToneType[]) {
  const { tone, translateToLang, isEmojify, shouldProofread } = style;
  if (shouldProofread) return lang('AiMessageEditorFix');

  const toneTitle = tone && (getSavedAiToneTitle(tone, tones) || lang('AiMessageEditorStyle'));
  const language = translateToLang
    && (new Intl.DisplayNames([lang.code], { type: 'language' }).of(translateToLang) || translateToLang);
  const value = toneTitle && language
    ? lang('AiAlwaysUseStyledLanguage', { style: toneTitle, language })
    : (toneTitle || language);

  if (!value) return lang('AiAlwaysUseSummaryEmoji');
  return isEmojify ? lang('AiAlwaysUseSummaryWithEmoji', { value }) : value;
}

export function canRewriteTextWithAi(text: string) {
  const trimmedText = text.trim();
  return Boolean(trimmedText) && !trimmedText.startsWith('/') && LETTER_REGEX.test(trimmedText);
}
