import type { ApiAppConfig } from '../../api/types';
import type { ResaleGiftsFilterOptions } from '../../types';
import type { GlobalState, TabArgs } from '../types';

import { DEFAULT_GIFT_PROFILE_FILTER_OPTIONS } from '../../config';
import { areRecordsShallowEqual } from '../../util/areShallowEqual';
import { getCurrentTabId } from '../../util/establishMultitabRole';
import memoized from '../../util/memoized';
import {
  getHasAdminRight, isChatAdmin, isChatChannel,
} from '../helpers';
import {
  getDefaultResaleGiftsSources, getIsMergedResaleRequest, getVisibleResaleGiftsSources,
} from '../helpers/stars';
import { selectChat } from './chats';
import { selectTabState } from './tabs';
import { selectUser } from './users';

export type ProfileCollectionKey = number | 'all';

export function selectCanIncludeFragmentResaleGifts<T extends GlobalState>(
  global: T, ...[tabId = getCurrentTabId()]: TabArgs<T>
) {
  const forPeerId = selectTabState(global, tabId).giftModal?.forPeerId;
  return global.appConfig.isStarGiftFragmentResaleEnabled && global.appConfig.isWalletAvailable
    && (!forPeerId || forPeerId === global.currentUserId);
}

// `getResaleStarGiftsMerged` has no `fragment_only`
export function selectCanIncludeFragmentInResaleRequest<T extends GlobalState>(
  global: T, ...[tabId = getCurrentTabId()]: TabArgs<T>
) {
  const { filter } = selectTabState(global, tabId).resaleGifts;
  return selectCanIncludeFragmentResaleGifts(global, tabId) && !getIsMergedResaleRequest(filter);
}

export function selectResaleGiftsRequestFilter<T extends GlobalState>(
  global: T, ...[tabId = getCurrentTabId()]: TabArgs<T>
) {
  const { filter } = selectTabState(global, tabId).resaleGifts;
  return getResaleGiftsRequestFilter(
    filter, global.appConfig, selectCanIncludeFragmentInResaleRequest(global, tabId),
  );
}

export function selectIsResaleMarketOpen<T extends GlobalState>(
  global: T, ...[tabId = getCurrentTabId()]: TabArgs<T>
) {
  const giftModal = selectTabState(global, tabId).giftModal;
  return Boolean(giftModal?.selectedResaleGift || giftModal?.isGiftMarket);
}

// A filter without selected sources takes the defaults when the market opens, since they depend on the gift recipient.
// Sources that become unavailable are deselected, so a changed config yields a new filter and reloads the market.
// When only Fragment was selected and it becomes unavailable, the other defaults apply until it returns.
const getResaleGiftsRequestFilter = memoized((
  filter: ResaleGiftsFilterOptions, appConfig: ApiAppConfig, canIncludeFragment?: boolean,
) => {
  if (filter.starsOnly === undefined && filter.tonOnly === undefined && filter.fragmentOnly === undefined) {
    return { ...filter, ...getDefaultResaleGiftsSources(appConfig, canIncludeFragment) };
  }

  const visibleSources = getVisibleResaleGiftsSources(appConfig, canIncludeFragment);
  const starsOnly = visibleSources.starsOnly && Boolean(filter.starsOnly);
  const tonOnly = visibleSources.tonOnly && Boolean(filter.tonOnly);
  const fragmentOnly = visibleSources.fragmentOnly && Boolean(filter.fragmentOnly);
  if (!starsOnly && !tonOnly && !fragmentOnly && filter.fragmentOnly) {
    return { ...filter, ...getDefaultResaleGiftsSources(appConfig, false) };
  }

  if (starsOnly === filter.starsOnly && tonOnly === filter.tonOnly && fragmentOnly === filter.fragmentOnly) {
    return filter;
  }

  return { ...filter, starsOnly, tonOnly, fragmentOnly };
});

export function selectPaymentInputInvoice<T extends GlobalState>(
  global: T,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
) {
  return selectTabState(global, tabId).payment.inputInvoice;
}

export function selectPaymentForm<T extends GlobalState>(
  global: T,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
) {
  return selectTabState(global, tabId).payment.form;
}

export function selectStarsPayment<T extends GlobalState>(
  global: T,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
) {
  return selectTabState(global, tabId).starsPayment;
}

export function selectPaymentRequestId<T extends GlobalState>(
  global: T,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
) {
  return selectTabState(global, tabId).payment.requestId;
}

export function selectProviderPublishableKey<T extends GlobalState>(
  global: T,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
) {
  return selectTabState(global, tabId).payment.form?.nativeParams.publishableKey;
}

export function selectProviderPublicToken<T extends GlobalState>(
  global: T,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
) {
  return selectTabState(global, tabId).payment.form?.nativeParams.publicToken;
}

export function selectPaymentCredentialsData<T extends GlobalState>(
  global: T,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
) {
  const payment = selectTabState(global, tabId).payment;
  switch (payment.form?.nativeProvider) {
    case 'stripe':
      return payment.stripeCredentials;
    case 'smartglocal':
      return payment.smartGlocalCredentials;
    default:
      return payment.webFormCredentials;
  }
}

export function selectCanUseGiftProfileAdminFilter<T extends GlobalState>(
  global: T, peerId: string,
) {
  const chat = selectChat(global, peerId);
  const isCurrentUser = global.currentUserId === peerId;
  return isCurrentUser || (chat && isChatChannel(chat) && isChatAdmin(chat) && getHasAdminRight(chat, 'postMessages'));
}

export function selectCanUseGiftProfileFilter<T extends GlobalState>(
  global: T, peerId: string,
) {
  const chat = selectChat(global, peerId);
  const user = selectUser(global, peerId);
  return Boolean(user) || (chat && isChatChannel(chat));
}

export function selectGiftProfileFilter<T extends GlobalState>(
  global: T,
  peerId: string,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
) {
  return selectCanUseGiftProfileFilter(global, peerId) ? selectTabState(global, tabId).savedGifts.filter : undefined;
}

export function selectIsGiftProfileFilterDefault<T extends GlobalState>(
  global: T,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
) {
  return areRecordsShallowEqual(selectTabState(global, tabId).savedGifts.filter, DEFAULT_GIFT_PROFILE_FILTER_OPTIONS);
}

export function selectActiveGiftsCollectionId<T extends GlobalState>(
  global: T,
  peerId: string,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
): ProfileCollectionKey {
  return selectTabState(global, tabId).savedGifts.activeCollectionByPeerId?.[peerId] || 'all';
}

export function selectStarsGiftResaleCommission<T extends GlobalState>(global: T) {
  const permille = global.appConfig?.starsStargiftResaleCommissionPermille;
  return permille !== undefined ? permille / 1000 : undefined;
}
