import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { ElementRef } from '../../../lib/teact/teact';
import {
  memo, useEffect, useMemo, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions, getGlobal, withGlobal } from '../../../global';

import type {
  ApiAiComposeToneType, ApiFormattedText, ApiInputAiComposeTone, ApiInputRichMessage, ApiPeer,
} from '../../../api/types';
import type { ThreadId } from '../../../types';
import type { TextSpan } from '../../../util/selection/textSelection';
import type { LiveTranscription } from '../../../util/speech/liveTranscription';
import type {
  SpeechEngine, SpeechError, SpeechEvent, SpeechWord,
} from '../../../util/speech/types';
import type { ActiveRecording } from '../../../util/voiceRecording';
import type { AiRewriteReveal } from '../../common/helpers/aiRewriteReveal';
import type { RichEditorTooltipsConfig } from '../../common/tooltips/types';
import { SettingsScreens } from '../../../types';

import { requestMeasure, requestMutation } from '../../../lib/fasterdom/fasterdom';
import { selectPerformanceSettingsValue } from '../../../global/selectors';
import { selectSharedSettings } from '../../../global/selectors/sharedState';
import { getInputTone } from '../../../util/aiComposeTones';
import buildClassName from '../../../util/buildClassName';
import { pause } from '../../../util/schedulers';
import { getBrowserSpeechLanguages, startLiveTranscription } from '../../../util/speech/liveTranscription';
import {
  getAsrModels, getBaseLanguage, getLanguageModel, getLanguageVariants, getModelKey, getSpeechModelsState,
} from '../../../util/speech/speechModels';
import { getSpeechEngine, joinWords } from '../../../util/speech/speechRecognition';
import { getLanguageVariant } from '../../../util/speech/speechRouting';
import { callApi } from '../../../api/gramjs';
import { createAiRewriteReveal } from '../../common/helpers/aiRewriteReveal';
import { getSpeechVariantName } from '../../common/helpers/speechVariants';
import { buildRichMessageFromFormatted, getRichInputAsFormatted } from '../../ui/textInput/richText';

import useDerivedState from '../../../hooks/useDerivedState';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useShowTransition from '../../../hooks/useShowTransition';
import { useStateRef } from '../../../hooks/useStateRef';
import useRichEditor from './hooks/useRichEditor';

import CustomEmoji from '../../common/CustomEmoji';
import Icon from '../../common/icons/Icon';
import Button from '../../ui/Button';
import DropdownMenu from '../../ui/DropdownMenu';
import MenuItem from '../../ui/MenuItem';
import NestedMenuItem from '../../ui/NestedMenuItem';
import MessageInput from './MessageInput';

import styles from './VoiceTranscription.module.scss';

type OwnProps = {
  ref?: ElementRef<HTMLDivElement>;
  chatId: string;
  threadId: ThreadId;
  peer?: ApiPeer;
  recording: ActiveRecording;
  isPaused: boolean;
  // The recording has ended, and the field is going away
  isClosing?: boolean;
  canSendText: boolean;
  // With the recording it is for, which the composer checks is still the one going on
  onSend: (value: ApiInputRichMessage, recording: ActiveRecording) => void;
};

type StateProps = {
  speechLanguages?: string[];
  speechVariants?: Record<string, string>;
  speechEngine?: SpeechEngine;
  aiTones?: ApiAiComposeToneType[];
};

const INPUT_ID = 'voice-transcription-input';
const EDITABLE_INPUT_ID = 'voice-transcription-text';
const EMPTY_TEXT: ApiFormattedText = { text: '' };
const WORDS_PLUGIN_KEY = new PluginKey<DecorationSet>('voiceTranscriptionWords');
// Must match the animations in the styles
const ENTER_DURATION = 320;
const FRESH_DURATION = 1500;
// As in the other clients: Enhance is the server's tone for transcribed speech, which drops filler words and repeats
const ENHANCE_TONE: ApiInputAiComposeTone = { type: 'default', tone: 'voice' };
// As on Android and in Telegram Desktop, "Enhancing…" shows for at least this long
const ENHANCE_MIN_BUSY = 900;
const TONE_EMOJI_SIZE = 20;
// Browsers list no languages, so these are asked about; the ones a browser lacks are left out
const BROWSER_SPEECH_CANDIDATES = [
  'en', 'es', 'fr', 'de', 'it', 'pt', 'ru', 'uk', 'pl', 'nl', 'tr', 'ar', 'fa', 'he', 'hi', 'id', 'ja', 'ko', 'zh',
  'vi', 'th', 'sv', 'cs', 'ro', 'hu', 'el', 'da', 'fi', 'no', 'ms', 'uz', 'kk', 'be',
];

