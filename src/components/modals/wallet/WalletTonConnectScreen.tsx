import {
  memo, useMemo, useState,
} from '../../../lib/teact/teact';
import { addExtraClass, removeExtraClass } from '../../../lib/teact/teact-dom';
import { getActions, getGlobal, withGlobal } from '../../../global';

import type { ApiUser } from '../../../api/types';
import type { ApiMessageActionGramTransfer } from '../../../api/types/messageActions';
import type {
  ApiTonConnectEmulatedAction, ApiTonConnectEmulatedActionType, ApiTonConnectReview, ApiTonConnectTransaction,
} from '../../../api/types/wallet';
import type { TabState } from '../../../global/types';
import type { RegularLangKey } from '../../../types/language';

import { TON_CONNECT_MANIFEST_CONTENT_ERROR_CODE } from '../../../config';
import { requestMeasure, requestMutation } from '../../../lib/fasterdom/fasterdom';
import { getMainUsername, getUserFullName } from '../../../global/helpers';
import { WALLET_ERROR_LANG_KEYS } from '../../../global/helpers/wallet';
import { selectCanAnimateInterface, selectWalletCurrency, selectWalletCurrencyRate } from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import { copyTextToClipboard } from '../../../util/clipboard';
import { formatTonInFiat } from '../../../util/formatCurrency';
import { animateShift } from '../../../util/layoutChangeAnimation';
import { formatJettonAmount, formatTonTextFromNanos } from '../../../util/localization/format';
import { getServerTime } from '../../../util/serverTime';
import { shortenAddress } from '../../../util/tonAddress';
import { getMessagesAmount } from '../../../util/walletTransferCost';
import renderText from '../../common/helpers/renderText';
import { sampleFrames } from './helpers/motion';

import useInterval from '../../../hooks/schedulers/useInterval';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Avatar from '../../common/Avatar';
import Icon from '../../common/icons/Icon';
import GramTransfer from '../../middle/message/actions/GramTransfer';
import Button from '../../ui/Button';
import Skeleton from '../../ui/placeholder/Skeleton';
import Spinner from '../../ui/Spinner';
import Transition from '../../ui/Transition';
import ExpandableTonAmount from './ExpandableTonAmount';
import WalletAppIcon from './WalletAppIcon';
import WalletNoticeScreen, { WalletNoticeActions } from './WalletNoticeScreen';
import Control, { ControlDescription, ControlLabel } from '@gili/layout/Control';
import Interactive from '@gili/layout/Interactive';
import Island, { IslandDescription, IslandTitle } from '@gili/layout/Island';

import modalStyles from '../../gili/modal/Modal.module.scss';
import walletStyles from './WalletModal.module.scss';
import styles from './WalletTonConnectScreen.module.scss';

type OwnProps = {
  flow?: TabState['walletTonConnect'];
  // The bot of a widget's call, which stands for the dApp
  bot?: ApiUser;
  // False while the window shields a widget's call from the tap that opened it
  isArmed: boolean;
  onUnlock: NoneToVoidFunction;
  onConfirm: NoneToVoidFunction;
  onDecline: NoneToVoidFunction;
};

type StateProps = {
  tonUsdRate?: number;
  currency: string;
  currencyRate?: number;
};

type AppHostOwnProps = {
  url?: string;
};

type TransferMessage = ApiTonConnectTransaction['messages'][number];

type RequestedActionProps = {
  action: ApiTonConnectEmulatedAction;
  message: TransferMessage;
};

type TransferActionProps = {
  action: ApiTonConnectEmulatedAction;
  message?: TransferMessage;
  isAttachedGrams?: boolean;
};

