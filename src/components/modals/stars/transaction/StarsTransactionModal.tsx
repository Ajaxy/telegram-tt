import { memo, useMemo, useRef } from '../../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../../global';

import type {
  ApiPeer,
  ApiStarsTransactionPeer, ApiSticker,
} from '../../../../api/types';
import type { TabState } from '../../../../global/types';
import { MediaViewerOrigin } from '../../../../types';

import { NNBSP, STARS_CURRENCY_CODE } from '../../../../config';
import { getMessageLink } from '../../../../global/helpers';
import {
  buildStarsTransactionCustomPeer,
  formatStarsTransactionAmount,
  getIsLocalTonWithdrawal,
  getIsTonWithdrawal,
  isNegativeAmount,
  shouldUseCustomPeer,
} from '../../../../global/helpers/payments';
import {
  selectCanPlayAnimatedEmojis,
  selectGiftStickerForStars,
  selectGiftStickerForTon,
  selectPeer,
} from '../../../../global/selectors';
import buildClassName from '../../../../util/buildClassName';
import { copyTextToClipboard } from '../../../../util/clipboard';
import { formatDateTime, secondsToDate } from '../../../../util/localization/dateFormat';
import { formatStarsAsIcon } from '../../../../util/localization/format';
import { formatPercent } from '../../../../util/text/textFormat';
import { getGiftAttributes, getStickerFromGift } from '../../../common/helpers/gifts';
import { getTransactionTitle } from '../helpers/transaction';

import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';
import usePrevious from '../../../../hooks/usePrevious';

import AnimatedIconFromSticker from '../../../common/AnimatedIconFromSticker';
import Avatar from '../../../common/Avatar';
import GramIcon from '../../../common/icons/GramIcon';
import Icon from '../../../common/icons/Icon';
import StarIcon from '../../../common/icons/StarIcon';
import InteractiveSparkles from '../../../common/InteractiveSparkles';
import SafeLink from '../../../common/SafeLink';
import TableInfoModal, { type TableData } from '../../common/TableInfoModal';
import UniqueGiftHeader from '../../gift/UniqueGiftHeader';
import PaidMediaThumb from './PaidMediaThumb';
import TonWithdrawalIcon from './TonWithdrawalIcon';

import styles from './StarsTransactionModal.module.scss';

const AVATAR_SPARKLES_CENTER_SHIFT = [0, -50] as const;

export type OwnProps = {
  modal: TabState['starsTransactionModal'];
};

type StateProps = {
  peer?: ApiPeer;
  canPlayAnimatedEmojis?: boolean;
  topSticker?: ApiSticker;
  paidMessageCommission?: number;
};

