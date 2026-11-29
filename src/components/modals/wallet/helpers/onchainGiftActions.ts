import type { ApiWalletOnchainGiftAction } from '../../../../api/types';
import type { RegularLangKey } from '../../../../types/language';
import type { LangFn } from '../../../../util/localization';

import { formatTonTextFromNanos } from '../../../../util/localization/format';

export function getWalletOnchainGiftActionKey(action: ApiWalletOnchainGiftAction): RegularLangKey {
  switch (action.type) {
    case 'buy':
      return 'WalletGiftPurchased';
    case 'changePrice':
      return action.oldPrice !== undefined ? 'WalletGiftPriceChanged' : 'WalletGiftPutOnSale';
    case 'delist':
      return 'WalletGiftRemovedFromSale';
    case 'offerCreate':
      return 'WalletGiftOfferSent';
    case 'offerAccept':
      return action.isBuyer ? 'WalletGiftOfferAccepted' : 'WalletGiftSold';
    case 'offerCancel':
      return 'WalletGiftOfferCancelled';
    case 'offerDecline':
      return 'WalletGiftOfferDeclined';
    case 'offerExpire':
      return 'WalletGiftOfferExpired';
  }
}

// The text with the price, for the actions where the Android app shows a price. `amount` is the amount of the
// transaction.
export function getWalletOnchainGiftActionText(lang: LangFn, action: ApiWalletOnchainGiftAction, amount: bigint) {
  switch (action.type) {
    case 'buy':
      return lang('WalletGiftBoughtFor', { amount: formatTonTextFromNanos(lang, amount) });
    case 'changePrice':
      return action.oldPrice !== undefined
        ? lang('WalletGiftRepriced', {
          from: formatTonTextFromNanos(lang, action.oldPrice),
          to: formatTonTextFromNanos(lang, action.newPrice),
        })
        : lang('WalletGiftPutOnSaleFor', { amount: formatTonTextFromNanos(lang, action.newPrice) });
    case 'offerAccept':
      return lang(action.isBuyer ? 'WalletGiftOfferAcceptedFor' : 'WalletGiftSoldFor', {
        amount: formatTonTextFromNanos(lang, action.price),
      });
    default:
      return undefined;
  }
}
