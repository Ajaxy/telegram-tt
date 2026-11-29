import { memo, useCallback, useMemo } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type {
  ApiEmojiStatusCollectible, ApiEmojiStatusType, ApiSavedStarGift, ApiStarGift,
} from '../../../api/types';
import type { GlobalState } from '../../../global/types';

import { DEFAULT_STATUS_ICON_ID, TME_LINK_PREFIX } from '../../../config';
import { getIsOnchainGiftLot } from '../../../global/helpers/wallet';
import {
  selectCanOfferOnchainGift, selectGiftOnchainSaleStatus, selectIsWalletGift,
} from '../../../global/selectors';
import { copyTextToClipboard } from '../../../util/clipboard';
import { formatCalendarDate, secondsToDate } from '../../../util/localization/dateFormat';
import { getServerTime } from '../../../util/serverTime';

import useSelector from '../../../hooks/data/useSelector';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import MenuItem from '../../ui/MenuItem';

type OwnProps = {
  peerId: string;
  canManage?: boolean;
  gift: ApiSavedStarGift | ApiStarGift;
  currentUserEmojiStatus?: ApiEmojiStatusType;
  collectibleEmojiStatuses?: ApiEmojiStatusType[];
  onDelete?: NoneToVoidFunction;
};

const GiftMenuItems = ({
  peerId,
  canManage,
  gift: typeGift,
  currentUserEmojiStatus,
  collectibleEmojiStatuses,
  onDelete,
}: OwnProps) => {
  const {
    showNotification,
    openChatWithDraft,
    openGiftTransferModal,
    openGiftResalePriceComposerModal,
    openGiftStatusInfoModal,
    setEmojiStatus,
    toggleSavedGiftPinned,
    changeGiftVisibility,
    unlistGift,
    openGiftOnchainOfferModal,
  } = getActions();

  const lang = useLang();

  const isSavedGift = typeGift && 'gift' in typeGift;
  const savedGift = isSavedGift ? typeGift : undefined;
  const gift = isSavedGift ? typeGift.gift : typeGift;

  const isWalletGiftSelector = useCallback((global: GlobalState) => selectIsWalletGift(global, gift), [gift]);
  const isWalletGift = useSelector(isWalletGiftSelector);
  const onchainSaleStatusSelector = useCallback(
    (global: GlobalState) => selectGiftOnchainSaleStatus(global, gift), [gift],
  );
  const onchainSaleStatus = useSelector(onchainSaleStatusSelector);
  const canOfferSelector = useCallback((global: GlobalState) => selectCanOfferOnchainGift(global, gift), [gift]);
  const canOffer = useSelector(canOfferSelector);

  const starGiftUniqueSlug = gift?.type === 'starGiftUnique' ? gift.slug : undefined;
  const starGiftUniqueLink = useMemo(() => {
    if (!starGiftUniqueSlug) return undefined;
    return `${TME_LINK_PREFIX}nft/${starGiftUniqueSlug}`;
  }, [starGiftUniqueSlug]);
  const userCollectibleStatus = useMemo(() => {
    if (!starGiftUniqueSlug) return undefined;
    return collectibleEmojiStatuses?.find((
      status,
    ) => status.type === 'collectible' && status.slug === starGiftUniqueSlug) as ApiEmojiStatusCollectible | undefined;
  }, [starGiftUniqueSlug, collectibleEmojiStatuses]);

  const currenUniqueEmojiStatusSlug = currentUserEmojiStatus?.type === 'collectible'
    ? currentUserEmojiStatus.slug : undefined;

  const isGiftUnique = gift && gift.type === 'starGiftUnique';
  const canTakeOff = isGiftUnique && currenUniqueEmojiStatusSlug === gift.slug;
  const canWear = userCollectibleStatus && !canTakeOff;
  const giftResalePrice = isGiftUnique ? gift.resellPrice : undefined;

  const hasPinOptions = canManage && savedGift?.inputGift && !savedGift.isUnsaved && isGiftUnique;
  // A lot of the on-chain market, which the Android app reprices and unlists through the wallet
  const isOnchainLot = onchainSaleStatus === 'available' && isGiftUnique && getIsOnchainGiftLot(gift);

  const handleOffer = useLastCallback(() => {
    if (gift.type !== 'starGiftUnique') return;
    openGiftOnchainOfferModal({ gift });
  });

  const handleTriggerVisibility = useLastCallback(() => {
    const { inputGift, isUnsaved } = savedGift!;
    changeGiftVisibility({ gift: inputGift!, shouldUnsave: !isUnsaved });
  });

  const handleCopyLink = useLastCallback(() => {
    if (!starGiftUniqueLink) return;
    copyTextToClipboard(starGiftUniqueLink);
    showNotification({
      message: lang('LinkCopied'),
    });
  });

  const handleLinkShare = useLastCallback(() => {
    if (!starGiftUniqueLink) return;
    openChatWithDraft({ text: { text: starGiftUniqueLink } });
  });

  const handleTransfer = useLastCallback(() => {
    if (!savedGift || savedGift?.gift.type !== 'starGiftUnique') return;

    if (savedGift.canTransferAt && savedGift.canTransferAt > getServerTime()) {
      showNotification({
        message: {
          key: 'NotificationGiftCanTransferAt',
          variables: {
            date: formatCalendarDate(lang, secondsToDate(savedGift.canTransferAt), {
              variant: 'date', isShort: true, withTime: true,
            }),
          },
        },
      });
      return;
    }

    openGiftTransferModal({ gift: savedGift });
  });

  const handleSell = useLastCallback(() => {
    if (!savedGift) return;
    if (savedGift.canResellAt && savedGift.canResellAt > getServerTime()) {
      showNotification({
        message: {
          key: 'NotificationGiftCanResellAt',
          variables: {
            date: formatCalendarDate(lang, secondsToDate(savedGift.canResellAt), {
              variant: 'date', isShort: true, withTime: true,
            }),
          },
        },
      });
      return;
    }

    openGiftResalePriceComposerModal({ peerId, gift: savedGift });
  });

  const handleUnsell = useLastCallback(() => {
    if (!savedGift) return;

    unlistGift({ gift: savedGift });
  });

  const handleWear = useLastCallback(() => {
    if (gift?.type !== 'starGiftUnique' || !userCollectibleStatus) return;
    openGiftStatusInfoModal({ emojiStatus: userCollectibleStatus });
  });

  const handleTakeOff = useLastCallback(() => {
    if (canTakeOff) {
      setEmojiStatus({
        emojiStatus: { type: 'regular', documentId: DEFAULT_STATUS_ICON_ID },
      });
    }
  });

  const handleTogglePin = useLastCallback(() => {
    toggleSavedGiftPinned({ peerId, gift: savedGift! });
  });

  return (
    <>
      {hasPinOptions && (
        <MenuItem icon={savedGift.isPinned ? 'unpin' : 'pin'} onClick={handleTogglePin}>
          {lang(savedGift.isPinned ? 'ChatListUnpinFromTop' : 'ChatListPinToTop')}
        </MenuItem>
      )}
      <MenuItem icon="link-badge" onClick={handleCopyLink}>
        {lang('CopyLink')}
      </MenuItem>
      <MenuItem icon="forward" onClick={handleLinkShare}>
        {lang('Share')}
      </MenuItem>
      {canOffer && (
        <MenuItem icon="cash-circle" onClick={handleOffer}>
          {lang('GiftOnchainOfferMenu')}
        </MenuItem>
      )}
      {canManage && isGiftUnique && (!isWalletGift || !giftResalePrice) && (
        <MenuItem icon="diamond" onClick={handleTransfer}>
          {lang('GiftInfoTransfer')}
        </MenuItem>
      )}
      {canManage && isGiftUnique && !giftResalePrice && (
        <MenuItem icon="sell-outline" onClick={handleSell}>
          {lang('Sell')}
        </MenuItem>
      )}
      {canManage && isOnchainLot && (
        <MenuItem icon="edit" onClick={handleSell}>
          {lang('GiftWalletChangePriceTitle')}
        </MenuItem>
      )}
      {canManage && isGiftUnique && Boolean(giftResalePrice) && (
        <MenuItem icon="unlist-outline" onClick={handleUnsell}>
          {lang('GiftInfoUnlist')}
        </MenuItem>
      )}
      {canManage && savedGift?.inputGift && (
        <MenuItem icon={savedGift.isUnsaved ? 'eye-outline' : 'eye-crossed-outline'} onClick={handleTriggerVisibility}>
          {lang(savedGift.isUnsaved ? 'GiftActionShow' : 'GiftActionHide')}
        </MenuItem>
      )}
      {canWear && (
        <MenuItem icon="crown-wear-outline" onClick={handleWear}>
          {lang('GiftInfoWear')}
        </MenuItem>
      )}
      {canTakeOff && (
        <MenuItem icon="crown-take-off-outline" onClick={handleTakeOff}>
          {lang('GiftInfoTakeOff')}
        </MenuItem>
      )}
      {onDelete && (
        <MenuItem icon="delete" destructive onClick={onDelete}>
          {lang('GiftInfoDelete')}
        </MenuItem>
      )}
    </>
  );
};

export default memo(GiftMenuItems);
