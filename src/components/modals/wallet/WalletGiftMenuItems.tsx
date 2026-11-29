import { memo, useCallback } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type { ApiStarGiftUnique } from '../../../api/types';
import type { GlobalState } from '../../../global/types';

import { getIsOnchainGiftLot } from '../../../global/helpers/wallet';
import { selectGiftOnchainSaleStatus } from '../../../global/selectors';
import { getServerTime } from '../../../util/serverTime';

import useSelector from '../../../hooks/data/useSelector';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import MenuItem from '../../ui/MenuItem';

type OwnProps = {
  gift: ApiStarGiftUnique;
};

// The actions the Android app offers in the menu of a gift in the wallet
const WalletGiftMenuItems = ({ gift }: OwnProps) => {
  const { openGiftTransferModal, openGiftResalePriceComposerModal, unlistGift } = getActions();

  const lang = useLang();

  const saleStatusSelector = useCallback((global: GlobalState) => selectGiftOnchainSaleStatus(global, gift), [gift]);
  const saleStatus = useSelector(saleStatusSelector);

  // A listed NFT belongs to its sale contract until the lot is cancelled
  const isLot = getIsOnchainGiftLot(gift);
  const canManageLot = saleStatus === 'available' && isLot;

  const handleTransfer = useLastCallback(() => {
    openGiftTransferModal({ gift: { gift, date: getServerTime() } });
  });

  // Sells the gift, or changes the price of the lot
  const handleSell = useLastCallback(() => {
    openGiftResalePriceComposerModal({ gift });
  });

  const handleUnlist = useLastCallback(() => {
    unlistGift({ gift });
  });

  return (
    <>
      {/* The transfer button of the screen sends the NFT to an address, while this one hands the gift to a user */}
      {!isLot && (
        <MenuItem icon="diamond" onClick={handleTransfer}>{lang('GiftWalletTransferToUser')}</MenuItem>
      )}
      {saleStatus === 'available' && !isLot && (
        <MenuItem icon="sell-outline" onClick={handleSell}>{lang('Sell')}</MenuItem>
      )}
      {canManageLot && (
        <MenuItem icon="edit" onClick={handleSell}>{lang('GiftWalletChangePriceTitle')}</MenuItem>
      )}
      {canManageLot && (
        <MenuItem icon="unlist-outline" onClick={handleUnlist}>{lang('GiftInfoUnlist')}</MenuItem>
      )}
    </>
  );
};

export default memo(WalletGiftMenuItems);
