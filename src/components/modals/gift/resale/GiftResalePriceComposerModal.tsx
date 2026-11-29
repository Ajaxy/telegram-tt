import {
  memo, useCallback, useEffect, useState,
} from '../../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../../global';

import type { GlobalState, TabState } from '../../../../global/types';

import { TON_CURRENCY_CODE } from '../../../../config';
import { buildStarsAmount } from '../../../../global/helpers/payments';
import { getIsOnchainGiftLot } from '../../../../global/helpers/wallet';
import { selectGiftOnchainSaleStatus, selectStarsGiftResaleCommission } from '../../../../global/selectors';
import buildClassName from '../../../../util/buildClassName';
import {
  convertTonToUsd, formatCurrencyAsString, formatTonFromNanos, parseTonPrefixToNanos,
} from '../../../../util/formatCurrency';
import { formatStarsAsIcon, formatStarsAsText, formatTonAsIcon,
  formatTonAsText } from '../../../../util/localization/format';
import { multiplyBigIntByPermille } from '../../../../util/numbers';
import { getGiftResalePrice } from '../../../common/helpers/gifts';

import useSelector from '../../../../hooks/data/useSelector';
import useCurrentOrPrev from '../../../../hooks/useCurrentOrPrev';
import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';

import Button from '../../../ui/Button';
import Checkbox from '../../../ui/Checkbox';
import InputText from '../../../ui/InputText';
import Modal from '../../../ui/Modal';

import styles from './GiftResalePriceComposerModal.module.scss';

export type OwnProps = {
  modal: TabState['giftResalePriceComposerModal'];
};

export type StateProps = {
  starsCommission?: number;
  starsResaleAmountMin: number;
  starsResaleAmountMax?: number;
  starsUsdWithdrawRate?: number;
  tonCommissionPermille?: number;
  tonResaleAmountMin: bigint;
  tonResaleAmountMax?: bigint;
  tonUsdRate?: number;
  isFixedSaleEnabled?: boolean;
};

