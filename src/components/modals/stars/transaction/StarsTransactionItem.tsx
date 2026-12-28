import { memo, useCallback, useMemo } from '../../../../lib/teact/teact';
import { getActions } from '../../../../global';

import type {
  ApiPeer,
  ApiStarsTransaction,
} from '../../../../api/types';
import type { GlobalState } from '../../../../global/types';
import type { CustomPeer } from '../../../../types';

import { NNBSP, STARS_CURRENCY_CODE, TON_CURRENCY_CODE } from '../../../../config';
import { buildStarsTransactionCustomPeer,
  formatStarsTransactionAmount,
  getIsTonWithdrawal,
  isNegativeAmount,
  shouldUseCustomPeer } from '../../../../global/helpers/payments';
import { getPeerTitle } from '../../../../global/helpers/peers';
import { selectPeer } from '../../../../global/selectors';
import buildClassName from '../../../../util/buildClassName';
import { formatDateTime, secondsToDate } from '../../../../util/localization/dateFormat';
import { CUSTOM_PEER_PREMIUM } from '../../../../util/objects/customPeer';
import { getGiftAttributes, getStickerFromGift } from '../../../common/helpers/gifts';
import renderText from '../../../common/helpers/renderText';
import { getTransactionTitle } from '../helpers/transaction';

import useSelector from '../../../../hooks/data/useSelector';
import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';
import useShowTransition from '../../../../hooks/useShowTransition';

import AnimatedIconFromSticker from '../../../common/AnimatedIconFromSticker';
import Avatar from '../../../common/Avatar';
import GramIcon from '../../../common/icons/GramIcon';
import StarIcon from '../../../common/icons/StarIcon';
import RadialPatternBackground from '../../../common/profile/RadialPatternBackground';
import PaidMediaThumb from './PaidMediaThumb';
import TonWithdrawalIcon from './TonWithdrawalIcon';

import styles from './StarsTransactionItem.module.scss';

type OwnProps = {
  transaction: ApiStarsTransaction;
  className?: string;
  noFadeIn?: boolean;
};

const GIFT_STICKER_SIZE = 36;
const AVATAR_SIZE = 42;

const StarsTransactionItem = ({ transaction, className, noFadeIn }: OwnProps) => {
  const { openStarsTransactionModal } = getActions();
  const {
    date,
    amount,
    photo,
    peer: transactionPeer,
    extendedMedia,
    subscriptionPeriod,
  } = transaction;
  const lang = useLang();
  const { ref } = useShowTransition({ isOpen: true, className: false, noMountTransition: noFadeIn });

  const peerId = transactionPeer.type === 'peer' ? transactionPeer.id : undefined;

  const peerSelector = useCallback((global: GlobalState) => {
    return peerId ? selectPeer(global, peerId) : undefined;
  }, [peerId]);
  const peer = useSelector(peerSelector);
  const starGift = transaction.starGift;
  const isWithdrawal = getIsTonWithdrawal(transaction);
  const isUniqueGift = starGift?.type === 'starGiftUnique';
  const giftSticker = starGift && getStickerFromGift(starGift);

  const data = useMemo(() => {
    let title = getTransactionTitle(lang, transaction);
    let description;
    let status: string | undefined;
    let avatarPeer: ApiPeer | CustomPeer | undefined;

    if (!shouldUseCustomPeer(transaction)) {
      description = peer && getPeerTitle(lang, peer);
      avatarPeer = peer || CUSTOM_PEER_PREMIUM;
    } else if (!isWithdrawal) {
      const customPeer = buildStarsTransactionCustomPeer(transaction);
      title = customPeer.title || lang(customPeer.titleKey!);
      description = lang(customPeer.subtitleKey!);
      avatarPeer = customPeer;
    }

    if ((transaction.isGiftUpgrade || transaction.isDropOriginalDetails)
      && transaction.starGift?.type === 'starGiftUnique') {
      description = lang('GiftUnique', { title: transaction.starGift.title, number: transaction.starGift.number });
    }

    if (transaction.isGiftResale && transaction.starGift?.type === 'starGiftUnique') {
      description = lang('GiftUnique', { title: transaction.starGift.title, number: transaction.starGift.number });
    }

    if (transaction.isPostsSearch) {
      title = getTransactionTitle(lang, transaction);
      description = undefined;
    }

    if (transaction.photo) {
      avatarPeer = undefined;
    }

    if (transaction.isRefund) {
      status = lang('Refunded');
    }

    if (transaction.hasFailed) {
      status = lang('StarsFailed');
    }

    if (transaction.isPending) {
      status = lang('StarsPending');
    }

    return {
      title,
      description,
      avatarPeer,
      status,
    };
  }, [lang, peer, transaction, isWithdrawal]);

  const previewContent = useMemo(() => {
    if (isWithdrawal) {
      return (
        <TonWithdrawalIcon className={styles.withdrawalIcon} />
      );
    }

    if (isUniqueGift) {
      const { backdrop } = getGiftAttributes(starGift)!;
      const backgroundColors = [backdrop!.centerColor, backdrop!.edgeColor];

      return (
        <>
          <RadialPatternBackground
            className={styles.uniqueGiftBackground}
            backgroundColors={backgroundColors}
          />
          <AnimatedIconFromSticker
            className={styles.giftSticker}
            sticker={giftSticker}
            size={GIFT_STICKER_SIZE}
            play={false}
          />
        </>
      );
    }

    if (giftSticker) {
      return (
        <AnimatedIconFromSticker
          className={styles.giftSticker}
          sticker={giftSticker}
          size={GIFT_STICKER_SIZE}
          play={false}
        />
      );
    }

    if (extendedMedia) {
      return <PaidMediaThumb media={extendedMedia} isTransactionPreview />;
    }

    return (
      <>
        <Avatar size={AVATAR_SIZE} webPhoto={photo} peer={data.avatarPeer} />
        {Boolean(subscriptionPeriod) && (
          <StarIcon className={styles.subscriptionStar} type="gold" size="small" />
        )}
      </>
    );
  }, [
    isWithdrawal, isUniqueGift, extendedMedia, photo, data.avatarPeer, subscriptionPeriod, starGift, giftSticker,
  ]);

  const handleClick = useLastCallback(() => {
    openStarsTransactionModal({ transaction });
  });

  const amountColorClass = isNegativeAmount(amount) ? styles.negative : styles.positive;

  return (
    <div ref={ref} className={buildClassName(styles.root, className)} onClick={handleClick}>
      <div className={styles.preview}>
        {previewContent}
      </div>
      <div className={styles.info}>
        <h3 className={styles.title}>{data.title}</h3>
        {data.description && (
          <p className={styles.description}>{renderText(data.description)}</p>
        )}
        <p className={styles.date}>
          {isWithdrawal && transaction.isPending ? lang('WalletTransactionSending') : (
            <>
              {formatDateTime(lang, secondsToDate(date), { date: 'short', time: 'short' })}
              {data.status && ` — (${data.status})`}
            </>
          )}
        </p>
      </div>
      <span className={styles.stars}>
        <span
          className={buildClassName(styles.amount, amountColorClass)}
        >
          {formatStarsTransactionAmount(lang, amount)}
        </span>
        {NNBSP}
        {amount.currency === STARS_CURRENCY_CODE && <StarIcon type="gold" size="adaptive" />}
        {amount.currency === TON_CURRENCY_CODE && (
          <GramIcon isMono className={buildClassName('in-text-icon', amountColorClass)} />
        )}
      </span>
    </div>
  );
};

export default memo(StarsTransactionItem);
