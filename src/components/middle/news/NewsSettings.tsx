import {
  memo, useEffect, useMemo, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions, getGlobal, withGlobal } from '../../../global';

import type { ApiChatFolder, ApiFeedSettings, ApiInterestCategory } from '../../../api/types';
import type { NewsFeedSettingsScreen } from '../../../global/types';
import type { AnimationLevel } from '../../../types';

import { ALL_FOLDER_ID } from '../../../config';
import {
  selectIsNewsFeedAvailable, selectSavingNewsInterestIds, selectTabState, selectTranslationLanguage,
} from '../../../global/selectors';
import { selectSharedSettings } from '../../../global/selectors/sharedState';
import { IS_TRANSLATION_SUPPORTED } from '../../../util/browser/windowEnvironment';
import buildClassName from '../../../util/buildClassName';
import captureEscKeyListener from '../../../util/captureEscKeyListener';
import { omitUndefined } from '../../../util/iteratees';
import { MEMO_EMPTY_ARRAY } from '../../../util/memo';
import { resolveTransitionName } from '../../../util/resolveTransitionName';
import { renderTextWithEntities } from '../../common/helpers/renderTextWithEntities';
import {
  applyListChoices, chooseListItem, chooseListItems, type ListChoices,
} from './helpers/listChoices';

import useEffectWithPrevDeps from '../../../hooks/useEffectWithPrevDeps';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Island, { IslandDescription, IslandTitle } from '../../gili/layout/Island';
import Row, { RowDividerInset } from '../../gili/layout/Row';
import Button from '../../ui/Button';
import Checkbox from '../../ui/Checkbox';
import Transition from '../../ui/Transition';
import NewsHiddenChannels from './NewsHiddenChannels';
import NewsInterests from './NewsInterests';
import NewsSettingsLanguages from './NewsSettingsLanguages';

import styles from './NewsSettings.module.scss';

export type OwnProps = {
  isActive: boolean;
  onClose: NoneToVoidFunction;
};

type StateProps = {
  settings?: ApiFeedSettings;
  interestCategories?: ApiInterestCategory[];
  selectedInterestIds: number[];
  hasInterestsError?: boolean;
  orderedFolderIds: number[];
  foldersById: Record<number, ApiChatFolder>;
  hiddenChannelsCount?: number;
  hasHiddenChannelsError?: boolean;
  defaultTranslateToLanguage: string;
  animationLevel: AnimationLevel;
  shouldSkipHistoryAnimations?: boolean;
  requestedScreen?: NewsFeedSettingsScreen;
};

type Values = {
  isTranslateEnabled: boolean;
  translateToLanguage: string;
  doNotTranslateLanguages: string[];
  isArchiveIncluded: boolean;
  filterIds: number[];
};

type SingleValues = Omit<Values, 'doNotTranslateLanguages' | 'filterIds'>;

enum Screen {
  Main,
  TranslateTo,
  DoNotTranslate,
  HiddenChannels,
}

const SCREEN_TITLES = {
  [Screen.Main]: 'NewsSettings',
  [Screen.TranslateTo]: 'NewsSettingsTranslateTo',
  [Screen.DoNotTranslate]: 'DoNotTranslate',
  [Screen.HiddenChannels]: 'NewsHiddenChannels',
} as const;

