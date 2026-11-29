import type { ElementRef } from '../../lib/teact/teact';

import type { Layout } from '../../hooks/useMenuPosition';
import type { IAnchorPosition } from '../../types';
import type { MenuItemContextAction } from './ListItem';

import renderText from '../common/helpers/renderText';

import Menu from './Menu';
import MenuItem from './MenuItem';
import MenuSeparator from './MenuSeparator';

export type RowContextMenuProps = {
  ref: ElementRef<HTMLDivElement>;
  actions?: MenuItemContextAction[];
  isOpen: boolean;
  anchor: IAnchorPosition | undefined;
  withPortal?: boolean;
  bubbleClassName?: string;
  getTriggerElement: () => HTMLElement | undefined | null;
  getRootElement: () => HTMLElement | undefined | null;
  getMenuElement: () => HTMLElement | undefined | null;
  getLayout: () => Layout;
  onClose: NoneToVoidFunction;
  onCloseAnimationEnd: NoneToVoidFunction;
};

const RowContextMenu = ({
  ref,
  actions,
  isOpen,
  anchor,
  withPortal,
  bubbleClassName,
  getTriggerElement,
  getRootElement,
  getMenuElement,
  getLayout,
  onClose,
  onCloseAnimationEnd,
}: RowContextMenuProps) => {
  if (!actions || anchor === undefined) return undefined;

  return (
    <Menu
      ref={ref}
      isOpen={isOpen}
      anchor={anchor}
      getTriggerElement={getTriggerElement}
      getRootElement={getRootElement}
      getMenuElement={getMenuElement}
      getLayout={getLayout}
      className="ListItem-context-menu with-menu-transitions"
      autoClose
      onClose={onClose}
      onCloseAnimationEnd={onCloseAnimationEnd}
      withPortal={withPortal}
      bubbleClassName={bubbleClassName}
    >
      {actions.map((action) => (
        ('isSeparator' in action) ? (
          <MenuSeparator key={action.key || 'separator'} />
        ) : (
          <MenuItem
            key={action.title}
            icon={action.icon}
            destructive={action.destructive}
            disabled={!action.handler}
            onClick={action.handler}
          >
            <span className="list-item-ellipsis">
              {renderText(action.title)}
            </span>
          </MenuItem>
        )
      ))}
    </Menu>
  );
};

export default RowContextMenu;
