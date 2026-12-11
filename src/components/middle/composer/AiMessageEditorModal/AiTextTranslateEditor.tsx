import { memo, useMemo, useRef, useState } from '../../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../../global';

import type {
  ApiAiComposeToneType, ApiInputAiComposeTone,
} from '../../../../api/types';
import type { AiEditorContent, AiEditorResult } from '../../../../global/types';
import type { IAnchorPosition } from '../../../../types';

import { SUPPORTED_TRANSLATION_LANGUAGES } from '../../../../config';
import { compareAiTones, getInputTone } from '../../../../util/aiComposeTones';
import buildClassName from '../../../../util/buildClassName';
import { MEMO_EMPTY_ARRAY } from '../../../../util/memo';

import useDerivedState from '../../../../hooks/useDerivedState';
import useFlag from '../../../../hooks/useFlag';
import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';
import useTextLanguage from '../../../../hooks/useTextLanguage';

import CheckboxField from '../../../gili/templates/CheckboxField';
import Menu from '../../../ui/Menu';
import MenuItem from '../../../ui/MenuItem';
import TranslationToneSelector from '../../message/TranslationToneSelector';
import {
  AiEditorCopyButton, AiEditorErrorMessage, AiEditorPreview, AiEditorResultArea, getAiEditorText,
} from './AiEditorShared';

import sharedStyles from './AiEditorShared.module.scss';
import modalStyles from './AiMessageEditorModal.module.scss';
import styles from './AiTextTranslateEditor.module.scss';

type OwnProps = {
  content?: AiEditorContent;
  selectedLanguage?: string;
  selectedTone?: ApiInputAiComposeTone;
  shouldEmojify?: boolean;
  isLoading?: boolean;
  result?: AiEditorResult;
  error?: 'floodPremium' | 'aiError' | 'generic';
  isPremium?: boolean;
};

type StateProps = {
  tones: ApiAiComposeToneType[];
};

