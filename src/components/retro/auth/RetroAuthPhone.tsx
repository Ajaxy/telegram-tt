import {
  memo, useEffect, useMemo, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiCountryCode } from '../../../api/types';
import type { GlobalState } from '../../../global/types';

import { IS_TOUCH_ENV } from '../../../util/browser/windowEnvironment';
import buildClassName from '../../../util/buildClassName';
import { getAccountSlotUrl } from '../../../util/multiaccount';
import { formatPhoneNumber, getCountryCodeByIso, getCountryFromPhoneNumber } from '../../../util/phoneNumber';
import { RETRO_AUTH_FORM_ID } from './constants';

import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useMultiaccountInfo from '../../../hooks/useMultiaccountInfo';

import RetroIcon from '../RetroIcon';
import RetroNotice from '../RetroNotice';

import styles from './RetroAuth.module.scss';

type StateProps = {
  auth: GlobalState['auth'];
  connectionState: GlobalState['connectionState'];
  phoneCodeList: ApiCountryCode[];
  isTestServer?: boolean;
};

const MIN_NUMBER_LENGTH = 7;

const RetroAuthPhone = ({
  auth, connectionState, phoneCodeList, isTestServer,
}: StateProps) => {
  const {
    setAuthPhoneNumber, setAuthRememberMe, loadNearestCountry, loadCountryList, clearAuthErrorKey,
  } = getActions();

  const {
    phoneNumber: authPhoneNumber, nearestCountry, isLoading, errorKey, rememberMe,
  } = auth;

  const lang = useLang();
  const inputRef = useRef<HTMLInputElement>();
  const isConnected = connectionState === 'connectionStateReady';

  const [country, setCountry] = useState<ApiCountryCode | undefined>();
  const [nationalNumber, setNationalNumber] = useState('');
  const [isTouched, setIsTouched] = useState(false);

  const accountsInfo = useMultiaccountInfo();
  const phoneNumberSlots = useMemo(() => (
    Object.entries(accountsInfo)
      .filter(([, info]) => info.isTest === isTestServer)
      .reduce((acc, [key, { phone }]) => {
        if (phone) acc[phone] = Number(key);
        return acc;
      }, {} as Record<string, number>)
  ), [accountsInfo, isTestServer]);

  const sortedCountries = useMemo(() => (
    phoneCodeList
      .filter((c) => !c.isHidden)
      .sort((a, b) => (a.name || a.defaultName).localeCompare(b.name || b.defaultName))
  ), [phoneCodeList]);

  const fullNumber = country ? `+${country.countryCode} ${nationalNumber}` : nationalNumber;
  const canSubmit = fullNumber.replace(/[^\d]+/g, '').length >= MIN_NUMBER_LENGTH;

  useEffect(() => {
    if (!IS_TOUCH_ENV) inputRef.current?.focus();
  }, [country]);

  useEffect(() => {
    if (isConnected && !nearestCountry) loadNearestCountry();
  }, [isConnected, nearestCountry]);

  useEffect(() => {
    if (isConnected) loadCountryList({ langCode: lang.code });
  }, [isConnected, lang.code]);

  useEffect(() => {
    if (nearestCountry && phoneCodeList.length && !country && !isTouched) {
      setCountry(getCountryCodeByIso(phoneCodeList, nearestCountry));
    }
  }, [country, nearestCountry, isTouched, phoneCodeList]);

  useEffect(() => {
    if (!authPhoneNumber || isTouched || !phoneCodeList.length) return;

    const parsedCountry = getCountryFromPhoneNumber(phoneCodeList, authPhoneNumber);
    if (parsedCountry) setCountry(parsedCountry);
    setNationalNumber(formatPhoneNumber(authPhoneNumber, parsedCountry));
  }, [authPhoneNumber, isTouched, phoneCodeList]);

  const handleCountryChange = useLastCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
    const [iso2, code] = e.currentTarget.value.split(':');
    setCountry(phoneCodeList.find((c) => c.iso2 === iso2 && c.countryCode === code));
    setIsTouched(true);
  });

  const handleNumberInput = useLastCallback((e: React.FormEvent<HTMLInputElement>) => {
    if (errorKey) clearAuthErrorKey();
    setIsTouched(true);

    const { value } = e.currentTarget;
    if (value.trim().startsWith('+')) {
      const parsedCountry = getCountryFromPhoneNumber(phoneCodeList, value);
      if (parsedCountry) {
        setCountry(parsedCountry);
        setNationalNumber(formatPhoneNumber(value, parsedCountry));
        return;
      }
    }

    const digits = value.replace(/[^\d]+/g, '');
    setNationalNumber(country ? formatPhoneNumber(`${country.countryCode}${digits}`, country) : value);
  });

  const handleRememberMeChange = useLastCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setAuthRememberMe({ value: e.currentTarget.checked });
  });

  const handleSubmit = useLastCallback((e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isLoading || !canSubmit) return;

    const digits = fullNumber.replace(/[^\d]/g, '');
    if (phoneNumberSlots[digits]) {
      window.location.replace(getAccountSlotUrl(phoneNumberSlots[digits]));
      return;
    }

    setAuthPhoneNumber({ phoneNumber: fullNumber });
  });

  const error = errorKey && lang.withRegular(errorKey);

  return (
    <div className={styles.step}>
      <span className={styles.eyebrow}>Step 2 · Phone number</span>
      <h3 className={styles.title}>Enter your phone number</h3>
      <p className={styles.description}>
        Confirm your country code and enter your number. We'll send a one-time login code to the
        Telegram app on your other devices.
      </p>
      <form id={RETRO_AUTH_FORM_ID} className={styles.form} onSubmit={handleSubmit}>
        <label className={styles.field}>
          <span className={styles.label}>Country</span>
          <span className={styles.select}>
            <select
              className={styles.selectNative}
              value={country ? `${country.iso2}:${country.countryCode}` : ''}
              onChange={handleCountryChange}
            >
              {!country && <option value="">Choose a country…</option>}
              {sortedCountries.map((c) => (
                <option key={`${c.iso2}:${c.countryCode}`} value={`${c.iso2}:${c.countryCode}`}>
                  {c.name || c.defaultName}
                </option>
              ))}
            </select>
            <span className={styles.chevronBox}><RetroIcon name="chevron-down" size={14} /></span>
          </span>
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Phone number</span>
          <span className={buildClassName(styles.phoneInput, error && styles.invalid)}>
            <span className={styles.countryChip}>
              <span className={styles.isoBadge}>{country?.iso2 || '??'}</span>
              <span className={styles.dialCode}>{country ? `+${country.countryCode}` : '+'}</span>
            </span>
            <input
              ref={inputRef}
              className={styles.phoneNative}
              value={nationalNumber}
              inputMode="tel"
              autoComplete="tel-national"
              aria-invalid={Boolean(error)}
              onInput={handleNumberInput}
            />
          </span>
          <span className={buildClassName(styles.hint, error && styles.hintError)}>
            {error ? (
              <>
                <RetroIcon name="circle-alert" size={12} />
                {error}
              </>
            ) : "We'll send a one-time login code here"}
          </span>
        </label>
        <label className={styles.checkbox}>
          <input type="checkbox" checked={Boolean(rememberMe)} onChange={handleRememberMeChange} />
          <span className={styles.checkboxBox}><RetroIcon name="check" size={12} strokeWidth={3} /></span>
          Keep me signed in on this computer
        </label>
      </form>
      <div className={styles.spacer} />
      <RetroNotice icon="eye-off" title="Your number stays private">
        By default only your contacts can see it. Change this later in Settings › Privacy.
      </RetroNotice>
    </div>
  );
};

export default memo(withGlobal(
  (global): Complete<StateProps> => {
    return {
      auth: global.auth,
      connectionState: global.connectionState,
      phoneCodeList: global.countryList.phoneCodes,
      isTestServer: global.config?.isTestServer,
    };
  },
)(RetroAuthPhone));
