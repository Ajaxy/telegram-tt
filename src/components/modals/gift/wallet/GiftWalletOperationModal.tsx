import { memo, useEffect, useMemo, useRef } from '../../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../../global';

import type { ApiPeer, ApiWalletGaslessInfo } from '../../../../api/types';
import type { TabState } from '../../../../global/types';
import type { TableData } from '../../common/TableInfo';
import { WalletScreen } from '../../wallet/types';

import { getPeerTitle } from '../../../../global/helpers/peers';
import {
  getIsOnchainGiftLot, getIsWalletGiftSaleGasless, WALLET_ERROR_LANG_KEYS,
} from '../../../../global/helpers/wallet';
import {
  selectPeer,
  selectTabState,
  selectWalletAddress,
  selectWalletCurrency,
  selectWalletCurrencyRate,
  selectWalletPublicKey,
} from '../../../../global/selectors';
import { formatTonInFiat } from '../../../../util/formatCurrency';
import { animateHeightReveal, animateShift } from '../../../../util/layoutChangeAnimation';
import { formatTonAsIcon, formatTonNumber, formatTonTextFromNanos } from '../../../../util/localization/format';
import { getBatchTransferCost, getMessagesAmount, getWalletGiftSaleCost } from '../../../../util/walletTransferCost';
import { getGiftAttributes } from '../../../common/helpers/gifts';
import { renderTextWithEntities } from '../../../common/helpers/renderTextWithEntities';
import useWalletCredentials from '../../wallet/useWalletCredentials';
import useWalletNavigation from '../../wallet/useWalletNavigation';

import useCurrentOrPrev from '../../../../hooks/useCurrentOrPrev';
import useFlag from '../../../../hooks/useFlag';
import useHeightChange from '../../../../hooks/useHeightChange';
import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';

import GiftTransferPreview from '../../../common/gift/GiftTransferPreview';
import GiftRarityBadge from '../../../common/GiftRarityBadge';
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
};

