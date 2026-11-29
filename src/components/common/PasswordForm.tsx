import type { ChangeEvent } from 'react';
import {
  memo, type TeactNode, useEffect, useRef, useState,
} from '../../lib/teact/teact';

import { MIN_PASSWORD_LENGTH } from '../../config';
import { requestMutation } from '../../lib/fasterdom/fasterdom';
import { IS_TAURI } from '../../util/browser/globalEnvironment';
import { IS_TOUCH_ENV } from '../../util/browser/windowEnvironment';
import buildClassName from '../../util/buildClassName';
import stopEvent from '../../util/stopEvent';

import useTimeout from '../../hooks/schedulers/useTimeout';
import useAppLayout from '../../hooks/useAppLayout';
import useLang from '../../hooks/useLang';

import Button from '../ui/Button';
import Spinner from '../ui/Spinner';
import Icon from './icons/Icon';

import styles from './PasswordForm.module.scss';

type OwnProps = {
  className?: string;
  submitLabel?: string;
  error?: string;
  hint?: string;
  placeholder?: string;
  description?: TeactNode;
  isLoading?: boolean;
  shouldDisablePasswordManager?: boolean;
  shouldShowSubmit?: boolean;
  shouldResetValue?: boolean;
  shouldOfferPasskey?: boolean;
  isPasswordVisible?: boolean;
  noRipple?: boolean;
  onClearError: NoneToVoidFunction;
  onChangePasswordVisibility: (state: boolean) => void;
  onInputChange?: (password: string) => void;
  onSubmit?: (password: string) => void;
};

const PasswordForm = ({
  isLoading = false,
  isPasswordVisible,
  error,
  hint,
  placeholder,
  submitLabel,
  description,
  className,
  shouldShowSubmit,
  shouldResetValue,
  shouldOfferPasskey,
  shouldDisablePasswordManager = false,
  noRipple = false,
  onClearError,
  onChangePasswordVisibility,
  onInputChange,
  onSubmit,
}: OwnProps) => {
  const inputRef = useRef<HTMLInputElement>();

  const lang = useLang();

  const { isMobile } = useAppLayout();
  const [password, setPassword] = useState('');
  const [canSubmit, setCanSubmit] = useState(false);
  const focusDelayTimeoutMs = isMobile ? 550 : 400;

  useEffect(() => {
    if (shouldResetValue) {
      setPassword('');
      setCanSubmit(false);
      onInputChange?.('');
    }
  }, [shouldResetValue, onInputChange]);

  useTimeout(() => {
    if (!IS_TOUCH_ENV) {
      inputRef.current!.focus();
    }
  }, focusDelayTimeoutMs);

  useEffect(() => {
    if (error) {
      requestMutation(() => {
        inputRef.current!.focus();
        inputRef.current!.select();
      });
    }
  }, [error]);

  function onPasswordChange(e: ChangeEvent<HTMLInputElement>) {
    if (error) {
      onClearError();
    }

    const { target } = e;
    setPassword(target.value);
    setCanSubmit(target.value.length >= MIN_PASSWORD_LENGTH);
    if (onInputChange) {
      onInputChange(target.value);
    }
  }

  function togglePasswordVisibility() {
    onChangePasswordVisibility(!isPasswordVisible);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isLoading) {
      return;
    }

    if (canSubmit) {
      onSubmit!(password);
    }
  }

  function renderFakeInput() {
    return (
      <input
        type="password"
        id="prevent_autofill"
        autoComplete="off"
        className="visually-hidden"
        tabIndex={-2}
      />
    );
  }

  return (
    <form className={className} action="" onSubmit={onSubmit ? handleSubmit : stopEvent} autoComplete="off">
      <div
        className={buildClassName('input-group password-input', password && 'touched', error && 'error')}
        dir={lang.isRtl ? 'rtl' : undefined}
      >
        {shouldDisablePasswordManager && renderFakeInput()}
        <input
          ref={inputRef}
          className="form-control"
          type={isPasswordVisible ? 'text' : 'password'}
          id="sign-in-password"
          value={password || ''}
          autoComplete={shouldOfferPasskey
            ? 'one-time-code webauthn'
            : shouldDisablePasswordManager ? 'one-time-code' : 'current-password'}
          spellCheck={IS_TAURI ? false : undefined}
          onChange={onPasswordChange}
          maxLength={256}
          dir="auto"
        />
        <label>{error || hint || placeholder || lang('PasswordFormPlaceholder')}</label>
        <div
          className="div-button toggle-password"
          onClick={togglePasswordVisibility}
          role="button"
          tabIndex={0}
          title={lang('AriaPasswordToggle')}
          aria-label={lang('AriaPasswordToggle')}
        >
          <Icon name={isPasswordVisible ? 'eye' : 'eye-crossed'} />
        </div>
      </div>
      {Boolean(description) && <p className="description">{description}</p>}
      {onSubmit && (canSubmit || shouldShowSubmit) && (
        <Button
          type="submit"
          ripple={!noRipple}
          disabled={!canSubmit}
          className={isLoading ? styles.submitLoading : undefined}
        >
          <span className={styles.submitLabel} aria-hidden={isLoading}>
            {submitLabel || lang('PasswordFormSubmit')}
          </span>
          <div className={styles.submitProgress} aria-hidden={!isLoading}>
            <span dir={lang.isRtl ? 'auto' : undefined}>{lang('PleaseWait')}</span>
            <Spinner color="white" />
          </div>
        </Button>
      )}
    </form>
  );
};

export default memo(PasswordForm);
