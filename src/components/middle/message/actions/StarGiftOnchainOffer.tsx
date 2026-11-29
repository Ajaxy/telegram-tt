import { memo, useRef } from '../../../../lib/teact/teact';
import { withGlobal } from '../../../../global';

import type { ApiMessageActionStarGiftOnchainOffer } from '../../../../api/types/messageActions';

import {
  selectCanPlayAnimatedEmojis, selectWalletCurrency, selectWalletCurrencyRate,
} from '../../../../global/selectors';
import { IS_TOUCH_ENV } from '../../../../util/browser/windowEnvironment';
import buildClassName from '../../../../util/buildClassName';
import { formatTonInFiat } from '../../../../util/formatCurrency';
import { formatTonTextFromNanos } from '../../../../util/localization/format';
import { getServerTime } from '../../../../util/serverTime';
import { getGiftAttributes, getStarGiftOnchainOfferStatus, getStickerFromGift } from '../../../common/helpers/gifts';

import useClickable from '../../../../hooks/useClickable';
import useFlag from '../../../../hooks/useFlag';
import useForceUpdate from '../../../../hooks/useForceUpdate';
import { type ObserveFn } from '../../../../hooks/useIntersectionObserver';
import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';

import GiftRibbon from '../../../common/gift/GiftRibbon';
import RadialPatternBackground from '../../../common/profile/RadialPatternBackground';
import StickerView from '../../../common/StickerView';
import TextTimer from '../../../ui/TextTimer';

import actionStyles from '../ActionMessage.module.scss';
import styles from './StarGiftPurchaseOffer.module.scss';

type OwnProps = {
  action: ApiMessageActionStarGiftOnchainOffer;
  hasButtons?: boolean;
  observeIntersectionForLoading?: ObserveFn;
  observeIntersectionForPlaying?: ObserveFn;
  onClick?: NoneToVoidFunction;
  // The actions of the card change when the offer expires
  onExpire?: NoneToVoidFunction;
};

type StateProps = {
  canPlayAnimatedEmojis: boolean;
  tonUsdRate?: number;
  currency: string;
  currencyRate?: number;
};

const STICKER_SIZE = 64;

const StarGiftOnchainOffer = ({
  action,
  hasButtons,
  canPlayAnimatedEmojis,
  tonUsdRate,
  currency,
  currencyRate,
  observeIntersectionForLoading,
  observeIntersectionForPlaying,
  onClick,
  onExpire,
}: OwnProps & StateProps) => {
  const stickerRef = useRef<HTMLDivElement>();
  const lang = useLang();
  const forceUpdate = useForceUpdate();

  const handleTimerEnd = useLastCallback(() => {
    forceUpdate();
    onExpire?.();
  });

  const [isHover, markHover, unmarkHover] = useFlag();
  const clickableProps = useClickable<HTMLDivElement>(onClick);

  const { gift, amount, isBuyer } = action;
  const sticker = getStickerFromGift(gift);
  const attributes = getGiftAttributes(gift);
  const pattern = attributes?.pattern;
  const backdrop = attributes?.backdrop;

  const status = getStarGiftOnchainOfferStatus(action, getServerTime());
  const giftName = lang('GiftUnique', { title: gift.title, number: gift.number });
  const amountText = formatTonTextFromNanos(lang, amount, true);
  const fiatAmount = formatTonInFiat(amount, tonUsdRate, currency, currencyRate, lang.code);

  const isSold = !isBuyer && (status === 'accepted' || status === 'settled');

  // As in the Android app, an accepted or declined offer has no status line: the reply to the card reports it
  function renderStatus() {
    switch (status) {
      case 'active':
        return lang('GiftOnchainOfferExpiresIn', {
          time: <TextTimer endsAt={action.expiresAt} onEnd={handleTimerEnd} />,
        }, { withNodes: true });
      case 'awaitingRefund':
        return lang('GiftOnchainOfferStatusExpiring');
      case 'cancelling':
        return lang('GiftOnchainOfferStatusCancelling');
      case 'settled':
        return lang('GiftOnchainOfferStatusSettled');
      case 'cancelled':
        return lang('GiftOnchainOfferStatusWithdrawn');
      case 'expired':
        return lang('GiftOnchainOfferStatusExpired');
      default:
        return undefined;
    }
  }

  const statusText = renderStatus();
  const amountNode = <strong className={actionStyles.strong}>{amountText}</strong>;
  const giftNode = <strong className={actionStyles.strong}>{giftName}</strong>;

  function renderTitle() {
    if (isBuyer) {
      return lang('GiftOnchainOfferOutgoing', { amount: amountNode, gift: giftNode }, { withNodes: true });
    }

    return fiatAmount
      ? lang('GiftOnchainOfferIncomingFiat', {
        amount: amountNode, fiat: fiatAmount, gift: giftNode,
      }, { withNodes: true })
      : lang('GiftOnchainOfferIncoming', { amount: amountNode, gift: giftNode }, { withNodes: true });
  }

  // Without the artwork the card still shows the terms, as its buttons act on them
  function renderGift() {
    if (!sticker || !pattern || !backdrop) return undefined;

    return (
      <div className={styles.onchainGiftTile}>
        <div className={buildClassName(styles.giftContainer, styles.onchainGiftContainer)}>
          <div className={styles.uniqueBackgroundWrapper}>
            <RadialPatternBackground
              className={styles.uniqueBackground}
              backgroundColors={[backdrop.centerColor, backdrop.edgeColor]}
              patternIcon={pattern.sticker}
              patternSize={9}
              ringsCount={1}
              ovalFactor={1}
            />
          </div>
          <div
            ref={stickerRef}
            className={styles.stickerWrapper}
            style={`width: ${STICKER_SIZE}px; height: ${STICKER_SIZE}px`}
          >
            <StickerView
              containerRef={stickerRef}
              sticker={sticker}
              size={STICKER_SIZE}
              shouldLoop={isHover}
              observeIntersectionForLoading={observeIntersectionForLoading}
              observeIntersectionForPlaying={observeIntersectionForPlaying}
              noLoad={!canPlayAnimatedEmojis}
            />
          </div>
        </div>
        <GiftRibbon
          color={isSold ? 'red' : backdrop.patternColor}
          text={isSold ? lang('GiftRibbonSold') : `#${lang.number(gift.number)}`}
          shouldFitText
        />
      </div>
    );
  }

  return (
    <div
      className={buildClassName(
        actionStyles.contentBox,
        styles.root,
        hasButtons && styles.hasButtons,
        onClick && styles.clickable,
      )}
      {...clickableProps}
      onMouseEnter={!IS_TOUCH_ENV ? markHover : undefined}
      onMouseLeave={!IS_TOUCH_ENV ? unmarkHover : undefined}
    >
      {renderGift()}
      <div className={styles.info}>
        <p className={styles.title}>{renderTitle()}</p>
        {statusText !== undefined && <p className={styles.subtitle}>{statusText}</p>}
      </div>
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => ({
    canPlayAnimatedEmojis: selectCanPlayAnimatedEmojis(global),
    tonUsdRate: global.appConfig.tonUsdRate,
    currency: selectWalletCurrency(global),
    currencyRate: selectWalletCurrencyRate(global),
  }),
)(StarGiftOnchainOffer));
