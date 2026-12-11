import { memo, useLayoutEffect, useRef, useState } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { GlobalState } from '../../../global/types';

import { STRICTERDOM_ENABLED } from '../../../config';
import { disableStrict, enableStrict } from '../../../lib/fasterdom/stricterdom';
import { createStyledQrCode } from '../../../util/qrCode/buildStyledQrCode';
import { getServerTime } from '../../../util/serverTime';

import useInterval from '../../../hooks/schedulers/useInterval';
import useAsync from '../../../hooks/useAsync';
import useFlag from '../../../hooks/useFlag';
import useLastCallback from '../../../hooks/useLastCallback';

import RetroIcon from '../RetroIcon';
import RetroLcd from '../RetroLcd';
import RetroLogo from '../RetroLogo';
import RetroNotice from '../RetroNotice';

import styles from './RetroAuth.module.scss';

type StateProps = {
  qrCode: GlobalState['auth']['qrCode'];
  passkeyOption: GlobalState['auth']['passkeyOption'];
  connectionState: GlobalState['connectionState'];
};

const DATA_PREFIX = 'tg://login?token=';
const QR_SIZE = 176;
const QR_IMAGE_SIZE_RATIO = 0.3;
// The library is asynchronous and we need to wait for its mutation code
const QR_CODE_MUTATION_DURATION = 50;
const COUNTDOWN_INTERVAL = 1000;

const RetroAuthQr = ({ qrCode: authQrCode, passkeyOption, connectionState }: StateProps) => {
  const { loginWithPasskey } = getActions();

  const qrCodeRef = useRef<HTMLDivElement>();
  const [isQrMounted, markQrMounted, unmarkQrMounted] = useFlag();
  const isConnected = connectionState === 'connectionStateReady';

  const { result: qrCode } = useAsync(() => createStyledQrCode({
    size: QR_SIZE,
    margin: 0,
    color: '#1E2126',
    imageSize: QR_IMAGE_SIZE_RATIO,
    isSquare: true,
  }), []);

  useLayoutEffect(() => {
    if (!authQrCode || !qrCode) {
      return () => {
        unmarkQrMounted();
      };
    }

    if (!isConnected) {
      return undefined;
    }

    if (STRICTERDOM_ENABLED) {
      disableStrict();
    }

    qrCode.update({ data: `${DATA_PREFIX}${authQrCode.token}` });

    if (!isQrMounted) {
      qrCode.append(qrCodeRef.current!);
      markQrMounted();
    }

    if (STRICTERDOM_ENABLED) {
      window.setTimeout(() => {
        enableStrict();
      }, QR_CODE_MUTATION_DURATION);
    }

    return undefined;
  }, [isConnected, authQrCode, isQrMounted, qrCode]);

  const handlePasskey = useLastCallback(() => {
    loginWithPasskey();
  });

  return (
    <div className={styles.qrStep}>
      <div className={styles.qrRow}>
        <div className={styles.qrText}>
          <span className={styles.eyebrow}>Welcome</span>
          <h3 className={styles.title}>Log in to Telegram by QR code</h3>
          <p className={styles.description}>
            The fastest way in — no codes to type. Your phone confirms this computer in one tap.
          </p>
          <ol className={styles.numberedList}>
            <li><span className={styles.numberBox}>1</span>Open Telegram on your phone</li>
            <li><span className={styles.numberBox}>2</span>Go to Settings › Devices › Link Desktop Device</li>
            <li><span className={styles.numberBox}>3</span>Point your phone at this screen to confirm login</li>
          </ol>
          {passkeyOption && (
            <button type="button" className={styles.textLink} onClick={handlePasskey}>
              <RetroIcon name="key-round" size={14} />
              Log in with a passkey
            </button>
          )}
        </div>
        <div className={styles.qrColumn}>
          <div className={styles.qrBox}>
            <div ref={qrCodeRef} className={styles.qrCanvas} style={`width: ${QR_SIZE}px; height: ${QR_SIZE}px`} />
            {isQrMounted ? (
              <span className={styles.qrLogo}>
                <RetroLogo size={30} />
              </span>
            ) : (
              <span className={styles.qrLoading}>
                <RetroIcon name="refresh-cw" size={20} />
              </span>
            )}
          </div>
          <QrCountdown expires={authQrCode?.expires} />
        </div>
      </div>
      <div className={styles.spacer} />
      <RetroNotice variant="neutral" icon="smartphone" title="No phone camera nearby?" className={styles.narrowNotice}>
        Click Use phone number to log in with your phone number instead.
      </RetroNotice>
    </div>
  );
};

function QrCountdown({ expires }: { expires?: number }) {
  const [now, setNow] = useState(getServerTime());

  useInterval(() => setNow(getServerTime()), COUNTDOWN_INTERVAL);

  const secondsLeft = expires ? Math.max(0, expires - now) : 0;
  const value = `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(secondsLeft % 60).padStart(2, '0')}`;

  return <RetroLcd icon="refresh-cw" label="QR REFRESH" value={value} className={styles.qrLcd} />;
}

export default memo(withGlobal(
  (global): Complete<StateProps> => {
    return {
      qrCode: global.auth.qrCode,
      passkeyOption: global.auth.passkeyOption,
      connectionState: global.connectionState,
    };
  },
)(RetroAuthQr));
