import { memo, useCallback } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiSession } from '../../../api/types';

import { formatDateTime, secondsToDate } from '../../../util/localization/dateFormat';
import getSessionIcon, { DEVICE_BACKDROP } from './helpers/getSessionIcon';
import { getSessionAppInfo, getSessionLocation } from './helpers/sessionInfo';

import useCurrentOrPrev from '../../../hooks/useCurrentOrPrev';
import useLang from '../../../hooks/useLang';

import Row, { RowDividerInset } from '../../gili/layout/Row';
import IconBackdrop from '../../gili/primitives/IconBackdrop';
import Switch from '../../gili/primitives/Switch';
import Button from '../../ui/Button';
import Modal from '../../ui/Modal';

import styles from './SettingsActiveSession.module.scss';

type OwnProps = {
  isOpen: boolean;
  hash?: string;
  onClose: () => void;
};

type StateProps = {
  session?: ApiSession;
};

const SettingsActiveSession = ({
  isOpen, session, onClose,
}: OwnProps & StateProps) => {
  const { changeSessionSettings, terminateAuthorization } = getActions();
  const lang = useLang();

  const renderingSession = useCurrentOrPrev(session, true);

  const handleSecretChatsStateChange = useCallback(() => {
    changeSessionSettings({
      hash: session!.hash,
      areSecretChatsEnabled: !session!.areSecretChatsEnabled,
    });
  }, [changeSessionSettings, session]);

  const handleCallsStateChange = useCallback(() => {
    changeSessionSettings({
      hash: session!.hash,
      areCallsEnabled: !session!.areCallsEnabled,
    });
  }, [changeSessionSettings, session]);

  const handleTerminateSessionClick = useCallback(() => {
    terminateAuthorization({ hash: session!.hash });
    onClose();
  }, [onClose, session, terminateAuthorization]);

  if (!renderingSession) {
    return undefined;
  }

  function renderHeader() {
    return (
      <div className="modal-header-condensed" dir={lang.isRtl ? 'rtl' : undefined}>
        <Button
          round
          color="translucent"
          size="tiny"
          ariaLabel={lang('Close')}
          onClick={onClose}
          iconName="close"
        />
        <div className="modal-title">{lang('SessionPreviewTitle')}</div>
      </div>
    );
  }

  const { icon, color } = DEVICE_BACKDROP[getSessionIcon(renderingSession)];

  return (
    <Modal
      header={renderHeader()}
      isOpen={isOpen}
      hasCloseButton
      onClose={onClose}
      className={styles.SettingsActiveSession}
    >
      <IconBackdrop
        className={styles.iconDevice}
        color={color}
        icon={icon}
      />
      <h3 className={styles.title} dir="auto">{renderingSession.deviceModel}</h3>
      <div className={styles.date} aria-label={lang('PrivacySettingsLastSeen')}>
        {formatDateTime(lang, secondsToDate(renderingSession.dateActive), { date: 'short', time: 'short' })}
      </div>

      <dl className={styles.box}>
        <dt>{lang('SessionPreviewApp')}</dt>
        <dd>{getSessionAppInfo(renderingSession)}</dd>
        {renderingSession.ip && (
          <>
            <dt>{lang('SessionPreviewIp')}</dt>
            <dd>{renderingSession.ip}</dd>
          </>
        )}

        <dt>{lang('SessionPreviewLocation')}</dt>
        <dd>{getSessionLocation(renderingSession)}</dd>
      </dl>

      <p className={styles.note}>{lang('SessionPreviewIpDesc')}</p>

      <h4 className={styles.actionHeader}>{lang('AuthSessionsViewAcceptTitle')}</h4>

      <Row
        title={lang('SessionPreviewAcceptSecret')}
        after={(
          <Switch
            id="accept_secrets"
            checked={renderingSession.areSecretChatsEnabled}
          />
        )}
        dividerInset={RowDividerInset.WideRegular}
        onClick={handleSecretChatsStateChange}
      />
      <Row
        title={lang('SessionPreviewAcceptCalls')}
        after={(
          <Switch
            id="accept_calls"
            checked={renderingSession.areCallsEnabled}
          />
        )}
        dividerInset={RowDividerInset.WideRegular}
        onClick={handleCallsStateChange}
      />
      <div className="dialog-buttons mt-2">
        <Button
          color="danger"
          className="confirm-dialog-button"
          isText
          onClick={handleTerminateSessionClick}
        >
          {lang('SessionPreviewTerminateSession')}
        </Button>
      </div>
    </Modal>
  );
};

export default memo(withGlobal<OwnProps>((global, { hash }) => {
  return {
    session: hash ? global.activeSessions.byHash[hash] : undefined,
  };
})(SettingsActiveSession));
