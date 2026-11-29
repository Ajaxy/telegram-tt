import { memo, useEffect, useMemo, useRef } from '../../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../../global';

import type { ApiPeer, ApiWalletGaslessInfo } from '../../../../api/types';
import type { TabState } from '../../../../global/types';
import type { TableData } from '../../common/TableInfo';
import { SettingsScreens } from '../../../../types';
import { WalletScreen } from '../../wallet/types';

import { GIFT_ONCHAIN_OFFER_DISPLAY_STEP_NANOS } from '../../../../config';
import { getPeerTitle } from '../../../../global/helpers/peers';
import {
  getIsOnchainGiftLot, getIsWalletGiftSaleGasless, WALLET_ERROR_LANG_KEYS,
} from '../../../../global/helpers/wallet';
import {
  selectIsGiftOfferInactive,
  selectPeer,
  selectTabState,
  selectWalletAddress,
  selectWalletCurrency,
  selectWalletCurrencyRate,
  selectWalletPublicKey,
} from '../../../../global/selectors';
import { formatTonInFiat } from '../../../../util/formatCurrency';
import { animateHeightReveal, animateShift } from '../../../../util/layoutChangeAnimation';
import { formatCalendarDate, secondsToDate } from '../../../../util/localization/dateFormat';
import { formatTonAsIcon, formatTonNumber, formatTonTextFromNanos } from '../../../../util/localization/format';
import { getBigIntMax, roundUpBigInt } from '../../../../util/numbers';
import { getServerTime } from '../../../../util/serverTime';
import { getBatchTransferCost, getMessagesAmount, getWalletGiftSaleCost } from '../../../../util/walletTransferCost';
import { getGiftAttributes } from '../../../common/helpers/gifts';
import { renderTextWithEntities } from '../../../common/helpers/renderTextWithEntities';
import useWalletCredentials from '../../wallet/useWalletCredentials';
import useWalletNavigation from '../../wallet/useWalletNavigation';

import useTimeout from '../../../../hooks/schedulers/useTimeout';
import useCurrentOrPrev from '../../../../hooks/useCurrentOrPrev';
import useFlag from '../../../../hooks/useFlag';
import useHeightChange from '../../../../hooks/useHeightChange';
import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';

import BadgeButton from '../../../common/BadgeButton';
import GiftTransferPreview from '../../../common/gift/GiftTransferPreview';
import GiftRarityBadge from '../../../common/GiftRarityBadge';
import PasswordStep from '../../../common/PasswordStep';
import ConfirmDialog from '../../../ui/ConfirmDialog';
import Modal, { ANIMATION_DURATION } from '../../../ui/Modal';
import Skeleton from '../../../ui/placeholder/Skeleton';
import Spinner from '../../../ui/Spinner';
import TableInfo from '../../common/TableInfo';
import ExpandableTonAmount from '../../wallet/ExpandableTonAmount';
import WalletPasswordScreen from '../../wallet/WalletPasswordScreen';
import GiftItemStar from '../GiftItemStar';

import styles from './GiftWalletOperationModal.module.scss';

export type OwnProps = {
  modal: TabState['giftWalletOperationModal'];
};

const FEE_SKELETON_WIDTH = 64;
const FEE_SKELETON_HEIGHT = 16;
const NO_VALUE = '—';
const BPS_IN_WHOLE = 10000n;
const BPS_IN_PERCENT = 100;
// Seconds
const OFFER_REVIEW_EXPIRY_MARGIN = 10;
const MS_IN_SECOND = 1000;
// Nanotons. As in the Android app, Gram Earnings are offered only if 0.1 Gram stays for fees: the withdrawal itself
// arrives without its network fee, and a purchase not prepared yet has no fee estimate.
const EARNINGS_FEE_RESERVE = 100_000_000n;

type StateProps = {
  recipient?: ApiPeer;
  walletTransfer?: TabState['walletTransfer'];
  balance?: bigint;
  gaslessInfo?: ApiWalletGaslessInfo;
  tonUsdRate?: number;
  currency: string;
  currencyRate?: number;
  hasSigningWallet: boolean;
  hasLocalSecret?: boolean;
  hasAppPasscode?: boolean;
  isFixedSaleEnabled?: boolean;
  isOfferInactive?: boolean;
};

