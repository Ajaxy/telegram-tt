import type { ChangeEvent } from 'react';
import { memo, useEffect, useState } from '../../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../../global';

import type { TabState } from '../../../../global/types';

import {
  GIFT_ONCHAIN_OFFER_DEFAULT_DURATION_HOURS,
  GIFT_ONCHAIN_OFFER_DURATION_HOURS,
  GIFT_ONCHAIN_OFFER_MAX_NANOS,
  GIFT_ONCHAIN_OFFER_MIN_NANOS,
} from '../../../../config';
import { selectWalletCurrency, selectWalletCurrencyRate } from '../../../../global/selectors';
import { formatTonInFiat, parseTonPrefixToNanos } from '../../../../util/formatCurrency';
import { formatTonAsIcon, formatTonTextFromNanos } from '../../../../util/localization/format';

import useCurrentOrPrev from '../../../../hooks/useCurrentOrPrev';
import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';

import Button from '../../../ui/Button';
import InputText from '../../../ui/InputText';
import Link from '../../../ui/Link';
import Modal from '../../../ui/Modal';
import Select from '../../../ui/Select';

import styles from './GiftOnchainOfferModal.module.scss';

export type OwnProps = {
  modal: TabState['giftOnchainOfferModal'];
};

type StateProps = {
  balance?: bigint;
  tonUsdRate?: number;
  currency: string;
  currencyRate?: number;
};

const DURATION_SELECT_ID = 'gift-onchain-offer-duration';
const SECONDS_IN_HOUR = 3600;
// As in MyTonWallet: a comma or the Arabic decimal separator becomes a point, other symbols are dropped
const DECIMAL_COMMA_REGEX = /[,٫]/;
const NON_NUMERIC_REGEX = /[^\d.]/g;

const GiftOnchainOfferModal = ({
  modal, balance, tonUsdRate, currency, currencyRate,
}: OwnProps & StateProps) => {
  const { closeGiftOnchainOfferModal, openGiftWalletOperationModal, openWalletModal } = getActions();

  const lang = useLang();

  const isOpen = Boolean(modal);
  const gift = useCurrentOrPrev(modal)?.gift;

  // Kept as typed, so that a price in Grams turns into nanotons without a float in between
  const [amountText, setAmountText] = useState('');
  const [durationHours, setDurationHours] = useState(GIFT_ONCHAIN_OFFER_DEFAULT_DURATION_HOURS);

  // The window stays mounted after it closes, so each opening starts anew
  useEffect(() => {
    if (!modal) return;

    setAmountText('');
    setDurationHours(GIFT_ONCHAIN_OFFER_DEFAULT_DURATION_HOURS);
  }, [modal]);

  // Text that is not a number, such as one with two points, gives no amount, and the user sees what to fix
  const amount = Number.isNaN(Number(amountText)) ? 0n : parseTonPrefixToNanos(amountText);
  const minAmount = gift?.offerMinAmount || GIFT_ONCHAIN_OFFER_MIN_NANOS;
  const hasAmount = amount > 0n;
  const isTooLow = hasAmount && amount < minAmount;
  const isTooHigh = amount > GIFT_ONCHAIN_OFFER_MAX_NANOS;
  // The exact cost, with the escrow rent and the network fee, is checked on the confirmation. It can also take the
  // missing Gram from Gram Earnings, so a short balance only gets a hint here.
  const isInsufficient = hasAmount && balance !== undefined && amount > balance;
  const fiatAmount = hasAmount ? formatTonInFiat(amount, tonUsdRate, currency, currencyRate, lang.code) : undefined;

  const handleAmountChange = useLastCallback((e: ChangeEvent<HTMLInputElement>) => {
    setAmountText(e.target.value.replace(DECIMAL_COMMA_REGEX, '.').replace(NON_NUMERIC_REGEX, ''));
  });

  const handleDurationChange = useLastCallback((e: ChangeEvent<HTMLSelectElement>) => {
    setDurationHours(Number(e.target.value));
  });

  const handleDepositClick = useLastCallback(() => {
    closeGiftOnchainOfferModal();
    openWalletModal({ shouldOpenReceive: true });
  });

  const handleSubmit = useLastCallback(() => {
    if (!hasAmount || isTooLow || isTooHigh) return;

    closeGiftOnchainOfferModal();
    openGiftWalletOperationModal({
      gift: gift!, operation: 'offer', price: amount, offerDuration: durationHours * SECONDS_IN_HOUR,
    });
  });

  if (!gift) return undefined;

  function renderAmountHint() {
    const giftTitle = lang('GiftUnique', { title: gift!.title, number: gift!.number });

    if (isTooLow || isTooHigh) {
      return (
        <span className={styles.error}>
          {lang(isTooLow ? 'GiftOnchainOfferTooLow' : 'GiftOnchainOfferTooHigh', {
            gift: giftTitle,
            amount: formatTonTextFromNanos(lang, isTooLow ? minAmount : GIFT_ONCHAIN_OFFER_MAX_NANOS),
          }, { withNodes: true, withMarkdown: true })}
        </span>
      );
    }

    if (isInsufficient) {
      return (
        <span className={styles.error}>
          {lang('GiftOnchainOfferNoFunds')}
          {' '}
          <Link isPrimary onClick={handleDepositClick}>{lang('GiftOnchainOfferDeposit')}</Link>
        </span>
      );
    }

    return lang('GiftOnchainOfferAmountHint', { gift: giftTitle }, { withNodes: true, withMarkdown: true });
  }

  return (
    <Modal
      isOpen={isOpen}
      title={lang('GiftOnchainOfferTitle')}
      hasCloseButton
      isSlim
      onClose={closeGiftOnchainOfferModal}
    >
      {balance !== undefined && (
        <div className={styles.balance}>
          {lang('GiftOnchainOfferBalance', {
            amount: formatTonAsIcon(lang, balance, { withWrapper: true }),
          }, { withNodes: true })}
        </div>
      )}
      <div className={styles.amount}>
        <InputText
          label={lang('GiftOnchainOfferAmountLabel')}
          value={amountText}
          inputMode="decimal"
          tabIndex={0}
          onChange={handleAmountChange}
        />
        {fiatAmount && <span className={styles.fiat}>{`≈ ${fiatAmount}`}</span>}
      </div>
      <div className={styles.hint}>{renderAmountHint()}</div>

      <Select
        id={DURATION_SELECT_ID}
        label={lang('GiftOnchainOfferDuration')}
        value={String(durationHours)}
        hasArrow
        onChange={handleDurationChange}
      >
        {GIFT_ONCHAIN_OFFER_DURATION_HOURS.map((hours) => (
          <option key={hours} value={String(hours)} selected={hours === durationHours}>
            {lang('GiftOnchainOfferHours', { count: hours }, { pluralValue: hours })}
          </option>
        ))}
      </Select>
      <div className={styles.hint}>{lang('GiftOnchainOfferDurationHint')}</div>

      <Button
        noForcedUpperCase
        disabled={!hasAmount || isTooLow || isTooHigh}
        onClick={handleSubmit}
      >
        {hasAmount
          ? lang('GiftOnchainOfferButton', { amount: formatTonAsIcon(lang, amount) }, { withNodes: true })
          : lang('GiftOnchainOfferButtonEmpty')}
      </Button>
    </Modal>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => ({
    balance: global.wallet?.state?.balance,
    tonUsdRate: global.appConfig.tonUsdRate,
    currency: selectWalletCurrency(global),
    currencyRate: selectWalletCurrencyRate(global),
  }),
)(GiftOnchainOfferModal));