const GiftWalletOperationModal = ({
  modal, recipient, walletTransfer, balance, gaslessInfo, hasSigningWallet, hasLocalSecret, hasAppPasscode,
  isFixedSaleEnabled, tonUsdRate, currency, currencyRate,
}: OwnProps & StateProps) => {
  const {
    closeGiftWalletOperationModal, sendGiftWalletOperation, clearWalletTransfer, clearGiftWalletSaleTransfer,
    closeGiftInfoModal, closeGiftModal, loadGiftWalletOperation,
    closeGiftTransferModal, openWalletModal,
  } = getActions();

  const lang = useLang();
  const dialogRef = useRef<HTMLDivElement>();

  const isOpen = Boolean(modal);
  const renderingModal = useCurrentOrPrev(modal);
  const renderingRecipient = useCurrentOrPrev(recipient);
  const [isNotEnoughOpen, openNotEnough, closeNotEnough] = useFlag();

  const {
    gift, operation, price, message, deposit, sale, isLoading, error, errorKey, saleTransfer, isGaslessRefused,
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

  const handleHeightChange = useLastCallback((prevHeight: number, nextHeight: number) => {
    const dialog = dialogRef.current!;
    // A centered dialog moves by half the height change; the observer supplies both sizes before paint
    animateShift(dialog, 0, (nextHeight - prevHeight) / 2, ANIMATION_DURATION);
    const content = dialog.querySelector<HTMLElement>('.modal-content')!;
    animateHeightReveal(dialog, content, prevHeight, nextHeight, ANIMATION_DURATION);
  });
  useHeightChange(dialogRef, handleHeightChange, !isOpen || isCredentialsStep || operation !== 'buy');

  const isSending = sendFlow?.status === 'pending';
  const isGasless = sale ? getIsWalletGiftSaleGasless(gaslessInfo, sale, isGaslessRefused) : false;
  const fee = deposit?.fee ?? sale?.fee;
  // The wallet keeps the same reserve before it sends, see `sendTonTransfer` and `sendWalletGiftSale`
  const cost = deposit ? getBatchTransferCost([deposit], fee)
    : sale ? getWalletGiftSaleCost(sale, fee, isGasless) : undefined;
  const isInsufficient = cost !== undefined && balance !== undefined && cost > balance;
  const isPrepared = Boolean(deposit || sale);
  // Without a wallet on this device there is nothing to sign with
  const isWalletMissing = balance === undefined;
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

    if (operation === 'buy') {
      if (price !== undefined) {
        const fiatPrice = formatTonInFiat(price, tonUsdRate, currency, currencyRate, lang.code);
        rows.push([
          lang('TitlePrice'),
          <span className={styles.price}>
            {formatTonAsIcon(lang, formatTonNumber(lang, price), { withWrapper: true })}
            {fiatPrice && <span className={styles.fiat}>{`(~${fiatPrice})`}</span>}
          </span>,
        ]);

        if (attachedAmount !== undefined && attachedAmount > price) {
          rows.push([
            lang('GiftWalletContractFee'),
            formatTonAsIcon(lang, formatTonNumber(lang, attachedAmount - price), { withWrapper: true }),
          ]);
        }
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

      const attributes = getGiftAttributes(gift);
      for (const [key, attribute] of [
        ['GiftAttributeModel', attributes?.model],
        ['GiftAttributeSymbol', attributes?.pattern],
        ['GiftAttributeBackdrop', attributes?.backdrop],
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
  }, [lang, gift, operation, price, message, attachedMessages, isLoading, renderingRecipient,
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

  const shouldPrepare = isOpen && hasSigningWallet && !modal?.walletAddress;
  useEffect(() => {
    if (shouldPrepare) loadGiftWalletOperation();
  }, [shouldPrepare]);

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

    if (error || errorKey) {
      loadGiftWalletOperation({ shouldRefresh: true });
      return;
    }

    if (isInsufficient) {
      openNotEnough();
      return;
    }

    credentials.ask({
      intent: operation === 'transfer' ? 'send' : 'giftSale',
      isSigning: true,
      run: ({ password, passcode }) => sendGiftWalletOperation({ password, passcode, isGasless }),
    });
  });

  if (!gift || !operation) return undefined;

  const giftTitle = lang('GiftUnique', { title: gift.title, number: gift.number });
  const isBusy = isLoading || isSending;

  function renderStatus() {
    if (unavailableLangKey) return lang(unavailableLangKey);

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
    if (error || errorKey) return lang('Retry');

    switch (operation) {
      case 'buy':
        return lang('GiftOnchainBuyConfirmButton');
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
        className={operation === 'buy' ? styles.animatedHeight : undefined}
        dialogRef={dialogRef}
        isOpen={isOpen && !isCredentialsStep}
        title={renderTitle()}
        noDefaultTitle={operation === 'transfer'}
        confirmLabel={(
          <>
            {renderConfirmLabel()}
            {isBusy && <Spinner className={styles.spinner} />}
          </>
        )}
        isConfirmDisabled={isBusy || (!unavailableLangKey && ((!isWalletMissing && !isPrepared && !error && !errorKey)
          || (operation === 'buy' && price === undefined)))}
        confirmHandler={handleConfirm}
        onClose={handleClose}
      >
        {operation === 'transfer' && renderingRecipient && (
          <GiftTransferPreview peer={renderingRecipient} gift={gift} />
        )}
        {operation === 'buy' && (
          <div className={styles.purchasePreview}>
            <GiftItemStar gift={gift} hideBadge noClickable />
          </div>
        )}
        <p>{renderText()}</p>
        {tableData && <TableInfo className={styles.table} tableData={tableData} />}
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
        text={cost !== undefined
          ? lang(operation === 'transfer' || operation === 'buy' ? 'GiftWalletTransferHint' : 'GiftWalletFeeHint', {
            amount: formatTonTextFromNanos(lang, cost),
          })
          : undefined}
        confirmLabel={lang('GiftWalletTopUp')}
        confirmHandler={handleTopUp}
        onClose={closeNotEnough}
      />
    </>
  );
};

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
    };
  },
)(GiftWalletOperationModal));