const GiftWalletOperationModal = ({
  modal, recipient, walletTransfer, balance, gaslessInfo, hasSigningWallet, hasLocalSecret, hasAppPasscode,
  isFixedSaleEnabled, isOfferInactive, tonUsdRate, currency, currencyRate,
}: OwnProps & StateProps) => {
  const {
    closeGiftWalletOperationModal, sendGiftWalletOperation, clearWalletTransfer, clearGiftWalletSaleTransfer,
    closeGiftInfoModal, closeGiftModal, loadGiftWalletOperation,
    closeGiftTransferModal, openWalletModal, openGiftOnchainOfferDeclineModal, showNotification,
    loadGiftWalletEarnings, openGiftWalletEarningsPasswordStep, clearGiftWalletEarningsError,
    clearGiftWalletEarningsWithdrawal, withdrawGiftWalletEarnings, openSettingsScreen,
  } = getActions();

  const lang = useLang();
  const dialogRef = useRef<HTMLDivElement>();

  const isOpen = Boolean(modal);
  const renderingModal = useCurrentOrPrev(modal);
  const renderingRecipient = useCurrentOrPrev(recipient);
  const [isNotEnoughOpen, openNotEnough, closeNotEnough] = useFlag();
  const [isEarningsOpen, openEarnings, closeEarnings] = useFlag();

  const {
    gift, operation, price, message, deposit, sale, isLoading, error, errorKey, saleTransfer, isGaslessRefused,
    earningsAmount, earningsWithdrawal,
  } = renderingModal || {};

  // A transfer uses the send status of the wallet. A sale uses its own send status.
  const sendFlow = operation === 'transfer' ? walletTransfer : saleTransfer;

  // The passcode and the cloud password are asked as in the wallet, on screens of their own
  const navigation = useWalletNavigation(WalletScreen.Collectible);
  const credentials = useWalletCredentials({
    navigation, hasLocalSecret, hasAppPasscode, walletTransfer, giftWalletSaleTransfer: saleTransfer,
  });
  const isPasscodeStep = navigation.screen === WalletScreen.Passcode;
  const isCredentialsStep = isPasscodeStep || navigation.screen === WalletScreen.Password;
  const earningsStatus = earningsWithdrawal?.status;
  const isEarningsPasswordStep = earningsStatus === 'password' || earningsStatus === 'pending';
  const isEarningsWaiting = earningsStatus === 'waiting';

  const handleHeightChange = useLastCallback((prevHeight: number, nextHeight: number) => {
    const dialog = dialogRef.current!;
    // A centered dialog moves by half the height change; the observer supplies both sizes before paint
    animateShift(dialog, 0, (nextHeight - prevHeight) / 2, ANIMATION_DURATION);
    const content = dialog.querySelector<HTMLElement>('.modal-content')!;
    animateHeightReveal(dialog, content, prevHeight, nextHeight, ANIMATION_DURATION);
  });
  const hasPreview = operation === 'buy' || operation === 'offer' || operation === 'acceptOffer';
  // The withdrawal text arrives with the prepared transaction, so that dialog grows as well
  const isHeightAnimated = hasPreview || operation === 'cancelOffer';
  useHeightChange(
    dialogRef, handleHeightChange, !isOpen || isCredentialsStep || isEarningsPasswordStep || !isHeightAnimated,
  );

  const isSending = sendFlow?.status === 'pending';
  const isGasless = sale ? getIsWalletGiftSaleGasless(gaslessInfo, sale, isGaslessRefused) : false;
  const fee = deposit?.fee ?? sale?.fee;
  // The wallet keeps the same reserve before it sends, see `sendTonTransfer` and `sendWalletGiftSale`
  const cost = deposit ? getBatchTransferCost([deposit], fee)
    : sale ? getWalletGiftSaleCost(sale, fee, isGasless) : undefined;
  const canUseEarnings = operation === 'buy' || operation === 'offer';
  const isPreparationShort = canUseEarnings && error === 'INSUFFICIENT_FUNDS';
  const preparationBalance = renderingModal?.preparationBalance;
  // The server does not prepare a purchase the wallet cannot pay for, so its price is the least the wallet needs
  const neededAmount = cost ?? price;
  // A wallet refused although it holds the price lacks the fees, counted as 0.1 Gram as in the Android app
  const shortAmount = isPreparationShort && preparationBalance !== undefined && price !== undefined
    && preparationBalance >= price ? price + EARNINGS_FEE_RESERVE : neededAmount;
  const hasBalanceChanged = isPreparationShort && balance !== preparationBalance;
  const isInsufficient = isPreparationShort || (cost !== undefined && balance !== undefined && cost > balance);
  const isPrepared = Boolean(deposit || sale);
  // Without a wallet on this device there is nothing to sign with
  const isWalletMissing = balance === undefined;
  const isEarningsLoading = canUseEarnings && isInsufficient && earningsAmount === undefined && !earningsWithdrawal;
  // As in the Android app, a purchase follows the lot, since the server may prepare it as a Fragment sale. Other
  // operations follow the prepared sale and, until it loads, the gift or the config.
  const isFixedSale = operation === 'buy' ? gift?.isFixedSale
    : sale ? sale.isFixedSale : gift?.isOnchainSale ? gift.isFixedSale : isFixedSaleEnabled;
  // A sold or delisted gift, and a lot moved to Fragment when buying for another peer, stay so on every retry
  const unavailableLangKey = operation !== 'buy' || !gift ? undefined
    : !getIsOnchainGiftLot(gift) ? 'ErrorStarGiftOnchainNotForSale'
      : renderingModal?.recipientId && !gift.isFixedSale ? 'GiftOnchainErrorNotGiftable' : undefined;
  // The messages that the wallet sends. If the relayer pays the fee, these are the gasless messages.
  const attachedMessages = sale && (isGasless && sale.gaslessMessages ? sale.gaslessMessages : sale.messages);

  const tableData = useMemo(() => {
    if (!gift || !operation || operation === 'transfer') return undefined;

    const rows: TableData = [];
    const attachedAmount = attachedMessages ? getMessagesAmount(attachedMessages) : undefined;

    function renderTonAmount(nanos: bigint) {
      return formatTonAsIcon(lang, formatTonNumber(lang, nanos), { withWrapper: true });
    }

    function renderPriceWithFiat(nanos: bigint) {
      const fiatPrice = formatTonInFiat(nanos, tonUsdRate, currency, currencyRate, lang.code);

      return (
        <span className={styles.price}>
          {renderTonAmount(nanos)}
          {fiatPrice && <span className={styles.fiat}>{`(~${fiatPrice})`}</span>}
        </span>
      );
    }

    function pushContractFeeRow(includedAmount: bigint) {
      if (attachedAmount === undefined || attachedAmount <= includedAmount) return;

      rows.push([lang('GiftWalletContractFee'), renderTonAmount(attachedAmount - includedAmount)]);
    }

    function pushAttributeRows(giftAttributes: ReturnType<typeof getGiftAttributes>) {
      for (const [key, attribute] of [
        ['GiftAttributeModel', giftAttributes?.model],
        ['GiftAttributeSymbol', giftAttributes?.pattern],
        ['GiftAttributeBackdrop', giftAttributes?.backdrop],
      ] as const) {
        if (!attribute) continue;

        rows.push([
          lang(key),
          <span className={styles.attribute}>
            <span>{attribute.name}</span>
            <GiftRarityBadge rarity={attribute.rarity} />
          </span>,
        ]);
      }
    }

    // As in the Android app, the TON attached to accepting and withdrawing are not shown; the balance check counts them
    if (operation === 'cancelOffer') return undefined;

    function pushPlatformFeeRow(platformFee: bigint, feeBps: number) {
      if (!platformFee) return;

      rows.push([
        lang('GiftOnchainOfferRowFee'),
        <span className={styles.price}>
          {renderTonAmount(platformFee)}
          <BadgeButton>{`${lang.number(feeBps / BPS_IN_PERCENT)}%`}</BadgeButton>
        </span>,
      ]);
    }

    if (operation === 'offer') {
      if (price === undefined) return undefined;

      const feeBps = gift.feeBps ?? 0;
      const platformFee = getPlatformFee(price, feeBps);
      const expiresAt = sale?.offerExpiresAt;

      rows.push([lang('GiftOnchainOfferRowYourOffer'), renderTonAmount(price - platformFee)]);
      pushPlatformFeeRow(platformFee, feeBps);
      const shownValue = attachedAmount !== undefined
        ? roundUpBigInt(attachedAmount, GIFT_ONCHAIN_OFFER_DISPLAY_STEP_NANOS) : price;
      if (shownValue > price) {
        rows.push([lang('GiftWalletContractFee'), renderTonAmount(shownValue - price)]);
      }
      rows.push([lang('GiftOnchainOfferRowYouPay'), renderTonAmount(shownValue)]);
      rows.push([lang('GiftOnchainRowYouReceive'), lang('GiftUnique', { title: gift.title, number: gift.number })]);
      rows.push([
        lang('GiftOnchainOfferRowExpires'),
        expiresAt
          ? formatCalendarDate(lang, secondsToDate(expiresAt), { variant: 'absolute', withTime: true })
          : isLoading
            ? <Skeleton width={FEE_SKELETON_WIDTH} height={FEE_SKELETON_HEIGHT} variant="rounded-rect" inline />
            : NO_VALUE,
      ]);

      return rows;
    }

    if (operation === 'acceptOffer') {
      if (price === undefined) return undefined;

      const feeBps = gift.feeBps ?? 0;
      const platformFee = getPlatformFee(price, feeBps);

      rows.push([lang('TitlePrice'), renderPriceWithFiat(price)]);
      pushPlatformFeeRow(platformFee, feeBps);
      rows.push([lang('GiftOnchainRowYouReceive'), renderTonAmount(price - platformFee)]);
      pushAttributeRows(getGiftAttributes(gift));
      rows.push([
        lang('GiftInfoAvailability'),
        lang('GiftInfoIssued', { issued: gift.issuedCount, total: gift.totalCount }),
      ]);

      return rows;
    }

    if (operation === 'buy') {
      if (price !== undefined) {
        rows.push([lang('TitlePrice'), renderPriceWithFiat(price)]);
        pushContractFeeRow(price);
      }

      if (renderingRecipient) {
        rows.push([lang('WalletTransactionRecipient'), getPeerTitle(lang, renderingRecipient)]);
        if (message?.text) {
          rows.push([
            lang('Message'),
            <span className={styles.message} dir="auto">{renderTextWithEntities(message)}</span>,
          ]);
        }
      } else {
        rows.push([lang('GiftOnchainRowYouReceive'), lang('GiftUnique', { title: gift.title, number: gift.number })]);
      }

      pushAttributeRows(getGiftAttributes(gift));

      return rows;
    }

    // A table cell lays out its children with flex, which drops the space before the ticker of `ExpandableTonAmount`
    if (price !== undefined && operation !== 'unlist') {
      rows.push([lang('TitlePrice'), formatTonTextFromNanos(lang, price)]);
    }

    const contractFee = attachedAmount !== undefined
      ? formatTonTextFromNanos(lang, attachedAmount, true)
      : isLoading
        ? <Skeleton width={FEE_SKELETON_WIDTH} height={FEE_SKELETON_HEIGHT} variant="rounded-rect" inline />
        : NO_VALUE;

    rows.push([lang('GiftWalletContractFee'), contractFee]);

    return rows;
  }, [lang, gift, operation, price, message, attachedMessages, isLoading, renderingRecipient, sale,
    tonUsdRate, currency, currencyRate]);

  // As in the wallet, a request already out keeps the window until the answer lands, or its outcome would be lost
  const handleClose = useLastCallback(() => {
    if (isSending) return;

    closeGiftWalletOperationModal();
    // Clear `walletTransfer` only for a transfer. During a sale, it belongs to the send form of the wallet.
    if (operation === 'transfer') clearWalletTransfer();
    credentials.drop();
    navigation.reset();
    closeNotEnough();
    closeEarnings();
  });

  // The operation went to the chain, so the windows that led to it close too, as after an off-chain sale
  const isQueued = sendFlow?.status === 'queued';
  useEffect(() => {
    if (!isOpen || !isQueued) return;

    handleClose();
    closeGiftTransferModal();
    closeGiftInfoModal();
    closeGiftModal();
  }, [isOpen, isQueued]);

  useEffect(() => {
    if (!isOpen || !isOfferInactive || isSending || isQueued) return;

    handleClose();
    showNotification({ message: { key: 'GiftOnchainOfferErrorInactive' } });
  }, [isOpen, isOfferInactive, isSending, isQueued]);

  const shouldPrepare = isOpen && hasSigningWallet && !modal?.walletAddress;
  useEffect(() => {
    if (shouldPrepare) loadGiftWalletOperation();
  }, [shouldPrepare]);

  useEffect(() => {
    if (isOpen && isEarningsLoading) loadGiftWalletEarnings();
  }, [isOpen, isEarningsLoading]);

  // Gram from Gram Earnings, a top-up or a corrected stale balance make a purchase the wallet was short for worth
  // preparing again. An open earnings alert keeps the state it offers until it closes.
  useEffect(() => {
    if (isOpen && hasBalanceChanged && !earningsWithdrawal && !isEarningsOpen) {
      loadGiftWalletOperation({ shouldRefresh: true });
    }
  }, [isOpen, hasBalanceChanged, earningsWithdrawal, isEarningsOpen]);

  // After the relayer refused, the next try is paid. The password screen closes, so the user sees the fee and
  // confirms it again.
  const isGaslessRefusal = sendFlow?.status === 'error' && sendFlow.error === 'GASLESS_UNAVAILABLE';
  const returnToConfirmation = useLastCallback(() => {
    credentials.drop();
    navigation.reset();
    // The error goes, but the window keeps the paid quote, so the next passcode screen is not closed again
    clearGiftWalletSaleTransfer();
  });
  useEffect(() => {
    if (isGaslessRefusal && isCredentialsStep) returnToConfirmation();
  }, [isGaslessRefusal, isCredentialsStep]);

  // Back from the passcode or the password leads to the confirmation, as in the wallet
  const handleCredentialsBack = useLastCallback(() => {
    if (isSending) return;

    // Only the status of this window is cleared. The wallet keeps the statuses of its own forms.
    credentials.drop();
    navigation.back();
    if (operation === 'transfer') {
      clearWalletTransfer();
    } else {
      clearGiftWalletSaleTransfer();
    }
  });

  // The recipient picker is a native dialog too, and it would cover the Receive screen of the wallet
  const handleTopUp = useLastCallback(() => {
    handleClose();
    closeGiftTransferModal();
    openWalletModal({ shouldOpenReceive: true });
  });

  const handleDeclineClick = useLastCallback(() => {
    if (isSending) return;

    openGiftOnchainOfferDeclineModal({ messageId: renderingModal!.offerMessageId!, gift: gift!, amount: price! });
  });

  // As in the Android app, the review closes shortly before the offer expires, so a sale is not signed too late
  const offerExpiresAt = operation === 'acceptOffer' ? sale?.offerExpiresAt : undefined;
  const closeBeforeExpiryDelay = isOpen && offerExpiresAt
    ? Math.max((offerExpiresAt - OFFER_REVIEW_EXPIRY_MARGIN - getServerTime()) * MS_IN_SECOND, 0) : undefined;
  useTimeout(() => {
    if (isSending) return;

    handleClose();
    showNotification({ message: { key: 'GiftOnchainOfferStatusExpired' } });
  }, closeBeforeExpiryDelay);

  const handleConfirm = useLastCallback(() => {
    if (unavailableLangKey) {
      handleClose();
      return;
    }

    if (isWalletMissing) {
      handleClose();
      openWalletModal();
      return;
    }

    if (isInsufficient) {
      // The server withdraws all of Gram Earnings at once
      if (earningsAmount && balance + earningsAmount >= neededAmount! + EARNINGS_FEE_RESERVE) {
        openEarnings();
      } else {
        openNotEnough();
      }
      return;
    }

    if (error || errorKey) {
      loadGiftWalletOperation({ shouldRefresh: true });
      return;
    }

    credentials.ask({
      intent: operation === 'transfer' ? 'send' : 'giftSale',
      isSigning: true,
      run: ({ password, passcode }) => sendGiftWalletOperation({ password, passcode, isGasless }),
    });
  });

  const handleEarningsProceed = useLastCallback(() => {
    closeEarnings();
    // A balance that changed while the alert was open is enough to confirm, or the purchase is prepared again for it
    if (hasBalanceChanged || !isInsufficient) return;

    openGiftWalletEarningsPasswordStep();
  });

  const handleEarningsPasswordSubmit = useLastCallback((password: string) => {
    withdrawGiftWalletEarnings({ password });
  });

  // A withdrawal already out keeps the step until the answer lands
  const handleEarningsPasswordClose = useLastCallback(() => {
    if (earningsStatus === 'pending') return;

    clearGiftWalletEarningsWithdrawal();
  });

  const handleSetUpPassword = useLastCallback(() => {
    handleClose();
    closeGiftInfoModal();
    closeGiftModal();
    openSettingsScreen({ screen: SettingsScreens.TwoFaDisabled });
  });

  if (!gift || !operation) return undefined;

  const giftTitle = lang('GiftUnique', { title: gift.title, number: gift.number });
  const isBusy = isLoading || isSending || isEarningsLoading || isEarningsWaiting;

  function renderStatus() {
    if (unavailableLangKey) return lang(unavailableLangKey);

    if (isEarningsWaiting) return lang('GiftWalletEarningsMoving');

    if (errorKey) return lang.withRegular(errorKey);

    if (error) return lang(error === 'SEND_FAILED' ? 'ErrorTransactionCreation' : WALLET_ERROR_LANG_KEYS[error]);

    // After the relayer refused, the next try is paid, so the window shows the fee. A toast already shows the error.
    if (sendFlow?.status === 'error' && sendFlow.error && sendFlow.error !== 'GASLESS_UNAVAILABLE') {
      return lang(WALLET_ERROR_LANG_KEYS[sendFlow.error]);
    }

    if (!isPrepared || isGasless) return undefined;

    if (fee === undefined) return lang('WalletSendFeeUnavailable');

    return lang(
      'WalletSendNetworkFee',
      { amount: <ExpandableTonAmount nanos={fee} withTicker /> },
      { withNodes: true },
    );
  }

  function renderText() {
    const amount = price !== undefined ? <ExpandableTonAmount nanos={price} withTicker /> : undefined;

    switch (operation) {
      case 'transfer':
        return lang('GiftTransferConfirmDescriptionFree', {
          gift: giftTitle,
          peer: renderingRecipient ? getPeerTitle(lang, renderingRecipient) : '',
        }, { withNodes: true, withMarkdown: true });
      case 'buy':
        return lang(isFixedSale ? 'GiftOnchainBuyConfirmTextFixed' : 'GiftOnchainBuyConfirmText', {
          gift: giftTitle,
          amount,
        }, { withNodes: true, withMarkdown: true });
      case 'offer':
        return lang('GiftOnchainOfferConfirmText', { gift: giftTitle }, {
          withNodes: true, withMarkdown: true,
        });
      case 'acceptOffer':
        return lang('GiftOnchainOfferSellText', { gift: giftTitle, amount }, { withNodes: true, withMarkdown: true });
      case 'cancelOffer': {
        if (!sale || price === undefined) return undefined;

        // An estimate, as in the Android app: the card shows the refund and the fine that the chain executed
        const fine = sale.offerFine && sale.offerFine > 0n ? sale.offerFine : 0n;
        const refund = getBigIntMax(price - fine, 0n);
        return fine
          ? lang('GiftOnchainOfferWithdrawFine', {
            fine: formatTonTextFromNanos(lang, fine),
            amount: formatTonTextFromNanos(lang, refund),
          }, { withNodes: true, withMarkdown: true })
          : lang('GiftOnchainOfferWithdrawRefund', {
            amount: formatTonTextFromNanos(lang, refund),
          }, { withNodes: true, withMarkdown: true });
      }
      case 'list':
        return lang(isFixedSale ? 'GiftWalletListFixedText' : 'GiftWalletListFragmentText', {
          gift: giftTitle, amount,
        }, { withNodes: true, withMarkdown: true });
      case 'changePrice':
        return lang('GiftWalletChangePriceText', { gift: giftTitle, amount }, { withNodes: true, withMarkdown: true });
      default:
        return lang(isFixedSale ? 'GiftWalletUnlistText' : 'GiftWalletUnlistFragmentText');
    }
  }

  function renderTitle() {
    switch (operation) {
      case 'buy':
        return lang('GiftOnchainBuyConfirmTitle');
      case 'offer':
        return lang('GiftOnchainOfferConfirmTitle');
      case 'acceptOffer':
        return lang('GiftOnchainOfferSellTitle');
      case 'cancelOffer':
        return lang('GiftOnchainOfferWithdrawTitle');
      case 'transfer':
        return undefined;
      case 'list':
        return lang('GiftWalletListTitle');
      case 'changePrice':
        return lang('GiftWalletChangePriceTitle');
      default:
        return lang('GiftWalletUnlistTitle', { gift: giftTitle });
    }
  }

  function renderConfirmLabel() {
    if (unavailableLangKey) return lang('Close');
    if (isWalletMissing) return lang('WalletTransactionOpenWallet');
    if ((error && !isPreparationShort) || errorKey) return lang('Retry');

    switch (operation) {
      case 'buy':
        return lang('GiftOnchainBuyConfirmButton');
      case 'offer':
        return lang('GeneralConfirm');
      case 'acceptOffer':
        return lang('GiftOnchainOfferSellButton');
      case 'cancelOffer':
        return sale?.offerFine
          ? lang('GiftOnchainOfferWithdrawFor', { amount: formatTonTextFromNanos(lang, sale.offerFine) })
          : lang('GiftOnchainOfferWithdraw');
      case 'transfer':
        return lang('GiftTransferConfirmButtonFree');
      case 'list':
        return lang(isFixedSale ? 'GiftWalletFixedPrice' : 'GiftWalletFragment');
      case 'changePrice':
        return lang('GiftWalletChangePriceTitle');
      default:
        return lang('GiftInfoUnlist');
    }
  }

  const credentialsError = sendFlow?.status === 'error' && sendFlow.error
    ? lang(WALLET_ERROR_LANG_KEYS[sendFlow.error])
    : undefined;

  return (
    <>
      <ConfirmDialog
        className={isHeightAnimated ? styles.animatedHeight : undefined}
        dialogRef={dialogRef}
        isOpen={isOpen && !isCredentialsStep && !isEarningsPasswordStep}
        title={renderTitle()}
        noDefaultTitle={operation === 'transfer'}
        confirmLabel={(
          <>
            {renderConfirmLabel()}
            {isBusy && <Spinner className={styles.spinner} />}
          </>
        )}
        isConfirmDisabled={isBusy || (!unavailableLangKey && ((!isWalletMissing && !isPrepared && !error && !errorKey)
          || ((operation === 'buy' || operation === 'offer') && price === undefined)))}
        cancelLabel={operation === 'acceptOffer' ? lang('GiftOnchainOfferDecline') : undefined}
        confirmHandler={handleConfirm}
        cancelHandler={operation === 'acceptOffer' ? handleDeclineClick : undefined}
        onClose={handleClose}
      >
        {operation === 'transfer' && renderingRecipient && (
          <GiftTransferPreview peer={renderingRecipient} gift={gift} />
        )}
        {hasPreview && (
          <div className={styles.purchasePreview}>
            <GiftItemStar gift={gift} hideBadge noClickable />
          </div>
        )}
        <p className={operation === 'cancelOffer' ? styles.multilineText : undefined}>{renderText()}</p>
        {tableData && <TableInfo className={styles.table} tableData={tableData} />}
        {operation === 'offer' && <p className={styles.hint}>{lang('GiftOnchainOfferRefundHint')}</p>}
        <div className={styles.status}>{renderStatus()}</div>
      </ConfirmDialog>
      <Modal
        isOpen={isOpen && isCredentialsStep}
        title={lang(isPasscodeStep ? 'WalletPasscodeTitle' : 'CheckPasswordTitle')}
        hasCloseButton
        isSlim
        isNativeDialog
        onClose={handleCredentialsBack}
      >
        <WalletPasswordScreen
          isActive={isCredentialsStep}
          isPasscode={isPasscodeStep}
          isLoading={isSending}
          error={credentialsError}
          onSubmit={isPasscodeStep ? credentials.handlePasscodeSubmit : credentials.handlePasswordSubmit}
          onClearError={credentials.handlePasswordErrorClear}
        />
      </Modal>
      <ConfirmDialog
        isOpen={isNotEnoughOpen}
        title={lang('GiftWalletNotEnoughTitle')}
        text={shortAmount !== undefined
          ? lang(operation === 'buy' || operation === 'offer' ? 'GiftWalletBuyHint'
            : operation === 'transfer' ? 'GiftWalletTransferHint' : 'GiftWalletFeeHint', {
            amount: formatTonTextFromNanos(lang, shortAmount),
          })
          : undefined}
        confirmLabel={lang('GiftWalletTopUp')}
        confirmHandler={handleTopUp}
        onClose={closeNotEnough}
      />
      <ConfirmDialog
        isOpen={isEarningsOpen}
        title={lang('GiftWalletEarningsTitle')}
        confirmLabel={lang('GiftWalletEarningsProceed')}
        confirmHandler={handleEarningsProceed}
        onClose={closeEarnings}
      >
        {Boolean(earningsAmount) && (
          <p>
            {lang('GiftWalletEarningsText', {
              amount: formatTonTextFromNanos(lang, earningsAmount, true),
            }, { withNodes: true, withMarkdown: true })}
          </p>
        )}
      </ConfirmDialog>
      <Modal
        isOpen={isOpen && isEarningsPasswordStep}
        title={lang('TwoStepVerification')}
        hasCloseButton
        isSlim
        isNativeDialog
        onClose={handleEarningsPasswordClose}
      >
        <PasswordStep
          submitLabel={lang('GiftWalletEarningsProceed')}
          passwordError={earningsWithdrawal?.passwordErrorKey && lang.withRegular(earningsWithdrawal.passwordErrorKey)}
          isLoading={earningsStatus === 'pending'}
          shouldResetValue={isEarningsPasswordStep}
          noPasswordText={lang('GramWithdrawNoPassword')}
          onClearError={clearGiftWalletEarningsError}
          onSetUpPassword={handleSetUpPassword}
          onSubmit={handleEarningsPasswordSubmit}
        />
      </Modal>
    </>
  );
};

function getPlatformFee(price: bigint, feeBps: number) {
  return price * BigInt(feeBps) / BPS_IN_WHOLE;
}

export default memo(withGlobal<OwnProps>(
  (global, { modal }): Complete<StateProps> => {
    const tabState = selectTabState(global);

    return {
      recipient: modal?.recipientId ? selectPeer(global, modal.recipientId) : undefined,
      walletTransfer: tabState.walletTransfer,
      balance: global.wallet?.state?.balance,
      gaslessInfo: global.wallet?.gaslessInfo,
      tonUsdRate: global.appConfig.tonUsdRate,
      currency: selectWalletCurrency(global),
      currencyRate: selectWalletCurrencyRate(global),
      hasSigningWallet: Boolean(selectWalletAddress(global) && selectWalletPublicKey(global)),
      hasLocalSecret: global.wallet?.hasLocalSecret,
      hasAppPasscode: global.passcode.hasPasscode,
      isFixedSaleEnabled: global.appConfig.isStarGiftFixedSaleEnabled,
      isOfferInactive: selectIsGiftOfferInactive(global, modal),
    };
  },
)(GiftWalletOperationModal));
