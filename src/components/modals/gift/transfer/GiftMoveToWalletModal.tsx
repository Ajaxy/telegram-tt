import { memo, useEffect, useState } from '../../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../../global';

import type { TabState } from '../../../../global/types';
import { SettingsScreens } from '../../../../types';

import { selectWalletAddress } from '../../../../global/selectors';

import useCurrentOrPrev from '../../../../hooks/useCurrentOrPrev';
import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';

import GiftMoveDestination, { type GiftMoveDestinationStep } from '../../../common/gift/GiftMoveDestination';
import PasswordStep from '../../../common/PasswordStep';
import PasswordStepTransition from '../../../common/PasswordStepTransition';
import Button from '../../../ui/Button';
import Checkbox from '../../../ui/Checkbox';
import Modal from '../../../ui/Modal';
import Spinner from '../../../ui/Spinner';
import WalletAddressGroups from '../../wallet/WalletAddressGroups';

import styles from './GiftMoveToWalletModal.module.scss';

export type OwnProps = {
  modal: TabState['giftMoveToWalletModal'];
};

const DESTINATION_PATH: GiftMoveDestinationStep[] = [
  { icon: 'hamburger' },
  { icon: 'gram-outline', labelKey: 'WalletMenuItem' },
  { icon: 'gift', labelKey: 'WalletTabCollectibles' },
];

type StateProps = {
  walletAddress?: string;
};

const GiftMoveToWalletModal = ({
  modal, walletAddress,
}: OwnProps & StateProps) => {
  const {
    closeGiftMoveToWalletModal,
    closeGiftMoveToWalletPasswordStep,
    clearGiftMoveToWalletError,
    moveGiftToWallet,
    openSettingsScreen,
    closeGiftInfoModal,
  } = getActions();

  const lang = useLang();

  const [isKeepOnProfileChecked, setIsKeepOnProfileChecked] = useState(true);

  const isOpen = Boolean(modal);
  const renderingModal = useCurrentOrPrev(modal);
  const isPasswordStep = Boolean(renderingModal?.isPasswordStep);
  const isShownOnProfile = Boolean(renderingModal && !renderingModal.gift.isUnsaved);
  const shouldKeepOnProfile = isShownOnProfile && isKeepOnProfileChecked;

  // Like Android, every opening starts with the gift kept on the profile
  useEffect(() => {
    if (isOpen) setIsKeepOnProfileChecked(true);
  }, [isOpen]);

  const handleMove = useLastCallback(() => {
    moveGiftToWallet({ shouldKeepOnProfile });
  });

  const handlePasswordSubmit = useLastCallback((password: string) => {
    moveGiftToWallet({ shouldKeepOnProfile, password });
  });

  const handleSetUpPassword = useLastCallback(() => {
    openSettingsScreen({ screen: SettingsScreens.TwoFaDisabled });
    closeGiftMoveToWalletModal();
    closeGiftInfoModal();
  });

  const handleCancel = useLastCallback(() => {
    closeGiftMoveToWalletModal();
  });

  const handleClose = useLastCallback(() => {
    if (isPasswordStep) {
      closeGiftMoveToWalletPasswordStep();
      return;
    }

    closeGiftMoveToWalletModal();
  });

  function renderConfirm() {
    return (
      <div>
        <p>{lang('GiftMoveToWalletText')}</p>
        {walletAddress && <WalletAddressGroups address={walletAddress} className={styles.address} isCheckered />}
        <GiftMoveDestination path={DESTINATION_PATH} />
        {isShownOnProfile && (
          <Checkbox
            className="dialog-checkbox"
            checked={isKeepOnProfileChecked}
            label={lang('GiftMoveToWalletKeep')}
            onCheck={setIsKeepOnProfileChecked}
          />
        )}
        {renderingModal?.errorKey && (
          <p className={styles.error}>{lang.withRegular(renderingModal.errorKey)}</p>
        )}
        <div className="dialog-buttons mt-2">
          <Button
            className="confirm-dialog-button"
            isText
            inline
            disabled={renderingModal?.isLoading}
            onClick={handleMove}
          >
            {lang('GiftMoveButton')}
            {renderingModal?.isLoading && <Spinner className={styles.moveSpinner} />}
          </Button>
          <Button className="confirm-dialog-button" isText onClick={handleCancel}>
            {lang('Cancel')}
          </Button>
        </div>
      </div>
    );
  }

  function renderPassword() {
    return (
      <PasswordStep
        submitLabel={lang('GiftMoveButton')}
        error={renderingModal?.errorKey && lang.withRegular(renderingModal.errorKey)}
        passwordError={renderingModal?.passwordErrorKey && lang.withRegular(renderingModal.passwordErrorKey)}
        isLoading={renderingModal?.isLoading}
        shouldResetValue={isOpen}
        onClearError={clearGiftMoveToWalletError}
        onSetUpPassword={handleSetUpPassword}
        onSubmit={handlePasswordSubmit}
      />
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      title={lang(isPasswordStep ? 'TwoStepVerification' : 'GiftMoveToWallet')}
      isCondensedHeader
      hasCloseButton
      isBackButton={isPasswordStep}
      isSlim
      onClose={handleClose}
    >
      <PasswordStepTransition isPasswordStep={isPasswordStep}>
        {isPasswordStep ? renderPassword() : renderConfirm()}
      </PasswordStepTransition>
    </Modal>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    return {
      walletAddress: selectWalletAddress(global),
    };
  },
)(GiftMoveToWalletModal));
