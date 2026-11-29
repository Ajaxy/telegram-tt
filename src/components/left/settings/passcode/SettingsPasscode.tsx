import { memo } from '../../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../../global';

import type { GlobalState } from '../../../../global/types';
import { SettingsScreens } from '../../../../types';

import { verifyPasscode } from '../../../../util/passcode';

import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';

import SettingsPasscodeForm from '../SettingsPasswordForm';
import SettingsPasscodeCongratulations from './SettingsPasscodeCongratulations';
import SettingsPasscodeEnabled from './SettingsPasscodeEnabled';
import SettingsPasscodeStart from './SettingsPasscodeStart';

export type OwnProps = {
  passcode: string;
  currentScreen: SettingsScreens;
  shownScreen: SettingsScreens;
  isActive?: boolean;
  onSetPasscode: (passcode: string) => void;
  onReset: () => void;
};

type StateProps = GlobalState['passcode'];

const SettingsPasscode = ({
  passcode,
  currentScreen,
  shownScreen,
  errorKey,
  isActive,
  isLoading,
  onSetPasscode,
  onReset,
}: OwnProps & StateProps) => {
  const {
    setPasscode,
    clearPasscode,
    setPasscodeError,
    clearPasscodeError,
    openSettingsScreen,
    setupUnlockPasskey,
    removeUnlockPasskey,
  } = getActions();

  const lang = useLang();

  const handleStartWizard = useLastCallback(() => {
    onSetPasscode('');
    openSettingsScreen({ screen: SettingsScreens.PasscodeNewPasscode });
  });

  const handleNewPassword = useLastCallback((value: string) => {
    onSetPasscode(value);
    openSettingsScreen({ screen: SettingsScreens.PasscodeNewPasscodeConfirm });
  });

  const handleNewPasswordConfirm = useLastCallback(() => {
    setPasscode({ passcode });
    onSetPasscode('');
    openSettingsScreen({ screen: SettingsScreens.PasscodeCongratulations });
  });

  const handleChangePasswordCurrent = useLastCallback((currentPasscode: string) => {
    onSetPasscode('');
    verifyPasscode(currentPasscode).then((isValid) => {
      if (isValid) {
        openSettingsScreen({ screen: SettingsScreens.PasscodeChangePasscodeNew });
      } else {
        setPasscodeError({
          errorKey: { key: 'PasscodeControllerErrorCurrent' },
        });
      }
    });
  });

  const handleChangePasswordNew = useLastCallback((value: string) => {
    onSetPasscode(value);
    openSettingsScreen({ screen: SettingsScreens.PasscodeChangePasscodeConfirm });
  });

  const handleTurnOff = useLastCallback((currentPasscode: string) => {
    verifyPasscode(currentPasscode).then((isValid) => {
      if (isValid) {
        clearPasscode();
      } else {
        setPasscodeError({
          errorKey: { key: 'PasscodeControllerErrorCurrent' },
        });
      }
    });
  });

  const handlePasskeyAdd = useLastCallback((currentPasscode: string) => {
    setupUnlockPasskey({ passcode: currentPasscode });
  });

  const handlePasskeyRemove = useLastCallback((currentPasscode: string) => {
    removeUnlockPasskey({ passcode: currentPasscode });
  });

  switch (currentScreen) {
    case SettingsScreens.PasscodeDisabled:
      return (
        <SettingsPasscodeStart
          onStart={handleStartWizard}
          isActive={isActive || [
            SettingsScreens.PasscodeNewPasscode,
            SettingsScreens.PasscodeNewPasscodeConfirm,
            SettingsScreens.PasscodeCongratulations,
          ].includes(shownScreen)}
          onReset={onReset}
        />
      );

    case SettingsScreens.PasscodeNewPasscode:
      return (
        <SettingsPasscodeForm
          shouldDisablePasswordManager
          shouldShowStrength
          placeholder={lang('EnterNewPasscode')}
          submitLabel={lang('Continue')}
          onSubmit={handleNewPassword}
          isActive={isActive || [
            SettingsScreens.PasscodeNewPasscodeConfirm,
            SettingsScreens.PasscodeCongratulations,
          ].includes(shownScreen)}
          onReset={onReset}
        />
      );

    case SettingsScreens.PasscodeNewPasscodeConfirm:
      return (
        <SettingsPasscodeForm
          shouldDisablePasswordManager
          expectedPassword={passcode}
          placeholder={lang('ReEnterYourPasscode')}
          submitLabel={lang('Continue')}
          isLoading={isLoading}
          onSubmit={handleNewPasswordConfirm}
          isActive={isActive || [
            SettingsScreens.PasscodeCongratulations,
          ].includes(shownScreen)}
          onReset={onReset}
        />
      );

    case SettingsScreens.PasscodeCongratulations:
      return (
        <SettingsPasscodeCongratulations
          isActive={isActive}
          onReset={onReset}
        />
      );

    case SettingsScreens.PasscodeEnabled:
      return (
        <SettingsPasscodeEnabled
          isActive={isActive || [
            SettingsScreens.PasscodeChangePasscodeCurrent,
            SettingsScreens.PasscodeChangePasscodeNew,
            SettingsScreens.PasscodeChangePasscodeConfirm,
            SettingsScreens.PasscodePasskeyAddConfirm,
            SettingsScreens.PasscodePasskeyRemoveConfirm,
            SettingsScreens.PasscodeCongratulations,
            SettingsScreens.PasscodeTurnOff,
          ].includes(shownScreen)}
          onReset={onReset}
        />
      );

    case SettingsScreens.PasscodeChangePasscodeCurrent:
      return (
        <SettingsPasscodeForm
          shouldDisablePasswordManager
          error={errorKey && lang.withRegular(errorKey)}
          onClearError={clearPasscodeError}
          placeholder={lang('PasscodeControllerCurrentPlaceholder')}
          onSubmit={handleChangePasswordCurrent}
          isActive={isActive || [
            SettingsScreens.PasscodeChangePasscodeNew,
            SettingsScreens.PasscodeChangePasscodeConfirm,
            SettingsScreens.PasscodeCongratulations,
          ].includes(shownScreen)}
          onReset={onReset}
        />
      );

    case SettingsScreens.PasscodeChangePasscodeNew:
      return (
        <SettingsPasscodeForm
          shouldDisablePasswordManager
          shouldShowStrength
          placeholder={lang('PleaseEnterNewFirstPassword')}
          onSubmit={handleChangePasswordNew}
          isActive={isActive || [
            SettingsScreens.PasscodeChangePasscodeConfirm,
            SettingsScreens.PasscodeCongratulations,
          ].includes(shownScreen)}
          onReset={onReset}
        />
      );

    case SettingsScreens.PasscodeChangePasscodeConfirm:
      return (
        <SettingsPasscodeForm
          shouldDisablePasswordManager
          expectedPassword={passcode}
          placeholder={lang('PasscodeControllerReEnterPasscodePlaceholder')}
          isLoading={isLoading}
          onSubmit={handleNewPasswordConfirm}
          isActive={isActive || [
            SettingsScreens.PasscodeCongratulations,
          ].includes(shownScreen)}
          onReset={onReset}
        />
      );

    case SettingsScreens.PasscodePasskeyAddConfirm:
    case SettingsScreens.PasscodePasskeyRemoveConfirm:
      return (
        <SettingsPasscodeForm
          shouldDisablePasswordManager
          error={errorKey && lang.withRegular(errorKey)}
          isLoading={isLoading}
          onClearError={clearPasscodeError}
          placeholder={lang('PasscodeControllerCurrentPlaceholder')}
          onSubmit={currentScreen === SettingsScreens.PasscodePasskeyAddConfirm
            ? handlePasskeyAdd
            : handlePasskeyRemove}
          isActive={isActive}
          onReset={onReset}
        />
      );

    case SettingsScreens.PasscodeTurnOff:
      return (
        <SettingsPasscodeForm
          shouldDisablePasswordManager
          error={errorKey && lang.withRegular(errorKey)}
          onClearError={clearPasscodeError}
          placeholder={lang('PasscodeControllerCurrentPlaceholder')}
          onSubmit={handleTurnOff}
          isActive={isActive}
          onReset={onReset}
        />
      );

    default:
      return undefined;
  }
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => ({ ...global.passcode } as Complete<StateProps>),
)(SettingsPasscode));
