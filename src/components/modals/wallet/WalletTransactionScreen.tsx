import {
  memo, useEffect, useMemo, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiPeer, ApiWalletTransaction } from '../../../api/types';
import type StandaloneDiamond from '../../../lib/diamond/standalone';

import { TURN_DURATION } from '../../../lib/diamond/model';
import { getPeerFullTitle } from '../../../global/helpers/peers';
import { formatWalletProviderName, getWalletGiftMoveKey } from '../../../global/helpers/wallet';
import {
  selectTabState, selectWalletCounterparty, selectWalletCurrency, selectWalletCurrencyRate,
} from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import { copyTextToClipboard } from '../../../util/clipboard';
import { convertTonFromNanos, formatTonInFiat } from '../../../util/formatCurrency';
import { formatDateTime, secondsToDate } from '../../../util/localization/dateFormat';
import { formatTonNumber } from '../../../util/localization/format';
import { formatAddressInGroups } from '../../../util/tonAddress';
import renderText from '../../common/helpers/renderText';
import { getWalletOnchainGiftActionKey, getWalletOnchainGiftActionText } from './helpers/onchainGiftActions';
import useDiamondLens from './useDiamondLens';
import useDiamondThrow from './useDiamondThrow';

import useClickable from '../../../hooks/useClickable';
import useFlag from '../../../hooks/useFlag';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Avatar from '../../common/Avatar';
import BadgeButton from '../../common/BadgeButton';
import GramIcon from '../../common/icons/GramIcon';
import Button from '../../ui/Button';
import TableInfo, { type TableData } from '../common/TableInfo';
import ExpandableTonAmount from './ExpandableTonAmount';
import WalletCollectibleImage from './WalletCollectibleImage';
import WalletDiamond from './WalletDiamond';
import WalletFeesInfoDialog from './WalletFeesInfoDialog';
import WalletStandaloneDiamond from './WalletStandaloneDiamond';

import styles from './WalletTransactionScreen.module.scss';

import KeyIcon from '../../../assets/wallet-key.svg';

type OwnProps = {
  transaction: ApiWalletTransaction;
  // The whole modal when a transfer is opened from a chat
  isRoot?: boolean;
  onDecryptComment: NoneToVoidFunction;
  // With `userId`, the form opens on the user's current address rather than the one in the record
  onSend?: (recipient: string, userId?: string) => void;
  onOpenWallet: NoneToVoidFunction;
};

type StateProps = {
  currency: string;
  tonUsdRate?: number;
  currencyRate?: number;
  counterparty?: ApiPeer;
  decryptedComment?: string;
  isDecryptingComment?: boolean;
  freeTransfersPerDay?: number;
};

type AddressCellOwnProps = {
  address: string;
};

type DomainCellOwnProps = {
  domain: string;
};

const DIAMOND_SIZE = 120;
// Room for the held diamond to grow and swing past its size
const DIAMOND_CANVAS_SIZE = 260;
const DIAMOND_GROWTH = 1;
const DIAMOND_SPIN = (2 * Math.PI) / TURN_DURATION;