const ADDRESS_EDGE_LENGTH = 6;
const REVEAL_DURATION = 220;
const REVEAL_TIMING = { duration: REVEAL_DURATION, easing: 'ease' };
const activeReveals = new WeakMap<HTMLElement, Animation>();
const CLOCK_INTERVAL = 1000;
const EMULATED_ACTION_KEYS: Record<ApiTonConnectEmulatedActionType, RegularLangKey> = {
  withdraw: 'WalletConnectActionWithdraw',
  deposit: 'WalletConnectActionDeposit',
  transfer: 'WalletConnectActionTransfer',
  excess: 'WalletConnectActionExcess',
  callContract: 'WalletConnectActionCallContract',
  deployContract: 'WalletConnectActionDeployContract',
  nftTransfer: 'WalletConnectActionCollectible',
  jettonTransfer: 'WalletConnectActionToken',
  jettonBurn: 'WalletConnectActionBurn',
  unknown: 'WalletConnectActionUnknown',
};
const REVIEW_ISSUE_KEYS: Record<NonNullable<ApiTonConnectReview['issue']>, RegularLangKey> = {
  assetUnavailable: 'WalletConnectAssetMissing',
  mismatch: 'WalletConnectMismatch',
  unavailable: 'WalletTransactionSimulationFailed',
  failed: 'WalletConnectEmulationFailed',
  incomplete: 'WalletConnectEmulationIncomplete',
};
const DIGITS_REGEX = /^\d+$/;

