import {
  memo, useEffect, useMemo, useState,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { GiftOption } from './GiftModal';
import {
  type ApiFormattedText, type ApiMessage, type ApiPeer, type ApiStarGiftAuctionState, type ApiStarsAmount,
  MAIN_THREAD_ID,
} from '../../../api/types';

import { getPeerTitle, isApiPeerUser } from '../../../global/helpers/peers';
import {
  selectPeer, selectPeerPaidMessagesStars, selectTabState, selectUserFullInfo,
} from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import { formatCountdown } from '../../../util/dates/duration';
import { HOUR } from '../../../util/dates/units';
import { formatCurrency } from '../../../util/formatCurrency';
import { formatStarsAsIcon, NEXT_ARROW_REPLACEMENT } from '../../../util/localization/format';
import { getServerTime } from '../../../util/serverTime';

import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import PremiumProgress from '../../common/PremiumProgress';
import Wallpaper from '../../common/Wallpaper';
import ActionMessage from '../../middle/message/ActionMessage';
import Button from '../../ui/Button';
import Link from '../../ui/Link';
import TextTimer from '../../ui/TextTimer';
import Island, { IslandDescription } from '@gili/layout/Island';
import FormattedTextInput, { BASIC_TEXT_FORMATS } from '@gili/primitives/FormattedTextInput';
import SwitchField from '@gili/templates/SwitchField';

import styles from './GiftComposer.module.scss';

export type OwnProps = {
  gift: GiftOption;
  giftByStars?: GiftOption;
  peerId: string;
};

export type StateProps = {
  captionLimit?: number;
  peer?: ApiPeer;
  currentUserId?: string;
  isPaymentFormLoading?: boolean;
  starBalance?: ApiStarsAmount;
  paidMessagesStars?: number;
  areUniqueStarGiftsDisallowed?: boolean;
  shouldDisallowLimitedStarGifts?: boolean;
  giftAuction?: ApiStarGiftAuctionState;
};

const TEXT_TIMER_THRESHOLD = 48 * HOUR;

function GiftComposer({
  gift,
  giftByStars,
  peerId,
  peer,
  captionLimit,
  currentUserId,
  isPaymentFormLoading,
  starBalance,
  paidMessagesStars,
  areUniqueStarGiftsDisallowed,
  shouldDisallowLimitedStarGifts,
  giftAuction,
}: OwnProps & StateProps) {
  const {
    sendStarGift, sendPremiumGiftByStars, openInvoice, openGiftUpgradeModal, openStarsBalanceModal,
    openGiftAuctionBidModal, openGiftAuctionInfoModal, openGiftAuctionChangeRecipientModal,
  } = getActions();

  const lang = useLang();

  const [giftMessage, setGiftMessage] = useState<ApiFormattedText | undefined>();
  const message = giftMessage?.text ? giftMessage : undefined;
  const [shouldHideName, setShouldHideName] = useState<boolean>(false);
  const [shouldPayForUpgrade, setShouldPayForUpgrade] = useState<boolean>(false);
  const [shouldPayByStars, setShouldPayByStars] = useState<boolean>(false);

  useEffect(() => {
    if (shouldDisallowLimitedStarGifts) {
      setShouldPayForUpgrade(true);
    }
  }, [shouldDisallowLimitedStarGifts, shouldPayForUpgrade]);

  const isStarGift = 'id' in gift && gift.type === 'starGift';
  const isPremiumGift = 'months' in gift;
  const hasPremiumByStars = giftByStars && 'amount' in giftByStars;
  const isPeerUser = peer && isApiPeerUser(peer);
  const isSelf = peerId === currentUserId;

  const localMessage = useMemo(() => {
    if (isPremiumGift) {
      const currentGift = shouldPayByStars && hasPremiumByStars ? giftByStars : gift;
      return {
        id: -1,
        chatId: '0',
        isOutgoing: false,
        senderId: currentUserId,
        date: Math.floor(Date.now() / 1000),
        content: {
          action: {
            mediaType: 'action',
            type: 'giftPremium',
            amount: currentGift.amount,
            currency: currentGift.currency,
            days: gift.months * 30,
            message,
          },
        },
      } satisfies ApiMessage;
    }

    if (isStarGift) {
      return {
        id: -1,
        chatId: '0',
        isOutgoing: false,
        senderId: currentUserId,
        date: Math.floor(Date.now() / 1000),
        content: {
          action: {
            mediaType: 'action',
            type: 'starGift',
            message,
            isNameHidden: shouldHideName || undefined,
            starsToConvert: gift.starsToConvert,
            canUpgrade: shouldPayForUpgrade || undefined,
            alreadyPaidUpgradeStars: shouldPayForUpgrade ? gift.upgradeStars : undefined,
            gift,
            peerId,
            fromId: currentUserId,
          },
        },
      } satisfies ApiMessage;
    }
    return undefined;
  }, [currentUserId, gift, message, isStarGift,
    shouldHideName, shouldPayForUpgrade, peerId,
    shouldPayByStars, hasPremiumByStars, giftByStars, isPremiumGift]);

  const handleOpenUpgradePreview = useLastCallback(() => {
    if (!isStarGift) return;
    openGiftUpgradeModal({
      giftId: gift.id,
      peerId,
    });
  });

  const handleGetMoreStars = useLastCallback(() => {
    openStarsBalanceModal({});
  });

  const handleLearnMoreClick = useLastCallback(() => {
    if (!giftAuction) return;
    openGiftAuctionInfoModal({ auctionGiftId: giftAuction.gift.id });
  });

  const handleMainButtonClick = useLastCallback(() => {
    if (giftAuction) {
      const existingBidPeerId = giftAuction.userState.bidPeerId;
      if (existingBidPeerId && existingBidPeerId !== peerId) {
        openGiftAuctionChangeRecipientModal({
          auctionGiftId: giftAuction.gift.id,
          oldPeerId: existingBidPeerId,
          newPeerId: peerId,
          message,
          shouldHideName: shouldHideName || undefined,
        });
        return;
      }

      openGiftAuctionBidModal({
        auctionGiftId: giftAuction.gift.id,
        peerId,
        message,
        shouldHideName: shouldHideName || undefined,
      });
      return;
    }

    if (isStarGift) {
      sendStarGift({
        peerId,
        shouldHideName,
        gift,
        message,
        shouldUpgrade: shouldPayForUpgrade,
      });
      return;
    }

    if (shouldPayByStars && hasPremiumByStars) {
      sendPremiumGiftByStars({
        userId: peerId,
        months: giftByStars.months,
        amount: giftByStars.amount,
        message,
      });
      return;
    }

    if (isPremiumGift) {
      openInvoice({
        type: 'giftcode',
        userIds: [peerId],
        currency: gift.currency,
        amount: gift.amount,
        option: gift,
        message,
      });
    }
  });

  const canUseStarsPayment = hasPremiumByStars && starBalance && (starBalance.amount > giftByStars.amount);
  function renderOptionsSection() {
    const title = getPeerTitle(lang, peer!)!;
    const canMakeUnique = isStarGift && Boolean(gift.upgradeStars) && !areUniqueStarGiftsDisallowed;

    return (
      <div className={styles.optionsSection}>
        {!paidMessagesStars && (
          <Island>
            <FormattedTextInput
              label={lang('GiftMessagePlaceholder')}
              value={giftMessage}
              allowedFormats={BASIC_TEXT_FORMATS}
              maxLength={captionLimit}
              isCodePointLength
              isMultiline
              withEmojiPicker
              onChange={setGiftMessage}
            />
          </Island>
        )}

        {canUseStarsPayment && (
          <Island>
            <SwitchField
              label={lang('GiftPremiumPayWithStars', {
                stars: formatStarsAsIcon(lang, giftByStars.amount, { className: styles.switcherStarIcon }),
              }, { withNodes: true })}
              checked={shouldPayByStars}
              onChange={setShouldPayByStars}
            />
          </Island>
        )}
        {hasPremiumByStars && starBalance && (
          <IslandDescription>
            {lang('GiftPremiumDescriptionYourBalance', {
              stars: formatStarsAsIcon(lang, starBalance.amount, { className: styles.switcherStarIcon }),
              link: (
                <Link isPrimary onClick={handleGetMoreStars}>
                  {lang('GetMoreStarsLinkText', undefined, {
                    withNodes: true,
                    specialReplacement: NEXT_ARROW_REPLACEMENT,
                  })}
                </Link>
              ),
            }, {
              withNodes: true,
              withMarkdown: true,
            })}
          </IslandDescription>
        )}

        {canMakeUnique && (
          <Island>
            <SwitchField
              label={lang('GiftMakeUnique', {
                stars: formatStarsAsIcon(lang, gift.upgradeStars!, { className: styles.switcherStarIcon }),
              }, { withNodes: true })}
              checked={shouldPayForUpgrade}
              disabled={shouldDisallowLimitedStarGifts}
              onChange={setShouldPayForUpgrade}
            />
          </Island>
        )}
        {canMakeUnique && (
          <IslandDescription>
            {lang(isPeerUser ? 'GiftMakeUniqueDescription' : 'GiftMakeUniqueDescriptionChannel', {
              user: title,
              peer: title,
              link: (
                <Link isPrimary onClick={handleOpenUpgradePreview}>
                  {lang('GiftMakeUniqueLink', undefined, {
                    withNodes: true,
                    specialReplacement: NEXT_ARROW_REPLACEMENT,
                  })}
                </Link>
              ),
            }, {
              withNodes: true,
            })}
          </IslandDescription>
        )}

        {isStarGift && (
          <Island>
            <SwitchField
              label={lang('GiftHideMyName')}
              checked={shouldHideName}
              onChange={setShouldHideName}
            />
          </Island>
        )}
        {isStarGift && (
          <IslandDescription>
            {isSelf ? lang('GiftHideNameDescriptionSelf')
              : isPeerUser ? lang('GiftHideNameDescription', { receiver: title })
                : lang('GiftHideNameDescriptionChannel')}
          </IslandDescription>
        )}
      </div>
    );
  }

  function renderFooter() {
    const amount = shouldPayByStars && hasPremiumByStars
      ? formatStarsAsIcon(lang, giftByStars.amount, { asFont: true })
      : isStarGift
        ? formatStarsAsIcon(lang, gift.stars + (shouldPayForUpgrade ? gift.upgradeStars! : 0), { asFont: true })
        : isPremiumGift ? formatCurrency(lang, gift.amount, gift.currency) : undefined;

    const giftsPerRound = giftAuction?.gift.giftsPerRound;
    const auctionEndDate = giftAuction?.state.endDate;
    const auctionTimeLeft = auctionEndDate ? auctionEndDate - getServerTime() : undefined;
    const shouldUseTextTimer = auctionTimeLeft !== undefined && auctionTimeLeft > 0
      && auctionTimeLeft < TEXT_TIMER_THRESHOLD;

    return (
      <div className={styles.footer}>
        {isStarGift && Boolean(gift.availabilityRemains) && (
          <PremiumProgress
            isPrimary
            progress={gift.availabilityRemains / gift.availabilityTotal!}
            rightText={lang('GiftSoldCount', {
              count: gift.availabilityTotal! - gift.availabilityRemains,
            })}
            leftText={lang('GiftLeftCount', { count: gift.availabilityRemains })}
            className={styles.limited}
          />
        )}
        {giftAuction && Boolean(giftsPerRound) && (
          <div className={styles.bottomDescription}>
            {lang('GiftAuctionDescription', {
              count: giftsPerRound,
              link: <Link isPrimary onClick={handleLearnMoreClick}>{lang('GiftAuctionLearnMore')}</Link>,
            }, { pluralValue: giftsPerRound, withNodes: true })}
          </div>
        )}
        <Button
          size={auctionTimeLeft ? undefined : 'smaller'}
          onClick={handleMainButtonClick}
          isLoading={isPaymentFormLoading}
          inline
          noForcedUpperCase
        >
          {giftAuction ? (
            <div>
              <div>
                {lang('GiftAuctionPlaceBid')}
              </div>
              {auctionTimeLeft !== undefined && auctionTimeLeft > 0 && (
                <div className={styles.buttonSubtitle}>
                  {lang('GiftAuctionTimeLeft', {
                    time: shouldUseTextTimer
                      ? <TextTimer endsAt={auctionEndDate!} />
                      : formatCountdown(lang, auctionTimeLeft),
                  }, { withNodes: true })}
                </div>
              )}
            </div>
          ) : lang('GiftSend', {
            amount,
          }, {
            withNodes: true,
          })}
        </Button>
      </div>
    );
  }

  if ((!isStarGift && !isPremiumGift) || !localMessage) return;

  return (
    <div className={buildClassName(styles.root, 'custom-scroll')}>
      <Wallpaper className={buildClassName(styles.actionMessageView, 'MessageList')} inert isStatic>
        <ActionMessage
          key={isStarGift ? gift.id : isPremiumGift ? gift.months : undefined}
          message={localMessage}
          threadId={MAIN_THREAD_ID}
          appearanceOrder={0}
        />
      </Wallpaper>
      {renderOptionsSection()}
      <div className={styles.spacer} />
      {renderFooter()}
    </div>
  );
}

export default memo(withGlobal<OwnProps>(
  (global, { peerId, gift }): Complete<StateProps> => {
    const {
      stars,
    } = global;
    const peer = selectPeer(global, peerId);
    const paidMessagesStars = selectPeerPaidMessagesStars(global, peerId);
    const userFullInfo = selectUserFullInfo(global, peerId);
    const currentUserId = global.currentUserId;
    const isGiftForSelf = currentUserId === peerId;
    const areUniqueStarGiftsDisallowed = !isGiftForSelf
      && userFullInfo?.disallowedGifts?.shouldDisallowUniqueStarGifts;
    const shouldDisallowLimitedStarGifts = !isGiftForSelf
      && userFullInfo?.disallowedGifts?.shouldDisallowLimitedStarGifts;

    const tabState = selectTabState(global);
    const auctionGiftId = 'id' in gift && gift.type === 'starGift' && gift.isAuction ? gift.id : undefined;
    const giftAuction = auctionGiftId
      ? global.giftAuctionByGiftId?.[auctionGiftId] : undefined;

    return {
      starBalance: stars?.balance,
      peer,
      captionLimit: global.appConfig.starGiftMaxMessageLength,
      currentUserId: global.currentUserId,
      isPaymentFormLoading: tabState.isPaymentFormLoading,
      paidMessagesStars,
      areUniqueStarGiftsDisallowed,
      shouldDisallowLimitedStarGifts,
      giftAuction,
    };
  },
)(GiftComposer));