const WalletTransactionScreen = ({
  transaction, isRoot, currency, tonUsdRate, currencyRate, counterparty, decryptedComment, isDecryptingComment,
  freeTransfersPerDay, onDecryptComment, onSend, onOpenWallet,
}: OwnProps & StateProps) => {
  const { loadWalletUserAddresses } = getActions();
  const lang = useLang();

  const rootRef = useRef<HTMLDivElement>();
  const diamondSlotRef = useRef<HTMLDivElement>();
  const diamondFaceRef = useRef<HTMLDivElement>();
  const diamondRef = useRef<StandaloneDiamond>();

  const [isFeesInfoOpen, openFeesInfo, closeFeesInfo] = useFlag();
  const [isDiamondReady, setIsDiamondReady] = useState(false);

  const {
    isIncoming, peer, amount, timestamp, comment, encryptedComment, fee, isGasless, isKeyChange, isPending,
    isFailed, collectible,
  } = transaction;

  useEffect(() => {
    if (peer.type === 'address') {
      loadWalletUserAddresses({ addresses: [peer.address] });
    }
  }, [peer]);

  // The hint about the daily free transfers belongs where the relayer paid
  const isFeeFree = Boolean(isGasless);
  const canShowFeesInfo = isFeeFree && Boolean(freeTransfersPerDay);
  const fiatFee = fee !== undefined
    ? formatTonInFiat(fee, tonUsdRate, currency, currencyRate, lang.code, { isPrecise: true })
    : undefined;

  const tableData = useMemo(() => {
    const rows: TableData = [];

    // A provider paid from an address that is not theirs, and a key change moved no money
    const canSendTo = Boolean(onSend) && !isKeyChange && (peer.type === 'user' || peer.type === 'address');
    const sendToAddress = canSendTo ? peer.address : undefined;
    const sendButton = (recipient: string, userId?: string) => (
      <BadgeButton onClick={() => onSend!(recipient, userId)}>{lang('WalletSend')}</BadgeButton>
    );

    const peerLabel = lang(isIncoming ? 'WalletTransactionSender' : 'WalletTransactionRecipient');
    const domain = 'address' in peer ? peer.domain : undefined;

    if (counterparty) {
      rows.push([
        peerLabel,
        <span className={styles.peer}>
          <Avatar peer={counterparty} size="small" />
          <span className={styles.peerText}>{renderText(getPeerFullTitle(lang, counterparty))}</span>
          {sendToAddress && sendButton(sendToAddress, peer.type === 'user' ? peer.userId : undefined)}
        </span>,
      ]);

      if (domain) {
        rows.push([lang('WalletTransactionDomain'), <DomainCell domain={domain} />]);
      }
    } else if (peer.type === 'telegramGift') {
      rows.push([peerLabel, lang('Telegram')]);
    } else if (domain) {
      // The button sends to the address behind the domain, which the form takes without resolving it again
      rows.push([
        peerLabel,
        <span className={styles.peer}>
          <DomainCell domain={domain} />
          {sendToAddress && sendButton(sendToAddress)}
        </span>,
      ]);
    }

    if (peer.type === 'onramp') {
      rows.push([lang('WalletTransactionProvider'), formatWalletProviderName(peer.providerName)]);
    }

    if ('address' in peer) {
      rows.push([
        lang('WalletTransactionAddress'),
        <span className={styles.peer}>
          <AddressCell address={peer.address} />
          {sendToAddress && !counterparty && !domain && sendButton(sendToAddress)}
        </span>,
      ]);
    }

    if (fee !== undefined && !isIncoming) {
      rows.push([
        lang('WalletTransactionFee'),
        <span className={styles.fee}>
          <GramIcon className={styles.feeIcon} />
          {isFeeFree ? lang('WalletTransactionFeeFree') : (
            <>
              {formatTonNumber(lang, fee)}
              {fiatFee && <span className={styles.fiatFee}>{` ~ ${fiatFee}`}</span>}
            </>
          )}
          {canShowFeesInfo && (
            <Button
              round
              size="tiny"
              color="translucent-primary"
              className={styles.feeInfoButton}
              iconName="help"
              ariaLabel={lang('WalletNetworkFeesTitle')}
              onClick={openFeesInfo}
            />
          )}
        </span>,
      ]);
    }

    rows.push([lang('WalletTransactionDate'), formatDateTime(
      lang,
      secondsToDate(timestamp),
      { date: 'short', time: 'short' },
    )]);

    const commentText = decryptedComment ?? comment;

    if (commentText) {
      rows.push([lang('WalletTransactionComment'), renderText(commentText)]);
    } else if (encryptedComment) {
      rows.push([
        lang('WalletTransactionComment'),
        <Button
          isText
          size="tiny"
          className={buildClassName(styles.decryptButton, 'no-upper-case')}
          isLoading={isDecryptingComment}
          onClick={onDecryptComment}
        >
          {lang('WalletCommentEncrypted')}
        </Button>,
      ]);
    }

    return rows;
  }, [
    counterparty, peer, isIncoming, isKeyChange, fee, fiatFee, isFeeFree, timestamp, comment, lang, decryptedComment,
    encryptedComment, isDecryptingComment, canShowFeesInfo, onDecryptComment, onSend,
  ]);

  // The grown diamond does not reach the amount, so there is nothing to see through it
  const holdDiamond = useDiamondLens(
    diamondRef,
    {
      blockRef: rootRef,
      slotRef: diamondSlotRef,
      gemFaceRef: diamondFaceRef,
      size: DIAMOND_SIZE,
      growth: DIAMOND_GROWTH,
    },
    isDiamondReady,
  );
  const diamondThrow = useDiamondThrow(diamondRef, holdDiamond);

  const diamondFallback = useMemo(() => <WalletDiamond size={DIAMOND_SIZE} />, []);

  const fiatAmount = formatTonInFiat(amount, tonUsdRate, currency, currencyRate, lang.code);
  const giftMoveKey = getWalletGiftMoveKey(transaction);
  const giftActionText = peer.type === 'onchainGift'
    ? getWalletOnchainGiftActionText(lang, peer.action, amount) ?? lang(getWalletOnchainGiftActionKey(peer.action))
    : undefined;
  const giftStatus = giftActionText ?? (giftMoveKey && lang(giftMoveKey));

  const sign = amount === 0n ? '' : isIncoming ? '+' : '−';

  function renderAmount() {
    return (
      <>
        <div className={buildClassName(styles.amount, isIncoming && styles.positive)}>
          {lang('GramAmountText', {
            amount: (
              <span className={styles.amountValue}>
                {sign}
                <ExpandableTonAmount nanos={amount} fractionClassName={styles.amountFraction} />
              </span>
            ),
          }, { withNodes: true, pluralValue: convertTonFromNanos(amount) })}
        </div>
        {fiatAmount && <div className={styles.fiat}>{fiatAmount}</div>}
      </>
    );
  }

  // Show the status for a transfer with an NFT too. Without it, a failed purchase looks successful.
  function renderProgress() {
    if (!isPending && !isFailed) return undefined;

    return (
      <div className={buildClassName(styles.status, isFailed && styles.failed)}>
        {lang(isFailed ? 'WalletTransactionFailed' : 'WalletTransactionSending')}
      </div>
    );
  }

  return (
    <div ref={rootRef} className={styles.root}>
      {isKeyChange ? (
        <>
          <div className={styles.keyIcon}>
            <img src={KeyIcon} alt="" draggable={false} className={styles.keyIconImage} />
          </div>
          <div className={styles.title}>{lang('WalletTransactionKeyChange')}</div>
        </>
      ) : collectible ? (
        <>
          <WalletCollectibleImage collectible={collectible} isFull className={styles.collectible} />
          <div className={styles.title}>{collectible.name ?? lang('WalletCollectibleTitle')}</div>
          {/* A market action with the gift can move Grams too, such as an offer and its refund */}
          {peer.type === 'onchainGift' && amount !== 0n && renderAmount()}
          {giftStatus && <div className={styles.status}>{giftStatus}</div>}
          {renderProgress()}
        </>
      ) : (
        <>
          {/* The diamond stays invisible until it loads, so the wrapper reserves its space and the amount does not jump */}
          <div ref={diamondSlotRef} className={styles.diamond}>
            <div ref={diamondFaceRef}>
              <WalletStandaloneDiamond
                diamondRef={diamondRef}
                size={DIAMOND_SIZE}
                canvasSize={DIAMOND_CANVAS_SIZE}
                speed={DIAMOND_SPIN}
                palette="regular"
                fallback={diamondFallback}
                onReadyChange={setIsDiamondReady}
              />
            </div>
            {isDiamondReady && (
              <div
                className={styles.diamondHandle}
                onPointerDown={diamondThrow.handlePointerDown}
                onPointerMove={diamondThrow.handlePointerMove}
                onPointerUp={diamondThrow.handlePointerUp}
                onPointerCancel={diamondThrow.handlePointerUp}
              />
            )}
          </div>
          {renderAmount()}
          {giftActionText && <div className={styles.status}>{giftActionText}</div>}
          {renderProgress()}
        </>
      )}
      <TableInfo tableData={tableData} className={styles.table} />
      {canShowFeesInfo && (
        <WalletFeesInfoDialog
          isOpen={isFeesInfoOpen}
          fiatFee={fee ? fiatFee : undefined}
          freeTransfersPerDay={freeTransfersPerDay}
          onClose={closeFeesInfo}
        />
      )}
      {isRoot && (
        <Button className={styles.openWalletButton} pill onClick={onOpenWallet}>
          {lang('WalletTransactionOpenWallet')}
        </Button>
      )}
    </div>
  );
};

