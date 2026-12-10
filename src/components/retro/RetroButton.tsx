import type { ElementRef, TeactNode } from '../../lib/teact/teact';

import type { RetroIconName } from './retroIcons';

import buildClassName from '../../util/buildClassName';

import RetroIcon from './RetroIcon';

import styles from './RetroButton.module.scss';

type OwnProps = {
  ref?: ElementRef<HTMLButtonElement>;
  variant?: 'default' | 'primary' | 'danger' | 'ghost' | 'window';
  size?: 'default' | 'small' | 'tool' | 'icon' | 'iconSmall';
  icon?: RetroIconName;
  iconSize?: number;
  type?: 'button' | 'submit';
  form?: string;
  title?: string;
  className?: string;
  isActive?: boolean;
  disabled?: boolean;
  children?: TeactNode;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
};

const ICON_SIZES = {
  default: 15,
  small: 14,
  tool: 16,
  icon: 16,
  iconSmall: 14,
};

const RetroButton = ({
  ref,
  variant = 'default',
  size = 'default',
  icon,
  iconSize,
  type = 'button',
  form,
  title,
  className,
  isActive,
  disabled,
  children,
  onClick,
}: OwnProps) => {
  return (
    <button
      ref={ref}
      type={type}
      form={form}
      title={title}
      aria-label={!children ? title : undefined}
      disabled={disabled}
      className={buildClassName(
        styles.root,
        styles[variant],
        // The default size has no class of its own; `styles.default` is the default variant, whose hover fill would
        // cover the primary and danger keys
        size !== 'default' && styles[size],
        isActive && styles.active,
        className,
      )}
      onClick={onClick}
    >
      {icon && <RetroIcon name={icon} size={iconSize ?? (variant === 'window' ? 12 : ICON_SIZES[size])} />}
      {children}
    </button>
  );
};

export default RetroButton;
