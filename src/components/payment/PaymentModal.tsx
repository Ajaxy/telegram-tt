import {
  memo, useCallback, useEffect, useMemo, useState,
} from '../../lib/teact/teact';
import { getActions, withGlobal } from '../../global';

import type {
  ApiChat, ApiCountry, ApiInvoice, ApiLabeledPrice, ApiPaymentFormRegular, ApiPaymentSavedInfo, ApiUser,
} from '../../api/types';
import type { TabState } from '../../global/types';
import type { FormState } from '../../hooks/reducers/usePaymentReducer';
import type { ShippingOption } from '../../types';
import type { PaymentFormSubmitEvent } from './ConfirmPayment';
import { PaymentStep } from '../../types';

import { getUserFullName } from '../../global/helpers';
import { selectChat, selectTabState, selectUser } from '../../global/selectors';
import { areDeepEqual } from '../../util/areDeepEqual';
import buildClassName from '../../util/buildClassName';
import captureKeyboardListeners from '../../util/captureKeyboardListeners';
import { formatCurrencyAsString } from '../../util/formatCurrency';

import usePaymentReducer from '../../hooks/reducers/usePaymentReducer';
import useFlag from '../../hooks/useFlag';
import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';
import usePreviousDeprecated from '../../hooks/usePreviousDeprecated';

import Surface from '../gili/layout/Surface';
import Modal, { ModalCloseButton, ModalHeader, ModalTitle } from '../gili/modal/Modal';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import Spinner from '../ui/Spinner';
import Transition from '../ui/Transition';
import Checkout from './Checkout';
import ConfirmPayment from './ConfirmPayment';
import PasswordConfirm from './PasswordConfirm';
import PaymentInfo from './PaymentInfo';
import SavedPaymentCredentials from './SavedPaymentCredentials';
import Shipping from './Shipping';
import ShippingInfo from './ShippingInfo';

import styles from './PaymentModal.module.scss';

const DEFAULT_PROVIDER = 'stripe';
const DONATE_PROVIDER = 'smartglocal';
const SUPPORTED_PROVIDERS = new Set([DEFAULT_PROVIDER, DONATE_PROVIDER]);

export type OwnProps = {
  isOpen?: boolean;
  onClose: NoneToVoidFunction;
};

type StateProps = {
  step?: PaymentStep;
  chat?: ApiChat;
  nativeProvider?: string;
  invoice?: ApiInvoice;
  form?: ApiPaymentFormRegular;
  error?: TabState['payment']['error'];
  status?: TabState['payment']['status'];
  isProviderError?: boolean;
  needCardholderName?: boolean;
  needCountry?: boolean;
  needZip?: boolean;
  confirmPaymentUrl?: string;
  countryList: ApiCountry[];
  hasShippingOptions?: boolean;
  shippingOptions?: ShippingOption[];
  requestId?: string;
  validatedInfo?: ApiPaymentSavedInfo;
  smartGlocalToken?: string;
  stripeId?: string;
  newCardTitle?: string;
  passwordValidUntil?: number;
  isExtendedMedia?: boolean;
  isPaymentFormUrl?: boolean;
  bot?: ApiUser;
};

const NETWORK_REQUEST_TIMEOUT_S = 3;