const StarsTransactionModal = ({
  modal,
  peer,
  canPlayAnimatedEmojis,
  topSticker,
  paidMessageCommission,
}: OwnProps & StateProps) => {
  const { showNotification, openMediaViewer, closeStarsTransactionModal } = getActions();

  const lang = useLang();

  const { transaction } = modal || {};
  const triggerSparklesRef = useRef<(() => void) | undefined>();

  const handleOpenMedia = useLastCallback(() => {
    const media = transaction?.extendedMedia;
    if (!media) return;

    openMediaViewer({
      origin: MediaViewerOrigin.StarsTransaction,
      standaloneMedia: media.flatMap((item) => Object.values(item)),
    });
  });

  const handleAvatarMouseMove = useLastCallback(() => {
    triggerSparklesRef.current?.();
  });

  const handleRequestAnimation = useLastCallback((animate: NoneToVoidFunction) => {
    triggerSparklesRef.current = animate;
  });

  const starModalData = useMemo(() => {
    if (!transaction) {
      return undefined;
    }

    const {
      giveawayPostId, photo, amount, isGiftUpgrade, isDropOriginalDetails, starGift, isGiftResale,
      starRefCommision,
    } = transaction;

    const gift = transaction?.starGift;
    const isUniqueGift = gift?.type === 'starGiftUnique';
    const sticker = transaction?.starGift ? getStickerFromGift(transaction.starGift) : topSticker;

    const giftAttributes = isUniqueGift ? getGiftAttributes(gift) : undefined;

    const customPeer = (transaction.peer && shouldUseCustomPeer(transaction)
      && buildStarsTransactionCustomPeer(transaction)) || undefined;

    const peerId = transaction.peer?.type === 'peer' ? transaction.peer.id : undefined;
    const toName = transaction.peer && lang(getStarsPeerTitleKey(transaction.peer));

    const title = getTransactionTitle(lang, transaction);
    const isWithdrawal = getIsTonWithdrawal(transaction);

    const messageLink = peer && transaction.messageId && !isGiftUpgrade && !isDropOriginalDetails
      ? getMessageLink(peer, undefined, transaction.messageId) : undefined;
    const giveawayMessageLink = peer && giveawayPostId ? getMessageLink(peer, undefined, giveawayPostId) : undefined;

    const media = transaction.extendedMedia;

    const mediaAmount = media?.length || 0;
    const areAllPhotos = media?.every((m) => !m.video);
    const areAllVideos = media?.every((m) => !m.photo);

    const mediaText = areAllPhotos ? lang('StarsTransferPhotos', { count: mediaAmount }, { pluralValue: mediaAmount })
      : areAllVideos ? lang('StarsTransferVideos', { count: mediaAmount }, { pluralValue: mediaAmount })
        : lang('Media', { count: mediaAmount }, { pluralValue: mediaAmount });

    const withdrawalStatus = transaction.isPending ? lang('WalletTransactionSending')
      : transaction.hasFailed ? lang('StarsFailed') : undefined;
    const description = isWithdrawal ? withdrawalStatus : transaction.description
      || ((isGiftUpgrade || isDropOriginalDetails) && starGift?.type === 'starGiftUnique' ? starGift.title : undefined)
      || (media ? mediaText : undefined);

    const shouldDisplayAvatar = !media && !sticker && !transaction.isPostsSearch && !isWithdrawal;
    const avatarPeer = !photo ? ((!shouldUseCustomPeer(transaction) && peer) || customPeer) : undefined;

    const uniqueGiftHeader = isUniqueGift && (
      <div className={buildClassName(styles.header, styles.uniqueGift)}>
        <UniqueGiftHeader
          backdropAttribute={giftAttributes!.backdrop!}
          patternAttribute={giftAttributes!.pattern!}
          modelAttribute={giftAttributes!.model!}
          title={gift.title}
          subtitle={lang('GiftInfoCollectible', { number: gift.number })}
          resellPrice={transaction.amount}
        />
      </div>
    );

    const amountColorClass = isNegativeAmount(amount) ? styles.negative : styles.positive;

    const regularHeader = (
      <div className={styles.header}>
        {media && (
          <PaidMediaThumb
            className={buildClassName(styles.mediaPreview, 'transaction-media-preview')}
            media={media}
            onClick={handleOpenMedia}
          />
        )}
        {!media && sticker && (
          <AnimatedIconFromSticker
            key={transaction.id}
            sticker={sticker}
            play={canPlayAnimatedEmojis}
            noLoop
          />
        )}
        {shouldDisplayAvatar && (
          <Avatar
            className={styles.avatar}
            peer={avatarPeer}
            webPhoto={photo}
            size="giant"
            onMouseMove={handleAvatarMouseMove}
          />
        )}
        {isWithdrawal && <TonWithdrawalIcon className={styles.withdrawalIcon} />}
        {!sticker && !transaction.isPostsSearch && !isWithdrawal && (
          <InteractiveSparkles
            className={buildClassName(styles.starsBackground)}
            color="gold"
            onRequestAnimation={handleRequestAnimation}
            centerShift={AVATAR_SPARKLES_CENTER_SHIFT}
          />
        )}
        {Boolean(title) && <h1 className={styles.title}>{title}</h1>}
        <p className={styles.description}>{description}</p>
        <span className={styles.amount}>
          <span className={amountColorClass}>
            {formatStarsTransactionAmount(lang, amount)}
          </span>
          {NNBSP}
          {amount.currency === STARS_CURRENCY_CODE && <StarIcon type="gold" size="adaptive" />}
          {amount.currency === 'TON' && (
            <GramIcon isMono className={buildClassName('in-text-icon', amountColorClass)} />
          )}
          {transaction.isRefund && (
            <p className={styles.refunded}>{lang('Refunded')}</p>
          )}
        </span>
        {Boolean(transaction.paidMessages && transaction.starRefCommision && paidMessageCommission) && (
          <p className={styles.description}>
            {lang(
              'PaidMessageTransactionDescription',
              { percent: formatPercent(paidMessageCommission! / 10) },
              {
                withNodes: true,
                withMarkdown: true,
              },
            )}
          </p>
        )}
      </div>
    );

    const tableData: TableData = [];

    if (transaction && starRefCommision && !transaction.paidMessages && !isGiftResale) {
      tableData.push([
        lang('StarsTransactionStarRefReasonTitle'),
        lang('StarsTransactionStarRefReasonProgram'),
      ]);
    }

    if (isGiftUpgrade) {
      tableData.push([
        lang('StarGiftReason'),
        lang('StarGiftReasonUpgrade'),
      ]);
    }

    if (isDropOriginalDetails) {
      tableData.push([
        lang('StarGiftReason'),
        lang('StarGiftReasonDropOriginalDetails'),
      ]);
    }

    if (isGiftResale) {
      tableData.push([
        lang('StarGiftReason'),
        isNegativeAmount(transaction.amount)
          ? lang('StarGiftSaleTransaction')
          : lang('StarGiftPurchaseTransaction'),
      ]);
    }

    let peerLabel;
    if (isGiftUpgrade) {
      peerLabel = lang('StarsTransactionGiftFrom');
    } else if (isNegativeAmount(amount) || transaction.isMyGift) {
      peerLabel = lang('StarsTransactionTo');
    } else if (transaction.starRefCommision && !transaction.paidMessages && !isGiftResale) {
      peerLabel = lang('StarsTransactionStarRefReasonMiniapp');
    } else if (peerId) {
      peerLabel = lang('StarTransactionFrom');
    } else {
      peerLabel = lang('StarsTransactionVia');
    }

    if (!isWithdrawal && !transaction.isPostsSearch && !isDropOriginalDetails && !transaction.isStarGiftAuctionBid) {
      tableData.push([
        peerLabel,
        peerId ? { chatId: peerId } : toName || '',
      ]);
    }

    if (transaction.starRefCommision && transaction.paidMessages
      && transaction.amount.currency === STARS_CURRENCY_CODE) {
      tableData.push([
        lang('PaidMessageTransactionTotal'),
        formatStarsAsIcon(lang,
          transaction.amount.amount / ((100 - transaction.starRefCommision) / 100),
          { asFont: false, className: styles.starIcon, withWrapper: true }),
      ]);
    }

    if (messageLink) {
      tableData.push([lang('StarsTransactionReactionPost'), <SafeLink url={messageLink} text={messageLink} />]);
    }

    if (giveawayMessageLink && transaction.amount.currency === STARS_CURRENCY_CODE) {
      tableData.push([lang('BoostReason'), <SafeLink url={giveawayMessageLink} text={lang('AttachGiveaway')} />]);
      tableData.push([
        lang('GiftInfoTitle'),
        lang('StarsAmountText', { amount: transaction.amount.amount }, { pluralValue: transaction.amount.amount }),
      ]);
    }

    if (transaction.id && !getIsLocalTonWithdrawal(transaction)) {
      tableData.push([
        lang('StarsTransactionId'),
        (
          <>
            <div
              className={styles.tid}
              onClick={() => {
                copyTextToClipboard(transaction.id!);
                showNotification({
                  message: {
                    key: 'StarsTransactionIDCopied',
                    options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
                  },
                });
              }}
            >
              {transaction.id}
            </div>
            <Icon className={styles.copyIcon} name="copy" />
          </>
        ),
      ]);
    }

    tableData.push([
      lang('StarsTransactionDate'),
      formatDateTime(lang, secondsToDate(transaction.date), { date: 'short', time: 'short' }),
    ]);

    if (transaction.isStarGiftAuctionBid && gift?.type === 'starGift' && gift.availabilityTotal) {
      tableData.push([
        lang('GiftInfoAvailability'),
        lang('GiftInfoAvailabilityValue', {
          count: gift.availabilityRemains || 0,
          total: gift.availabilityTotal,
        }, {
          pluralValue: gift.availabilityRemains || 0,
        }),
      ]);
    }

    const footer = (
      <span className={styles.footer}>
        {lang('StarsTransactionTOS', {
          link: <SafeLink url={lang('StarsTOSLink')} text={lang('CreditsSummaryOptionsAboutLink')} />,
        }, { withNodes: true })}
      </span>
    );

    return {
      header: isUniqueGift ? uniqueGiftHeader : regularHeader,
      tableData,
      footer,
    };
  }, [transaction, lang, peer, canPlayAnimatedEmojis, topSticker,
    paidMessageCommission, handleRequestAnimation]);

  const prevModalData = usePrevious(starModalData);
  const renderingModalData = starModalData || prevModalData;

  return (
    <TableInfoModal
      isOpen={Boolean(transaction)}
      className={styles.modal}
      isNativeDialog
      hasBackdrop={transaction?.starGift?.type === 'starGiftUnique'}
      header={renderingModalData?.header}
      tableData={renderingModalData?.tableData}
      footer={renderingModalData?.footer}
      buttonText={lang('OK')}
      onClose={closeStarsTransactionModal}
    />
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { modal }): Complete<StateProps> => {
    const peerId = modal?.transaction?.peer?.type === 'peer' && modal.transaction.peer.id;
    const peer = peerId ? selectPeer(global, peerId) : undefined;
    const paidMessageCommission = global.appConfig.starsPaidMessageCommissionPermille;

    const currencyAmount = modal?.transaction.amount;
    const starsGiftSticker = modal?.transaction.isGift
      ? (currencyAmount?.currency === STARS_CURRENCY_CODE ? selectGiftStickerForStars(global, currencyAmount?.amount)
        : selectGiftStickerForTon(global, currencyAmount?.amount)) : undefined;

    return {
      peer,
      canPlayAnimatedEmojis: selectCanPlayAnimatedEmojis(global),
      topSticker: starsGiftSticker,
      paidMessageCommission,
    };
  },
)(StarsTransactionModal));

function getStarsPeerTitleKey(peer: ApiStarsTransactionPeer) {
  switch (peer.type) {
    case 'appStore':
      return 'AppStore';
    case 'playMarket':
      return 'PlayMarket';
    case 'fragment':
      return 'Fragment';
    case 'premiumBot':
      return 'StarsTransactionBot';
    case 'ads':
      return 'StarsTransactionAds';
    case 'api':
      return 'StarsIntroTransactionTelegramBotApiSubtitle';
    default:
      return 'StarsTransactionUnsupportedTitle';
  }
}
