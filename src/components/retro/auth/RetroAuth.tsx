import '../../../global/actions/initial';

import { memo } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { GlobalState } from '../../../global/types';
import type { RetroIconName } from '../retroIcons';

import buildClassName from '../../../util/buildClassName';
import { navigateBack } from '../../auth/helpers/backNavigation';
import { RETRO_AUTH_FORM_ID } from './constants';

import useCurrentOrPrev from '../../../hooks/useCurrentOrPrev';
import useMultiaccountInfo from '../../../hooks/useMultiaccountInfo';

import RetroButton from '../RetroButton';
import RetroIcon from '../RetroIcon';
import RetroAuthCode from './RetroAuthCode';
import RetroAuthPassword from './RetroAuthPassword';
import RetroAuthPhone from './RetroAuthPhone';
import RetroAuthQr from './RetroAuthQr';
import RetroAuthRegister from './RetroAuthRegister';

import styles from './RetroAuth.module.scss';

type StateProps = {
  authState: GlobalState['auth']['state'];
  isLoading?: boolean;
  isLoadingQrCode?: boolean;
};

type Step = {
  index: number;
  primary: { label: string; icon: RetroIconName; isSubmit?: boolean; onClick?: NoneToVoidFunction };
  onBack?: NoneToVoidFunction;
};

const STEP_LABELS = ['Welcome', 'Phone number', 'Login code', 'Two-step code'];
const REGISTER_STEP_LABEL = 'Your name';

const RetroAuth = ({ authState, isLoading, isLoadingQrCode }: StateProps) => {
  const { returnToAuthPhoneNumber, goToAuthQrCode } = getActions();

  const accountsInfo = useMultiaccountInfo();
  const hasActiveAccount = Object.values(accountsInfo).length > 0;

  // Keeps the last screen while the app switches to the main screen
  const renderingAuthState = useCurrentOrPrev(
    authState !== 'authorizationStateReady' ? authState : undefined,
    true,
  ) || 'authorizationStateWaitQrCode';

  const step = getStep();
  const stepLabels = renderingAuthState === 'authorizationStateWaitRegistration'
    ? [...STEP_LABELS.slice(0, 3), REGISTER_STEP_LABEL]
    : STEP_LABELS;

  function getStep(): Step {
    switch (renderingAuthState) {
      case 'authorizationStateWaitPhoneNumber':
        return {
          index: 1,
          primary: { label: 'Send code', icon: 'smartphone', isSubmit: true },
          onBack: () => goToAuthQrCode(),
        };
      case 'authorizationStateWaitCode':
        return {
          index: 2,
          primary: { label: 'Verify', icon: 'check', isSubmit: true },
          onBack: () => returnToAuthPhoneNumber(),
        };
      case 'authorizationStateWaitPassword':
        return {
          index: 3,
          primary: { label: 'Verify & log in', icon: 'log-in', isSubmit: true },
          onBack: () => returnToAuthPhoneNumber(),
        };
      case 'authorizationStateWaitRegistration':
        return {
          index: 3,
          primary: { label: 'Create account', icon: 'check', isSubmit: true },
          onBack: () => returnToAuthPhoneNumber(),
        };
      default:
        return {
          index: 0,
          primary: { label: 'Use phone number', icon: 'smartphone', onClick: () => returnToAuthPhoneNumber() },
        };
    }
  }

  function renderStepContent() {
    switch (renderingAuthState) {
      case 'authorizationStateWaitPhoneNumber':
        return <RetroAuthPhone />;
      case 'authorizationStateWaitCode':
        return <RetroAuthCode />;
      case 'authorizationStateWaitPassword':
        return <RetroAuthPassword />;
      case 'authorizationStateWaitRegistration':
        return <RetroAuthRegister />;
      default:
        return <RetroAuthQr />;
    }
  }

  const isBusy = isLoading || isLoadingQrCode;

  return (
    <div className={styles.stage}>
      <div className={styles.wizard} role="dialog" aria-labelledby="retro-auth-title">
        <header className={styles.dialogTitleBar}>
          <span className={styles.dialogIcon}>
            <RetroIcon name="send" size={9} strokeWidth={2.5} />
          </span>
          <h2 id="retro-auth-title" className={styles.dialogTitle}>
            Sign in to Telegram — Step
            {' '}
            {step.index + 1}
            {' '}
            of
            {' '}
            {stepLabels.length}
          </h2>
        </header>
        <div className={styles.content}>
          <aside className={styles.sidePanel}>
            <div className={styles.brand}>
              <span className={styles.brandIcon}>
                <RetroIcon name="send" size={18} />
              </span>
              <div className={styles.brandText}>
                <span className={styles.brandName}>Telegram</span>
                <span className={styles.brandSub}>Sign-in wizard</span>
              </div>
            </div>
            <ol className={styles.steps}>
              {stepLabels.map((label, i) => {
                const state = i < step.index ? 'done' : i === step.index ? 'current' : 'upcoming';

                return (
                  <li
                    key={label}
                    className={buildClassName(styles.stepItem, styles[state])}
                    aria-current={state === 'current' ? 'step' : undefined}
                  >
                    <span className={styles.marker}>
                      {state === 'done' ? <RetroIcon name="check" size={11} strokeWidth={3} /> : i + 1}
                    </span>
                    {label}
                  </li>
                );
              })}
            </ol>
          </aside>
          <main className={styles.mainPane}>
            {renderStepContent()}
          </main>
        </div>
        <footer className={styles.footer}>
          <div className={styles.footerHint}>
            <kbd className={styles.kbd}>Enter ↵</kbd>
            to continue
          </div>
          <RetroButton icon="chevron-left" disabled={!step.onBack || isBusy} onClick={step.onBack}>
            Back
          </RetroButton>
          <RetroButton
            variant="primary"
            icon={isBusy ? 'refresh-cw' : step.primary.icon}
            type={step.primary.isSubmit ? 'submit' : 'button'}
            form={step.primary.isSubmit ? RETRO_AUTH_FORM_ID : undefined}
            disabled={isBusy}
            className={isBusy ? styles.busyButton : undefined}
            onClick={step.primary.onClick}
          >
            {step.primary.label}
          </RetroButton>
          <span className={styles.footerGap} />
          {/* While adding another account, Cancel returns to the signed-in one instead of restarting the wizard */}
          <RetroButton
            disabled={!hasActiveAccount && (step.index === 0 || isBusy)}
            onClick={hasActiveAccount ? navigateBack : () => goToAuthQrCode()}
          >
            Cancel
          </RetroButton>
        </footer>
      </div>
      <p className={styles.footnote}>
        Telegram Retro
        {' '}
        {APP_VERSION}
        {' '}
        ·  MTProto 2.0  ·  Your number is never shown to other users
      </p>
    </div>
  );
};

export default memo(withGlobal(
  (global): Complete<StateProps> => {
    return {
      authState: global.auth.state,
      isLoading: global.auth.isLoading,
      isLoadingQrCode: global.auth.isLoadingQrCode,
    };
  },
)(RetroAuth));