const PaymentModal = ({
  isOpen,
  onClose,
  step,
  shippingOptions,
  form,
  isProviderError,
  invoice,
  nativeProvider,
  needCardholderName,
  needCountry,
  needZip,
  confirmPaymentUrl,
  error,
  status,
  countryList,
  hasShippingOptions,
  requestId,
  validatedInfo,
  smartGlocalToken,
  stripeId,
  newCardTitle,
  passwordValidUntil,
  isExtendedMedia,
  isPaymentFormUrl,
  bot,
}: OwnProps & StateProps) => {
  const {
    loadPasswordInfo,
    validateRequestedInfo,
    sendPaymentForm,
    setPaymentStep,
    sendCredentialsInfo,
    clearPaymentError,
    validatePaymentPassword,
    setPaymentWebFormCredentials,
  } = getActions();

  const lang = useLang();

  const [isModalOpen, openModal, closeModal] = useFlag();
  const [paymentState, paymentDispatch] = usePaymentReducer();
  // Bound to the step, so that the next one never slides in with the loading state
  const [loadingStep, setLoadingStep] = useState<PaymentStep | undefined>();
  const isLoading = step !== undefined && loadingStep === step;
  const setIsLoading = useLastCallback((newIsLoading: boolean) => {
    setLoadingStep(newIsLoading ? step : undefined);
  });
  const [isTosAccepted, setIsTosAccepted] = useState(false);
  const [twoFaPassword, setTwoFaPassword] = useState('');
  // Applied only by the submit button, so that leaving the list keeps the previous card
  const [draftCredentialId, setDraftCredentialId] = useState<string | undefined>();
  const selectedCredentialId = draftCredentialId ?? paymentState.savedCredentialId;
  const prevStep = usePreviousDeprecated(step, true);
  const prevRequestId = usePreviousDeprecated(requestId);
  const canRenderFooter = step !== PaymentStep.ConfirmPayment;

  const setStep = useCallback((nextStep) => {
    setPaymentStep({ step: nextStep });
  }, [setPaymentStep]);

  useEffect(() => {
    if (isOpen) {
      setTwoFaPassword('');
      loadPasswordInfo();
      openModal();
    }
  }, [isOpen, loadPasswordInfo, openModal]);

  // Modal window can be closed by an event from the server side
  useEffect(() => {
    if (!isOpen && isModalOpen) {
      closeModal();
    }
  }, [closeModal, isModalOpen, isOpen]);

  useEffect(() => {
    if (step !== undefined || error) {
      setIsLoading(false);
    }
  }, [step, error, requestId, validatedInfo]);

  useEffect(() => {
    setDraftCredentialId(undefined);
  }, [step]);

  useEffect(() => {
    if (status === 'failed') {
      setIsLoading(false);
    }
  }, [status]);

  // When payment verification occurs and the `step` does not change, the card details must be requested
  useEffect(() => {
    if (
      step === PaymentStep.Checkout
      && step === prevStep
      && requestId !== prevRequestId
      && !isPaymentFormUrl
      && !paymentState.savedCredentialId
      && !paymentState.cardNumber
    ) {
      setStep(PaymentStep.PaymentInfo);
    }
  }, [
    paymentState.cardNumber, paymentState.savedCredentialId, prevRequestId, prevStep, requestId, setStep, step,
    isPaymentFormUrl,
  ]);

  useEffect(() => {
    if (error?.field) {
      paymentDispatch({
        type: 'setFormErrors',
        payload: {
          [error.field]: error.messageKey,
        },
      });
    }
  }, [error, paymentDispatch]);

  useEffect(() => {
    if (form?.savedInfo) {
      const {
        name: fullName, phone, email, shippingAddress,
      } = form.savedInfo;
      const {
        countryIso2, ...shippingAddressRest
      } = shippingAddress || {};
      const shippingCountry = countryIso2 && countryList.find(({ iso2 }) => iso2 === countryIso2)!.defaultName;
      paymentDispatch({
        type: 'updateUserInfo',
        payload: {
          fullName,
          phone: phone && phone.charAt(0) !== '+'
            ? `+${phone}`
            : phone,
          email,
          ...(shippingCountry && {
            country: shippingCountry,
            countryIso2,
            ...shippingAddressRest,
          }),
        },
      });
    }
  }, [form, paymentDispatch, countryList]);

  useEffect(() => {
    if (form?.savedCredentials?.length) {
      paymentDispatch({
        type: 'changeSavedCredentialId',
        payload: form.savedCredentials[0].id,
      });
    }
  }, [paymentDispatch, form?.savedCredentials]);

  const handleErrorModalClose = useCallback(() => {
    clearPaymentError();
  }, [clearPaymentError]);

  const totalPrice = useMemo(() => {
    if (step !== PaymentStep.Checkout) {
      return 0;
    }

    return getTotalPrice(invoice?.prices, shippingOptions, paymentState.shipping, paymentState.tipAmount);
  }, [step, invoice?.prices, shippingOptions, paymentState.shipping, paymentState.tipAmount]);

  const checkoutInfo = useMemo(() => {
    if (step !== PaymentStep.Checkout) {
      return undefined;
    }
    const savedCard = form?.savedCredentials?.find(({ id }) => id === paymentState.savedCredentialId);
    return getCheckoutInfo(
      paymentState, invoice, shippingOptions, nativeProvider || '', savedCard ? savedCard.title : newCardTitle,
    );
  }, [step, paymentState, invoice, shippingOptions, nativeProvider, form?.savedCredentials, newCardTitle]);

  const handleNewCardClick = useCallback(() => {
    setStep(PaymentStep.PaymentInfo);
  }, [setStep]);

  const handleClearPaymentError = useCallback(() => {
    clearPaymentError();
  }, [clearPaymentError]);

  function renderError() {
    if (!error) {
      return undefined;
    }
    return (
      <ConfirmDialog
        isOpen={Boolean(error)}
        noDefaultTitle
        text={error.descriptionKey
          ? lang.withRegular(error.descriptionKey) : error.description || lang('ErrorUnspecified')}
        confirmLabel={lang('OK')}
        isOnlyConfirm
        confirmHandler={handleClearPaymentError}
        onClose={handleErrorModalClose}
      />
    );
  }

  const sendForm = useCallback(() => {
    sendPaymentForm({
      formId: form!.formId,
      shippingOptionId: paymentState.shipping,
      saveCredentials: paymentState.saveCredentials,
      savedCredentialId: paymentState.savedCredentialId,
      tipAmount: paymentState.tipAmount,
    });
  }, [sendPaymentForm, paymentState, form]);

  const handlePaymentFormSubmit = useLastCallback((eventData: PaymentFormSubmitEvent['eventData']) => {
    const { credentials } = eventData;
    setPaymentWebFormCredentials({ credentials });
    sendPaymentForm({
      formId: form!.formId,
      shippingOptionId: paymentState.shipping,
      saveCredentials: paymentState.saveCredentials,
      tipAmount: paymentState.tipAmount,
    });
  });

  function renderModalContent(currentStep: PaymentStep, isActive?: boolean) {
    switch (currentStep) {
      case PaymentStep.Checkout:
        return (
          <Checkout
            title={form!.title}
            description={form!.description}
            photo={form!.photo}
            dispatch={paymentDispatch}
            shippingPrices={paymentState.shipping && shippingOptions
              ? getShippingPrices(shippingOptions, paymentState.shipping)
              : undefined}
            totalPrice={totalPrice}
            invoice={invoice!}
            checkoutInfo={checkoutInfo}
            isPaymentFormUrl={isPaymentFormUrl}
            hasShippingOptions={hasShippingOptions}
            tipAmount={paymentState.tipAmount}
            needAddress={Boolean(invoice?.isShippingAddressRequested)}
            savedCredentials={form!.savedCredentials}
            isTosAccepted={isTosAccepted}
            onAcceptTos={setIsTosAccepted}
            botName={getUserFullName(lang, bot)}
          />
        );
      case PaymentStep.SavedPayments:
        return (
          <SavedPaymentCredentials
            selectedId={selectedCredentialId}
            savedCredentials={form!.savedCredentials}
            onSelect={setDraftCredentialId}
            onNewCardClick={handleNewCardClick}
          />
        );
      case PaymentStep.ConfirmPassword:
        return (
          <PasswordConfirm
            state={paymentState}
            savedCredentials={form!.savedCredentials}
            onPasswordChange={setTwoFaPassword}
            isActive={currentStep === step}
          />
        );
      case PaymentStep.PaymentInfo:
        return (
          <PaymentInfo
            state={paymentState}
            dispatch={paymentDispatch}
            canSaveCredentials={Boolean(!form!.isPasswordMissing && form!.canSaveCredentials)}
            needCardholderName={needCardholderName}
            needCountry={needCountry}
            needZip={needZip}
            countryList={countryList}
            isActive={isActive}
          />
        );
      case PaymentStep.ShippingInfo:
        return (
          <ShippingInfo
            state={paymentState}
            dispatch={paymentDispatch}
            needAddress={Boolean(invoice?.isShippingAddressRequested)}
            needEmail={Boolean(invoice?.isEmailRequested)}
            needPhone={Boolean(invoice?.isPhoneRequested)}
            needName={Boolean(invoice?.isNameRequested)}
            countryList={countryList}
          />
        );
      case PaymentStep.Shipping:
        return (
          <Shipping
            state={paymentState}
            dispatch={paymentDispatch}
            shippingOptions={shippingOptions || []}
            currency={invoice!.currency}
          />
        );
      case PaymentStep.ConfirmPayment:
        return (
          <ConfirmPayment
            url={confirmPaymentUrl!}
            noRedirect={isExtendedMedia}
            onPaymentFormSubmit={handlePaymentFormSubmit}
            onClose={closeModal}
          />
        );
      default:
        return undefined;
    }
  }

  const validateRequest = useCallback((saveInfo?: boolean) => {
    const requestInfo = getRequestInfo(paymentState, invoice);
    validateRequestedInfo({ requestInfo, saveInfo });
  }, [validateRequestedInfo, paymentState, invoice]);

  const sendCredentials = useCallback(() => {
    const credentials = getCredentials(paymentState, needCountry);
    sendCredentialsInfo({
      credentials,
    });
  }, [sendCredentialsInfo, paymentState, needCountry]);

  const handleButtonClick = useLastCallback(() => {
    switch (step) {
      case PaymentStep.ShippingInfo:
        setIsLoading(true);
        validateRequest(paymentState.saveInfo);
        break;

      case PaymentStep.Shipping:
        setStep(PaymentStep.Checkout);
        break;

      case PaymentStep.SavedPayments:
        paymentDispatch({ type: 'changeSavedCredentialId', payload: selectedCredentialId });
        setStep(PaymentStep.ConfirmPassword);
        break;

      case PaymentStep.ConfirmPassword:
        if (twoFaPassword === '') {
          return;
        }

        setIsLoading(true);
        validatePaymentPassword({ password: twoFaPassword });
        break;

      case PaymentStep.PaymentInfo:
        setIsLoading(true);
        sendCredentials();
        paymentDispatch({ type: 'changeSavedCredentialId', payload: '' });
        break;

      case PaymentStep.Checkout: {
        const isInfoRequested = invoice?.isShippingAddressRequested || invoice?.isEmailRequested
          || invoice?.isPhoneRequested || invoice?.isNameRequested;
        const {
          phone, email, fullName, streetLine1,
        } = paymentState;
        const isInfoMissing = (invoice?.isShippingAddressRequested && !streetLine1)
          || (invoice?.isEmailRequested && !email)
          || (invoice?.isPhoneRequested && !phone)
          || (invoice?.isNameRequested && !fullName);

        if (isInfoMissing || (isInfoRequested && !requestId && !form?.savedInfo)) {
          setStep(PaymentStep.ShippingInfo);
          return;
        }

        // The info could be edited without submitting the form, while `requestId` still refers to the previous one
        if (isInfoRequested && !areDeepEqual(validatedInfo, getRequestInfo(paymentState, invoice))) {
          setIsLoading(true);
          // Not confirmed in the form, so the saved info is left as is
          validateRequest();
          return;
        }

        if (isPaymentFormUrl) {
          if (invoice?.isShippingAddressRequested && !paymentState.shipping && shippingOptions?.length) {
            setStep(PaymentStep.Shipping);
            return;
          }

          setIsLoading(true);
          setStep(PaymentStep.ConfirmPayment);
          return;
        }

        if (
          paymentState.savedCredentialId
          && (!passwordValidUntil || passwordValidUntil <= (Date.now() / 1000 - NETWORK_REQUEST_TIMEOUT_S))
        ) {
          setStep(PaymentStep.ConfirmPassword);
          return;
        }

        if (
          !paymentState.savedCredentialId
          && (
            (nativeProvider === DEFAULT_PROVIDER && !stripeId)
            || (nativeProvider === DONATE_PROVIDER && !smartGlocalToken)
          )
        ) {
          setStep(PaymentStep.PaymentInfo);
          return;
        }

        if (invoice?.isShippingAddressRequested && !paymentState.shipping && shippingOptions?.length) {
          setStep(PaymentStep.Shipping);
          return;
        }

        setIsLoading(true);
        sendForm();
        break;
      }
    }
  });

  useEffect(() => {
    return step === PaymentStep.ConfirmPassword
      ? captureKeyboardListeners({ onEnter: handleButtonClick })
      : undefined;
  },
  [handleButtonClick, step]);

  const handleModalClose = useCallback(() => {
    paymentDispatch({
      type: 'resetState',
    });
    setIsTosAccepted(false);
    onClose();
  }, [onClose, paymentDispatch]);

  const handleBackClick = useCallback(() => {
    setStep(step === PaymentStep.ConfirmPassword ? PaymentStep.SavedPayments : PaymentStep.Checkout);
  }, [setStep, step]);

  const modalHeader = useMemo(() => {
    switch (step) {
      case PaymentStep.Checkout:
        return lang('PaymentCheckout');
      case PaymentStep.ShippingInfo:
        return lang('PaymentShippingInfo');
      case PaymentStep.Shipping:
        return lang('PaymentShippingMethod');
      case PaymentStep.SavedPayments:
        return lang('PaymentCheckoutMethod');
      case PaymentStep.ConfirmPassword:
        return lang('CheckoutPasswordEntryTitle');
      case PaymentStep.PaymentInfo:
        return lang('PaymentCardInfo');
      case PaymentStep.ConfirmPayment:
        return lang('CheckoutWebConfirmationTitle');
      default:
        return '';
    }
  }, [step, lang]);

  const buttonText = step === PaymentStep.Checkout
    ? lang('CheckoutPayPrice', { amount: formatCurrencyAsString(totalPrice, invoice!.currency, lang.code) })
    : lang('PaymentInfoDone');

  function getIsSubmitDisabled() {
    if (isLoading) {
      return true;
    }

    switch (step) {
      case PaymentStep.Checkout:
        return Boolean(invoice?.termsUrl) && !isTosAccepted;

      case PaymentStep.SavedPayments:
        return !selectedCredentialId;

      case PaymentStep.PaymentInfo:
        return Boolean(
          paymentState.cardNumber === ''
          || (needCardholderName && paymentState.cardholder === '')
          || paymentState.cvv === ''
          || paymentState.expiry === '',
        );

      default:
        return false;
    }
  }

  if (isProviderError) {
    return (
      <ConfirmDialog
        isOpen={isModalOpen}
        noDefaultTitle
        textParts={lang('PaymentsProvidesNotSupported', undefined, { withNodes: true, renderTextFilters: ['br'] })}
        confirmLabel={lang('OK')}
        isOnlyConfirm
        confirmHandler={closeModal}
        onClose={closeModal}
        onCloseAnimationEnd={handleModalClose}
      />
    );
  }

  const isSubmitDisabled = getIsSubmitDisabled();

  const header = (
    <ModalHeader>
      <ModalCloseButton onBack={step ? handleBackClick : undefined} />
      <ModalTitle>{modalHeader}</ModalTitle>
    </ModalHeader>
  );

  const footer = canRenderFooter && (
    <div className={styles.footer}>
      <Button
        type="submit"
        onClick={handleButtonClick}
        disabled={isSubmitDisabled}
        testId="payment-submit"
      >
        <Transition name="slide" activeKey={step ? 1 : 0} shouldCleanup>
          <Transition
            name="fade"
            activeKey={isLoading ? 1 : 0}
            slideClassName={styles.buttonContent}
            shouldCleanup
          >
            {isLoading ? (
              <>
                {lang('PleaseWait')}
                <Spinner color="white" className={styles.buttonSpinner} />
              </>
            ) : buttonText}
          </Transition>
        </Transition>
      </Button>
    </div>
  );

  return (
    <Modal
      isOpen={isModalOpen}
      header={header}
      stickyFooter={footer}
      width="slim"
      height="auto"
      dialogClassName={buildClassName(
        styles.dialog,
        invoice?.isRecurring && styles.recurring,
        !canRenderFooter && styles.noFooter,
      )}
      noBackdropClose
      noScrollable
      noContentInlinePadding
      onClose={closeModal}
      onCloseAnimationEnd={handleModalClose}
    >
      {step !== undefined ? (
        <Transition
          className={styles.content}
          name="slide"
          activeKey={step}
          shouldCleanup
          cleanupOnlyKey={PaymentStep.ConfirmPayment}
        >
          {(isActive) => (
            <Surface
              className={buildClassName(styles.slide, step === PaymentStep.ConfirmPayment && styles.frameSlide)}
              scrollable={step !== PaymentStep.ConfirmPayment}
              noPadding={step === PaymentStep.ConfirmPayment}
            >
              {renderModalContent(step, isActive)}
            </Surface>
          )}
        </Transition>
      ) : (
        <div className={buildClassName(styles.content, styles.loading)}>
          <Spinner color="gray" />
        </div>
      )}
      {error && !error.field && renderError()}
    </Modal>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const {
      form,
      step,
      shippingOptions,
      error,
      status,
      confirmPaymentUrl,
      inputInvoice,
      requestId,
      validatedInfo,
      stripeCredentials,
      smartGlocalCredentials,
      newCardTitle,
      temporaryPassword,
      isExtendedMedia,
    } = selectTabState(global).payment;

    const {
      invoice, nativeParams, nativeProvider, url,
    } = form || {};
    const countryList = global.countryList.general;

    const chat = inputInvoice && 'chatId' in inputInvoice ? selectChat(global, inputInvoice.chatId) : undefined;
    const isNativeProvider = Boolean(nativeProvider && SUPPORTED_PROVIDERS.has(nativeProvider));
    const isPaymentFormUrl = Boolean(!isNativeProvider && url);
    const isProviderError = Boolean(invoice && !isNativeProvider && !isPaymentFormUrl);
    const { needCardholderName, needCountry, needZip } = (nativeParams || {});
    const bot = form?.botId ? selectUser(global, form.botId) : undefined;

    return {
      step,
      chat,
      shippingOptions,
      nativeProvider,
      isProviderError,
      form,
      invoice,
      needCardholderName,
      needCountry,
      needZip,
      error,
      status,
      confirmPaymentUrl: confirmPaymentUrl ?? url,
      isPaymentFormUrl,
      countryList,
      requestId,
      validatedInfo,
      hasShippingOptions: Boolean(shippingOptions?.length),
      smartGlocalToken: smartGlocalCredentials?.token,
      stripeId: stripeCredentials?.id,
      newCardTitle,
      passwordValidUntil: temporaryPassword?.validUntil,
      isExtendedMedia,
      bot,
    };
  },
)(PaymentModal));

