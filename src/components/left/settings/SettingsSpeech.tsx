import { memo, useEffect, useMemo } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiTranscriptionModel } from '../../../api/types';
import type { SharedSettings } from '../../../global/types';
import type { SpeechEngine } from '../../../util/speech/types';
import type { MenuItemContextAction } from '../../ui/ListItem';
import type { IRadioOption } from '../../ui/RadioGroup';

import { selectIsCurrentUserPremium } from '../../../global/selectors';
import { selectSharedSettings } from '../../../global/selectors/sharedState';
import { IS_LOCAL_SPEECH_SUPPORTED } from '../../../util/browser/windowEnvironment';
import { NEXT_ARROW_REPLACEMENT } from '../../../util/localization/format';
import {
  deleteAllSpeechModels,
  downloadSpeechModel,
  getAsrModels,
  getBaseLanguage,
  getLanguageModel,
  getLanguageVariants,
  getModelKey,
  getRecognizerFile,
  getSpeechModelsState,
  loadSpeechModels,
} from '../../../util/speech/speechModels';
import { getAvailableSpeechEngines } from '../../../util/speech/speechRecognition';
import { getLanguageVariant } from '../../../util/speech/speechRouting';
import { formatFileSize } from '../../../util/text/textFormat';
import { getSpeechVariantName } from '../../common/helpers/speechVariants';

import useDerivedState from '../../../hooks/useDerivedState';
import useFlag from '../../../hooks/useFlag';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';
import Island, { IslandDescription, IslandTitle } from '../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import ContextMenuRow from '../../gili/templates/ContextMenuRow';
import Checkbox from '../../ui/Checkbox';
import Link from '../../ui/Link';
import RadioGroup from '../../ui/RadioGroup';
import SpeechInfoModal from './SpeechInfoModal';

type OwnProps = {
  isActive?: boolean;
  onReset: () => void;
};

type StateProps = {
  isCurrentUserPremium: boolean;
} & Pick<SharedSettings, (
  'speechEngine' | 'speechLanguages' | 'speechVariants' | 'isLiveVoiceTextDisabled' | 'isVoiceTranscriptionLocal' |
  'isSpeechParagraphsDisabled'
)>;

type LanguageRow = {
  base: string;
  model: ApiTranscriptionModel;
};

