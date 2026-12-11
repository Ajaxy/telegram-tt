import { memo, useState } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { GlobalState } from '../../../global/types';

import { RETRO_AUTH_FORM_ID } from './constants';

import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import RetroNotice from '../RetroNotice';

import styles from './RetroAuth.module.scss';

type StateProps = {
  auth: GlobalState['auth'];
};

const RetroAuthRegister = ({ auth }: StateProps) => {
  const { signUp, clearAuthErrorKey } = getActions();
  const { isLoading, errorKey } = auth;

  const lang = useLang();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');

  const handleFirstName = useLastCallback((e: React.FormEvent<HTMLInputElement>) => {
    if (errorKey) clearAuthErrorKey();
    setFirstName(e.currentTarget.value);
  });

  const handleLastName = useLastCallback((e: React.FormEvent<HTMLInputElement>) => {
    setLastName(e.currentTarget.value);
  });

  const handleSubmit = useLastCallback((e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isLoading || !firstName.trim()) return;

    signUp({ firstName: firstName.trim(), lastName: lastName.trim() });
  });

  return (
    <div className={styles.step}>
      <span className={styles.eyebrow}>Step 4 · Your name</span>
      <h3 className={styles.title}>Create your account</h3>
      <p className={styles.description}>Enter your name and it will be shown to the people you chat with.</p>
      <form id={RETRO_AUTH_FORM_ID} className={styles.form} onSubmit={handleSubmit}>
        <label className={styles.field}>
          <span className={styles.label}>First name</span>
          <span className={styles.input}>
            <input className={styles.inputNative} value={firstName} autoComplete="given-name" onInput={handleFirstName} />
          </span>
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Last name (optional)</span>
          <span className={styles.input}>
            <input className={styles.inputNative} value={lastName} autoComplete="family-name" onInput={handleLastName} />
          </span>
        </label>
      </form>
      <div className={styles.spacer} />
      {errorKey && (
        <RetroNotice variant="error" icon="circle-x" title="Couldn't create the account">
          {lang.withRegular(errorKey)}
        </RetroNotice>
      )}
    </div>
  );
};

export default memo(withGlobal(
  (global): Complete<StateProps> => {
    return {
      auth: global.auth,
    };
  },
)(RetroAuthRegister));