function findShippingOption(shippingOptions: ShippingOption[], optionId: string) {
  return shippingOptions.find(({ id }) => id === optionId);
}

function getShippingPrices(shippingOptions: ShippingOption[], shippingOption: string) {
  const option = findShippingOption(shippingOptions, shippingOption);
  return option?.prices;
}

function getTotalPrice(
  prices: ApiLabeledPrice[] = [],
  shippingOptions: ShippingOption[] | undefined,
  shippingOption: string,
  tipAmount: number,
) {
  const shippingPrices = shippingOptions
    ? getShippingPrices(shippingOptions, shippingOption)
    : [];
  let total = tipAmount;
  const totalPrices = prices.concat(shippingPrices || []);
  total = totalPrices.reduce((acc, cur) => {
    return acc + cur.amount;
  }, total);
  return total;
}

function getCheckoutInfo(
  state: FormState,
  invoice: ApiInvoice | undefined,
  shippingOptions: ShippingOption[] | undefined,
  paymentProvider: string,
  paymentMethod: string | undefined,
) {
  const shippingAddress = state.streetLine1
    ? `${state.streetLine1}, ${state.city}, ${state.countryIso2}`
    : undefined;
  const { name, phone, email } = getRequestInfo(state, invoice);
  const shippingOption = shippingOptions ? findShippingOption(shippingOptions, state.shipping) : undefined;
  const shippingMethod = shippingOption?.title;
  return {
    paymentMethod,
    paymentProvider,
    shippingAddress,
    name,
    email,
    phone,
    shippingMethod,
  };
}

