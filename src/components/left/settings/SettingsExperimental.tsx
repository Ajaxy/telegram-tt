import { memo, useMemo } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import { DEBUG_LOG_FILENAME } from '../../../config';
import { selectSharedSettings } from '../../../global/selectors/sharedState';
import { IS_WAVE_TRANSFORM_SUPPORTED } from '../../../util/browser/windowEnvironment';
import { getNearestNewYear } from '../../../util/dates/holidaySeason';
import { getDebugLogs } from '../../../util/debugConsole';
import download from '../../../util/download';
import { getAccountSlotUrl } from '../../../util/multiaccount';
import { getServerDate } from '../../../util/serverTime';
import { LOCAL_TGS_URLS } from '../../common/helpers/animatedAssets';

import useHistoryBack from '../../../hooks/useHistoryBack';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useMultiaccountInfo from '../../../hooks/useMultiaccountInfo';

import AnimatedIconWithPreview from '../../common/AnimatedIconWithPreview';
import Island from '../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import Checkbox from '../../ui/Checkbox';
import ListItem from '../../ui/ListItem';

type OwnProps = {
  isActive?: boolean;
  onReset: () => void;
};

type StateProps = {
  shouldForceHttpTransport?: boolean;
  shouldAllowHttpTransport?: boolean;
  shouldCollectDebugLogs?: boolean;
  shouldDebugExportedSenders?: boolean;
  shouldRequireWidgetClick?: boolean;
  shouldForceSnow?: boolean;
};

const SettingsExperimental = ({
  isActive,
  shouldForceHttpTransport,
  shouldAllowHttpTransport,
  shouldCollectDebugLogs,
  shouldDebugExportedSenders,
  shouldRequireWidgetClick,
  shouldForceSnow,
  onReset,
}: OwnProps & StateProps) => {
  const {
    requestConfetti, requestNewYear, setSharedSettingOption, requestWave,
  } = getActions();

  const lang = useLang();

  const accounts = useMultiaccountInfo();

  useHistoryBack({
    isActive,
    onBack: onReset,
  });

  const handleDownloadLog = useLastCallback(() => {
    const file = new File([getDebugLogs()], DEBUG_LOG_FILENAME, { type: 'text/plain' });
    const url = URL.createObjectURL(file);
    download(url, DEBUG_LOG_FILENAME);
  });

  const handleRequestWave = useLastCallback((e: React.MouseEvent<HTMLElement, MouseEvent>) => {
    requestWave({ startX: e.clientX, startY: e.clientY });
  });

  const handleRequestConfetti = useLastCallback(() => {
    requestConfetti({ withStars: true });
  });

  const handleRequestNewYear = useLastCallback(() => {
    requestNewYear({ year: getNearestNewYear(getServerDate()) });
  });

  const newAccountUrl = useMemo(() => {
    if (!Object.values(accounts).length) {
      return undefined;
    }

    let freeIndex = 1;
    while (accounts[freeIndex]) {
      freeIndex += 1;
    }

    return getAccountSlotUrl(freeIndex, true, true);
  }, [accounts]);

  return (
    <div className="settings-content custom-scroll">
      <div className="settings-content-header no-border">
        <AnimatedIconWithPreview
          tgsUrl={LOCAL_TGS_URLS.Experimental}
          size={200}
          className="experimental-duck"
          nonInteractive
          noLoop={false}
        />
        <p className="settings-item-description pt-3" dir="auto">{lang('SettingsExperimentalAbout')}</p>
      </div>
      <Island>
        <ListItem
          href={newAccountUrl}
          icon="add-user"
        >
          <div className="title">{lang('SettingsTestServerLogin')}</div>
        </ListItem>
      </Island>
      <Island>
        <Row
          before={<RowIcon name="animations" />}
          title={lang('LaunchConfetti')}
          dividerInset={RowDividerInset.IconRegular}
          onClick={handleRequestConfetti}
        />
        <Row
          before={<RowIcon name="story-expired" />}
          title={lang('SettingsStartWave')}
          dividerInset={RowDividerInset.IconRegular}
          onClick={handleRequestWave}
          disabled={!IS_WAVE_TRANSFORM_SUPPORTED}
        />
        <Row
          before={<RowIcon name="gift" />}
          title={lang('SettingsLaunchNewYear')}
          dividerInset={RowDividerInset.IconRegular}
          onClick={handleRequestNewYear}
        />
      </Island>
      <Island>
        <Checkbox
          label={lang('SettingsForceSnow')}
          checked={Boolean(shouldForceSnow)}
          onCheck={() => setSharedSettingOption({ shouldForceSnow: !shouldForceSnow })}
        />
      </Island>
      <Island>
        <Checkbox
          label={lang('SettingsAllowHttp')}
          checked={Boolean(shouldAllowHttpTransport)}
          onCheck={() => setSharedSettingOption({ shouldAllowHttpTransport: !shouldAllowHttpTransport })}
        />
        <Checkbox
          label={lang('SettingsForceHttp')}
          disabled={!shouldAllowHttpTransport}
          checked={Boolean(shouldForceHttpTransport)}
          onCheck={() => setSharedSettingOption({ shouldForceHttpTransport: !shouldForceHttpTransport })}
        />
      </Island>
      <Island>
        <Checkbox
          label={lang('SettingsWidgetsOnClick')}
          checked={Boolean(shouldRequireWidgetClick)}
          onCheck={() => setSharedSettingOption({ shouldRequireWidgetClick: !shouldRequireWidgetClick })}
        />
      </Island>
      <Island>
        <Checkbox
          label={lang('DebugMenuEnableLogs')}
          checked={Boolean(shouldCollectDebugLogs)}
          onCheck={() => setSharedSettingOption({ shouldCollectDebugLogs: !shouldCollectDebugLogs })}
        />
        <Checkbox
          label={lang('DebugExportedSenders')}
          checked={Boolean(shouldDebugExportedSenders)}
          onCheck={() => setSharedSettingOption({ shouldDebugExportedSenders: !shouldDebugExportedSenders })}
        />
        <Row
          before={<RowIcon name="bug" />}
          title={lang('DebugDownloadLog')}
          dividerInset={RowDividerInset.IconRegular}
          onClick={handleDownloadLog}
        />
      </Island>
    </div>
  );
};

export default memo(withGlobal(
  (global): Complete<StateProps> => {
    const {
      shouldForceHttpTransport,
      shouldAllowHttpTransport,
      shouldCollectDebugLogs,
      shouldDebugExportedSenders,
      shouldRequireWidgetClick,
      shouldForceSnow,
    } = selectSharedSettings(global);

    return {
      shouldForceHttpTransport,
      shouldAllowHttpTransport,
      shouldCollectDebugLogs,
      shouldDebugExportedSenders,
      shouldRequireWidgetClick,
      shouldForceSnow,
    };
  },
)(SettingsExperimental));