const SettingsSpeech = ({
  isActive,
  speechEngine,
  speechLanguages,
  speechVariants,
  isLiveVoiceTextDisabled,
  isVoiceTranscriptionLocal,
  isSpeechParagraphsDisabled,
  isCurrentUserPremium,
  onReset,
}: OwnProps & StateProps) => {
  const { setSharedSettingOption, openPremiumModal } = getActions();
  const lang = useLang();
  const { models, fileNames, progress } = useDerivedState(getSpeechModelsState);
  const [isInfoOpen, openInfo, closeInfo] = useFlag();

  const engines = getAvailableSpeechEngines();
  const engine = speechEngine && engines.includes(speechEngine)
    ? speechEngine
    : engines.find((item) => item !== 'browserRemote');
  const isLocal = engine === 'local';
  const isAutoDetect = !speechLanguages?.length;
  const voiceTranscription = !isCurrentUserPremium || isVoiceTranscriptionLocal ? 'local' : 'cloud';

  useEffect(() => {
    if (isLocal) void loadSpeechModels(true);
  }, [isLocal]);

  const engineOptions = useMemo(() => {
    const options: Record<SpeechEngine, IRadioOption<SpeechEngine>> = {
      local: {
        value: 'local', label: lang('SpeechEngineLocal'), subLabel: lang('SpeechEngineLocalInfo'),
      },
      browserLocal: {
        value: 'browserLocal', label: lang('SpeechEngineBrowserLocal'), subLabel: lang('SpeechEngineBrowserLocalInfo'),
      },
      browserRemote: {
        value: 'browserRemote',
        label: lang('SpeechEngineBrowserRemote'),
        subLabel: lang('SpeechEngineBrowserRemoteInfo'),
      },
    };
    return engines.map((item) => options[item]);
  }, [engines, lang]);

  const voiceTranscriptionOptions: IRadioOption[] = useMemo(() => [
    { value: 'local', label: lang('SpeechVoiceOnDevice') },
    {
      value: 'cloud',
      label: isCurrentUserPremium ? lang('SpeechVoiceCloud') : (
        <>
          {lang('SpeechVoiceCloud')}
          {' '}
          <Icon name="lock" />
        </>
      ),
    },
  ], [isCurrentUserPremium, lang]);

  const rows = useMemo(() => {
    const asrModels = getAsrModels(models);
    const seen = new Set<string>();
    return asrModels.flatMap((model) => {
      const bases = [...new Set(model.languages.map(getBaseLanguage))]
        .filter((base) => !seen.has(base) && getLanguageModel(base, asrModels) === model);
      bases.forEach((base) => seen.add(base));
      return bases.map((base): LanguageRow => ({ base, model }));
    });
  }, [models]);

  const languageNames = useMemo(() => new Intl.DisplayNames([lang.code], { type: 'language' }), [lang.code]);
  const downloadedBases = rows.filter(({ model }) => getRecognizerFile(model)).map(({ base }) => base);

  const handleEngineChange = useLastCallback((value: string) => {
    setSharedSettingOption({ speechEngine: value as SpeechEngine });
  });

  const handleVoiceTranscriptionChange = useLastCallback((value: string) => {
    if (!isCurrentUserPremium) {
      openPremiumModal({ initialSection: 'voice_to_text' });
      return;
    }

    setSharedSettingOption({ isVoiceTranscriptionLocal: value === 'local' });
  });

  const handleLiveTextChange = useLastCallback((isChecked: boolean) => {
    setSharedSettingOption({ isLiveVoiceTextDisabled: !isChecked });
  });

  const handleParagraphsChange = useLastCallback((isChecked: boolean) => {
    setSharedSettingOption({ isSpeechParagraphsDisabled: !isChecked });
  });

  const handleAutoDetectChange = useLastCallback((isChecked: boolean) => {
    setSharedSettingOption({ speechLanguages: isChecked ? undefined : downloadedBases });
  });

  const handleLanguageClick = useLastCallback((row: LanguageRow) => {
    const file = getRecognizerFile(row.model);
    if (!file || file.isOutdated) {
      void downloadSpeechModel(row.model);
      return;
    }

    if (isAutoDetect) {
      setSharedSettingOption({ speechLanguages: [row.base] });
      return;
    }

    const isEnabled = speechLanguages.includes(row.base);
    // Unticking the last language turns Auto-Detect back on
    setSharedSettingOption({
      speechLanguages: isEnabled ? speechLanguages.filter((base) => base !== row.base) : [...speechLanguages, row.base],
    });
  });

  const handleVariantSelect = useLastCallback((base: string, code: string) => {
    setSharedSettingOption({ speechVariants: { ...speechVariants, [base]: code } });
  });

  const handleDeleteModels = useLastCallback(() => {
    setSharedSettingOption({ speechLanguages: undefined });
    void deleteAllSpeechModels();
  });

  useHistoryBack({
    isActive,
    onBack: onReset,
  });

  function renderLanguageStatus({ model }: LanguageRow) {
    const key = getModelKey(model);
    if (progress[key] !== undefined) {
      return lang('SpeechLanguageDownloading', { percent: Math.round(progress[key] * 100) });
    }

    const file = getRecognizerFile(model);
    const size = formatFileSize(lang, model.size);
    if (!file) return lang('SpeechLanguageDownload', { size });
    if (file.isOutdated) return lang('SpeechLanguageUpdate');

    return lang('SpeechLanguageDownloadedSize', { size });
  }

  return (
    <div className="settings-content custom-scroll">
      <Island>
        <Checkbox
          label={lang('SpeechLiveText')}
          subLabel={lang('SpeechLiveTextInfo')}
          checked={!isLiveVoiceTextDisabled}
          onCheck={handleLiveTextChange}
        />
      </Island>

      <IslandTitle dir={lang.isRtl ? 'rtl' : undefined}>{lang('SpeechEngine')}</IslandTitle>
      <Island>
        <RadioGroup
          name="speech-engine"
          options={engineOptions}
          selected={engine}
          onChange={handleEngineChange}
        />
      </Island>

      {isLocal && (
        <>
          <IslandDescription dir="auto">
            {lang('SpeechPrivate', {
              link: (
                <Link isPrimary onClick={openInfo}>
                  {lang('SpeechLearnMore', undefined, { withNodes: true, specialReplacement: NEXT_ARROW_REPLACEMENT })}
                </Link>
              ),
            }, { withNodes: true })}
          </IslandDescription>

          <IslandTitle dir={lang.isRtl ? 'rtl' : undefined}>{lang('SpeechLanguages')}</IslandTitle>
          <Island>
            <Checkbox
              label={lang('SpeechAutoDetect')}
              checked={isAutoDetect}
              disabled={isAutoDetect && !downloadedBases.length}
              onCheck={handleAutoDetectChange}
            />
            {rows.map((row) => {
              const variants = getLanguageVariants(row.model, row.base);
              const rowProps = {
                subtitle: renderLanguageStatus(row),
                after: !isAutoDetect && speechLanguages.includes(row.base) ? <Icon name="check" /> : undefined,
                dividerInset: RowDividerInset.Edge,
                onClick: () => handleLanguageClick(row),
              };
              if (variants.length < 2) {
                return <Row key={row.base} title={languageNames.of(row.base) || row.base} {...rowProps} />;
              }

              // As on desktop, a language with variants names the one in use and lists them in its menu
              const current = getLanguageVariant(row.model, row.base);
              const actions = variants.map((code): MenuItemContextAction => ({
                title: getSpeechVariantName(lang, code),
                icon: code === current ? 'check' : 'placeholder',
                handler: () => handleVariantSelect(row.base, code),
              }));
              return (
                <ContextMenuRow
                  key={row.base}
                  title={getSpeechVariantName(lang, current)}
                  contextActions={actions}
                  withMenuButton
                  {...rowProps}
                />
              );
            })}
            {!rows.length && (
              <Row title={lang('SpeechLanguagesEmpty')} dividerInset={RowDividerInset.Edge} isInactive />
            )}
          </Island>

          {Boolean(fileNames.length) && (
            <Island>
              <Row
                before={<RowIcon name="delete" />}
                title={lang('SpeechDeleteModels')}
                dividerInset={RowDividerInset.Edge}
                tone="destructive"
                ripple
                onClick={handleDeleteModels}
              />
            </Island>
          )}
        </>
      )}

      {IS_LOCAL_SPEECH_SUPPORTED && (
        <>
          <IslandTitle dir={lang.isRtl ? 'rtl' : undefined}>{lang('SpeechVoiceTranscription')}</IslandTitle>
          <Island>
            <RadioGroup
              name="voice-transcription"
              options={voiceTranscriptionOptions}
              selected={voiceTranscription}
              onChange={handleVoiceTranscriptionChange}
            />
          </Island>
          <IslandDescription>{lang('SpeechVoiceTranscriptionInfo')}</IslandDescription>

          <Island>
            <Checkbox
              label={lang('SpeechParagraphs')}
              checked={!isSpeechParagraphsDisabled}
              onCheck={handleParagraphsChange}
            />
          </Island>
          <IslandDescription>{lang('SpeechParagraphsInfo')}</IslandDescription>
        </>
      )}

      <SpeechInfoModal isOpen={isInfoOpen} onClose={closeInfo} />
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const {
      speechEngine, speechLanguages, speechVariants, isLiveVoiceTextDisabled, isVoiceTranscriptionLocal,
      isSpeechParagraphsDisabled,
    } = selectSharedSettings(global);

    return {
      speechEngine,
      speechLanguages,
      speechVariants,
      isLiveVoiceTextDisabled,
      isVoiceTranscriptionLocal,
      isSpeechParagraphsDisabled,
      isCurrentUserPremium: selectIsCurrentUserPremium(global),
    };
  },
)(SettingsSpeech));
