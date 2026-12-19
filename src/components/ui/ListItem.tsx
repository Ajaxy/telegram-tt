import type { ElementRef, TeactNode } from '../../lib/teact/teact';
import { useRef } from '../../lib/teact/teact';

import type { IconName } from '../../types/icons';

import buildClassName from '../../util/buildClassName';

import { useFastClick } from '../../hooks/useFastClick';
import { useFileHoverOpenHandler } from '../../hooks/useFileHoverOpen';
import useLang from '../../hooks/useLang';
import useListItemInteraction from '../../hooks/useListItemInteraction';
import useRowContextMenu from '../../hooks/useRowContextMenu';

import Icon from '../common/icons/Icon';
import IconBackdrop, { type IconBackdropColor } from '../gili/primitives/IconBackdrop';
import Button from './Button';
import RippleEffect from './RippleEffect';
import RowContextMenu from './RowContextMenu';

import './ListItem.scss';

type MenuItemContextActionItem = {
  title: string;
  icon: IconName;
  destructive?: boolean;
  handler?: () => void;
};

type MenuItemContextActionSeparator = {
  isSeparator: true;
  key?: string;
};

export type MenuItemContextAction =
  MenuItemContextActionItem
  | MenuItemContextActionSeparator;

interface OwnProps {
  ref?: ElementRef<HTMLDivElement>;
  buttonRef?: ElementRef<HTMLDivElement | HTMLAnchorElement>;
  testId?: string;
  icon?: IconName;
  iconClassName?: string;
  iconBg?: IconBackdropColor;
  leftElement?: TeactNode;
  secondaryIcon?: IconName;
  secondaryIconClassName?: string;
  rightElement?: TeactNode;
  buttonClassName?: string;
  className?: string;
  style?: string;
  children: React.ReactNode;
  disabled?: boolean;
  ripple?: boolean;
  narrow?: boolean;
  inactive?: boolean;
  focus?: boolean;
  multiline?: boolean;
  isStatic?: boolean;
  allowSelection?: boolean;
  withColorTransition?: boolean;
  contextActions?: MenuItemContextAction[];
  withPortalForMenu?: boolean;
  menuBubbleClassName?: string;
  href?: string;
  nonInteractive?: boolean;
  onClick?: (e: React.MouseEvent<HTMLElement>, arg?: any) => void;
  clickArg?: any;
  onMouseDown?: (e: React.MouseEvent<HTMLDivElement>) => void;
  onContextMenu?: (e: React.MouseEvent<HTMLElement>) => void;
  onSecondaryIconClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onFileHoverOpen?: NoneToVoidFunction;
}

const ListItem = ({
  ref,
  buttonRef,
  testId,
  icon,
  iconClassName,
  iconBg,
  leftElement,
  buttonClassName,
  menuBubbleClassName,
  secondaryIcon,
  secondaryIconClassName,
  rightElement,
  className,
  style,
  children,
  disabled,
  ripple,
  narrow,
  inactive,
  focus,
  multiline,
  isStatic,
  allowSelection,
  withColorTransition,
  contextActions,
  withPortalForMenu,
  href,
  nonInteractive,
  onClick,
  clickArg,
  onMouseDown,
  onContextMenu,
  onSecondaryIconClick,
  onFileHoverOpen,
}: OwnProps) => {
  let containerRef = useRef<HTMLDivElement>();
  if (ref) {
    containerRef = ref;
  }
  const handleFileHoverOpen = useFileHoverOpenHandler(onFileHoverOpen);
  const contextMenu = useRowContextMenu(containerRef, contextActions, Boolean(withPortalForMenu));

  const {
    isTouched, role, tabIndex, ariaDisabled,
    handleClick, handleMouseDown, handleContextMenu: handleButtonContextMenu,
  } = useListItemInteraction<HTMLElement, any>({
    isDisabled: disabled,
    isInactive: inactive,
    isStatic,
    hasRipple: ripple,
    href,
    clickArg,
    hasContextMenu: Boolean(contextActions),
    onClick,
    onBeforeContextMenu: contextMenu.handleBeforeContextMenu,
    onOpenContextMenu: contextMenu.handleContextMenu,
    onContextMenu,
  });

  const {
    handleClick: handleSecondaryIconClick,
    handleMouseDown: handleSecondaryIconMouseDown,
  } = useFastClick((e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled || e.button !== 0 || (!onSecondaryIconClick && !contextActions)) return;

    e.stopPropagation();

    if (onSecondaryIconClick) {
      onSecondaryIconClick(e);
    } else {
      contextMenu.handleContextMenu(e);
    }
  });

  const lang = useLang();

  const fullClassName = buildClassName(
    'ListItem',
    className,
    allowSelection && 'allow-selection',
    ripple && 'has-ripple',
    narrow && 'narrow',
    disabled && 'disabled',
    inactive && 'inactive',
    contextMenu.isActive && 'has-menu-open',
    focus && 'focus',
    multiline && 'multiline',
    isStatic && 'is-static',
    withColorTransition && 'with-color-transition',
  );

  const ButtonElementTag = href ? 'a' : 'div';

  return (
    <div
      ref={containerRef}
      className={fullClassName}
      data-testid={testId}
      dir={lang.isRtl ? 'rtl' : undefined}
      style={style}
      onMouseDown={onMouseDown}
      data-file-hover-open={onFileHoverOpen ? true : undefined}
      onFileHoverOpen={onFileHoverOpen ? handleFileHoverOpen : undefined}
    >
      <ButtonElementTag
        className={buildClassName('ListItem-button', isTouched && 'active', buttonClassName)}
        role={role}
        href={href}
        // @ts-expect-error TS requires specific types for refs
        ref={buttonRef}
        rel={href ? 'noopener noreferrer' : undefined}
        tabIndex={tabIndex}
        onClick={handleClick}
        onMouseDown={handleMouseDown}
        onContextMenu={handleButtonContextMenu}
        aria-disabled={ariaDisabled}
      >
        {!disabled && !inactive && ripple && (
          <RippleEffect />
        )}
        {leftElement}
        {icon && (
          <span className="ListItem-main-icon-slot">
            {iconBg ? (
              <IconBackdrop
                className={buildClassName('ListItem-main-icon', iconClassName)}
                color={iconBg}
                icon={icon}
              />
            ) : (
              <Icon name={icon} className={buildClassName('ListItem-main-icon', iconClassName)} />
            )}
          </span>
        )}
        {multiline && (<div className="multiline-item">{children}</div>)}
        {!multiline && children}
        {secondaryIcon && (
          <Button
            nonInteractive={nonInteractive}
            isNestedControl={Boolean(onSecondaryIconClick || contextActions)}
            className={buildClassName('secondary-icon', secondaryIconClassName)}
            round
            color="translucent"
            size="smaller"
            onClick={handleSecondaryIconClick}
            onMouseDown={handleSecondaryIconMouseDown}
            iconName={secondaryIcon}
          />
        )}
        {rightElement}
      </ButtonElementTag>
      {contextActions && contextMenu.isActive && (
        <RowContextMenu {...contextMenu.menuProps} bubbleClassName={menuBubbleClassName} />
      )}
    </div>
  );
};

export default ListItem;