const DomainCell = ({ domain }: DomainCellOwnProps) => {
  return <span className={buildClassName(styles.peerText, styles.domain)}>{domain}</span>;
};

const AddressCell = ({ address }: AddressCellOwnProps) => {
  const { showNotification } = getActions();

  const handleClick = useLastCallback(() => {
    copyTextToClipboard(address);
    showNotification({ message: { key: 'WalletAddressCopied' } });
  });

  const clickableProps = useClickable<HTMLSpanElement>(handleClick);

  return (
    <span className={styles.address} {...clickableProps}>
      {formatAddressInGroups(address)}
    </span>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { transaction }): Complete<StateProps> => {
    const { peer } = transaction;
    const decryption = selectTabState(global).walletCommentDecryption;

    return {
      currency: selectWalletCurrency(global),
      tonUsdRate: global.appConfig.tonUsdRate,
      currencyRate: selectWalletCurrencyRate(global),
      counterparty: selectWalletCounterparty(global, peer),
      decryptedComment: global.wallet?.decryptedComments?.[transaction.id],
      isDecryptingComment: decryption?.transactionId === transaction.id && decryption.status === 'pending',
      freeTransfersPerDay: global.appConfig.walletGaslessDailyTransfers,
    };
  },
)(WalletTransactionScreen));