const NewsSettings = ({
  isActive,
  settings,
  interestCategories,
  selectedInterestIds,
  hasInterestsError,
  orderedFolderIds,
  foldersById,
  hiddenChannelsCount,
  hasHiddenChannelsError,
  defaultTranslateToLanguage,
  animationLevel,
  shouldSkipHistoryAnimations,
  requestedScreen,
  onClose,
}: OwnProps & StateProps) => {
  const {
    loadNewsInterestCategories, loadNewsFeedSettings, loadNewsHiddenChannels, saveNewsFeedSettings,
    resetNewsFeedSettingsScreen,
  } = getActions();
  const lang = useLang();

  const [screen, setScreen] = useState(Screen.Main);

  useEffect(() => {
    if (requestedScreen !== 'doNotTranslate') return;

    setScreen(Screen.DoNotTranslate);
    resetNewsFeedSettingsScreen();
  }, [requestedScreen]);
  // Only what the user changed, so that the saved values stay up to date under it
  const [draft, setDraft] = useState<Partial<SingleValues>>({});
  const [interestChoices, setInterestChoices] = useState<ListChoices<number>>();
  const [languageChoices, setLanguageChoices] = useState<ListChoices<string>>();
  const [folderChoices, setFolderChoices] = useState<ListChoices<number>>();

  useEffect(() => {
    loadNewsFeedSettings();
    loadNewsInterestCategories();
    loadNewsHiddenChannels({ isRefresh: true });
  }, []);

  const folderIds = useMemo(() => (
    orderedFolderIds.filter((id) => id !== ALL_FOLDER_ID && foldersById[id])
  ), [orderedFolderIds, foldersById]);

  const savedValues = useMemo(() => settings && buildValues(settings, defaultTranslateToLanguage), [
    settings, defaultTranslateToLanguage,
  ]);
  const values = useMemo(() => savedValues && {
    ...savedValues,
    ...draft,
    doNotTranslateLanguages: applyListChoices(savedValues.doNotTranslateLanguages, languageChoices),
    filterIds: applyListChoices(savedValues.filterIds, folderChoices),
  }, [savedValues, draft, languageChoices, folderChoices]);
  const interestIds = useMemo(() => (
    applyListChoices(selectedInterestIds, interestChoices)
  ), [selectedInterestIds, interestChoices]);

  const updateDraft = useLastCallback((update: Partial<SingleValues>) => {
    setDraft((current) => ({ ...current, ...update }));
  });

  // A value saved elsewhere while the screen is open, as by a chip in the feed, is newer than its draft
  useEffectWithPrevDeps(([prevSavedValues]) => {
    if (!prevSavedValues || !savedValues || prevSavedValues === savedValues) return;

    setDraft((current) => omitUndefined({
      isTranslateEnabled: prevSavedValues.isTranslateEnabled === savedValues.isTranslateEnabled
        ? current.isTranslateEnabled : undefined,
      translateToLanguage: prevSavedValues.translateToLanguage === savedValues.translateToLanguage
        ? current.translateToLanguage : undefined,
      isArchiveIncluded: prevSavedValues.isArchiveIncluded === savedValues.isArchiveIncluded
        ? current.isArchiveIncluded : undefined,
    }));
  }, [savedValues]);

  const isClosedRef = useRef(false);

  useEffect(() => {
    if (isActive) isClosedRef.current = false;
  }, [isActive]);

  const saveChanges = useLastCallback(() => {
    // Folders deleted since they were saved do not count
    const getVisibleFolderIds = (ids: number[]) => ids.filter((id) => folderIds.includes(id));

    const isInterestsChanged = !areSameItems(interestIds, selectedInterestIds);
    const isDoNotTranslateChanged = values && savedValues
      && !areSameItems(values.doNotTranslateLanguages, savedValues.doNotTranslateLanguages);
    const isForYouChanged = values && savedValues && (
      values.isTranslateEnabled !== savedValues.isTranslateEnabled
      || (values.isTranslateEnabled && values.translateToLanguage !== savedValues.translateToLanguage)
      || isDoNotTranslateChanged
    );
    const isFoldersChanged = values && savedValues && !areSameItems(
      getVisibleFolderIds(values.filterIds), getVisibleFolderIds(savedValues.filterIds),
    );
    const isSourcesChanged = values && savedValues && (
      values.isArchiveIncluded !== savedValues.isArchiveIncluded || isFoldersChanged
    );

    if (isInterestsChanged || isForYouChanged || isSourcesChanged) {
      saveNewsFeedSettings({
        interestIds: isInterestsChanged ? interestIds : undefined,
        forYou: isForYouChanged ? {
          translateToLang: values.isTranslateEnabled ? values.translateToLanguage : undefined,
          doNotTranslateLangs: isDoNotTranslateChanged ? values.doNotTranslateLanguages : undefined,
        } : undefined,
        sources: isSourcesChanged ? {
          shouldExcludeArchive: !values.isArchiveIncluded,
          filterIds: isFoldersChanged ? getVisibleFolderIds(values.filterIds) : undefined,
        } : undefined,
      });
    }
  });

  // Leaving the settings by other means keeps the changes too, unless the server turned News off
  useEffect(() => () => {
    if (!isClosedRef.current && selectIsNewsFeedAvailable(getGlobal())) saveChanges();
  }, []);

  const handleClose = useLastCallback(() => {
    saveChanges();
    isClosedRef.current = true;
    setDraft({});
    setInterestChoices(undefined);
    setLanguageChoices(undefined);
    setFolderChoices(undefined);
    onClose();
  });

  const handleBack = useLastCallback(() => {
    if (screen === Screen.Main) {
      handleClose();
    } else {
      setScreen(Screen.Main);
    }
  });

  useHistoryBack({ isActive, onBack: handleClose });
  useHistoryBack({ isActive: isActive && screen !== Screen.Main, onBack: () => setScreen(Screen.Main) });

  useEffect(() => (isActive && screen !== Screen.Main ? captureEscKeyListener(() => {
    setScreen(Screen.Main);
  }) : undefined), [isActive, screen]);

  const handleToggleInterest = useLastCallback((id: number) => {
    setInterestChoices((current) => chooseListItem(current, selectedInterestIds, id, !interestIds.includes(id)));
  });

  const handleToggleFolder = useLastCallback((id: number, isChecked: boolean) => {
    setFolderChoices((current) => chooseListItem(current, savedValues!.filterIds, id, isChecked));
  });

  const handleDoNotTranslateChange = useLastCallback((languages: string[]) => {
    setLanguageChoices((current) => chooseListItems(
      current, savedValues!.doNotTranslateLanguages, values!.doNotTranslateLanguages, languages,
    ));
  });

  const languageNames = useMemo(() => new Intl.DisplayNames([lang.code], { type: 'language' }), [lang.code]);

  function renderMain() {
    const doNotTranslateLanguages = values?.doNotTranslateLanguages || MEMO_EMPTY_ARRAY;

    return (
      <div className={buildClassName(styles.content, 'custom-scroll')}>
        <IslandTitle>{lang('NewsSettingsInterests')}</IslandTitle>
        <Island>
          <NewsInterests
            categories={interestCategories}
            selectedIds={interestIds}
            hasError={hasInterestsError}
            noTitle
            onToggle={handleToggleInterest}
            onRetry={loadNewsInterestCategories}
          />
        </Island>
        <IslandDescription>{lang('NewsSettingsInterestsAbout')}</IslandDescription>

        {values && IS_TRANSLATION_SUPPORTED && (
          <>
            <Island>
              <Checkbox
                label={lang('NewsSettingsTranslate')}
                checked={values.isTranslateEnabled}
                onCheck={(isChecked) => updateDraft({ isTranslateEnabled: isChecked })}
              />
              {values.isTranslateEnabled && (
                <>
                  <Row
                    title={lang('NewsSettingsTranslateTo')}
                    after={languageNames.of(values.translateToLanguage)}
                    afterClassName={styles.currentValue}
                    dividerInset={RowDividerInset.WideCompact}
                    onClick={() => setScreen(Screen.TranslateTo)}
                  />
                  <Row
                    title={lang('DoNotTranslate')}
                    after={doNotTranslateLanguages.length === 1
                      ? languageNames.of(doNotTranslateLanguages[0])
                      : doNotTranslateLanguages.length > 1
                        ? lang('Languages', { count: doNotTranslateLanguages.length }, {
                          pluralValue: doNotTranslateLanguages.length,
                        })
                        : undefined}
                    afterClassName={styles.currentValue}
                    dividerInset={RowDividerInset.WideCompact}
                    onClick={() => setScreen(Screen.DoNotTranslate)}
                  />
                </>
              )}
            </Island>
            <IslandDescription>{lang('NewsSettingsTranslateAbout')}</IslandDescription>
          </>
        )}

        {values && (
          <>
            <Island>
              <Checkbox
                label={lang('NewsSettingsArchive')}
                checked={values.isArchiveIncluded}
                onCheck={(isChecked) => updateDraft({ isArchiveIncluded: isChecked })}
              />
            </Island>
            <IslandDescription>{lang('NewsSettingsArchiveAbout')}</IslandDescription>
          </>
        )}

        {values && Boolean(folderIds.length) && (
          <>
            <IslandTitle>{lang('NewsSettingsFolders')}</IslandTitle>
            <Island>
              {folderIds.map((id) => {
                const { title, noTitleAnimations } = foldersById[id];
                return (
                  <Checkbox
                    key={id}
                    label={renderTextWithEntities({
                      text: title.text,
                      entities: title.entities,
                      noCustomEmojiPlayback: noTitleAnimations,
                    })}
                    checked={values.filterIds.includes(id)}
                    onCheck={(isChecked) => handleToggleFolder(id, isChecked)}
                  />
                );
              })}
            </Island>
            <IslandDescription>{lang('NewsSettingsFoldersAbout')}</IslandDescription>
          </>
        )}

        {(Boolean(hiddenChannelsCount) || hasHiddenChannelsError) && (
          <Island>
            <Row
              title={lang('NewsHiddenChannels')}
              after={hiddenChannelsCount || undefined}
              afterClassName={styles.currentValue}
              dividerInset={RowDividerInset.WideCompact}
              onClick={() => setScreen(Screen.HiddenChannels)}
            />
          </Island>
        )}
      </div>
    );
  }

  function renderScreen(isScreenActive: boolean, isFrom: boolean, currentKey: Screen) {
    switch (currentKey) {
      case Screen.TranslateTo:
        return (
          <NewsSettingsLanguages
            selectedLanguages={[values!.translateToLanguage]}
            onChange={([language]) => {
              updateDraft({ translateToLanguage: language });
              setScreen(Screen.Main);
            }}
          />
        );
      case Screen.DoNotTranslate:
        return (
          <NewsSettingsLanguages
            selectedLanguages={values!.doNotTranslateLanguages}
            isMultiple
            onChange={handleDoNotTranslateChange}
          />
        );
      case Screen.HiddenChannels:
        return <NewsHiddenChannels />;
      default:
        return renderMain();
    }
  }

  return (
    <div className={styles.root}>
      <div className="left-header secondary">
        <Button
          round
          size="smaller"
          color="translucent"
          iconName="arrow-left"
          ariaLabel={lang('Back')}
          onClick={handleBack}
        />
        <h3>{lang(SCREEN_TITLES[screen])}</h3>
      </div>
      <Transition
        className={styles.screens}
        name={resolveTransitionName('layers', animationLevel, shouldSkipHistoryAnimations)}
        activeKey={screen}
        renderCount={Object.keys(SCREEN_TITLES).length}
        shouldCleanup
        cleanupExceptionKey={Screen.Main}
      >
        {renderScreen}
      </Transition>
    </div>
  );
};