function getRequestInfo(paymentState: FormState, invoice?: ApiInvoice) {
  const {
    streetLine1,
    streetLine2,
    city,
    state,
    countryIso2,
    postCode,
    fullName: name,
    phone,
    email,
  } = paymentState;

  const shippingAddress = {
    streetLine1,
    streetLine2,
    city,
    state,
    countryIso2,
    postCode,
  };

  return {
    name: invoice?.isNameRequested ? name : undefined,
    phone: invoice?.isPhoneRequested ? phone : undefined,
    email: invoice?.isEmailRequested ? email : undefined,
    shippingAddress: invoice?.isShippingAddressRequested ? shippingAddress : undefined,
  };
}

export type ApiCredentials = {
  data: {
    cardNumber: string;
    cardholder: string;
    expiryMonth: string;
    expiryYear: string;
    cvv: string;
    country: string;
    zip: string;
  };
};

function getCredentials(paymentState: FormState, needCountry?: boolean): ApiCredentials {
  const {
    cardNumber, cardholder, expiry, cvv, billingCountry, billingZip,
  } = paymentState;
  const [expiryMonth, expiryYear] = expiry.split('/');
  const data = {
    cardNumber,
    cardholder,
    expiryMonth,
    expiryYear,
    cvv,
    // Prefilled from the shipping address, even when the card form doesn't show it
    country: needCountry ? billingCountry : '',
    zip: billingZip,
  };

  return {
    data,
  };
}
