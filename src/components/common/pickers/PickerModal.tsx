import { memo, useRef } from '../../../lib/teact/teact';

import { requestMutation } from '../../../lib/fasterdom/fasterdom';
import buildClassName from '../../../util/buildClassName';

import useLang from '../../../hooks/useLang';
import useResizeObserver from '../../../hooks/useResizeObserver';

import Badge from '../../ui/Badge';
import Button from '../../ui/Button';
import Modal, { type OwnProps as ModalProps } from '../../ui/Modal';

import styles from './PickerModal.module.scss';

type OwnProps = {
  confirmButtonText?: string;
  confirmButtonBadge?: string;
  isConfirmDisabled?: boolean;
  noConfirmButtonUpperCase?: boolean;
  withFixedHeight?: boolean;
  withPremiumGradient?: boolean;
  onConfirm?: NoneToVoidFunction;
} & ModalProps;

const PickerModal = ({
  confirmButtonText,
  confirmButtonBadge,
  isConfirmDisabled,
  noConfirmButtonUpperCase,
  withFixedHeight,
  onConfirm,
  withPremiumGradient,
  ...modalProps
}: OwnProps) => {
  const lang = useLang();
  const badgeSlotRef = useRef<HTMLSpanElement>();
  const badgeRef = useRef<HTMLSpanElement>();
  const hasButton = Boolean(confirmButtonText || onConfirm);

  useResizeObserver(badgeRef, (entry) => {
    const { inlineSize } = entry.borderBoxSize[0];

    requestMutation(() => {
      badgeSlotRef.current?.style.setProperty('--_badge-width', `${inlineSize}px`);
    });
  }, !confirmButtonBadge);

  return (
    <Modal
      {...modalProps}
      isSlim
      className={buildClassName(
        styles.islands,
        withFixedHeight && styles.fixedHeight,
        modalProps.className,
      )}
      contentClassName={buildClassName(styles.content, modalProps.contentClassName)}
      headerClassName={buildClassName('modal-header-condensed-wide', modalProps.headerClassName)}
    >
      {modalProps.children}
      {hasButton && (
        <div className={styles.buttonWrapper}>
          <Button
            className={styles.confirmButton}
            withPremiumGradient={withPremiumGradient}
            onClick={onConfirm || modalProps.onClose}
            color="primary"
            disabled={isConfirmDisabled}
            noForcedUpperCase={noConfirmButtonUpperCase}
          >
            {confirmButtonText || lang('GeneralConfirm')}
            <span
              ref={badgeSlotRef}
              className={buildClassName(styles.confirmBadgeSlot, confirmButtonBadge && styles.withBadge)}
            >
              <span ref={badgeRef} className={styles.confirmBadge}>
                <Badge text={confirmButtonBadge} isAlternateColor />
              </span>
            </span>
          </Button>
        </div>
      )}
    </Modal>
  );
};

export default memo(PickerModal);
