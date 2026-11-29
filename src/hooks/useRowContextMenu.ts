import type { ElementRef } from '../lib/teact/teact';
import { useRef } from '../lib/teact/teact';

import type { MenuItemContextAction } from '../components/ui/ListItem';
import type { RowContextMenuProps } from '../components/ui/RowContextMenu';

import useContextMenuHandlers from './useContextMenuHandlers';
import useLastCallback from './useLastCallback';

export type RowContextMenuController = {
  isActive: boolean;
  handleBeforeContextMenu: React.MouseEventHandler<HTMLElement>;
  handleContextMenu: React.MouseEventHandler<HTMLElement>;
  menuProps: RowContextMenuProps;
};

export default function useRowContextMenu(
  rowRef: ElementRef<HTMLElement>,
  actions: MenuItemContextAction[] | undefined,
  withPortal = true,
): RowContextMenuController {
  const menuRef = useRef<HTMLDivElement>();

  const {
    isContextMenuOpen, contextMenuAnchor,
    handleBeforeContextMenu, handleContextMenu,
    handleContextMenuClose, handleContextMenuHide,
  } = useContextMenuHandlers(rowRef, !actions);

  const getTriggerElement = useLastCallback(() => rowRef.current);
  const getRootElement = useLastCallback(() => rowRef.current!.closest<HTMLElement>('.custom-scroll'));
  const getMenuElement = useLastCallback(() => menuRef.current);
  const getLayout = useLastCallback(() => ({ withPortal }));

  return {
    isActive: contextMenuAnchor !== undefined,
    handleBeforeContextMenu,
    handleContextMenu,
    menuProps: {
      ref: menuRef,
      actions,
      isOpen: isContextMenuOpen,
      anchor: contextMenuAnchor,
      withPortal,
      getTriggerElement,
      getRootElement,
      getMenuElement,
      getLayout,
      onClose: handleContextMenuClose,
      onCloseAnimationEnd: handleContextMenuHide,
    },
  };
}
