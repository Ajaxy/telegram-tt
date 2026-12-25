import {
  memo, useLayoutEffect, useMemo, useRef,
} from '../../../lib/teact/teact';
import { getActions, getGlobal, withGlobal } from '../../../global';

import type { SearchResultKey } from '../../../util/keys/searchResultKey';

import { forceMeasure, requestForcedReflow } from '../../../lib/fasterdom/fasterdom';
import { selectTabState, selectTranslationLanguage } from '../../../global/selectors';
import { selectSharedSettings } from '../../../global/selectors/sharedState';
import buildClassName from '../../../util/buildClassName';
import { animateHeight } from '../../../util/layoutChangeAnimation';
import { MEMO_EMPTY_ARRAY } from '../../../util/memo';
import {
  countForeignLanguages, getNewsFeedPostLanguages, getOfferedLanguages,
} from './helpers/newsFeedLanguages';

import useDerivedState from '../../../hooks/useDerivedState';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useSyncEffect from '../../../hooks/useSyncEffect';

import Icon from '../../common/icons/Icon';
import Button from '../../ui/Button';
import { setChipFillOrigin } from './NewsInterests';

import styles from './NewsInterests.module.scss';

type OwnProps = {
  postKeys: SearchResultKey[];
};

type StateProps = {
  isSettingsLoaded: boolean;
  isAsked?: boolean;
  translateToLanguage?: string;
  doNotTranslateLanguages: string[];
  defaultLanguage: string;
  offeredLanguages?: string[];
};

const ASK_POSTS_MIN = 2;
const SWITCH_DURATION = 260;
const SWITCH_EASING = 'cubic-bezier(0.2, 0, 0, 1)';

const NewsTranslationPrompt = ({
  postKeys,
  isSettingsLoaded,
  isAsked,
  translateToLanguage,
  doNotTranslateLanguages,
  defaultLanguage,
  offeredLanguages,
}: OwnProps & StateProps) => {
  const {
    saveNewsFeedTranslation, setSharedSettingOption, showNotification, openNewsFeedSettings,
    setNewsFeedTranslationOffer,
  } = getActions();
  const lang = useLang();
  const ref = useRef<HTMLDivElement>();
  const languageNames = useMemo(() => new Intl.DisplayNames([lang.code], { type: 'language' }), [lang.code]);

  const isPicking = Boolean(offeredLanguages && translateToLanguage);

  const languagesByKey = useDerivedState(getNewsFeedPostLanguages);
  const feedLanguageCounts = useMemo(() => (
    countForeignLanguages(languagesByKey, postKeys, defaultLanguage, doNotTranslateLanguages)
  ), [languagesByKey, postKeys, defaultLanguage, doNotTranslateLanguages]);
  const foreignPostsCount = Array.from(feedLanguageCounts.values()).reduce((sum, count) => sum + count, 0);
  const isAsking = isSettingsLoaded && !isAsked && !translateToLanguage && foreignPostsCount >= ASK_POSTS_MIN;

  const switchFromHeightRef = useRef<number>();

  useSyncEffect(([prevIsPicking]) => {
    if (prevIsPicking === undefined || prevIsPicking === isPicking) return;

    switchFromHeightRef.current = forceMeasure(() => ref.current?.getBoundingClientRect().height);
  }, [isPicking]);

  useLayoutEffect(() => {
    const fromHeight = switchFromHeightRef.current;
    const element = ref.current;
    switchFromHeightRef.current = undefined;
    if (fromHeight === undefined || !element) return;

    requestForcedReflow(() => {
      const toHeight = element.getBoundingClientRect().height;
      return () => animateHeight(element, fromHeight, toHeight, SWITCH_DURATION, SWITCH_EASING);
    });
  }, [isPicking]);

  const handleTranslate = useLastCallback(() => {
    // The offer stays as it was when the reader agreed, so new detections do not reorder the chips
    setNewsFeedTranslationOffer({
      languages: getOfferedLanguages(doNotTranslateLanguages, feedLanguageCounts, defaultLanguage),
    });
    saveNewsFeedTranslation({
      translateToLang: defaultLanguage, doNotTranslateLangs: doNotTranslateLanguages, isAnswer: true,
    });
  });

  const handleNotNow = useLastCallback(() => {
    setSharedSettingOption({ isNewsFeedTranslationAsked: true });
    showNotification({ message: { key: 'NewsSettingsSaved' }, icon: 'check' });
  });

  const handleToggleLanguage = useLastCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    const { language } = e.currentTarget.dataset;
    setChipFillOrigin(e);
    // Renders wait for heavy animations, so a quick second click would build on the list before the first one
    const languages = getGlobal().newsFeed?.settings?.forYouDoNotTranslateLangs || [];
    saveNewsFeedTranslation({
      translateToLang: translateToLanguage,
      doNotTranslateLangs: languages.includes(language!)
        ? languages.filter((code) => code !== language)
        : [...languages, language!],
    });
  });

  // On a tablet a click in the middle column closes the left one, which this click opens
  const handleOther = useLastCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    openNewsFeedSettings({ screen: 'doNotTranslate' });
  });

  if (!isPicking && !isAsking) return undefined;

  function renderChips() {
    const languages = [
      ...offeredLanguages!, ...doNotTranslateLanguages.filter((code) => !offeredLanguages!.includes(code)),
    ].filter((code) => code !== translateToLanguage);

    return (
      <div className={styles.chips}>
        {languages.map((code) => {
          const isSelected = doNotTranslateLanguages.includes(code);

          return (
            <button
              key={code}
              type="button"
              className={buildClassName(styles.chip, isSelected && styles.selected)}
              role="checkbox"
              aria-checked={isSelected}
              data-language={code}
              onClick={handleToggleLanguage}
            >
              <span className={styles.chipTitle}>{languageNames.of(code)}</span>
            </button>
          );
        })}
        <button type="button" className={styles.chip} onClick={handleOther}>
          <span className={styles.chipTitle}>{lang('NewsTranslationOther')}</span>
          <Icon name="next" />
        </button>
      </div>
    );
  }

  return (
    <div ref={ref} className={styles.prompt}>
      <h3 className={styles.promptTitle}>
        {isPicking
          ? lang('NewsTranslationDoNotTranslate')
          : lang('NewsTranslationAsk', { language: languageNames.of(defaultLanguage) })}
      </h3>
      {isPicking ? renderChips() : (
        <div className={styles.promptActions}>
          <Button className={styles.promptButton} size="smaller" noFastClick onClick={handleTranslate}>
            {lang('NewsTranslationTranslate')}
          </Button>
          <Button className={styles.promptButton} size="smaller" isText noFastClick onClick={handleNotNow}>
            {lang('NewsTranslationNotNow')}
          </Button>
        </div>
      )}
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const settings = global.newsFeed?.settings;

    return {
      isSettingsLoaded: Boolean(settings),
      isAsked: selectSharedSettings(global).isNewsFeedTranslationAsked,
      translateToLanguage: settings?.forYouTranslateToLang,
      doNotTranslateLanguages: settings?.forYouDoNotTranslateLangs || MEMO_EMPTY_ARRAY,
      defaultLanguage: selectTranslationLanguage(global),
      offeredLanguages: selectTabState(global).newsFeed.translationOffer,
    };
  },
)(NewsTranslationPrompt));