const WalletTonConnectScreen = ({
  flow, bot, isArmed, tonUsdRate, currency, currencyRate, onUnlock, onConfirm, onDecline,
}: OwnProps & StateProps) => {
  const { showNotification } = getActions();

  const lang = useLang();

  const [now, setNow] = useState(getServerTime);
  const {
    session, connectRequest, request, preview, error, status, isDeclining, widget,
  } = flow || {};
  const requestExpires = preview?.expires ?? request?.expires;
  const expires = requestExpires === undefined ? undefined
    : Math.min(requestExpires, preview?.transaction?.validUntil ?? requestExpires);
  const isExpired = expires !== undefined && expires <= now;
  useInterval(() => setNow(getServerTime()), expires && !isExpired ? CLOCK_INTERVAL : undefined);

  // An answered request keeps its spinner while the dialog fades out
  const isLoading = status === 'pending' || status === 'done';
  const isClosed = session?.isClosed || session?.isClosing;
  const manifest = session?.manifest;
  // Only the bot of the message speaks for a widget, never anything the widget says about itself
  const name = (widget && getUserFullName(lang, bot)) || manifest?.name || lang('WalletConnectApp');
  const botUsername = bot && getMainUsername(bot);
  // A connection shows the host the manifest came from, since the manifest's own `url` is whatever the dApp wrote
  const appUrl = connectRequest?.manifestUrl ?? manifest?.url;
  const hasManifestError = Boolean(session?.manifestError);

  const review = preview?.review;
  const signData = preview?.signData;
  const isSignMessage = preview?.request.method === 'signMessage';
  const canUnlock = Boolean(request && !preview && !isExpired);
  // A widget's call shows its buttons while the preview loads, so the island keeps its size when it arrives
  const isPreviewLoading = Boolean(widget && isLoading && !preview);
  const canDecline = Boolean(session || widget) && !isClosed && !isExpired;
  const canConfirm = !isClosed && !isExpired && !hasManifestError
    && (Boolean(connectRequest && manifest) || Boolean(signData) || review?.canConfirm);
  const errorKey = session?.manifestError === TON_CONNECT_MANIFEST_CONTENT_ERROR_CODE ? 'WalletConnectManifestInvalid'
    : hasManifestError ? 'WalletConnectManifestError'
      : isClosed ? 'WalletConnectSessionClosed'
        : isExpired ? 'WalletConnectExpired' : error ? WALLET_ERROR_LANG_KEYS[error] : undefined;
  const blindData = signData?.type === 'binary' ? signData.bytes
    : signData?.type === 'cell' ? signData.cell : undefined;
  // A widget's call names its method before the preview does
  const isSignRequest = Boolean(signData) || widget?.call.method === 'signData';
  const transaction = preview?.transaction;
  // A widget's call carries its transaction, so the card shows while the preview estimates the fee
  const transfer = useMemo(() => {
    const shown = transaction
      ?? (widget?.call.method === 'sendTransaction' ? readCallTransaction(widget.call.params) : undefined);
    return shown && buildTransferCard(shown);
  }, [transaction, widget]);
  const recipientCount = transfer?.recipientCount ?? 0;
  const shouldShowCard = !review || (review.actions.length === 1 && review.actions[0].type === 'withdraw');
  const hasMissingMetadata = review && (
    review.actions.some(isMissingMetadata) || review.effects.some(isMissingMetadata)
  );
  const shouldShowEstimateNote = review && !review.issue && (
    review.effects.length > 0 || review.actions.some(isUncertainAsset)
  );
  const fiatFee = preview?.fee !== undefined
    ? formatTonInFiat(preview.fee, tonUsdRate, currency, currencyRate, lang.code, { isPrecise: true })
    : undefined;

  const handleCopyData = useLastCallback(() => {
    copyTextToClipboard(blindData!);
    showNotification({ message: { key: 'WalletConnectDataCopied' } });
  });

  const accessKey = connectRequest?.items.some(({ name: itemName }) => itemName === 'ton_proof')
    ? 'WalletConnectProofAccess' : 'WalletConnectAppAccess';
  const previewNotice = preview && !preview.transaction && !signData
    ? lang(preview.isInvalid ? 'WalletConnectInvalid' : 'WalletConnectUnsupported') : undefined;

  const isManifestLoading = isLoading && !manifest && !widget && !hasManifestError;
  // The skeleton, the locked request and its preview replace each other with a fade
  const contentKey = isManifestLoading ? 0 : request && !preview ? 1 : 2;

  return (
    <WalletNoticeScreen
      sticker={isManifestLoading
        ? <Skeleton variant="round" animation="fast-wave" className={styles.iconSkeleton} />
        : widget ? <Avatar peer={bot} size="jumbo" className={styles.botAvatar} />
          : <WalletAppIcon name={name} icon={manifest?.icon} isLarge />}
      title={isManifestLoading
        ? <Skeleton variant="rounded-rect" animation="fast-wave" className={styles.titleSkeleton} />
        : connectRequest ? lang('WalletConnectTitle')
          : isSignRequest ? lang('WalletConnectSignData')
            : transaction || widget ? lang('WalletConnectTransfer')
              : manifest ? lang('WalletConnectRequestTitle', { name }, { withNodes: true })
                : lang('WalletConnectRequest')}
      subtitle={isManifestLoading
        ? <Skeleton variant="rounded-rect" animation="fast-wave" className={styles.hostSkeleton} />
        : connectRequest ? <AppHost url={appUrl} />
          : (
            // Who asks: the bot with its username, or the app with the host its manifest came from
            <span className={styles.requester}>
              {(widget || manifest) && <span className={styles.requesterName}>{name}</span>}
              {widget
                ? botUsername && <span className={styles.username}>{`@${botUsername}`}</span>
                : <AppHost url={appUrl} />}
            </span>
          )}
      text={connectRequest ? lang(accessKey) : previewNotice}
      heroKey={isManifestLoading ? 0 : 1}
    >
      <Transition
        name="fade"
        activeKey={contentKey}
        shouldCleanup
        className={styles.content}
        slideClassName={styles.contentSlide}
      >
        {transfer && shouldShowCard && (
          <GramTransfer
            action={transfer.action}
            peerName={recipientCount > 1
              ? lang('WalletConnectRecipients', { count: recipientCount }, { pluralValue: recipientCount })
              : undefined}
            isOutgoing
            isRequest
          />
        )}
        {review && !shouldShowCard && (
          <Island className={styles.preview} role="group" aria-label={lang('WalletConnectPreview')}>
            {review.actions.map((action, index) => (
              <RequestedAction key={index} action={action} message={transaction!.messages[index]} />
            ))}
          </Island>
        )}
        {Boolean(review?.effects.length) && (
          <>
            <IslandTitle className={styles.dataTitle}>{lang('WalletConnectEffects')}</IslandTitle>
            <Island className={styles.preview}>
              {review.effects.map((action, index) => <TransferAction key={index} action={action} />)}
            </Island>
          </>
        )}
        {shouldShowEstimateNote && (
          <IslandDescription className={styles.estimateNote}>{lang('WalletConnectEstimateNote')}</IslandDescription>
        )}
        {review?.issue && (
          <IslandDescription className={buildClassName(styles.description, styles.dangerLabel)}>
            {lang(isSignMessage && review.canConfirm ? 'WalletConnectUnverified' : REVIEW_ISSUE_KEYS[review.issue])}
          </IslandDescription>
        )}
        {review?.hasUnknownCall && review.canConfirm && (
          <IslandDescription className={buildClassName(styles.description, styles.dangerLabel)}>
            {lang('WalletConnectUnknownCall')}
          </IslandDescription>
        )}
        {hasMissingMetadata && (
          <IslandDescription className={buildClassName(styles.description, styles.dangerLabel)}>
            {lang('WalletConnectNoMetadata')}
          </IslandDescription>
        )}
        {isSignMessage && canConfirm && transfer && (
          <IslandDescription className={styles.description}>
            {lang('WalletConnectBalanceNote', { amount: formatTonTextFromNanos(lang, transfer.action.amount) })}
          </IslandDescription>
        )}
        {signData && <IslandTitle className={styles.dataTitle}>{lang('WalletConnectData')}</IslandTitle>}
        {signData?.type === 'text' && (
          <Island>
            <div className={buildClassName(styles.signText, 'custom-scroll')}>{signData.text}</div>
          </Island>
        )}
        {blindData && (
          <Island>
            <Interactive clickable ripple onClick={handleCopyData}>
              <Control>
                <ControlLabel>{lang('WalletConnectBinaryData')}</ControlLabel>
                <ControlDescription className={styles.data}>{blindData}</ControlDescription>
              </Control>
            </Interactive>
          </Island>
        )}
        {signData && (
          <IslandDescription className={buildClassName(styles.description, blindData && styles.dangerLabel)}>
            {lang(blindData ? 'WalletConnectBlindSign' : 'WalletConnectReviewSign')}
          </IslandDescription>
        )}
        {transfer && !isSignMessage && (
          <IslandDescription className={styles.description}>
            {preview?.fee !== undefined
              ? lang('WalletConnectFee', {
                amount: (
                  <>
                    <ExpandableTonAmount nanos={preview.fee} withTicker />
                    {fiatFee && ` (~${fiatFee})`}
                  </>
                ),
              }, { withNodes: true })
              : lang(transaction ? 'WalletConnectFeeUnavailable' : 'WalletConnectFeeEstimating')}
          </IslandDescription>
        )}
        {errorKey && <div className={styles.error} role="alert">{lang(errorKey)}</div>}
        {(isManifestLoading || (isPreviewLoading && !transfer)) && <Spinner className={styles.spinner} />}
        {(canUnlock || canConfirm || isPreviewLoading || canDecline) && (
          <WalletNoticeActions>
            <Island className={styles.actions}>
              {canUnlock && (
                <Button pill isLoading={isLoading} disabled={isLoading} onClick={onUnlock}>
                  {lang('WalletConnectUnlock')}
                </Button>
              )}
              {(canConfirm || isPreviewLoading) && (
                <Button
                  pill
                  isLoading={isLoading && !isDeclining && !isPreviewLoading}
                  disabled={isLoading || !isArmed}
                  onClick={onConfirm}
                >
                  {lang(connectRequest ? 'WalletConnect'
                    : isSignRequest ? 'WalletConnectSignData' : isSignMessage ? 'WalletConnectSign' : 'GeneralConfirm')}
                </Button>
              )}
              {canDecline && (
                <Button
                  pill
                  color="translucent"
                  isLoading={isLoading && isDeclining}
                  disabled={isLoading}
                  onClick={onDecline}
                >
                  {lang(connectRequest ? 'Cancel' : 'SuggestedPostDecline')}
                </Button>
              )}
            </Island>
          </WalletNoticeActions>
        )}
      </Transition>
    </WalletNoticeScreen>
  );
};

