import {
  memo, useEffect, useMemo, useRef, useState,
} from '../../lib/teact/teact';
import { getActions, withGlobal } from '../../global';

import type { TranslationTone } from '../../types';

import { SUPPORTED_TRANSLATION_LANGUAGES } from '../../config';
import {
  selectLanguageCode,
  selectRequestedChatTranslationLanguage,
  selectRequestedMessageTranslationLanguage,
  selectRequestedMessageTranslationTone,
  selectTabState,
} from '../../global/selectors';
import buildClassName from '../../util/buildClassName';
import memoized from '../../util/memoized';

import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';
import useTextHighlight from '../../hooks/useTextHighlight';

import InputText from '../ui/InputText';
import ListItem from '../ui/ListItem';
import Modal from '../ui/Modal';

import styles from './ChatLanguageModal.module.scss';

type LanguageItem = {
  langCode: string;
  translatedName: string;
  originalName: string;
};

export type OwnProps = {
  isOpen?: boolean;
};

type StateProps = {
  chatId?: string;
  messageId?: number;
  activeTranslationLanguage?: string;
  currentLanguageCode: string;
  currentTone?: TranslationTone;
};

// The modal mounts with every chat, so later mounts reuse the names built for the current UI language
const buildTranslateLanguages = memoized((currentLanguageCode: string) => {
  const translatedNames = new Intl.DisplayNames([currentLanguageCode], { type: 'language' });

  return SUPPORTED_TRANSLATION_LANGUAGES.map((langCode: string) => {
    const originalNames = new Intl.DisplayNames([langCode], { type: 'language' });

    return {
      langCode,
      translatedName: translatedNames.of(langCode)!,
      originalName: originalNames.of(langCode)!,
    } satisfies LanguageItem;
  });
});

const ChatLanguageModal = ({
  isOpen,
  chatId,
  messageId,
  activeTranslationLanguage,
  currentLanguageCode,
  currentTone,
}: OwnProps & StateProps) => {
  const {
    requestMessageTranslation,
    closeChatLanguageModal,
    setSettingOption,
    requestChatTranslation,
  } = getActions();

  const [search, setSearch] = useState('');
  const lang = useLang();
  const languagesRef = useRef<HTMLDivElement>();
  useTextHighlight(languagesRef, { search });

  const handleSelect = useLastCallback((langCode: string) => {
    if (!chatId) return;

    if (messageId) {
      requestMessageTranslation({ chatId, id: messageId, toLanguageCode: langCode, tone: currentTone });
    } else {
      setSettingOption({ translationLanguage: langCode });
      requestChatTranslation({ chatId, toLanguageCode: langCode });
    }

    closeChatLanguageModal();
  });

  const handleSearch = useLastCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value);
  });

  const translateLanguages = buildTranslateLanguages(currentLanguageCode);

  useEffect(() => {
    if (!isOpen) setSearch('');
  }, [isOpen]);

  const filteredDisplayedLanguages = useMemo(() => {
    if (!search.trim()) {
      return translateLanguages;
    }

    return translateLanguages.filter(({ langCode, translatedName, originalName }) => (
      translatedName.toLowerCase().includes(search.toLowerCase())
      || originalName.toLowerCase().includes(search.toLowerCase())
      || langCode.toLowerCase().includes(search.toLowerCase())
    ));
  }, [translateLanguages, search]);

  return (
    <Modal
      className={styles.root}
      isSlim
      isOpen={isOpen}
      hasCloseButton
      title={lang('Language')}
      onClose={closeChatLanguageModal}
    >
      <InputText
        key="search"
        value={search}
        onChange={handleSearch}
        placeholder={lang('Search')}
        teactExperimentControlled
      />
      <div className={buildClassName(styles.languages, 'custom-scroll')} ref={languagesRef}>
        {filteredDisplayedLanguages.map(({ langCode, originalName, translatedName }) => (
          <ListItem
            key={langCode}
            className={buildClassName(styles.listItem, 'no-icon')}
            secondaryIcon={activeTranslationLanguage === langCode ? 'check' : undefined}
            disabled={activeTranslationLanguage === langCode}
            multiline
            narrow

            onClick={() => handleSelect(langCode)}
          >
            <span className={buildClassName('title', styles.title)}>
              {originalName}
            </span>
            <span className={buildClassName('subtitle', styles.subtitle)}>
              {translatedName}
            </span>
          </ListItem>
        ))}
      </div>
    </Modal>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const { chatId, messageId } = selectTabState(global).chatLanguageModal || {};

    const currentLanguageCode = selectLanguageCode(global);
    const activeTranslationLanguage = chatId
      ? messageId
        ? selectRequestedMessageTranslationLanguage(global, chatId, messageId)
        : selectRequestedChatTranslationLanguage(global, chatId)
      : undefined;

    const currentTone = chatId && messageId
      ? selectRequestedMessageTranslationTone(global, chatId, messageId)
      : undefined;

    return {
      chatId,
      messageId,
      activeTranslationLanguage,
      currentLanguageCode,
      currentTone,
    };
  },
)(ChatLanguageModal));