function buildValues(settings: ApiFeedSettings, defaultTranslateToLanguage: string): Values {
  return {
    isTranslateEnabled: Boolean(settings.forYouTranslateToLang),
    translateToLanguage: settings.forYouTranslateToLang || defaultTranslateToLanguage,
    doNotTranslateLanguages: settings.forYouDoNotTranslateLangs || MEMO_EMPTY_ARRAY,
    isArchiveIncluded: !settings.shouldExcludeArchive,
    filterIds: settings.filterIds,
  };
}

function areSameItems<T>(a: T[], b: T[]) {
  return a.length === b.length && a.every((item) => b.includes(item));
}

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const {
      settings, interestCategories, selectedInterestIds = MEMO_EMPTY_ARRAY, hasCategoriesError, hiddenChannels,
    } = global.newsFeed || {};
    const { orderedIds = MEMO_EMPTY_ARRAY, byId: foldersById } = global.chatFolders;
    const { animationLevel } = selectSharedSettings(global);

    return {
      settings,
      interestCategories,
      // A save on its way, as from the feed, is the choice the draft builds on
      selectedInterestIds: selectSavingNewsInterestIds(global) || selectedInterestIds,
      hasInterestsError: hasCategoriesError,
      orderedFolderIds: orderedIds,
      foldersById,
      hiddenChannelsCount: hiddenChannels?.count,
      hasHiddenChannelsError: hiddenChannels?.hasError,
      defaultTranslateToLanguage: selectTranslationLanguage(global),
      animationLevel,
      shouldSkipHistoryAnimations: selectTabState(global).shouldSkipHistoryAnimations,
      requestedScreen: selectTabState(global).newsFeed.settingsScreen,
    };
  },
)(NewsSettings));