// The globe stands in for a verification badge, which the server does not report
export const AppHost = memo(({ url }: AppHostOwnProps) => {
  const host = getHost(url);
  if (!host) return undefined;

  return (
    <span className={styles.host}>
      <Icon name="web" className={styles.hostIcon} />
      {host}
    </span>
  );
});

function isMissingMetadata({ asset, assetAmount }: ApiTonConnectEmulatedAction) {
  return asset && (!asset.name || (assetAmount !== undefined && asset.decimals === undefined));
}

function isUncertainAsset({ isToSelf, isUnconfirmed }: ApiTonConnectEmulatedAction) {
  return isToSelf || isUnconfirmed;
}

const RequestedAction = memo(({ action, message }: RequestedActionProps) => {
  const attachedGrams = useMemo<ApiTonConnectEmulatedAction>(() => ({
    type: 'callContract', address: message.address, amount: message.amount, isOutgoing: true,
  }), [message]);

  if (!action.asset) return <TransferAction action={action} message={message} />;

  const assetRow = <TransferAction key="asset" action={action} />;
  const gramRow = <TransferAction key="gram" action={attachedGrams} message={message} isAttachedGrams />;

  // The contract may keep the Grams and move no asset, so they lead unless the asset is seen leaving the wallet
  return <>{isUncertainAsset(action) ? [gramRow, assetRow] : [assetRow, gramRow]}</>;
});

