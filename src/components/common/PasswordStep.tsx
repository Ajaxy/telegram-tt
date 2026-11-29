import { memo, useState } from '../../lib/teact/teact';
import { withGlobal } from '../../global';

import buildClassName from '../../util/buildClassName';

import useLang from '../../hooks/useLang';

import Button from '../ui/Button';
import PasswordForm from './PasswordForm';

import styles from './PasswordStep.module.scss';

type OwnProps = {
  submitLabel: string;
  error?: string;
  passwordError?: string;
  noPasswordText?: string;
  isLoading?: boolean;
  shouldResetValue?: boolean;
  onClearError: NoneToVoidFunction;
  onSetUpPassword: NoneToVoidFunction;
  onSubmit: (password: string) => void;
};

type StateProps = {
  hasPassword?: boolean;
  hint?: string;
};

const PasswordStep = ({
  submitLabel,
  error,
  passwordError,
  noPasswordText,
  isLoading,
  shouldResetValue,
  hasPassword,
  hint,
  onClearError,
  onSetUpPassword,
  onSubmit,
}: OwnProps & StateProps) => {
  const lang = useLang();

  const [isPasswordVisible, setIsPasswordVisible] = useState(false);

  if (!hasPassword) {
    return (
      <div className={styles.root}>
        <span className={styles.noPassword}>{noPasswordText || lang('ErrorPasswordMissing')}</span>
        <Button className={styles.bottomButton} onClick={onSetUpPassword}>{lang('SetUp2FA')}</Button>
      </div>
    );
  }

  return (
    <div className={buildClassName(styles.root, error && styles.withError)}>
      <PasswordForm
        className={styles.form}
        shouldShowSubmit
        placeholder={lang('CheckPasswordPlaceholder')}
        error={passwordError}
        description={lang('CheckPasswordDescription')}
        isLoading={isLoading}
        hint={hint}
        isPasswordVisible={isPasswordVisible}
        shouldResetValue={shouldResetValue}
        submitLabel={submitLabel}
        onClearError={onClearError}
        onChangePasswordVisibility={setIsPasswordVisible}
        onSubmit={onSubmit}
      />
      {error && <p className={styles.error}>{error}</p>}
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    return {
      hasPassword: global.settings.byKey.hasPassword,
      hint: global.twoFaSettings.hint,
    };
  },
)(PasswordStep));
