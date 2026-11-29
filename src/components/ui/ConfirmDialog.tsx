import type { ElementRef, TeactNode } from '../../lib/teact/teact';
import { memo, useCallback, useRef } from '../../lib/teact/teact';

import type { TextPart } from '../../types';

import buildClassName from '../../util/buildClassName';

import useKeyboardListNavigation from '../../hooks/useKeyboardListNavigation';
import useLang from '../../hooks/useLang';

import Button from './Button';
import Modal from './Modal';

type OwnProps = {
  isOpen: boolean;
  title?: string;
  noDefaultTitle?: boolean;
  header?: TeactNode;
  textParts?: TextPart;
  text?: string;
  confirmLabel?: TeactNode;
  cancelLabel?: TeactNode;
  confirmIsDestructive?: boolean;
  isConfirmDisabled?: boolean;
  isConfirmLoading?: boolean;
  isOnlyConfirm?: boolean;
  areButtonsInColumn?: boolean;
  className?: string;
  dialogRef?: ElementRef<HTMLDivElement>;
  children?: React.ReactNode;
  confirmHandler: NoneToVoidFunction;
  // The second button does this instead of closing the dialog
  cancelHandler?: NoneToVoidFunction;
  onClose: NoneToVoidFunction;
  onCloseAnimationEnd?: NoneToVoidFunction;
};

const ConfirmDialog = ({
  isOpen,
  title,
  noDefaultTitle,
  header,
  text,
  textParts,
  confirmLabel,
  cancelLabel,
  confirmIsDestructive,
  isConfirmDisabled,
  isConfirmLoading,
  isOnlyConfirm,
  areButtonsInColumn,
  className,
  dialogRef,
  children,
  confirmHandler,
  cancelHandler,
  onClose,
  onCloseAnimationEnd,
}: OwnProps) => {
  const lang = useLang();

  const containerRef = useRef<HTMLDivElement>();

  const isConfirmBlocked = isConfirmDisabled || isConfirmLoading;

  // Enter confirms past the button, so it has to honour the block as well
  const handleSelectWithEnter = useCallback((index: number) => {
    if (index === -1 && !isConfirmBlocked) confirmHandler();
  }, [confirmHandler, isConfirmBlocked]);

  const handleKeyDown = useKeyboardListNavigation(containerRef, isOpen, handleSelectWithEnter, '.Button');

  return (
    <Modal
      className={buildClassName('confirm', className)}
      dialogRef={dialogRef}
      title={(title || (!noDefaultTitle ? lang('Telegram') : undefined))}
      header={header}
      isOpen={isOpen}
      onClose={onClose}
      isNativeDialog
      onCloseAnimationEnd={onCloseAnimationEnd}
      noTitleAutoFocus
    >
      {text && text.split('\\n').map((textPart) => (
        <p>{textPart}</p>
      ))}
      {textParts || children}
      <div
        className={areButtonsInColumn ? 'dialog-buttons-column' : 'dialog-buttons mt-2'}
        ref={containerRef}
        onKeyDown={handleKeyDown}
      >
        <Button
          className="confirm-dialog-button"
          isText
          inline
          onClick={confirmHandler}
          color={confirmIsDestructive ? 'danger' : 'primary'}
          isLoading={isConfirmLoading}
          disabled={isConfirmBlocked}
          autoFocus={!confirmIsDestructive}
        >
          {confirmLabel || lang('GeneralConfirm')}
        </Button>
        {!isOnlyConfirm && (
          <Button
            className="confirm-dialog-button"
            isText
            onClick={cancelHandler ?? onClose}
            autoFocus={confirmIsDestructive}
          >
            {cancelLabel || lang('Cancel')}
          </Button>
        )}
      </div>
    </Modal>
  );
};

export default memo(ConfirmDialog);
