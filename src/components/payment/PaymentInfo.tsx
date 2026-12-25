import {
  memo, useCallback, useEffect,
  useRef,
} from '../../lib/teact/teact';

import type { ApiCountry } from '../../api/types';
import type { FormEditDispatch, FormState } from '../../hooks/reducers/usePaymentReducer';

import buildClassName from '../../util/buildClassName';

import useLang from '../../hooks/useLang';

import Island, { IslandTitle } from '../gili/layout/Island';
import CheckboxField from '../gili/templates/CheckboxField';
import InputText from '../ui/InputText';
import Select from '../ui/Select';
import CardInput from './CardInput';
import ExpiryInput from './ExpiryInput';

import styles from './PaymentModal.module.scss';

export type OwnProps = {
  state: FormState;
  canSaveCredentials: boolean;
  needCardholderName?: boolean;
  needCountry?: boolean;
  needZip?: boolean;
  countryList: ApiCountry[];
  dispatch: FormEditDispatch;
  isActive?: boolean;
};

const PaymentInfo = ({
  state,
  canSaveCredentials,
  needCardholderName,
  needCountry,
  needZip,
  countryList,
  dispatch,
  isActive,
}: OwnProps) => {
  const selectCountryRef = useRef<HTMLSelectElement>();

  useEffect(() => {
    if (selectCountryRef.current
      && selectCountryRef.current.value !== state.billingCountry) {
      selectCountryRef.current.value = state.billingCountry;
    }
  }, [state.billingCountry]);

  const handleCardNumberChange = useCallback((value) => {
    dispatch({ type: 'changeCardNumber', payload: value });
  }, [dispatch]);

  const handleCardholderChange = useCallback((e) => {
    dispatch({ type: 'changeCardholder', payload: e.target.value.toUpperCase() });
  }, [dispatch]);

  const handleExpiryChange = useCallback((value) => {
    dispatch({ type: 'changeExpiryDate', payload: value });
  }, [dispatch]);

  const handleCvvChange = useCallback((e) => {
    const newValue = e.target.value.replace(/[^0-9]/g, '');
    dispatch({ type: 'changeCvvCode', payload: newValue });
  }, [dispatch]);

  const handleCountryChange = useCallback((e) => {
    dispatch({ type: 'changeBillingCountry', payload: e.target.value });
  }, [dispatch]);

  const handleBillingPostCodeChange = useCallback((e) => {
    dispatch({ type: 'changeBillingZip', payload: e.target.value });
  }, [dispatch]);

  const handleChangeSaveCredentials = useCallback((isChecked: boolean) => {
    dispatch({ type: 'changeSaveCredentials', payload: isChecked });
  }, [dispatch]);

  const lang = useLang();

  const { formErrors = {} } = state;

  return (
    <form>
      <IslandTitle>{lang('PaymentCardTitle')}</IslandTitle>
      <Island>
        <div className={styles.fields}>
          <CardInput
            onChange={handleCardNumberChange}
            value={state.cardNumber}
            error={formErrors.cardNumber && lang.withRegular(formErrors.cardNumber)}
            isActive={isActive}
          />
          {needCardholderName && (
            <InputText
              label={lang('CheckoutNewCardCardholderNamePlaceholder')}
              onChange={handleCardholderChange}
              value={state.cardholder}
              inputMode="text"
              tabIndex={0}
              error={formErrors.cardholder && lang.withRegular(formErrors.cardholder)}
              testId="payment-cardholder"
            />
          )}
          <div className={styles.inlineFields}>
            <ExpiryInput
              value={state.expiry}
              onChange={handleExpiryChange}
              error={formErrors.expiry && lang.withRegular(formErrors.expiry)}
            />
            <InputText
              label={lang('PaymentsCardCvc')}
              onChange={handleCvvChange}
              value={state.cvv}
              inputMode="numeric"
              maxLength={3}
              tabIndex={0}
              error={formErrors.cvv && lang.withRegular(formErrors.cvv)}
              teactExperimentControlled
              testId="payment-card-cvc"
            />
          </div>
        </div>
      </Island>
      {(needCountry || needZip) && (
        <>
          <IslandTitle>{lang('PaymentBillingAddress')}</IslandTitle>
          <Island>
            <div className={buildClassName(styles.fields, styles.inlineFields)}>
              {needCountry && (
                <Select
                  label={lang('PaymentShippingCountry')}
                  onChange={handleCountryChange}
                  value={state.billingCountry}
                  hasArrow={Boolean(true)}
                  id="billing-country"
                  error={formErrors.billingCountry && lang.withRegular(formErrors.billingCountry)}
                  tabIndex={0}
                  ref={selectCountryRef}
                >
                  {
                    countryList.map(({ defaultName, name }) => (
                      <option
                        value={defaultName}
                        className="county-item"
                        selected={defaultName === state.billingCountry}
                      >
                        {defaultName || name}
                      </option>
                    ))
                  }
                </Select>
              )}
              {needZip && (
                <InputText
                  label={lang('PaymentShippingZipPlaceholder')}
                  onChange={handleBillingPostCodeChange}
                  value={state.billingZip}
                  inputMode="text"
                  tabIndex={0}
                  maxLength={12}
                  error={formErrors.billingZip && lang.withRegular(formErrors.billingZip)}
                  testId="payment-billing-zip"
                />
              )}
            </div>
          </Island>
        </>
      )}
      <Island>
        <CheckboxField
          label={lang('PaymentCardSavePaymentInformation')}
          checked={canSaveCredentials ? state.saveCredentials : false}
          description={lang(canSaveCredentials ? 'CheckoutNewCardSaveInfoHelp' : 'Checkout2FAText')}
          onChange={handleChangeSaveCredentials}
          disabled={!canSaveCredentials}
        />
      </Island>
    </form>
  );
};

export default memo(PaymentInfo);
