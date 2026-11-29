import { memo, useCallback, useState } from '../../../lib/teact/teact';

import type { RegularLangKey } from '../../../types/language';

import buildClassName from '../../../util/buildClassName';

import useHistoryBack from '../../../hooks/useHistoryBack';
import useLang from '../../../hooks/useLang';

import PasswordForm from '../../common/PasswordForm';
import PasswordMonkey from '../../common/PasswordMonkey';
import Island from '../../gili/layout/Island';

type PasscodeStrength = 'low' | 'medium' | 'high';

// Character pool sizes used to estimate entropy; `OTHER` covers ASCII symbols and stands in for non-Latin characters
const DIGITS_POOL_SIZE = 10;
const LETTERS_POOL_SIZE = 26;
const OTHER_POOL_SIZE = 33;
// PBKDF2-SHA256 with 600k iterations allows ~15k guesses/s on one GPU: 30 bits fall within a day, 50 bits take millennia
const REPEAT_LENGTH_FACTOR = 2;
const MEDIUM_STRENGTH_BITS = 30;
const HIGH_STRENGTH_BITS = 50;

const STRENGTH_LANG_KEYS = {
  low: 'PasscodeStrengthLow',
  medium: 'PasscodeStrengthMedium',
  high: 'PasscodeStrengthHigh',
} as const satisfies Record<PasscodeStrength, RegularLangKey>;

type OwnProps = {
  error?: string;
  isLoading?: boolean;
  shouldDisablePasswordManager?: boolean;
  expectedPassword?: string;
  placeholder?: string;
  hint?: string;
  submitLabel?: string;
  isActive?: boolean;
  shouldShowStrength?: boolean;
  onSubmit: (password: string) => void;
  onClearError?: NoneToVoidFunction;
  onReset: () => void;
};

const SettingsPasswordForm = ({
  isActive,
  error,
  isLoading,
  shouldDisablePasswordManager,
  expectedPassword,
  placeholder,
  hint,
  submitLabel,
  shouldShowStrength,
  onSubmit,
  onClearError,
  onReset,
}: OwnProps) => {
  const [validationError, setValidationError] = useState<string>('');
  const [shouldShowPassword, setShouldShowPassword] = useState(false);
  const [strength, setStrength] = useState<PasscodeStrength>();

  const lang = useLang();

  const handleSubmit = useCallback((newPassword) => {
    if (expectedPassword && newPassword !== expectedPassword) {
      setValidationError(lang('SettingsPasswordEqual'));
    } else {
      onSubmit(newPassword);
    }
  }, [onSubmit, expectedPassword, lang]);

  const handleClearError = useCallback(() => {
    if (onClearError) {
      onClearError();
    }
    setValidationError('');
  }, [onClearError]);

  const handleInputChange = useCallback((value: string) => {
    setStrength(getPasscodeStrength(value));
  }, []);

  useHistoryBack({
    isActive,
    onBack: onReset,
  });

  return (
    <div className="settings-content password-form custom-scroll">
      <div className="settings-content-header no-border">
        <PasswordMonkey isBig isPasswordVisible={shouldShowPassword} />
      </div>

      <Island>
        <div className="settings-input">
          <PasswordForm
            shouldShowSubmit
            error={validationError || error}
            hint={hint}
            description={strength && (
              <span className={buildClassName('passcode-strength', strength)}>
                {lang(STRENGTH_LANG_KEYS[strength])}
              </span>
            )}
            placeholder={placeholder || lang('CurrentPasswordPlaceholder')}
            shouldDisablePasswordManager={shouldDisablePasswordManager}
            submitLabel={submitLabel}
            onClearError={handleClearError}
            isLoading={isLoading}
            isPasswordVisible={shouldShowPassword}
            shouldResetValue={isActive}
            onChangePasswordVisibility={setShouldShowPassword}
            onInputChange={shouldShowStrength ? handleInputChange : undefined}
            onSubmit={handleSubmit}
          />
        </div>
      </Island>
    </div>
  );
};

function getPasscodeStrength(passcode: string): PasscodeStrength | undefined {
  if (!passcode) return undefined;

  const poolSize = (/\d/.test(passcode) ? DIGITS_POOL_SIZE : 0)
    + (/[a-z]/.test(passcode) ? LETTERS_POOL_SIZE : 0)
    + (/[A-Z]/.test(passcode) ? LETTERS_POOL_SIZE : 0)
    + (/[^\da-zA-Z]/.test(passcode) ? OTHER_POOL_SIZE : 0);
  // Repeats add little to guessing cost, so `1111…` or `abab…` counts as at most twice its distinct characters
  const characters = Array.from(passcode);
  const length = Math.min(characters.length, new Set(characters).size * REPEAT_LENGTH_FACTOR);
  const bits = length * Math.log2(poolSize);

  if (bits >= HIGH_STRENGTH_BITS) return 'high';
  if (bits >= MEDIUM_STRENGTH_BITS) return 'medium';
  return 'low';
}

export default memo(SettingsPasswordForm);
