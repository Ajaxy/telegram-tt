import type { ElementRef } from '../../../lib/teact/teact';
import { memo } from '../../../lib/teact/teact';

import buildClassName from '../../../util/buildClassName';

import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useUniqueId from '../../../hooks/useUniqueId';

import AnimatedCounter from '../../common/AnimatedCounter';

import styles from './TextInput.module.scss';

type InputProps = React.DetailedHTMLProps<
  React.InputHTMLAttributes<HTMLInputElement>,
  HTMLInputElement
>;

type OwnProps = {
  ref?: ElementRef<HTMLInputElement>;
  value?: string;
  label?: string;
  error?: string;
  disabled?: boolean;
  maxLengthIndicator?: string;
  className?: string;
  inputClassName?: string;
  onChange?: (value: string) => void;
};

type Props = OwnProps & Omit<InputProps, keyof OwnProps>;

const TextInput = ({
  ref,
  id,
  value,
  label,
  error,
  disabled,
  maxLengthIndicator,
  className,
  inputClassName,
  onChange,
  ...inputProps
}: Props) => {
  const lang = useLang();
  const uniqueId = useUniqueId();
  const inputId = id || uniqueId;
  const labelText = error || label;

  const handleChange = useLastCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    onChange?.(e.currentTarget.value);
  });

  return (
    <div
      className={buildClassName(
        styles.root,
        (value || error) && styles.floated,
        error && styles.error,
        disabled && styles.disabled,
        className,
      )}
      dir={lang.isRtl ? 'rtl' : undefined}
      data-text-field
      data-with-label={labelText ? true : undefined}
      data-with-counter={maxLengthIndicator ? true : undefined}
    >
      <input
        {...inputProps}
        ref={ref}
        id={inputId}
        className={buildClassName(styles.field, inputClassName)}
        value={value}
        disabled={disabled}
        dir="auto"
        aria-invalid={Boolean(error) || undefined}
        // Brings the field back to `value` after a change the caller rejects or rewrites
        teactExperimentControlled
        onChange={handleChange}
      />
      {labelText && <label htmlFor={inputId} className={styles.label}>{labelText}</label>}
      {maxLengthIndicator && (
        <div className={styles.counter}>
          <AnimatedCounter text={maxLengthIndicator} />
        </div>
      )}
    </div>
  );
};

export default memo(TextInput);
