import { memo, useCallback } from '../../lib/teact/teact';

import { formatCardExpiry } from '../middle/helpers/inputFormatters';

import useLang from '../../hooks/useLang';

import InputText from '../ui/InputText';

const MAX_FIELD_LENGTH = 5;

export type OwnProps = {
  value: string;
  error?: string;
  onChange: (value: string) => void;
};

const ExpiryInput = ({ value, error, onChange }: OwnProps) => {
  const lang = useLang();

  const handleChange = useCallback((e) => {
    const newValue = e.target.value;
    // Allow deleting separator
    if (value.endsWith('/') && value.length > newValue.length) {
      onChange(newValue);
    } else {
      onChange(formatCardExpiry(e.target.value));
    }
  }, [onChange, value]);

  return (
    <InputText
      label={lang('PaymentCardExpireDate')}
      onChange={handleChange}
      value={value}
      error={error}
      inputMode="numeric"
      tabIndex={0}
      maxLength={MAX_FIELD_LENGTH}
      teactExperimentControlled
      testId="payment-card-expiry"
    />
  );
};

export default memo(ExpiryInput);