const TransferAction = memo(({
  action, message, isAttachedGrams,
}: TransferActionProps) => {
  const lang = useLang();
  const {
    type, amount, address, asset, assetAmount, isOutgoing, comment, isToSelf, isUnconfirmed,
  } = action;
  const isIncoming = type === 'deposit' || isOutgoing === false;
  const sign = isIncoming ? '+' : (isOutgoing || type === 'withdraw') && !isToSelf ? '−' : '';
  const tokenAmount = assetAmount !== undefined && (asset?.decimals === undefined
    ? lang('WalletConnectRawUnits', { amount: formatJettonAmount(lang, assetAmount, 0) }, {
      pluralValue: Number(assetAmount),
    })
    : formatJettonAmount(lang, assetAmount, asset.decimals));
  const titleKey = isAttachedGrams ? 'WalletConnectSendToContract'
    : type === 'jettonTransfer' && isOutgoing && !isToSelf ? 'WalletConnectActionSend' : EMULATED_ACTION_KEYS[type];
  const addressLabel = !isAttachedGrams && (isOutgoing === undefined || type === 'callContract')
    ? lang('WalletTransactionAddress')
    : lang(isOutgoing ? 'WalletTransactionRecipient' : 'WalletTransactionSender');
  const title = (
    <span className={styles.line}>
      {lang(titleKey)}
      {amount && (
        <bdi className={styles.amount} dir="ltr">
          {BigInt(amount) > 0n && sign}
          {formatTonTextFromNanos(lang, BigInt(amount))}
        </bdi>
      )}
      {(tokenAmount || asset?.name) && (
        <bdi className={styles.amount} dir="ltr">
          {tokenAmount && assetAmount !== '0' && sign}
          {tokenAmount}
          {asset?.name && <bdi>{` ${asset.name}`}</bdi>}
        </bdi>
      )}
    </span>
  );

  if (!message && !asset && !address) return <div className={styles.row}>{title}</div>;

  return (
    <details className={styles.row}>
      <summary className={styles.summary} onClick={handleSummaryClick}>
        <span className={styles.summaryText}>
          {title}
          {address && (
            <span className={styles.shortAddress}>
              {`${addressLabel} · `}
              <bdi>{isToSelf ? lang('WalletConnectOwnWallet') : shortenAddress(address, ADDRESS_EDGE_LENGTH)}</bdi>
            </span>
          )}
          {asset && (
            <span className={styles.shortAddress}>
              {`${lang('WalletConnectAssetAddress')} · `}
              <bdi>{shortenAddress(asset.address, ADDRESS_EDGE_LENGTH)}</bdi>
            </span>
          )}
          {isUnconfirmed && <span className={styles.info}>{lang('WalletConnectAssetUnverified')}</span>}
          {message?.stateInit && <span className={styles.info}>{lang('WalletConnectStateInit')}</span>}
          {comment && (
            <span className={styles.comment}>
              {`${lang('WalletTransactionComment')}: `}
              {renderText(comment)}
            </span>
          )}
        </span>
        <Icon name="down" className={styles.chevron} />
      </summary>
      <div className={buildClassName(styles.message, 'allow-selection')}>
        {address && <AddressField label={addressLabel} address={address} />}
        {asset && <AddressField label={lang('WalletConnectAssetAddress')} address={asset.address} />}
        {asset?.collection && <AddressField label={lang('WalletConnectCollection')} address={asset.collection} />}
        {message && <ContractData message={message} />}
      </div>
    </details>
  );
});

