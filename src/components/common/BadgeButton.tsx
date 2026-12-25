import { type TeactNode } from '../../lib/teact/teact';

import buildClassName from '../../util/buildClassName';

import styles from './BadgeButton.module.scss';

type OwnProps = {
  children: TeactNode;
  className?: string;
  isPlain?: boolean;
  inline?: boolean;
  isNestedControl?: boolean;
  ariaLabel?: string;
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
  onMouseDown?: (e: React.MouseEvent<HTMLDivElement>) => void;
};

const BadgeButton = ({
  children,
  className,
  isPlain,
  inline,
  isNestedControl,
  ariaLabel,
  onClick,
  onMouseDown,
}: OwnProps) => {
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;

    e.preventDefault();
    e.currentTarget.click();
  };

  return (
    <div
      className={buildClassName(
        styles.root,
        isPlain && styles.plain,
        onClick && styles.clickable,
        inline && styles.inline,
        className,
      )}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={ariaLabel}
      data-nested-control={isNestedControl || undefined}
      onClick={onClick}
      onKeyDown={onClick ? handleKeyDown : undefined}
      onMouseDown={onMouseDown}
    >
      {children}
    </div>
  );
};

export default BadgeButton;
