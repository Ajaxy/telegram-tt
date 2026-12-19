import type { ElementRef, TeactNode } from '../../../lib/teact/teact';

import type { RowContextMenuController } from '../../../hooks/useRowContextMenu';
import type { IconName } from '../../../types/icons';

import buildClassName from '../../../util/buildClassName';

import { useFastClick } from '../../../hooks/useFastClick';
import useLang from '../../../hooks/useLang';
import useListItemInteraction from '../../../hooks/useListItemInteraction';

import Icon from '../../common/icons/Icon';
import Button from '../../ui/Button';
import RippleEffect from '../../ui/RippleEffect';
import RowContextMenu from '../../ui/RowContextMenu';
import IconBackdrop, { type IconBackdropColor } from '../primitives/IconBackdrop';

import styles from './Row.module.scss';

export enum RowDividerInset {
  Edge = 'insetEdge',
  IconCompact = 'insetIconCompact',
  IconRegular = 'insetIconRegular',
  Preview = 'insetPreview',
  WideCompact = 'insetWideCompact',
  WideRegular = 'insetWideRegular',
}

export type RowProps = {
  ref?: ElementRef<HTMLDivElement>;
  testId?: string;
  before?: TeactNode;
  title: TeactNode;
  subtitle?: TeactNode;
  after?: TeactNode;
  dividerInset: RowDividerInset;
  tone?: 'primary' | 'destructive';
  disabled?: boolean;
  isInactive?: boolean;
  isStatic?: boolean;
  isActive?: boolean;
  ripple?: boolean;
  contextMenu?: RowContextMenuController;
  className?: string;
  titleClassName?: string;
  titleDir?: 'auto' | 'ltr' | 'rtl';
  subtitleClassName?: string;
  subtitleDir?: 'auto' | 'ltr' | 'rtl';
  afterClassName?: string;
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
};

const Row = ({
  ref,
  testId,
  before,
  title,
  subtitle,
  after,
  dividerInset,
  tone,
  disabled,
  isInactive,
  isStatic,
  isActive,
  ripple,
  contextMenu,
  className,
  titleClassName,
  titleDir,
  subtitleClassName,
  subtitleDir,
  afterClassName,
  onClick,
}: RowProps) => {
  const lang = useLang();

  const {
    isTouched, role, tabIndex, ariaDisabled,
    handleClick, handleMouseDown, handleKeyDown, handleKeyUp, handleContextMenu,
  } = useListItemInteraction<HTMLDivElement>({
    isDisabled: disabled,
    isInactive,
    isStatic,
    hasRipple: ripple,
    hasContextMenu: Boolean(contextMenu),
    hasKeyboardActivation: true,
    onClick,
    onBeforeContextMenu: contextMenu?.handleBeforeContextMenu,
    onOpenContextMenu: contextMenu?.handleContextMenu,
  });

  const hasSubtitle = subtitle !== undefined && subtitle !== false;
  const hasAfter = after !== undefined && after !== false;

  const fullClassName = buildClassName(
    styles.root,
    styles[dividerInset],
    hasSubtitle && styles.hasSubtitle,
    ripple && styles.withRipple,
    disabled && styles.disabled,
    isInactive && styles.inactive,
    isStatic && styles.static,
    (isActive || contextMenu?.isActive) && styles.active,
    isTouched && styles.touched,
    tone && styles[tone],
    className,
  );

  return (
    <div
      ref={ref}
      data-list-row
      data-testid={testId}
      className={fullClassName}
      role={role}
      tabIndex={tabIndex}
      aria-disabled={ariaDisabled}
      dir={lang.isRtl ? 'rtl' : undefined}
      onClick={handleClick}
      onMouseDown={handleMouseDown}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      onContextMenu={handleContextMenu}
    >
      {ripple && !disabled && !isInactive && <RippleEffect />}
      {Boolean(before) && <span className={styles.before}>{before}</span>}
      <span className={buildClassName(styles.title, titleClassName)} dir={titleDir}>{title}</span>
      {hasSubtitle && (
        <span className={buildClassName(styles.subtitle, subtitleClassName)} dir={subtitleDir}>{subtitle}</span>
      )}
      {hasAfter && <span className={buildClassName(styles.after, afterClassName)}>{after}</span>}
      {contextMenu?.isActive && <RowContextMenu {...contextMenu.menuProps} />}
    </div>
  );
};

type RowIconProps = {
  className?: string;
} & (
  | { name: IconName; color?: IconBackdropColor; children?: never }
  | { children: TeactNode; name?: never; color?: never }
);

export const RowIcon = ({
  name, color, className, children,
}: RowIconProps) => {
  const fullClassName = buildClassName(styles.rowIcon, className);

  if (name === undefined) {
    return <span className={buildClassName(fullClassName, styles.customIcon)}>{children}</span>;
  }

  if (color) {
    return <IconBackdrop className={fullClassName} color={color} icon={name} />;
  }

  return <Icon name={name} className={fullClassName} />;
};

type RowMenuButtonProps = {
  contextMenu: RowContextMenuController;
  className?: string;
};

export const RowMenuButton = ({ contextMenu, className }: RowMenuButtonProps) => {
  const lang = useLang();

  const { handleClick, handleMouseDown } = useFastClick((e: React.MouseEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;

    e.stopPropagation();
    contextMenu.handleContextMenu(e);
  });

  return (
    <Button
      className={className}
      round
      color="translucent"
      size="smaller"
      iconName="more"
      ariaLabel={lang('AccDescrMoreOptions')}
      isNestedControl
      onClick={handleClick}
      onMouseDown={handleMouseDown}
    />
  );
};

export default Row;
