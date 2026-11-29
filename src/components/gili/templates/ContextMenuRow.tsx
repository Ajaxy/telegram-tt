import { useRef } from '../../../lib/teact/teact';

import type { MenuItemContextAction } from '../../ui/ListItem';
import type { RowProps } from '../layout/Row';

import useRowContextMenu from '../../../hooks/useRowContextMenu';

import Row, { RowMenuButton } from '../layout/Row';

type ContextMenuRowProps = Omit<RowProps, 'ref' | 'contextMenu'> & {
  contextActions: MenuItemContextAction[];
  withMenuButton?: boolean;
  menuButtonClassName?: string;
};

const ContextMenuRow = ({
  contextActions,
  withMenuButton,
  menuButtonClassName,
  after,
  ...rowProps
}: ContextMenuRowProps) => {
  const rowRef = useRef<HTMLDivElement>();
  const contextMenu = useRowContextMenu(rowRef, contextActions);

  return (
    <Row
      {...rowProps}
      ref={rowRef}
      contextMenu={contextMenu}
      after={withMenuButton ? (
        <>
          {after}
          <RowMenuButton contextMenu={contextMenu} className={menuButtonClassName} />
        </>
      ) : after}
    />
  );
};

export default ContextMenuRow;