function handleSummaryClick(e: React.MouseEvent<HTMLElement>) {
  const summary = e.currentTarget;
  if (!selectCanAnimateInterface(getGlobal())
    || summary.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const row = summary.closest<HTMLElement>(`.${styles.row}`)!;
  const preview = row.parentElement!;
  const panel = row.closest<HTMLElement>(`.${modalStyles.panel}`)!;
  const slide = row.closest<HTMLElement>(`.${walletStyles.slide}`)!;
  const prevPanelHeight = panel.getBoundingClientRect().height;
  const prevHeight = preview.offsetHeight;
  const prevScroll = slide.scrollTop;
  const summaryBottom = summary.offsetTop + summary.offsetHeight;

  // The native summary toggles after the click, before the next measure pass
  requestMeasure(() => {
    if (!row.isConnected) return;

    const height = preview.offsetHeight;
    const delta = prevHeight - height;
    if (!delta || !height) return;

    const scale = prevPanelHeight / panel.offsetHeight;
    const scrollDelta = slide.scrollTop - prevScroll;
    const content = row.closest<HTMLElement>(`.${walletStyles.slideContent}`)!;
    const header = panel.querySelector<HTMLElement>(`.${walletStyles.header}`);
    const chevron = summary.querySelector(`.${styles.chevron}`);

    requestMutation(() => {
      if (scale !== 1) {
        panel.animate({ transform: [`scaleY(${scale})`, 'none'] }, REVEAL_TIMING);

        // Counter-scale the text from the top edge of the centered panel
        const frames = sampleFrames(REVEAL_DURATION, (_, t) => ({
          transformOrigin: 'top', transform: `scaleY(${1 / (scale + (1 - scale) * t)})`,
        }));
        content.animate(frames, REVEAL_TIMING);
        header?.animate(frames, REVEAL_TIMING);
      }

      if (scrollDelta) animateShift(content, 0, scrollDelta, REVEAL_DURATION);
      preview.animate({ transform: [`scaleY(${prevHeight / height})`, 'none'] }, {
        ...REVEAL_TIMING, pseudoElement: '::before', composite: 'add',
      });

      for (const element of [row, preview]) {
        for (let next = element.nextElementSibling; next; next = next.nextElementSibling) {
          animateShift(next as HTMLElement, 0, delta, REVEAL_DURATION);
        }
      }

      const reveal = row.animate({ clipPath: [`inset(0 0 ${-delta}px)`, 'inset(0)'] }, REVEAL_TIMING);
      hideScrollbarDuringReveal(slide, reveal);

      if (chevron) {
        chevron.animate({ rotate: [delta < 0 ? '-180deg' : '180deg', '0deg'] }, REVEAL_TIMING);
        animateAddresses(row, delta < 0, summaryBottom);
      }
    });
  });
}

function hideScrollbarDuringReveal(slide: HTMLElement, reveal: Animation) {
  activeReveals.set(slide, reveal);
  addExtraClass(slide, styles.revealing);

  const restore = () => requestMutation(() => {
    if (activeReveals.get(slide) !== reveal) return;

    activeReveals.delete(slide);
    removeExtraClass(slide, styles.revealing);
  });
  reveal.onfinish = restore;
  reveal.oncancel = restore;
}

function animateAddresses(row: HTMLElement, isOpening: boolean, summaryBottom: number) {
  if (isOpening) {
    row.querySelector(`.${styles.message}`)?.animate({ opacity: [0, 1] }, REVEAL_TIMING);
    return;
  }

  row.querySelectorAll(`.${styles.shortAddress}`).forEach((address) => {
    address.animate({ opacity: [0, 0, 1] }, REVEAL_TIMING);
  });

  // Keep the outgoing details visible outside the collapsed layout while the card shrinks
  if (CSS.supports('selector(::details-content)')) {
    row.animate({
      contentVisibility: ['visible', 'visible'],
      top: [`${summaryBottom}px`, `${summaryBottom}px`],
      opacity: [1, 0],
    }, { ...REVEAL_TIMING, duration: REVEAL_DURATION / 2, pseudoElement: '::details-content' });
  }
}

function AddressField({ label, address }: { label: string; address: string }) {
  return (
    <Control>
      <ControlLabel>{label}</ControlLabel>
      <ControlDescription className={styles.data}><bdi dir="ltr">{address}</bdi></ControlDescription>
    </Control>
  );
}

function ContractData({ message }: { message: TransferMessage }) {
  const lang = useLang();

  return (
    <>
      {message.payload && message.comment === undefined && (
        <details open={!message.asset}>
          <summary onClick={handleSummaryClick}>{lang('WalletConnectContractData')}</summary>
          <div className={styles.data}>{message.payload}</div>
        </details>
      )}
      {message.stateInit && (
        <Control>
          <ControlLabel>{lang('WalletConnectStateInit')}</ControlLabel>
          <ControlDescription className={styles.data}>{message.stateInit}</ControlDescription>
        </Control>
      )}
    </>
  );
}

// The card shows the whole batch: its total, and its recipient or how many there are
function buildTransferCard({ messages }: ApiTonConnectTransaction) {
  const action: ApiMessageActionGramTransfer = {
    mediaType: 'action',
    type: 'gramTransfer',
    amount: getMessagesAmount(messages),
    peerAddress: messages[0].address,
    transactionId: '',
    comment: messages.length === 1 ? messages[0].comment : undefined,
  };

  return { action, recipientCount: new Set(messages.map(({ address }) => address)).size };
}

// The call as the widget made it, which the framework checked for shape: its messages, without their comments yet
function readCallTransaction(params: object): ApiTonConnectTransaction | undefined {
  const { messages } = params as { messages?: { address?: unknown; amount?: unknown }[] };
  if (!Array.isArray(messages) || !messages.length) return undefined;

  const isValid = messages.every((message) => (
    typeof message?.address === 'string' && typeof message.amount === 'string' && DIGITS_REGEX.test(message.amount)
  ));
  return isValid ? { messages: messages as ApiTonConnectTransaction['messages'] } : undefined;
}

export function getHost(url?: string) {
  try {
    return new URL(url!).hostname;
  } catch {
    return undefined;
  }
}

export default memo(withGlobal<OwnProps>((global): Complete<StateProps> => ({
  tonUsdRate: global.appConfig.tonUsdRate,
  currency: selectWalletCurrency(global),
  currencyRate: selectWalletCurrencyRate(global),
}))(WalletTonConnectScreen));