const AiTextTranslateEditor = ({
  content,
  selectedLanguage,
  selectedTone,
  shouldEmojify,
  isLoading,
  result,
  error,
  isPremium,
  tones,
}: OwnProps & StateProps) => {
  const {
    setAiMessageEditorTranslateOptions,
    composeWithAiMessageEditor,
  } = getActions();

  const lang = useLang();

  const [isMenuOpen, openMenu, closeMenu] = useFlag(false);
  const [menuAnchor, setMenuAnchor] = useState<IAnchorPosition | undefined>();

  const triggerRef = useRef<HTMLSpanElement>();

  const originalText = useMemo(() => content ? getAiEditorText(content) : undefined, [content]);
  const getDetectedLanguage = useTextLanguage(originalText);
  const detectedLanguage = useDerivedState(getDetectedLanguage);
  const hasError = Boolean(error);

  const currentLanguageCode = lang.code;

  const languages = useMemo(() => SUPPORTED_TRANSLATION_LANGUAGES.map((langCode: string) => {
    const displayNames = new Intl.DisplayNames([currentLanguageCode], { type: 'language' });
    const displayName = displayNames.of(langCode) || langCode;

    return {
      langCode,
      displayName,
    };
  }), [currentLanguageCode]);

  const detectedLanguageName = useMemo(() => {
    if (!detectedLanguage) return undefined;
    const displayNames = new Intl.DisplayNames([currentLanguageCode], { type: 'language' });
    return displayNames.of(detectedLanguage);
  }, [detectedLanguage, currentLanguageCode]);

  const selectedLanguageName = useMemo(() => {
    if (!selectedLanguage) return undefined;
    const displayNames = new Intl.DisplayNames([currentLanguageCode], { type: 'language' });
    return displayNames.of(selectedLanguage);
  }, [selectedLanguage, currentLanguageCode]);

  const handleLanguageSelect = useLastCallback((langCode: string) => {
    setAiMessageEditorTranslateOptions({ selectedLanguage: langCode });
    composeWithAiMessageEditor({
      translateToLang: langCode,
      isEmojify: shouldEmojify,
      tone: selectedTone,
    });
  });

  const handleEmojifyChange = useLastCallback((newEmojify: boolean) => {
    setAiMessageEditorTranslateOptions({ shouldEmojify: newEmojify });
    if (selectedLanguage) {
      composeWithAiMessageEditor({
        translateToLang: selectedLanguage,
        isEmojify: newEmojify,
        tone: selectedTone,
      });
    }
  });

  const handleTriggerClick = useLastCallback(() => {
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      setMenuAnchor({ x: rect.left, y: rect.bottom });
      openMenu();
    }
  });

  const getTriggerElement = useLastCallback(() => triggerRef.current);
  const getRootElement = useLastCallback(() => document.body);
  const getMenuElement = useLastCallback(() => document.querySelector('.language-menu .bubble'));
  const getLayout = useLastCallback(() => ({ withPortal: true }));

  const handleToneSelect = useLastCallback((newTone?: ApiInputAiComposeTone) => {
    setAiMessageEditorTranslateOptions({ selectedTone: newTone });
    if (selectedLanguage) {
      composeWithAiMessageEditor({
        translateToLang: selectedLanguage,
        isEmojify: shouldEmojify,
        tone: newTone,
      });
    }
  });

  const languageIndex = SUPPORTED_TRANSLATION_LANGUAGES.indexOf(selectedLanguage || '');
  const toneIndex = tones.findIndex(
    (entry) => compareAiTones(selectedTone, getInputTone(entry)),
  );
  const totalLanguages = SUPPORTED_TRANSLATION_LANGUAGES.length;
  const totalTones = tones.length;
  const transitionKey = languageIndex
    + (toneIndex + 1) * totalLanguages
    + (shouldEmojify ? totalLanguages * (totalTones + 1) : 0);

  function renderResultText() {
    if (hasError) {
      return <AiEditorErrorMessage error={error} isPremium={isPremium} />;
    }

    return <AiEditorPreview content={result} />;
  }

  return (
    <div className={buildClassName(modalStyles.editorBlock, 'ai-editor-block')}>
      <div className={styles.section}>
        <div className={sharedStyles.labelRow}>
          <span className={buildClassName(sharedStyles.label, 'ai-editor-label')}>
            {lang('AiMessageEditorFrom')}
          </span>
          <span className={styles.sourceLanguage}>
            {detectedLanguageName}
          </span>
        </div>
        <AiEditorPreview content={content} />
      </div>

      <div className={buildClassName(sharedStyles.separator, 'ai-editor-separator')} />

      <div className={sharedStyles.optionsRow}>
        <div className={sharedStyles.labelRow}>
          <span className={buildClassName(sharedStyles.label, 'ai-editor-label')}>
            {lang('AiMessageEditorTo')}
          </span>
          <span
            ref={triggerRef}
            className={styles.languageLink}
            onClick={handleTriggerClick}
          >
            {selectedLanguageName}
            <i className="icon icon-down" />
          </span>
          <Menu
            isOpen={isMenuOpen}
            anchor={menuAnchor}
            getTriggerElement={getTriggerElement}
            getRootElement={getRootElement}
            getMenuElement={getMenuElement}
            getLayout={getLayout}
            className={buildClassName('language-menu', 'with-menu-transitions', styles.languageMenu)}
            autoClose
            onClose={closeMenu}
            withPortal
          >
            <TranslationToneSelector
              selectedTone={selectedTone}
              onSelectTone={handleToneSelect}
            />
            <div className={buildClassName(styles.languageItems, 'ai-editor-language-items', 'custom-scroll')}>
              {languages.map(({ langCode, displayName }) => (
                <MenuItem
                  key={langCode}
                  onClick={() => handleLanguageSelect(langCode)}
                >
                  {displayName}
                </MenuItem>
              ))}
            </div>
          </Menu>
        </div>
        <CheckboxField
          className={sharedStyles.emojifyCheckbox}
          controlClassName={sharedStyles.emojifyCheckboxControl}
          labelClassName={sharedStyles.emojifyCheckboxLabel}
          label={lang('AiMessageEditorEmojify')}
          checked={Boolean(shouldEmojify)}
          isRound
          onChange={handleEmojifyChange}
        />
      </div>

      <AiEditorResultArea isLoading={isLoading} transitionKey={transitionKey}>
        {renderResultText()}
      </AiEditorResultArea>
      <AiEditorCopyButton
        content={result}
        isHidden={isLoading || hasError}
      />
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    return {
      tones: global.aiComposeTones?.tones ?? MEMO_EMPTY_ARRAY,
    };
  },
)(AiTextTranslateEditor));
