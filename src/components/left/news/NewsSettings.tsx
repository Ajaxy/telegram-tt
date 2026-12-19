import {
  memo, useEffect, useMemo, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiChatFolder, ApiFeedSettings, ApiInterestCategory } from '../../../api/types';
import type { AnimationLevel } from '../../../types';

import { ALL_FOLDER_ID } from '../../../config';
import { selectTabState, selectTranslationLanguage } from '../../../global/selectors';
import { selectSharedSettings } from '../../../global/selectors/sharedState';
import { IS_TRANSLATION_SUPPORTED } from '../../../util/browser/windowEnvironment';
import buildClassName from '../../../util/buildClassName';
import { MEMO_EMPTY_ARRAY } from '../../../util/memo';
import { resolveTransitionName } from '../../../util/resolveTransitionName';
import { renderTextWithEntities } from '../../common/helpers/renderTextWithEntities';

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

type OwnProps = {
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
};

type Values = {
  isTranslateEnabled: boolean;
  translateToLanguage: string;
  doNotTranslateLanguages: string[];
  isArchiveIncluded: boolean;
  filterIds: number[];
};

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
  onClose,
}: OwnProps & StateProps) => {
  const {
    loadNewsInterestCategories, loadNewsFeedSettings, loadNewsHiddenChannels, saveNewsFeedSettings,
  } = getActions();
  const lang = useLang();

  const [screen, setScreen] = useState(Screen.Main);
  const [interestDraft, setInterestDraft] = useState<number[] | undefined>();
  // Only what the user changed, so that the saved values stay up to date under it
  const [draft, setDraft] = useState<Partial<Values>>({});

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
  const values = savedValues && { ...savedValues, ...draft };
  const interestIds = interestDraft ?? selectedInterestIds;

  const updateDraft = useLastCallback((update: Partial<Values>) => {
    setDraft((current) => ({ ...current, ...update }));
  });

  const isClosedRef = useRef(false);

  useEffect(() => {
    if (isActive) isClosedRef.current = false;
  }, [isActive]);

  const saveChanges = useLastCallback(() => {
    // Folders deleted since they were saved do not count
    const getVisibleFolderIds = (ids: number[]) => ids.filter((id) => folderIds.includes(id));

    const isInterestsChanged = interestDraft && !areSameItems(interestDraft, selectedInterestIds);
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
        interestIds: isInterestsChanged ? interestDraft : undefined,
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

  // Closing News with the settings open keeps the changes too
  useEffect(() => () => {
    if (!isClosedRef.current) saveChanges();
  }, []);

  const handleClose = useLastCallback(() => {
    saveChanges();
    isClosedRef.current = true;
    setInterestDraft(undefined);
    setDraft({});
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

  const handleToggleInterest = useLastCallback((id: number) => {
    setInterestDraft(
      interestIds.includes(id) ? interestIds.filter((currentId) => currentId !== id) : [...interestIds, id],
    );
  });

  const handleToggleFolder = useLastCallback((id: number, isChecked: boolean) => {
    const filterIds = values!.filterIds.filter((currentId) => currentId !== id);
    updateDraft({ filterIds: isChecked ? [...filterIds, id] : filterIds });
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
            onChange={(languages) => updateDraft({ doNotTranslateLanguages: languages })}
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
      <div className="left-header">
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
      selectedInterestIds,
      hasInterestsError: hasCategoriesError,
      orderedFolderIds: orderedIds,
      foldersById,
      hiddenChannelsCount: hiddenChannels?.count,
      hasHiddenChannelsError: hiddenChannels?.hasError,
      defaultTranslateToLanguage: selectTranslationLanguage(global),
      animationLevel,
      shouldSkipHistoryAnimations: selectTabState(global).shouldSkipHistoryAnimations,
    };
  },
)(NewsSettings));
