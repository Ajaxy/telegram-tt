import {
  memo, useEffect, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { GlobalState } from '../../../global/types';

import { IS_TOUCH_ENV } from '../../../util/browser/windowEnvironment';
import buildClassName from '../../../util/buildClassName';
import { RETRO_AUTH_FORM_ID } from './constants';

import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import RetroIcon from '../RetroIcon';
import RetroLcd from '../RetroLcd';

import styles from './RetroAuth.module.scss';

type StateProps = {
  auth: GlobalState['auth'];
};

const RetroAuthPassword = ({ auth }: StateProps) => {
  const { setAuthPassword, clearAuthErrorKey } = getActions();
  const { isLoading, errorKey, hint } = auth;

  const lang = useLang();
  const inputRef = useRef<HTMLInputElement>();
  const [password, setPassword] = useState('');
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (!IS_TOUCH_ENV) inputRef.current?.focus();
  }, []);

  const handleInput = useLastCallback((e: React.FormEvent<HTMLInputElement>) => {
    if (errorKey) clearAuthErrorKey();
    setPassword(e.currentTarget.value);
  });

  const handleToggleVisible = useLastCallback(() => {
    setIsVisible(!isVisible);
  });

  const handleSubmit = useLastCallback((e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isLoading || !password) return;

    setAuthPassword({ password });
  });

  const error = errorKey && lang.withRegular(errorKey);

  return (
    <div className={styles.step}>
      <div className={styles.headerWithIcon}>
        <span className={styles.shieldBox}>
          <RetroIcon name="shield-check" size={22} />
        </span>
        <div className={styles.headerText}>
          <span className={styles.eyebrow}>Step 4 · Two-step verification</span>
          <h3 className={styles.title}>Enter your cloud password</h3>
        </div>
      </div>
      <p className={styles.description}>
        Your account is protected with two-step verification. Enter the password you set in Telegram
        to finish logging in on this computer.
      </p>
      <form id={RETRO_AUTH_FORM_ID} className={styles.form} onSubmit={handleSubmit}>
        <label className={styles.field}>
          <span className={styles.label}>Password</span>
          <span className={buildClassName(styles.input, styles.passwordInput, error && styles.invalid)}>
            <input
              ref={inputRef}
              className={styles.inputNative}
              type={isVisible ? 'text' : 'password'}
              value={password}
              autoComplete="current-password"
              aria-invalid={Boolean(error)}
              onInput={handleInput}
            />
            <button
              type="button"
              className={styles.inputAction}
              title={isVisible ? 'Hide password' : 'Show password'}
              onClick={handleToggleVisible}
            >
              <RetroIcon name={isVisible ? 'eye-off' : 'eye'} size={15} />
            </button>
          </span>
          {error && (
            <span className={buildClassName(styles.hint, styles.hintError)}>
              <RetroIcon name="circle-alert" size={12} />
              {error}
            </span>
          )}
        </label>
        {hint && (
          <div className={styles.resendRow}>
            <RetroLcd icon="key-round" label="HINT" value={hint} />
          </div>
        )}
      </form>
    </div>
  );
};

export default memo(withGlobal(
  (global): Complete<StateProps> => {
    return {
      auth: global.auth,
    };
  },
)(RetroAuthPassword));
