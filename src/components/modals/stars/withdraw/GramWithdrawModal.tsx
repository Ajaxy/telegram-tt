import { memo } from '../../../../lib/teact/teact';
import { getActions } from '../../../../global';

import type { TabState } from '../../../../global/types';
import { SettingsScreens } from '../../../../types';

import buildClassName from '../../../../util/buildClassName';
import { formatTonShortFromNanos } from '../../../../util/formatCurrency';
import { formatTonNumber } from '../../../../util/localization/format';

import useCurrentOrPrev from '../../../../hooks/useCurrentOrPrev';
import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';

import GramIcon from '../../../common/icons/GramIcon';
import Icon from '../../../common/icons/Icon';
import PasswordStep from '../../../common/PasswordStep';
import PasswordStepTransition from '../../../common/PasswordStepTransition';
import Button from '../../../ui/Button';
import Modal from '../../../ui/Modal';

import styles from './GramWithdrawModal.module.scss';

export type OwnProps = {
  modal: TabState['gramWithdrawModal'];
};

const GramWithdrawModal = ({ modal }: OwnProps) => {
  const {
    closeGramWithdrawModal,
    closeGramWithdrawPasswordStep,
    clearGramWithdrawError,
    withdrawGramEarnings,
    openGramWithdrawPasswordStep,
    openSettingsScreen,
    closeStarsBalanceModal,
  } = getActions();

  const lang = useLang();

  const isOpen = Boolean(modal);
  const renderingModal = useCurrentOrPrev(modal);
  const isPasswordStep = Boolean(renderingModal?.isPasswordStep);
  const nanos = renderingModal?.amount.amount ?? 0n;

  const handleWithdraw = useLastCallback(() => {
    openGramWithdrawPasswordStep();
  });

  const handlePasswordSubmit = useLastCallback((password: string) => {
    withdrawGramEarnings({ password });
  });

  const handleSetUpPassword = useLastCallback(() => {
    openSettingsScreen({ screen: SettingsScreens.TwoFaDisabled });
    closeGramWithdrawModal();
    closeStarsBalanceModal();
  });

  const handleCancel = useLastCallback(() => {
    closeGramWithdrawModal();
  });

  const handleClose = useLastCallback(() => {
    if (isPasswordStep) {
      closeGramWithdrawPasswordStep();
      return;
    }

    closeGramWithdrawModal();
  });

  function renderConfirm() {
    return (
      <div>
        <p tabIndex={-1} autoFocus>
          {lang('GramWithdrawText', {
            settings: (
              <span className={styles.pathStep}>
                <Icon name="settings" className={buildClassName(styles.pathIcon, 'in-text-icon')} />
                {lang('Settings')}
              </span>
            ),
            money: (
              <span className={styles.pathStep}>
                <GramIcon className={buildClassName(styles.pathIcon, 'in-text-icon')} />
                {lang('WalletMenuItem')}
              </span>
            ),
          }, { withNodes: true })}
        </p>
        <div className="dialog-buttons mt-2">
          <Button className="confirm-dialog-button" isText onClick={handleWithdraw}>
            {lang('GramEarningsWithdraw')}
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
        submitLabel={lang('GramEarningsWithdraw')}
        error={renderingModal?.errorKey && lang.withRegular(renderingModal.errorKey)}
        passwordError={renderingModal?.passwordErrorKey && lang.withRegular(renderingModal.passwordErrorKey)}
        isLoading={renderingModal?.isLoading}
        shouldResetValue={isOpen}
        onClearError={clearGramWithdrawError}
        noPasswordText={lang('GramWithdrawNoPassword')}
        onSetUpPassword={handleSetUpPassword}
        onSubmit={handlePasswordSubmit}
      />
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      title={isPasswordStep
        ? lang('TwoStepVerification')
        : lang('GramWithdrawTitle', {
          amount: formatTonNumber(lang, nanos, true),
        }, { pluralValue: Number(formatTonShortFromNanos(nanos)) })}
      className={isPasswordStep ? undefined : 'confirm'}
      hasCloseButton={isPasswordStep}
      isBackButton={isPasswordStep}
      isSlim
      isNativeDialog
      noTitleAutoFocus
      onClose={handleClose}
      onEnter={isPasswordStep ? undefined : handleWithdraw}
    >
      <PasswordStepTransition isPasswordStep={isPasswordStep}>
        {isPasswordStep ? renderPassword() : renderConfirm()}
      </PasswordStepTransition>
    </Modal>
  );
};

export default memo(GramWithdrawModal);