// Editor positions of `spans` of `source`, the text the editor shows. Text nodes are found in it in order.
function getDocTextRanges(doc: ProseMirrorNode, source: string, spans: TextSpan[]) {
  const ranges: { from: number; to: number; index: number }[] = [];
  let offset = 0;
  let spanIndex = 0;
  doc.descendants((node, position) => {
    if (!node.isText || !node.text) return;

    const index = source.indexOf(node.text, offset);
    if (index < 0) return;
    offset = index + node.text.length;
    while (spanIndex < spans.length && spans[spanIndex][1] <= index) spanIndex++;

    for (let i = spanIndex; i < spans.length && spans[i][0] < offset; i++) {
      const [start, end] = spans[i];
      ranges.push({
        from: position + Math.max(0, start - index),
        to: position + Math.min(node.text.length, end - index),
        index: i,
      });
    }
  });
  return ranges;
}

const VoiceTranscription = ({
  ref,
  chatId,
  threadId,
  peer,
  recording,
  isPaused,
  isClosing,
  canSendText,
  speechLanguages,
  speechVariants,
  speechEngine,
  aiTones,
  onSend,
}: OwnProps & StateProps) => {
  const { openSettingsScreen, setSharedSettingOption, showNotification } = getActions();
  const lang = useLang();
  const richEditor = useRichEditor();

  const localRef = useRef<HTMLDivElement>();
  const rootRef = ref || localRef;
  const liveRef = useRef<LiveTranscription>();
  const trackRef = useRef<MediaStreamTrack>();
  // The text before the words of the current segment, as the user left it
  const prefixRef = useRef<ApiFormattedText>(EMPTY_TEXT);
  const committedRef = useRef<SpeechWord[]>([]);
  const partialRef = useRef<SpeechWord[]>([]);
  const freshRef = useRef<{ start: number; end: number; time: number }[]>([]);
  const shownTextRef = useRef('');
  // When each UTF-16 unit of the shown text appeared
  const birthsRef = useRef<number[]>([]);
  const [language, setLanguage] = useState<string>();
  const [hasWords, setHasWords] = useState(false);
  const [isEditable, setIsEditable] = useState(false);
  // The session has ended with it. The controls stay, so another language or engine starts one again.
  const [error, setError] = useState<SpeechError>();
  const errorRef = useStateRef(error);
  const [sessionKey, setSessionKey] = useState(0);
  const isEditableRef = useStateRef(isEditable);
  const isPausedRef = useStateRef(isPaused);
  // The chat object changes with unrelated updates, and the session lives as long as the recording
  const peerRef = useStateRef(peer);
  const pauseGenerationRef = useRef(0);
  const enhanceRequestRef = useRef(0);
  const [isEnhancing, setIsEnhancing] = useState(false);
  // The text before the first style, which Undo brings back and every style starts from
  const [original, setOriginal] = useState<ApiInputRichMessage>();
  // The field stays mounted while it closes, so a recording started meanwhile reuses it
  const sessionRecordingRef = useRef(recording);

  const { models, progress } = useDerivedState(getSpeechModelsState);
  const getValue = richEditor.getCurrentValue;
  const hasText = useDerivedState(() => Boolean(getRichInputAsFormatted(getValue())?.text.trim()), [getValue]);
  const isAutoDetect = !speechLanguages?.length;
  const speechLanguagesKey = speechLanguages?.join(',');
  // A variant picked for the language in use starts a session in it
  const speechVariant = speechLanguages?.length === 1 ? speechVariants?.[speechLanguages[0]] : undefined;

  const buildText = useLastCallback((words: SpeechWord[]) => {
    const transcript = joinWords(words);
    const prefix = prefixRef.current;
    const separator = prefix.text && transcript && !/\s$/.test(prefix.text) ? ' ' : '';
    return `${prefix.text}${separator}${transcript}`;
  });

  const getTranscriptText = useLastCallback(() => buildText([...committedRef.current, ...partialRef.current]));

  const editor = richEditor.editor;
  useEffect(() => {
    if (!editor) return undefined;

    editor.registerPlugin(new Plugin<DecorationSet>({
      key: WORDS_PLUGIN_KEY,
      state: {
        init: () => DecorationSet.empty,
        apply: (transaction, decorations) => (
          transaction.getMeta(WORDS_PLUGIN_KEY) ?? decorations.map(transaction.mapping, transaction.doc)
        ),
      },
      props: {
        decorations: (state) => WORDS_PLUGIN_KEY.getState(state),
      },
    }));

    return () => editor.unregisterPlugin(WORDS_PLUGIN_KEY);
  }, [editor]);

  // New words keep the text scrolled to the end, unless it was scrolled up
  useEffect(() => {
    const scroller = rootRef.current?.querySelector<HTMLElement>(`#${INPUT_ID} .input-scroller:not(.clone)`);
    const content = scroller?.firstElementChild;
    if (!scroller || !content) return undefined;

    let isAtEnd = true;
    const handleScroll = () => {
      isAtEnd = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 2;
    };
    const observer = new ResizeObserver(() => {
      if (!isAtEnd || isEditableRef.current) return;
      const { scrollHeight } = scroller;
      requestMutation(() => {
        scroller.scrollTop = scrollHeight;
      });
    });

    scroller.addEventListener('scroll', handleScroll, { passive: true });
    observer.observe(content);
    return () => {
      scroller.removeEventListener('scroll', handleScroll);
      observer.disconnect();
    };
  }, [editor, isEditableRef, rootRef]);

  const resetShownText = useLastCallback((text: string) => {
    shownTextRef.current = text;
    birthsRef.current = Array<number>(text.length).fill(-Infinity);
    freshRef.current = [];
  });

  const decorateWords = useLastCallback((text: string) => {
    const now = Date.now();
    const previous = shownTextRef.current;
    let same = 0;
    while (same < previous.length && same < text.length && previous[same] === text[same]) same++;
    // As on iOS, a word that changed or grew enters again as a whole
    while (same > 0 && same < text.length && /\S/.test(text[same]) && /\S/.test(text[same - 1])) same--;
    birthsRef.current = [...birthsRef.current.slice(0, same), ...Array<number>(text.length - same).fill(now)];
    shownTextRef.current = text;

    if (!editor || editor.isDestroyed) return;

    const committedLength = buildText(committedRef.current).length;
    const fresh = freshRef.current.filter(({ end, time }) => end <= committedLength && now - time < FRESH_DURATION);
    freshRef.current = fresh;

    const words = [...text.matchAll(/\S+/g)].flatMap(({ index: start, 0: word }) => {
      const age = now - birthsRef.current[start];
      const isEntering = age < ENTER_DURATION;
      const settling = fresh.find((item) => start >= item.start && start < item.end);
      const isDraft = start >= committedLength;
      if (!isEntering && !settling && !isDraft) return [];

      return [{
        span: [start, start + word.length] as TextSpan,
        attrs: {
          class: buildClassName(
            isEntering && styles.enteringWord, settling && styles.freshWord, isDraft && styles.draftWords,
          ),
          // The editor draws new spans for each text update, so each animation starts as far in as its word is old
          style: [
            isEntering && `--enter-delay: ${-age}ms`,
            settling && `--settle-delay: ${settling.time - now}ms`,
          ].filter(Boolean).join('; '),
        },
      }];
    });

    const { doc } = editor.state;
    const decorations = getDocTextRanges(doc, text, words.map(({ span }) => span))
      .map(({ from, to, index }) => Decoration.inline(from, to, words[index].attrs));
    editor.view.dispatch(editor.state.tr
      .setMeta(WORDS_PLUGIN_KEY, DecorationSet.create(doc, decorations))
      .setMeta('addToHistory', false));
  });

  // Editable text has no words in progress, and edits would carry the styles along
  const clearWordDecorations = useLastCallback(() => {
    if (!editor || editor.isDestroyed) return;

    editor.view.dispatch(editor.state.tr
      .setMeta(WORDS_PLUGIN_KEY, DecorationSet.empty)
      .setMeta('addToHistory', false));
  });

  const revealRef = useRef<AiRewriteReveal>();

  const stopReveal = useLastCallback(() => {
    const reveal = revealRef.current;
    if (!reveal) return;

    revealRef.current = undefined;
    requestMutation(reveal.destroy);
  });

  // As the main composer's AI rewrite and on iOS: the old text dissolves while the new one comes in word by word
  const replaceText = useLastCallback((value: ApiInputRichMessage) => {
    stopReveal();
    const input = rootRef.current?.querySelector<HTMLElement>(`#${EDITABLE_INPUT_ID}`);
    if (!input || !selectPerformanceSettingsValue(getGlobal(), 'messageComposerAnimations')) {
      richEditor.setValue(value);
      return;
    }

    requestMeasure(() => {
      const reveal = createAiRewriteReveal(input);
      requestMutation(() => {
        if (reveal) {
          reveal.hold();
          revealRef.current = reveal;
        }
        richEditor.setValue(value);
        if (!reveal) return;

        requestMeasure(() => {
          if (revealRef.current !== reveal) return;
          reveal.measure();
          requestMutation(() => {
            if (revealRef.current !== reveal) return;
            void reveal.play().then(() => {
              if (revealRef.current === reveal) stopReveal();
            });
          });
        });
      });
    });
  });

  const updateValue = useLastCallback(() => {
    const text = getTranscriptText();
    richEditor.setValue(buildRichMessageFromFormatted({ text, entities: prefixRef.current.entities }));
    decorateWords(text);
  });

  const handleEvent = useLastCallback((event: SpeechEvent) => {
    switch (event.type) {
      case 'commit': {
        const start = buildText(committedRef.current).length;
        committedRef.current = [...committedRef.current, ...event.words];
        partialRef.current = [];
        freshRef.current.push({ start, end: buildText(committedRef.current).length, time: Date.now() });
        break;
      }
      case 'partial':
        partialRef.current = [...event.open, ...event.tail];
        break;
      case 'reset':
        committedRef.current = [];
        partialRef.current = [];
        break;
      case 'segmentEnd':
        // Text the user is editing is the prefix already, from the resume
        if (!isEditableRef.current) {
          prefixRef.current = { text: getTranscriptText(), entities: prefixRef.current.entities };
          committedRef.current = [];
          partialRef.current = [];
        }
        return;
      case 'language':
        setLanguage(event.lang);
        return;
      default:
        return;
    }

    if (committedRef.current.length || partialRef.current.length) setHasWords(true);
    if (!isEditableRef.current) updateValue();
  });

  const handleError = useLastCallback((speechError: SpeechError) => {
    setError(speechError);
  });

  // The editor object changes once it is ready, which must not start the session again
  const getEditorValue = useLastCallback(() => richEditor.getValue());

  const clearForRecording = useLastCallback(() => {
    stopReveal();
    enhanceRequestRef.current++;
    richEditor.setValue(buildRichMessageFromFormatted(EMPTY_TEXT));
    setOriginal(undefined);
    setIsEnhancing(false);
    setLanguage(undefined);
    setHasWords(false);
    setIsEditable(false);
  });

  // Starts again with another engine picked in Settings meanwhile, after the text so far
  useEffect(() => {
    const track = recording.getAudioTrack()?.clone();
    if (!track) return undefined;

    setError(undefined);
    // Another engine or language keeps the text so far, a new recording starts empty
    const isNewRecording = sessionRecordingRef.current !== recording;
    sessionRecordingRef.current = recording;
    if (isNewRecording) clearForRecording();
    prefixRef.current = isNewRecording ? EMPTY_TEXT : getRichInputAsFormatted(getEditorValue()) || EMPTY_TEXT;
    resetShownText(prefixRef.current.text);
    committedRef.current = [];
    partialRef.current = [];
    const live = startLiveTranscription({
      track, peer: peerRef.current, isOwnSpeech: true, canDownload: true, onEvent: handleEvent, onError: handleError,
    });
    liveRef.current = live;
    trackRef.current = track;
    // The microphone is released while paused, so this track has ended already
    if (isPausedRef.current) void live.pause();

    return () => {
      live.cancel();
      trackRef.current?.stop();
      trackRef.current = undefined;
      liveRef.current = undefined;
    };
  }, [
    clearForRecording, getEditorValue, handleError, handleEvent, isPausedRef, peerRef, recording, speechEngine,
    sessionKey,
  ]);

  // The microphone is released at once, while the field fades out
  useEffect(() => {
    if (!isClosing) return;

    enhanceRequestRef.current++;
    stopReveal();
    liveRef.current?.cancel();
    liveRef.current = undefined;
    trackRef.current?.stop();
    trackRef.current = undefined;
  }, [isClosing]);

  const applyPause = useLastCallback(() => {
    const live = liveRef.current;
    if (!live) return;

    const generation = ++pauseGenerationRef.current;
    if (isPaused) {
      // A live copy keeps the microphone in use
      trackRef.current?.stop();
      void live.pause().then(() => {
        if (generation !== pauseGenerationRef.current || !isPausedRef.current) return;
        clearWordDecorations();
        setIsEditable(true);
      });
      return;
    }

    // As in Telegram Desktop, a style is final once the recording goes on
    enhanceRequestRef.current++;
    stopReveal();
    setIsEnhancing(false);
    setOriginal(undefined);

    // Words still pending from before the pause keep going into the text when it was not editable yet
    if (isEditableRef.current) {
      prefixRef.current = getRichInputAsFormatted(richEditor.getValue()) || EMPTY_TEXT;
      committedRef.current = [];
      partialRef.current = [];
      resetShownText(prefixRef.current.text);
    }
    setIsEditable(false);
    let track: MediaStreamTrack | undefined;
    if (trackRef.current?.readyState === 'ended') {
      track = recording.getAudioTrack()?.clone();
      trackRef.current = track;
    }
    live.resume(track);
  });

  useEffect(applyPause, [applyPause, isPaused]);

  // Several picked languages are told apart by language ID
  useEffect(() => {
    if (errorRef.current) {
      setSessionKey((key) => key + 1);
      return;
    }

    const picked = speechLanguagesKey?.split(',');
    liveRef.current?.setLanguage(picked?.length === 1 ? picked[0] : undefined);
  }, [errorRef, speechLanguagesKey, speechVariant]);

  // As in the other clients, the text as shown goes at once, without waiting for the recognizer's last words
  const handleSend = useLastCallback(() => {
    // Until the session effect clears the field for a new recording, it still holds the last one's words
    if (!hasText || !canSendText || isClosing || sessionRecordingRef.current !== recording) return;
    onSend(richEditor.getValue(), recording);
  });

  useEffect(() => () => {
    enhanceRequestRef.current++;
    stopReveal();
  }, [stopReveal]);

  // No tone is Enhance
  const applyStyle = useLastCallback(async (tone?: ApiInputAiComposeTone) => {
    if (!isEditableRef.current || isEnhancing) return;

    const source = original || richEditor.getValue();
    const text = getRichInputAsFormatted(source);
    if (!text?.text.trim()) return;

    const shownText = getRichInputAsFormatted(richEditor.getValue())?.text;
    const request = ++enhanceRequestRef.current;
    const startedAt = Date.now();
    setIsEnhancing(true);
    const response = await callApi('composeMessageWithAI', { text, tone: tone || ENHANCE_TONE });
    await pause(Math.max(0, startedAt + ENHANCE_MIN_BUSY - Date.now()));
    if (request !== enhanceRequestRef.current) return;

    setIsEnhancing(false);
    const result = response?.result?.resultText;
    if (!result?.text.trim()) {
      showNotification({
        message: { key: response?.error === 'floodPremium' ? 'SpeechEnhanceErrorLimit' : 'SpeechEnhanceError' },
      });
      return;
    }
    // As on iOS, text edited meanwhile stays as the user left it
    if (getRichInputAsFormatted(richEditor.getValue())?.text !== shownText) return;

    setOriginal(source);
    replaceText(buildRichMessageFromFormatted(result));
  });

  const handleEnhance = useLastCallback(() => {
    void applyStyle();
  });

  const handleUndo = useLastCallback(() => {
    if (!original || isEnhancing) return;

    replaceText(original);
    setOriginal(undefined);
  });

  const handleLanguageSelect = useLastCallback((base?: string, variant?: string) => {
    setSharedSettingOption({
      speechLanguages: base ? [base] : undefined,
      ...(base && variant && { speechVariants: { ...speechVariants, [base]: variant } }),
    });
  });

  const handleOpenSettings = useLastCallback(() => {
    openSettingsScreen({ screen: SettingsScreens.Speech });
  });

  const getIsFormatterEnabled = useLastCallback(() => isEditableRef.current);
  const getTooltipContext = useLastCallback(() => ({ chatId, threadId }));
  // Outside the input's scroller, which would clip the formatter above the field
  const getTooltipBoundary = useLastCallback(() => rootRef.current);
  const tooltips = useMemo<RichEditorTooltipsConfig>(() => ({
    formatter: { isEnabled: getIsFormatterEnabled, capabilities: 'basic' },
    getTooltipBoundary,
    getContext: getTooltipContext,
  }), [getIsFormatterEnabled, getTooltipBoundary, getTooltipContext]);

  const languageNames = useMemo(() => new Intl.DisplayNames([lang.code], { type: 'language' }), [lang.code]);
  const modelLanguages = useMemo(() => (
    [...new Set(getAsrModels(models).flatMap((model) => model.languages.map(getBaseLanguage)))]
  ), [models]);
  // Browser engines offer only the languages the browser can recognize
  const [browserLanguages, setBrowserLanguages] = useState<string[]>();
  useEffect(() => {
    setBrowserLanguages(undefined);
    const engine = getSpeechEngine();
    if (engine !== 'browserLocal' && engine !== 'browserRemote') return undefined;

    let isCancelled = false;
    // The model list may not be loaded for a browser engine, so the common languages are asked about too
    const candidates = [...new Set([
      ...modelLanguages, ...navigator.languages.map(getBaseLanguage), ...BROWSER_SPEECH_CANDIDATES,
    ])];
    void getBrowserSpeechLanguages(candidates, engine === 'browserRemote').then((list) => {
      if (!isCancelled) setBrowserLanguages(list);
    });
    return () => {
      isCancelled = true;
    };
  }, [modelLanguages, speechEngine]);
  const languages = browserLanguages || modelLanguages;

  const languageBase = language && getBaseLanguage(language);
  // On-device models only: a language with several variants in its model, `uz` → `uz-Latn`, `uz-Cyrl`
  const isLocalEngine = getSpeechEngine() === 'local';
  const getVariants = (base: string) => {
    const model = isLocalEngine ? getLanguageModel(base, getAsrModels(models)) : undefined;
    return model ? getLanguageVariants(model, base) : [];
  };
  const languageName = language && languageBase && (getVariants(languageBase).length > 1
    ? getSpeechVariantName(lang, language)
    : languageNames.of(languageBase) || languageBase);

  // A recognizer downloads with the VAD, so the percentage covers both, weighted by size
  const downloadText = useMemo(() => {
    const downloading = models.filter((model) => progress[getModelKey(model)] !== undefined);
    const recognizer = getAsrModels(downloading)[0];
    if (!recognizer) return undefined;

    const total = downloading.reduce((sum, model) => sum + model.size, 0);
    const done = downloading.reduce((sum, model) => sum + model.size * progress[getModelKey(model)], 0);
    const base = languageBase && recognizer.languages.some((code) => getBaseLanguage(code) === languageBase)
      ? languageBase
      : getBaseLanguage(recognizer.languages[0]);
    return lang('SpeechDownloadingLanguage', {
      language: languageNames.of(base) || base,
      percent: Math.floor((done / total) * 100),
    });
  }, [lang, languageBase, languageNames, models, progress]);

  const statusText = downloadText
    || (!languageName || (isAutoDetect && !hasWords && !error) ? lang('SpeechDetecting') : languageName);

  // Listening shows the settings and the language, paused the AI styles: one row leaves as the other comes
  const { ref: liveControlsRef, shouldRender: shouldRenderLiveControls } = useShowTransition({
    isOpen: !isPaused, withShouldRender: true, className: false,
  });
  const { ref: enhanceControlsRef, shouldRender: shouldRenderEnhanceControls } = useShowTransition({
    isOpen: isPaused && Boolean(hasText || original), withShouldRender: true, className: false,
  });
  const { ref: undoRef, shouldRender: shouldRenderUndo } = useShowTransition<HTMLButtonElement>({
    isOpen: Boolean(original) && !isEnhancing, withShouldRender: true, className: false,
  });

  const errorKey = error === 'unknownLanguage' ? 'SpeechErrorLanguage'
    : error === 'modelMissing' ? 'SpeechErrorDownload' : 'SpeechError';
  const errorText = error && lang(errorKey);

  function renderLanguageTrigger({ onTrigger, isOpen }: { onTrigger: () => void; isOpen?: boolean }) {
    return (
      <Button
        className={styles.pill}
        pill
        size="smaller"
        color="translucent"
        ariaLabel={statusText}
        onClick={onTrigger}
      >
        <Icon name="language" className={styles.pillIcon} />
        <span className={styles.pillText}>{statusText}</span>
        <Icon name={isOpen ? 'up' : 'down'} className={styles.pillIcon} />
      </Button>
    );
  }

  function renderStylesTrigger({ onTrigger, isOpen }: { onTrigger: () => void; isOpen?: boolean }) {
    return (
      <Button
        className={buildClassName(styles.enhancePart, styles.stylesButton)}
        pill
        size="smaller"
        color="translucent"
        disabled={!isEditable || isEnhancing}
        ariaLabel={lang('SpeechEnhanceStyles')}
        onClick={onTrigger}
      >
        <Icon name={isOpen ? 'down' : 'up'} className={styles.pillIcon} />
      </Button>
    );
  }

  return (
    <div ref={rootRef} className={styles.root}>
      {shouldRenderLiveControls && (
        <div ref={liveControlsRef} className={styles.status}>
          <Button
            className={styles.roundButton}
            round
            size="smaller"
            color="translucent"
            iconName="settings"
            ariaLabel={lang('Settings')}
            onClick={handleOpenSettings}
          />
          <DropdownMenu trigger={renderLanguageTrigger} positionY="bottom">
            <MenuItem icon="language" onClick={() => handleLanguageSelect()}>
              {lang('SpeechAutoDetect')}
              {isAutoDetect && <Icon name="check" className={styles.menuCheck} />}
            </MenuItem>
            {languages.map((base) => {
              const isPicked = !isAutoDetect && speechLanguages.includes(base);
              const check = isPicked && <Icon name="check" className={styles.menuCheck} />;
              const variants = getVariants(base);
              if (variants.length < 2) {
                return (
                  <MenuItem key={base} onClick={() => handleLanguageSelect(base)}>
                    {languageNames.of(base) || base}
                    {check}
                  </MenuItem>
                );
              }

              // As on desktop, a language with variants lists them in a submenu
              const model = getLanguageModel(base, getAsrModels(models))!;
              const current = getLanguageVariant(model, base);
              return (
                <NestedMenuItem
                  key={base}
                  submenu={variants.map((code) => (
                    <MenuItem key={code} onClick={() => handleLanguageSelect(base, code)}>
                      {getSpeechVariantName(lang, code)}
                      {isPicked && code === current && <Icon name="check" className={styles.menuCheck} />}
                    </MenuItem>
                  ))}
                >
                  <span className={styles.menuLabel}>{languageNames.of(base) || base}</span>
                  {check}
                </NestedMenuItem>
              );
            })}
          </DropdownMenu>
        </div>
      )}
      {shouldRenderEnhanceControls && (
        <div ref={enhanceControlsRef} className={styles.status}>
          <div className={styles.enhance}>
            <Button
              className={styles.enhancePart}
              pill
              size="smaller"
              color="translucent"
              disabled={!isEditable || isEnhancing}
              onClick={handleEnhance}
            >
              <Icon name="ai" className={styles.pillIcon} />
              {/* A new label comes in on its own */}
              <span
                key={isEnhancing ? 'enhancing' : 'enhance'}
                className={buildClassName(styles.pillText, styles.enhanceLabel)}
              >
                {lang(isEnhancing ? 'SpeechEnhancing' : 'SpeechEnhance')}
              </span>
            </Button>
            <div className={buildClassName(styles.stylesSlot, isEnhancing && styles.stylesSlotHidden)}>
              <div className={styles.stylesSlotContent}>
                <span className={styles.enhanceSeparator} aria-hidden />
                {/* In a portal, as the slot clips its content while it folds */}
                <DropdownMenu trigger={renderStylesTrigger} positionY="bottom" withPortal>
                  {aiTones?.map((tone) => (
                    <MenuItem
                      key={'tone' in tone ? tone.tone : tone.id}
                      icon={tone.emojiId ? undefined : 'edit'}
                      customIcon={tone.emojiId ? (
                        <CustomEmoji
                          className={styles.toneEmoji}
                          documentId={tone.emojiId}
                          size={TONE_EMOJI_SIZE}
                          shouldNotLoop
                        />
                      ) : undefined}
                      onClick={() => applyStyle(getInputTone(tone))}
                    >
                      {tone.title}
                    </MenuItem>
                  ))}
                  <MenuItem icon="ai" onClick={handleEnhance}>{lang('SpeechEnhance')}</MenuItem>
                </DropdownMenu>
              </div>
            </div>
          </div>
          {shouldRenderUndo && (
            <Button
              ref={undoRef}
              className={buildClassName(styles.roundButton, styles.undo)}
              round
              size="smaller"
              color="translucent"
              iconName="undo"
              ariaLabel={lang('Undo')}
              onClick={handleUndo}
            />
          )}
        </div>
      )}
      <div className={buildClassName(styles.field, !isEditable && styles.listening)}>
        <div className={styles.halo} aria-hidden>
          <div className={styles.haloRing}>
            <div className={styles.haloGradient} />
          </div>
        </div>
        <div className={styles.edge} aria-hidden>
          <div className={styles.haloGradient} />
        </div>
        <MessageInput
          id={INPUT_ID}
          editableInputId={EDITABLE_INPUT_ID}
          chatId={chatId}
          threadId={threadId}
          richEditor={richEditor}
          tooltips={tooltips}
          // Like a caption, it has none of the main input's behaviors
          isAttachmentModalInput
          isReadOnly={!isEditable}
          isActive
          canAutoFocus={false}
          noFocusInterception
          placeholder={isEditable ? lang('Message') : errorText || lang('SpeechListening')}
          onSend={handleSend}
        />
        {hasText && canSendText && (
          <Button
            className={styles.sendButton}
            round
            size="smaller"
            color="translucent-primary"
            iconName="new-send"
            ariaLabel={lang('SpeechSendText')}
            onClick={handleSend}
          />
        )}
      </div>
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => ({
    speechLanguages: selectSharedSettings(global).speechLanguages,
    speechVariants: selectSharedSettings(global).speechVariants,
    speechEngine: selectSharedSettings(global).speechEngine,
    aiTones: global.aiComposeTones?.tones,
  }),
)(VoiceTranscription));
