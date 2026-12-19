import {
  memo, useCallback, useMemo, useState,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiSession } from '../../../api/types';
import type { GlobalState } from '../../../global/types';

import { formatCompactTimestamp, secondsToDate } from '../../../util/localization/dateFormat';
import getSessionIcon, { DEVICE_BACKDROP } from './helpers/getSessionIcon';
import { getSessionAppInfo, getSessionLocation } from './helpers/sessionInfo';

import useFlag from '../../../hooks/useFlag';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLang from '../../../hooks/useLang';

import Island, { IslandTitle } from '../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import ContextMenuRow from '../../gili/templates/ContextMenuRow';
import RadioGroup from '../../ui/RadioGroup';
import SettingsActiveSession from './SettingsActiveSession';

import styles from './SettingsActiveSessions.module.scss';

type OwnProps = {
  isActive?: boolean;
  onReset: () => void;
};

type StateProps = GlobalState['activeSessions'];

const SettingsActiveSessions = ({
  isActive,
  onReset,
  byHash,
  orderedHashes,
  ttlDays,
}: OwnProps & StateProps) => {
  const {
    terminateAuthorization,
    changeSessionTtl,
    openSettingsConfirmation,
  } = getActions();

  const lang = useLang();
  const [openedSessionHash, setOpenedSessionHash] = useState<string | undefined>();
  const [isModalOpen, openModal, closeModal] = useFlag();

  const autoTerminateValue = useMemo(() => {
    // https://github.com/DrKLO/Telegram/blob/96dce2c9aabc33b87db61d830aa087b6b03fe397/TMessagesProj/src/main/java/org/telegram/ui/SessionsActivity.java#L195
    if (ttlDays === undefined) {
      return undefined;
    }

    if (ttlDays <= 7) {
      return '7';
    }

    if (ttlDays <= 30) {
      return '30';
    }

    if (ttlDays <= 93) {
      return '90';
    }

    if (ttlDays <= 183) {
      return '183';
    }

    if (ttlDays > 183) {
      return '365';
    }

    return undefined;
  }, [ttlDays]);

  const AUTO_TERMINATE_OPTIONS = useMemo(() => {
    const options = [{
      label: lang('Weeks', { count: 1 }, { pluralValue: 1 }),
      value: '7',
    }, {
      label: lang('Months', { count: 1 }, { pluralValue: 1 }),
      value: '30',
    }, {
      label: lang('Months', { count: 3 }, { pluralValue: 3 }),
      value: '90',
    }, {
      label: lang('Months', { count: 6 }, { pluralValue: 6 }),
      value: '183',
    }];
    if (ttlDays && ttlDays >= 365) {
      options.push({
        label: lang('Years', { count: 1 }, { pluralValue: 1 }),
        value: '365',
      });
    }
    return options;
  }, [lang, ttlDays]);

  const handleTerminateSessionClick = useCallback((hash: string) => {
    terminateAuthorization({ hash });
  }, [terminateAuthorization]);

  const handleOpenSessionModal = useCallback((hash: string) => {
    setOpenedSessionHash(hash);
    openModal();
  }, [openModal]);

  const handleCloseSessionModal = useCallback(() => {
    setOpenedSessionHash(undefined);
    closeModal();
  }, [closeModal]);

  const handleChangeSessionTtl = useCallback((value: string) => {
    changeSessionTtl({ days: Number(value) });
  }, [changeSessionTtl]);

  const currentSession = useMemo(() => {
    const currentSessionHash = orderedHashes.find((hash) => byHash[hash].isCurrent);

    return currentSessionHash ? byHash[currentSessionHash] : undefined;
  }, [byHash, orderedHashes]);

  const otherSessionHashes = useMemo(() => {
    return orderedHashes.filter((hash) => !byHash[hash].isCurrent);
  }, [byHash, orderedHashes]);
  const hasOtherSessions = Boolean(otherSessionHashes.length);

  useHistoryBack({
    isActive,
    onBack: onReset,
  });

  function renderCurrentSession(session: ApiSession) {
    const { icon, color } = DEVICE_BACKDROP[getSessionIcon(session)];

    return (
      <>
        <IslandTitle dir={lang.isRtl ? 'rtl' : undefined}>
          {lang('AuthSessionsCurrentSession')}
        </IslandTitle>
        <Island>
          <Row
            before={<RowIcon name={icon} color={color} />}
            title={session.deviceModel}
            titleDir="auto"
            subtitle={(
              <>
                <span className={styles.sessionInfo}>{getSessionAppInfo(session)}</span>
                <span className={styles.sessionPlace}>{`${session.ip} - ${getSessionLocation(session)}`}</span>
              </>
            )}
            subtitleDir="auto"
            dividerInset={RowDividerInset.IconCompact}
            isInactive
          />

          {hasOtherSessions && (
            <Row
              before={<RowIcon name="stop" className={styles.terminateAllIcon} />}
              title={lang('TerminateAllSessions')}
              dividerInset={RowDividerInset.Edge}
              tone="destructive"
              ripple
              onClick={() => openSettingsConfirmation({ confirmation: 'terminateAllSessions' })}
            />
          )}
        </Island>
      </>
    );
  }

  function renderOtherSessions(sessionHashes: string[]) {
    return (
      <>
        <IslandTitle dir={lang.isRtl ? 'rtl' : undefined}>
          {lang('OtherSessions')}
        </IslandTitle>
        <Island>
          {sessionHashes.map(renderSession)}
        </Island>
      </>
    );
  }

  function renderAutoTerminate() {
    return (
      <>
        <IslandTitle dir={lang.isRtl ? 'rtl' : undefined}>
          {lang('TerminateOldSessionHeader')}
        </IslandTitle>
        <Island>
          <p className="settings-item-description-larger">{lang('IfInactiveFor')}</p>
          <RadioGroup
            name="session_ttl"
            options={AUTO_TERMINATE_OPTIONS}
            selected={autoTerminateValue}
            onChange={handleChangeSessionTtl}
          />
        </Island>
      </>
    );
  }

  function renderSession(sessionHash: string) {
    const session = byHash[sessionHash];
    const { icon, color } = DEVICE_BACKDROP[getSessionIcon(session)];

    return (
      <ContextMenuRow
        key={session.hash}
        before={<RowIcon name={icon} color={color} />}
        title={(
          <>
            {session.deviceModel}
            <span className="date">{formatCompactTimestamp(lang, secondsToDate(session.dateActive))}</span>
          </>
        )}
        titleClassName="title-with-date"
        titleDir="auto"
        subtitle={(
          <>
            {session.isSimBindPrimary && (
              <span className={styles.sessionSimBindPrimary}>{lang('SessionSimBindPrimary')}</span>
            )}
            <span className={styles.sessionInfo}>{getSessionAppInfo(session)}</span>
            <span className={styles.sessionPlace}>{`${session.ip} ${getSessionLocation(session)}`}</span>
          </>
        )}
        subtitleDir="auto"
        dividerInset={RowDividerInset.IconCompact}
        ripple
        contextActions={[{
          title: lang('SessionTerminate'),
          icon: 'stop',
          destructive: true,
          handler: () => {
            handleTerminateSessionClick(session.hash);
          },
        }]}
        onClick={() => { handleOpenSessionModal(session.hash); }}
      />
    );
  }

  return (
    <div className="settings-content custom-scroll">
      {currentSession && renderCurrentSession(currentSession)}
      {hasOtherSessions && renderOtherSessions(otherSessionHashes)}
      {renderAutoTerminate()}
      <SettingsActiveSession isOpen={isModalOpen} hash={openedSessionHash} onClose={handleCloseSessionModal} />
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => global.activeSessions as Complete<StateProps>,
)(SettingsActiveSessions));
