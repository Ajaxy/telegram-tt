import {
  memo, useEffect, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { GlobalState } from '../../../global/types';

import { IS_TOUCH_ENV } from '../../../util/browser/windowEnvironment';
import buildClassName from '../../../util/buildClassName';
import { RETRO_AUTH_FORM_ID } from './constants';

import useInterval from '../../../hooks/schedulers/useInterval';
import useFlag from '../../../hooks/useFlag';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import RetroIcon from '../RetroIcon';
import RetroLcd from '../RetroLcd';
import RetroNotice from '../RetroNotice';

import styles from './RetroAuth.module.scss';

type StateProps = {
  auth: GlobalState['auth'];
};

const CODE_LENGTH = 5;
const TIMER_INTERVAL = 1000;

const RetroAuthCode = ({ auth }: StateProps) => {
  const { setAuthCode, returnToAuthPhoneNumber, clearAuthErrorKey } = getActions();
  const {
    phoneNumber, isCodeViaApp, isLoading, errorKey,
  } = auth;

  const lang = useLang();
  const inputRef = useRef<HTMLInputElement>();
  const [code, setCode] = useState('');
  const [isFocused, markFocused, unmarkFocused] = useFlag();
  const [sentAt] = useState(Date.now());
  const [now, setNow] = useState(Date.now());

  useInterval(() => setNow(Date.now()), TIMER_INTERVAL);

  useEffect(() => {
    if (!IS_TOUCH_ENV) inputRef.current?.focus();
  }, []);

  useHistoryBack({
    isActive: true,
    onBack: returnToAuthPhoneNumber,
  });

  const handleInput = useLastCallback((e: React.FormEvent<HTMLInputElement>) => {
    if (errorKey) clearAuthErrorKey();

    const value = e.currentTarget.value.replace(/[^\d]+/g, '').slice(0, CODE_LENGTH);
    e.currentTarget.value = value;
    setCode(value);

    if (value.length === CODE_LENGTH) setAuthCode({ code: value });
  });

  const handleSubmit = useLastCallback((e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isLoading || code.length !== CODE_LENGTH) {
      inputRef.current?.focus();
      return;
    }

    setAuthCode({ code });
  });

  const handleEditNumber = useLastCallback(() => {
    returnToAuthPhoneNumber();
  });

  const error = errorKey && lang.withRegular(errorKey);
  const elapsed = Math.floor((now - sentAt) / TIMER_INTERVAL);
  const elapsedText = `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`;

  return (
    <div className={styles.step}>
      <span className={styles.eyebrow}>Step 3 · Login code</span>
      <h3 className={styles.title}>Enter the code we sent</h3>
      <div className={styles.descriptionRow}>
        <span>
          A {CODE_LENGTH}-digit code was sent {isCodeViaApp ? 'to Telegram on your other device' : 'by SMS to'}
        </span>
        <span className={styles.number}>{phoneNumber}</span>
        <button type="button" className={styles.inlineEdit} onClick={handleEditNumber}>
          <RetroIcon name="pencil" size={14} />
          Edit
        </button>
      </div>
      <form id={RETRO_AUTH_FORM_ID} className={styles.codeForm} onSubmit={handleSubmit}>
        <label className={styles.codeRow}>
          {Array.from({ length: CODE_LENGTH }, (_, i) => {
            const isActive = isFocused && (i === code.length || (i === CODE_LENGTH - 1 && code.length === CODE_LENGTH));

            return (
              <span
                key={i}
                className={buildClassName(styles.codeCell, isActive && styles.codeCellFocus, error && styles.invalid)}
              >
                {code[i]}
                {isActive && code.length === i && <span className={styles.caret} />}
              </span>
            );
          })}
          <input
            ref={inputRef}
            className={styles.codeNative}
            value={code}
            inputMode="numeric"
            autoComplete="one-time-code"
            aria-label="Login code"
            aria-invalid={Boolean(error)}
            onInput={handleInput}
            onFocus={markFocused}
            onBlur={unmarkFocused}
          />
        </label>
        {error && (
          <span className={buildClassName(styles.hint, styles.hintError)}>
            <RetroIcon name="circle-alert" size={12} />
            {error}
          </span>
        )}
        <div className={styles.resendRow}>
          <RetroLcd icon="timer" label={isLoading ? 'CHECKING' : 'SENT'} value={elapsedText} />
        </div>
      </form>
      <div className={styles.spacer} />
      <RetroNotice
        icon={isCodeViaApp ? 'smartphone' : 'message-square'}
        title={isCodeViaApp ? 'Sent to your Telegram app' : 'Sent by SMS'}
      >
        {isCodeViaApp
          ? 'Open the Telegram service chat on your other device. Codes from Telegram never arrive by phone call.'
          : 'Check the text messages on your phone. It may take a minute to arrive.'}
      </RetroNotice>
    </div>
  );
};

export default memo(withGlobal(
  (global): Complete<StateProps> => {
    return {
      auth: global.auth,
    };
  },
)(RetroAuthCode));