const GiftResalePriceComposerModal = ({
  modal, starsCommission,
  starsResaleAmountMin, starsResaleAmountMax, starsUsdWithdrawRate,
  tonCommissionPermille, tonResaleAmountMin, tonResaleAmountMax, tonUsdRate, isFixedSaleEnabled,
}: OwnProps & StateProps) => {
  const {
    closeGiftResalePriceComposerModal,
    closeGiftInfoModal,
    updateStarGiftPrice,
    showNotification,
    openGiftWalletOperationModal,
  } = getActions();
  const isOpen = Boolean(modal);
  // Kept as typed, so that a price in Grams turns into nanotons without a float in between
  const [priceText, setPriceText] = useState('');
  const [isTonChecked, setIsTonChecked] = useState(false);

  const renderingModal = useCurrentOrPrev(modal);
  const { gift: typeGift } = renderingModal || {};
  const isSavedGift = typeGift && 'gift' in typeGift;
  const savedGift = isSavedGift ? typeGift : undefined;
  const uniqueGift = isSavedGift ? typeGift.gift : typeGift;

  // Use the gift that is on the screen, so the window does not change its mode while it closes. If the config turns off
  // on-chain sales while the window is open, the sale stays on-chain and the button is disabled. It does not switch to
  // a sale for Stars.
  const saleStatusSelector = useCallback(
    (global: GlobalState) => selectGiftOnchainSaleStatus(global, uniqueGift), [uniqueGift],
  );
  const onchainSaleStatus = useSelector(saleStatusSelector);
  const onchainGift = onchainSaleStatus && uniqueGift?.type === 'starGiftUnique' ? uniqueGift : undefined;
  const isPriceInTon = Boolean(onchainGift) || isTonChecked;
  const isFixedSale = onchainGift?.isOnchainSale ? onchainGift.isFixedSale : isFixedSaleEnabled;
  // If the gift is already on sale, change its price instead of listing it again
  const isOnchainLot = Boolean(onchainGift && getIsOnchainGiftLot(onchainGift));
  const lotResalePrice = isOnchainLot ? getGiftResalePrice(onchainGift!, true) : undefined;
  const lotPrice = lotResalePrice?.currency === TON_CURRENCY_CODE ? lotResalePrice.amount : undefined;
  const tonPrice = parseTonPrefixToNanos(priceText);
  const starsPrice = Number(priceText) || 0;
  const hasPrice = isPriceInTon ? tonPrice > 0n : starsPrice > 0;

  const lang = useLang();

  // The window stays mounted after it closes, so each opening starts with a new text. As in the Android app, a lot
  // starts with its current price, and the button stays off until the price changes.
  useEffect(() => {
    if (!modal) return;

    setPriceText(lotPrice !== undefined ? formatTonFromNanos(lotPrice) : '');
  }, [modal, lotPrice]);

  const handleChangePrice = useLastCallback((e) => {
    const value: string = e.target.value;

    if (isPriceInTon) {
      const isAboveMax = tonResaleAmountMax !== undefined && parseTonPrefixToNanos(value) > tonResaleAmountMax;
      setPriceText(isAboveMax ? formatTonFromNanos(tonResaleAmountMax) : value);
      return;
    }

    const number = parseFloat(value);
    const result = value === '' || Number.isNaN(number) ? undefined
      : starsResaleAmountMax ? Math.min(number, starsResaleAmountMax) : number;
    setPriceText(result?.toString() ?? '');
  });

  const handleClose = useLastCallback(() => {
    closeGiftResalePriceComposerModal();
  });

  const handleSellGift = useLastCallback(() => {
    if (onchainGift) {
      if (onchainSaleStatus !== 'available') return;

      closeGiftResalePriceComposerModal();
      openGiftWalletOperationModal({
        gift: onchainGift, operation: isOnchainLot ? 'changePrice' : 'list', price: tonPrice,
      });
      return;
    }

    if (!savedGift || savedGift.gift.type !== 'starGiftUnique' || !savedGift.inputGift || !hasPrice) return;
    closeGiftResalePriceComposerModal();
    closeGiftInfoModal();
    updateStarGiftPrice(
      {
        gift: savedGift.inputGift,
        price: isPriceInTon
          ? { currency: TON_CURRENCY_CODE, amount: tonPrice }
          : buildStarsAmount(starsPrice),
      });
    showNotification({
      icon: 'sell-outline',
      message: {
        key: 'NotificationGiftIsSale',
        variables: {
          gift: lang('GiftUnique', { title: savedGift.gift.title, number: savedGift.gift.number }),
        },
      },
    });
  });
  const hasCommission = Boolean(isPriceInTon ? tonCommissionPermille : starsCommission);
  const isPriceCorrect = hasPrice
    && (isPriceInTon ? tonPrice >= tonResaleAmountMin : starsPrice >= starsResaleAmountMin);
  const usdRate = isPriceInTon ? tonUsdRate : starsUsdWithdrawRate;
  const usdPriceText = usdRate ? `≈ ${formatCurrencyAsString(
    isPriceInTon ? convertTonToUsd(tonPrice, usdRate) : starsPrice * usdRate,
    'USD',
    lang.code,
  )}` : undefined;

  return (
    <Modal
      isOpen={isOpen}
      title={isPriceInTon ? lang('PriceInGram') : lang('PriceInStars')}
      hasCloseButton
      isSlim
      // The wallet opens it from its own native dialog, which only another native dialog goes above
      isNativeDialog
      onClose={handleClose}
    >
      <div className={buildClassName(styles.inputPrice, onchainGift && styles.inputPriceWithUsd)}>
        <InputText
          label={isPriceInTon ? lang('EnterPriceInGram') : lang('EnterPriceInStars')}
          onChange={handleChangePrice}
          value={priceText}
          inputMode="numeric"
          tabIndex={0}
          teactExperimentControlled={!isPriceInTon}
        />
        {onchainGift && hasPrice && usdPriceText && <span className={styles.inputUsdPrice}>{usdPriceText}</span>}
      </div>

      {onchainGift ? (
        <>
          <div className={styles.inputPriceDescription}>
            <span>
              {lang('DescriptionComposerGiftMinimumPrice', { stars: formatTonAsText(lang, tonResaleAmountMin) }, {
                withMarkdown: true,
                withNodes: true,
              })}
            </span>
          </div>
          <div className={styles.onchainHint}>
            {lang(isFixedSale ? 'GiftWalletFixedHint' : 'GiftWalletFragmentHint')}
          </div>
        </>
      ) : (
        <>
          <div className={styles.inputPriceDescription}>
            <span>
              {!isPriceCorrect && hasCommission && lang('DescriptionComposerGiftMinimumPrice', {
                stars: isPriceInTon
                  ? formatTonAsText(lang, tonResaleAmountMin)
                  : formatStarsAsText(lang, starsResaleAmountMin),
              }, {
                withMarkdown: true,
                withNodes: true,
              })}
              {isPriceCorrect && lang('DescriptionComposerGiftResalePrice',
                {
                  stars: isPriceInTon
                    ? formatTonAsText(lang, tonCommissionPermille
                      ? multiplyBigIntByPermille(tonPrice, tonCommissionPermille)
                      : tonPrice)
                    : formatStarsAsText(lang, starsCommission
                      ? Number((starsPrice * starsCommission).toFixed())
                      : starsPrice),
                },
                {
                  withMarkdown: true,
                  withNodes: true,
                })}
            </span>

            {isPriceCorrect && usdPriceText && <span className={styles.descriptionPrice}>{usdPriceText}</span>}
          </div>

          <Checkbox
            className={styles.checkBox}
            label={lang('OnlyAcceptGram')}
            checked={isTonChecked}
            onCheck={setIsTonChecked}
          />

          <div className={styles.checkBoxDescription}>
            {lang('OnlyAcceptGramDescription')}
          </div>
        </>
      )}

      <Button
        inline
        noForcedUpperCase
        disabled={!isPriceCorrect || onchainSaleStatus === 'disabled' || tonPrice === lotPrice}
        onClick={handleSellGift}
      >
        {isPriceCorrect && onchainGift && lang(isOnchainLot ? 'GiftWalletChangeTo' : 'GiftWalletListFor', {
          amount: formatTonAsIcon(lang, tonPrice),
        }, { withNodes: true })}
        {isPriceCorrect && !onchainGift && lang('ButtonSellGift', {
          stars: isPriceInTon ? formatTonAsIcon(lang, tonPrice)
            : formatStarsAsIcon(lang, starsPrice, { asFont: true }),
        }, { withNodes: true })}
        {!isPriceCorrect && lang('Sell')}
      </Button>
    </Modal>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const starsCommission = selectStarsGiftResaleCommission(global);
    const starsResaleAmountMin = global.appConfig.starsStargiftResaleAmountMin || 0;
    const starsResaleAmountMax = global.appConfig.starsStargiftResaleAmountMax;

    const starsUsdWithdrawRateX1000 = global.appConfig.starsUsdWithdrawRateX1000;
    const starsUsdWithdrawRate = starsUsdWithdrawRateX1000 ? starsUsdWithdrawRateX1000 / 1000 : 1;

    const tonCommissionPermille = global.appConfig.tonStargiftResaleCommissionPermille;
    const tonResaleAmountMin = global.appConfig.tonStargiftResaleAmountMin || 0n;
    const tonResaleAmountMax = global.appConfig.tonStargiftResaleAmountMax;

    const tonUsdRate = global.appConfig.tonUsdRate;

    return {
      starsCommission,
      starsResaleAmountMin,
      starsResaleAmountMax,
      starsUsdWithdrawRate,
      tonCommissionPermille,
      tonResaleAmountMin,
      tonResaleAmountMax,
      tonUsdRate,
      isFixedSaleEnabled: global.appConfig.isStarGiftFixedSaleEnabled,
    };
  },
)(GiftResalePriceComposerModal));
