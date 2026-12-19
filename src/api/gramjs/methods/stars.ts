import { Api as GramJs } from '../../../lib/gramjs';
import { RPCError } from '../../../lib/gramjs/errors';

import type { GiftProfileFilterOptions, ResaleGiftsFilterOptions } from '../../../types';
import type {
  ApiChat,
  ApiPeer,
  ApiRequestInputSavedStarGift,
  ApiStarGiftRegular,
  ApiTypeCurrencyAmount,
} from '../../types';

import { GIFT_PASSWORD_ERRORS, TON_CURRENCY_CODE } from '../../../config';
import { buildApiChatFromPreview } from '../apiBuilders/chats';
import {
  buildApiFormattedText,
} from '../apiBuilders/common';
import {
  buildApiResaleGifts,
  buildApiSavedStarGift,
  buildApiStarGift,
  buildApiStarGiftAttribute,
  buildApiStarGiftAuctionAcquiredGift,
  buildApiStarGiftAuctionState,
  buildApiStarGiftCollection,
  buildApiStarGiftUpgradePreview,
  buildInputResaleGiftsAttributes,
} from '../apiBuilders/gifts';
import {
  buildApiCurrencyAmount,
  buildApiStarsGiftOptions,
  buildApiStarsGiveawayOptions,
  buildApiStarsSubscription,
  buildApiStarsTransaction,
  buildApiStarTopupOption,
  buildApiUniqueStarGiftValueInfo,
} from '../apiBuilders/payments';
import { buildApiUser } from '../apiBuilders/users';
import { getGiftTmpPassword, resetGiftTmpPassword, storeGiftTmpPassword } from '../giftTmpPassword';
import {
  buildInputPeer,
  buildInputSavedStarGift,
  buildInputStarsAmount,
  buildInputUser,
  DEFAULT_PRIMITIVES } from '../gramjsBuilders';
import { checkErrorType, wrapError } from '../helpers/misc';
import { getTmpPassword, invokeRequest } from './client';
import { getTemporaryPaymentPassword } from './twoFaSettings';

const GIFT_TMP_PASSWORD_PERIOD = 600;
const TMP_PASSWORD_REQUIRED = { isPasswordRequired: true } as const;

export async function fetchCheckCanSendGift({ giftId }: { giftId: string }) {
  const result = await invokeRequest(new GramJs.payments.CheckCanSendGift({
    giftId: BigInt(giftId),
  }));

  if (!result) {
    return undefined;
  }

  if (result instanceof GramJs.payments.CheckCanSendGiftResultOk) {
    return { canSend: true };
  }

  if (result instanceof GramJs.payments.CheckCanSendGiftResultFail) {
    return { canSend: false, reason: buildApiFormattedText(result.reason) };
  }

  return undefined;
}

export async function fetchStarsGiveawayOptions() {
  const result = await invokeRequest(new GramJs.payments.GetStarsGiveawayOptions());

  if (!result) {
    return undefined;
  }

  return result.map(buildApiStarsGiveawayOptions);
}

export async function fetchStarGifts() {
  const result = await invokeRequest(new GramJs.payments.GetStarGifts({
    hash: DEFAULT_PRIMITIVES.INT,
  }));

  if (!result || result instanceof GramJs.payments.StarGiftsNotModified) {
    return undefined;
  }

  const chats = result.chats?.map((chat) => buildApiChatFromPreview(chat)).filter(Boolean);
  const users = result.users?.map(buildApiUser).filter(Boolean);

  // Right now, only regular star gifts can be bought, but API are not specific
  const gifts
    = result.gifts.map(buildApiStarGift).filter((gift): gift is ApiStarGiftRegular => gift.type === 'starGift');

  return {
    gifts,
    chats,
    users,
  };
}

export async function fetchResaleGifts({
  giftId,
  offset = DEFAULT_PRIMITIVES.STRING,
  limit = DEFAULT_PRIMITIVES.INT,
  attributesHash,
  filter,
  forCraft,
}: {
  giftId: string;
  offset?: string;
  limit?: number;
  attributesHash?: string;
  filter?: ResaleGiftsFilterOptions;
  forCraft?: boolean;
}) {
  type GetResaleStarGifts = ConstructorParameters<typeof GramJs.payments.GetResaleStarGifts>[0];

  const params: GetResaleStarGifts = {
    giftId: BigInt(giftId),
    offset,
    limit,
    attributesHash: attributesHash ? BigInt(attributesHash) : DEFAULT_PRIMITIVES.BIGINT,
    attributes: buildInputResaleGiftsAttributes(getResaleGiftsAttributes(filter, true)),
    forCraft: forCraft || undefined,
    sortByPrice: filter?.sortType === 'byPrice' || undefined,
    sortByNum: filter?.sortType === 'byNumber' || undefined,
    starsOnly: filter?.starsOnly || undefined,
    tonOnly: filter?.tonOnly || undefined,
    fragmentOnly: !forCraft ? filter?.fragmentOnly || undefined : undefined,
  };

  const result = await invokeRequest(new GramJs.payments.GetResaleStarGifts(params));

  if (!result) {
    return undefined;
  }

  return buildApiResaleGifts(result);
}

export async function fetchMergedResaleGifts({
  giftIds,
  offset = DEFAULT_PRIMITIVES.STRING,
  limit = DEFAULT_PRIMITIVES.INT,
  attributesHash,
  filter,
}: {
  giftIds: string[];
  offset?: string;
  limit?: number;
  attributesHash?: string;
  filter: ResaleGiftsFilterOptions;
}) {
  type GetResaleStarGiftsMerged = ConstructorParameters<typeof GramJs.payments.GetResaleStarGiftsMerged>[0];

  const params: GetResaleStarGiftsMerged = {
    giftIds: giftIds.map((id) => BigInt(id)),
    offset,
    limit,
    attributesHash: attributesHash ? BigInt(attributesHash) : DEFAULT_PRIMITIVES.BIGINT,
    attributes: buildInputResaleGiftsAttributes(getResaleGiftsAttributes(filter, giftIds.length === 1)),
    query: filter.query || undefined,
    sortByPrice: filter.sortType === 'byPrice' || filter.sortType === 'byPriceDesc' || undefined,
    sortByNum: filter.sortType === 'byNumber' || undefined,
    sortDesc: filter.sortType === 'byPriceDesc' || undefined,
    starsOnly: filter.starsOnly || undefined,
    tonOnly: filter.tonOnly || undefined,
  };

  try {
    const result = await invokeRequest(new GramJs.payments.GetResaleStarGiftsMerged(params), { shouldThrow: true });

    if (!result) {
      return undefined;
    }

    return buildApiResaleGifts(result);
  } catch (err) {
    if (err instanceof RPCError) {
      return wrapError(err);
    }
    return undefined;
  }
}

// Models belong to a single collection, so the server ignores them for several collections
function getResaleGiftsAttributes(filter: ResaleGiftsFilterOptions | undefined, withModels: boolean) {
  return [
    ...(filter?.backdropAttributes ?? []),
    ...(withModels ? filter?.modelAttributes ?? [] : []),
    ...(filter?.patternAttributes ?? []),
  ];
}

export async function fetchSavedStarGifts({
  peer,
  offset = DEFAULT_PRIMITIVES.STRING,
  limit = DEFAULT_PRIMITIVES.INT,
  filter,
  collectionId,
}: {
  peer: ApiPeer;
  offset?: string;
  limit?: number;
  filter?: GiftProfileFilterOptions;
  collectionId?: number;
}) {
  type GetSavedStarGiftsParams = ConstructorParameters<typeof GramJs.payments.GetSavedStarGifts>[0];

  const params: GetSavedStarGiftsParams = {
    peer: buildInputPeer(peer.id, peer.accessHash),
    offset,
    limit,
    collectionId,
    ...(filter && {
      sortByValue: filter.sortType === 'byValue' || undefined,
      excludeUnlimited: !filter.shouldIncludeUnlimited || undefined,
      excludeUpgradable: !filter.shouldIncludeUpgradable || undefined,
      excludeUnupgradable: !filter.shouldIncludeLimited || undefined,
      excludeUnique: !filter.shouldIncludeUnique || undefined,
      excludeSaved: !filter.shouldIncludeDisplayed || undefined,
      excludeUnsaved: !filter.shouldIncludeHidden || undefined,
    } satisfies Partial<GetSavedStarGiftsParams>),
  };

  const result = await invokeRequest(new GramJs.payments.GetSavedStarGifts(params));

  if (!result) {
    return undefined;
  }

  const gifts = result.gifts.map((g) => buildApiSavedStarGift(g, peer.id));

  return {
    gifts,
    nextOffset: result.nextOffset,
  };
}

export function saveStarGift({
  inputGift,
  shouldUnsave,
}: {
  inputGift: ApiRequestInputSavedStarGift;
  shouldUnsave?: boolean;
}) {
  return invokeRequest(new GramJs.payments.SaveStarGift({
    stargift: buildInputSavedStarGift(inputGift),
    unsave: shouldUnsave || undefined,
  }));
}

// Shows a gift held in the wallet on the own profile, or hides it from every profile
export function displayStarGift({
  slug,
  shouldDisplay,
}: {
  slug: string;
  shouldDisplay?: boolean;
}) {
  return invokeRequest(new GramJs.payments.DisplayStarGift({
    slug,
    peer: shouldDisplay ? new GramJs.InputPeerSelf() : undefined,
  }));
}

export function convertStarGift({
  inputSavedGift,
}: {
  inputSavedGift: ApiRequestInputSavedStarGift;
}) {
  return invokeRequest(new GramJs.payments.ConvertStarGift({
    stargift: buildInputSavedStarGift(inputSavedGift),
  }));
}

export function deleteStarGift({
  inputSavedGift,
}: {
  inputSavedGift: ApiRequestInputSavedStarGift;
}) {
  return invokeRequest(new GramJs.payments.DeleteStarGift({
    stargift: buildInputSavedStarGift(inputSavedGift),
  }));
}

export async function fetchStarsGiftOptions({
  chat,
}: {
  chat?: ApiChat;
}) {
  const result = await invokeRequest(new GramJs.payments.GetStarsGiftOptions({
    userId: chat && buildInputUser(chat.id, chat.accessHash),
  }));

  if (!result) {
    return undefined;
  }

  return result.map(buildApiStarsGiftOptions);
}

export async function fetchStarsStatus({
  isTon,
}: {
  isTon?: boolean;
} = {}) {
  const result = await invokeRequest(new GramJs.payments.GetStarsStatus({
    peer: new GramJs.InputPeerSelf(),
    ton: isTon || undefined,
  }));

  if (!result) {
    return undefined;
  }

  const balance = buildApiCurrencyAmount(result.balance);
  if (!balance) {
    return undefined;
  }

  return {
    nextHistoryOffset: result.nextOffset,
    history: result.history?.map(buildApiStarsTransaction).filter(Boolean),
    nextSubscriptionOffset: result.subscriptionsNextOffset,
    subscriptions: result.subscriptions?.map(buildApiStarsSubscription),
    balance,
  };
}

export async function fetchStarsTransactions({
  peer,
  offset = DEFAULT_PRIMITIVES.STRING,
  limit = DEFAULT_PRIMITIVES.INT,
  isInbound,
  isOutbound,
  isTon,
  shouldIgnoreErrors,
}: {
  peer?: ApiPeer;
  offset?: string;
  limit?: number;
  isInbound?: boolean;
  isOutbound?: boolean;
  isTon?: boolean;
  shouldIgnoreErrors?: boolean;
}) {
  const inputPeer = peer ? buildInputPeer(peer.id, peer.accessHash) : new GramJs.InputPeerSelf();
  const result = await invokeRequest(new GramJs.payments.GetStarsTransactions({
    peer: inputPeer,
    offset,
    limit,
    inbound: isInbound || undefined,
    outbound: isOutbound || undefined,
    ton: isTon || undefined,
  }), {
    shouldIgnoreErrors,
  });

  if (!result) {
    return undefined;
  }

  const balance = buildApiCurrencyAmount(result.balance);
  if (!balance) {
    return undefined;
  }

  return {
    nextOffset: result.nextOffset,
    history: result.history?.map(buildApiStarsTransaction).filter(Boolean),
    balance,
  };
}

export async function fetchStarsTransactionById({
  id, peer, ton,
}: {
  id: string;
  peer?: ApiPeer;
  ton?: true;
}) {
  const inputPeer = peer ? buildInputPeer(peer.id, peer.accessHash) : new GramJs.InputPeerSelf();
  const result = await invokeRequest(new GramJs.payments.GetStarsTransactionsByID({
    peer: inputPeer,
    ton,
    id: [new GramJs.InputStarsTransaction({
      id,
    })],
  }));

  if (!result?.history?.[0]) {
    return undefined;
  }

  return {
    transaction: buildApiStarsTransaction(result?.history[0]),
  };
}

export async function fetchStarsSubscriptions({
  offset = DEFAULT_PRIMITIVES.STRING,
  peer,
}: {
  offset?: string; limit?: number;
  peer?: ApiPeer;
}) {
  const inputPeer = peer ? buildInputPeer(peer.id, peer.accessHash) : new GramJs.InputPeerSelf();
  const result = await invokeRequest(new GramJs.payments.GetStarsSubscriptions({
    peer: inputPeer,
    offset,
  }));

  if (!result?.subscriptions) {
    return undefined;
  }

  const balance = buildApiCurrencyAmount(result.balance);
  if (!balance) {
    return undefined;
  }

  return {
    nextOffset: result.subscriptionsNextOffset,
    subscriptions: result.subscriptions.map(buildApiStarsSubscription),
    balance,
  };
}

export async function changeStarsSubscription({
  peer, subscriptionId, isCancelled,
}: {
  peer?: ApiPeer;
  subscriptionId: string;
  isCancelled: boolean;
}) {
  const result = await invokeRequest(new GramJs.payments.ChangeStarsSubscription({
    peer: peer ? buildInputPeer(peer.id, peer.accessHash) : new GramJs.InputPeerSelf(),
    subscriptionId,
    canceled: isCancelled,
  }));

  return result;
}

export async function fulfillStarsSubscription({
  peer, subscriptionId,
}: {
  peer?: ApiPeer;
  subscriptionId: string;
}) {
  const result = await invokeRequest(new GramJs.payments.FulfillStarsSubscription({
    peer: peer ? buildInputPeer(peer.id, peer.accessHash) : new GramJs.InputPeerSelf(),
    subscriptionId,
  }));

  return result;
}

export async function fetchStarsTopupOptions() {
  const result = await invokeRequest(new GramJs.payments.GetStarsTopupOptions());

  if (!result) {
    return undefined;
  }

  return result.map(buildApiStarTopupOption);
}

export async function fetchUniqueStarGift({ slug }: {
  slug: string;
}) {
  try {
    const result = await invokeRequest(new GramJs.payments.GetUniqueStarGift({ slug }), {
      shouldThrow: true,
    });

    if (!result) return undefined;

    const gift = buildApiStarGift(result.gift);
    if (gift.type !== 'starGiftUnique') return undefined;
    return gift;
  } catch (err) {
    if (err instanceof RPCError) {
      return wrapError(err);
    }
    return undefined;
  }
}

export async function fetchStarGiftUpgradePreview({
  giftId,
}: {
  giftId: string;
}) {
  const result = await invokeRequest(new GramJs.payments.GetStarGiftUpgradePreview({
    giftId: BigInt(giftId),
  }));

  if (!result) {
    return undefined;
  }

  return buildApiStarGiftUpgradePreview(result);
}

export async function fetchStarGiftAuctionState({
  giftId,
  slug,
  version = 0,
}: {
  giftId?: string;
  slug?: string;
  version?: number;
}) {
  if (!giftId && !slug) return undefined;

  const auction = slug
    ? new GramJs.InputStarGiftAuctionSlug({ slug })
    : new GramJs.InputStarGiftAuction({ giftId: BigInt(giftId!) });

  const result = await invokeRequest(new GramJs.payments.GetStarGiftAuctionState({
    auction,
    version,
  }));

  if (!result) {
    return undefined;
  }

  return buildApiStarGiftAuctionState(result);
}

export async function fetchStarGiftAuctionAcquiredGifts({
  giftId,
}: {
  giftId: string;
}) {
  const result = await invokeRequest(new GramJs.payments.GetStarGiftAuctionAcquiredGifts({
    giftId: BigInt(giftId),
  }));

  if (!result) {
    return undefined;
  }

  return {
    gifts: result.gifts.map(buildApiStarGiftAuctionAcquiredGift),
  };
}

export async function fetchStarGiftActiveAuctions() {
  const result = await invokeRequest(new GramJs.payments.GetStarGiftActiveAuctions({
    hash: DEFAULT_PRIMITIVES.BIGINT,
  }));

  if (!result || result instanceof GramJs.payments.StarGiftActiveAuctionsNotModified) {
    return undefined;
  }

  return {
    auctions: result.auctions.map(buildApiStarGiftAuctionState).filter(Boolean),
  };
}

export function upgradeStarGift({
  inputSavedGift,
  shouldKeepOriginalDetails,
}: {
  inputSavedGift: ApiRequestInputSavedStarGift;
  shouldKeepOriginalDetails?: true;
}) {
  return invokeRequest(new GramJs.payments.UpgradeStarGift({
    stargift: buildInputSavedStarGift(inputSavedGift),
    keepOriginalDetails: shouldKeepOriginalDetails,
  }), {
    shouldReturnTrue: true,
  });
}

export function transferStarGift({
  inputSavedGift,
  toPeer,
}: {
  inputSavedGift: ApiRequestInputSavedStarGift;
  toPeer: ApiPeer;
}) {
  return invokeRequest(new GramJs.payments.TransferStarGift({
    stargift: buildInputSavedStarGift(inputSavedGift),
    toId: buildInputPeer(toPeer.id, toPeer.accessHash),
  }), {
    shouldReturnTrue: true,
  });
}

export function toggleSavedGiftPinned({
  inputSavedGifts,
  peer,
}: {
  inputSavedGifts: ApiRequestInputSavedStarGift[];
  peer: ApiPeer;
}) {
  return invokeRequest(new GramJs.payments.ToggleStarGiftsPinnedToTop({
    stargift: inputSavedGifts.map(buildInputSavedStarGift),
    peer: buildInputPeer(peer.id, peer.accessHash),
  }), {
    shouldReturnTrue: true,
  });
}

export function updateStarGiftPrice({
  inputSavedGift,
  price,
}: {
  inputSavedGift: ApiRequestInputSavedStarGift;
  price: ApiTypeCurrencyAmount;
}) {
  return invokeRequest(new GramJs.payments.UpdateStarGiftPrice({
    stargift: buildInputSavedStarGift(inputSavedGift),
    resellAmount: buildInputStarsAmount(price),
  }), {
    shouldReturnTrue: true,
  });
}

export async function fetchUniqueStarGiftValueInfo({ slug }: { slug: string }) {
  const result = await invokeRequest(new GramJs.payments.GetUniqueStarGiftValueInfo({
    slug,
  }));

  if (!result) {
    return undefined;
  }

  return buildApiUniqueStarGiftValueInfo(result);
}

export async function fetchStarGiftWithdrawalUrl({
  inputGift,
  password,
}: {
  inputGift: ApiRequestInputSavedStarGift;
  password: string;
}) {
  try {
    const tmpPasswordResult = await getTemporaryPaymentPassword(password);

    if (!tmpPasswordResult) {
      return undefined;
    }

    if ('error' in tmpPasswordResult) {
      return tmpPasswordResult;
    }

    const result = await invokeRequest(new GramJs.payments.GetStarGiftWithdrawalUrl({
      stargift: buildInputSavedStarGift(inputGift),
      tmpPassword: tmpPasswordResult.tmpPassword,
    }), {
      shouldThrow: true,
    });

    if (!result) {
      return undefined;
    }

    return { url: result.url };
  } catch (err: unknown) {
    if (!checkErrorType(err)) return undefined;

    return wrapError(err);
  }

  return undefined;
}

export async function withdrawStarGift({
  inputGift,
  shouldKeepOnProfile,
  password,
}: {
  inputGift: ApiRequestInputSavedStarGift;
  shouldKeepOnProfile?: boolean;
  password?: string;
}) {
  try {
    return await invokeWithGiftTmpPassword(password, (tmpPassword) => (
      invokeRequest(new GramJs.payments.WithdrawStarGift({
        keepOnProfile: shouldKeepOnProfile || undefined,
        stargift: buildInputSavedStarGift(inputGift),
        tmpPassword,
      }), {
        shouldThrow: true,
      })
    ));
  } catch (err: unknown) {
    if (!checkErrorType(err)) return undefined;

    return wrapError(err);
  }
}

export async function fetchTonAvailableBalance() {
  const result = await invokeRequest(new GramJs.payments.GetStarsRevenueStats({
    ton: true,
    peer: new GramJs.InputPeerSelf(),
  }), {
    shouldIgnoreErrors: true,
  });

  if (!result) {
    return undefined;
  }

  const { status } = result;
  const availableBalance = buildApiCurrencyAmount(status.availableBalance);
  if (availableBalance.currency !== TON_CURRENCY_CODE) {
    return undefined;
  }

  return status.withdrawalEnabled ? availableBalance : { ...availableBalance, amount: 0n };
}

export async function withdrawTonRevenueToWallet({ password }: { password: string }) {
  try {
    const tmpPasswordResult = await getTemporaryPaymentPassword(password);

    if (!tmpPasswordResult) {
      return undefined;
    }

    if ('error' in tmpPasswordResult) {
      return tmpPasswordResult;
    }

    const result = await invokeRequest(new GramJs.payments.WithdrawStarsRevenueToWallet({
      ton: true,
      peer: new GramJs.InputPeerSelf(),
      tmpPassword: tmpPasswordResult.tmpPassword,
    }), {
      shouldThrow: true,
    });

    return result;
  } catch (err: unknown) {
    if (!checkErrorType(err)) return undefined;

    return wrapError(err);
  }
}

// Without a typed password the request goes with the stored temporary one, if it is still valid
async function invokeWithGiftTmpPassword<T>(
  password: string | undefined,
  invoke: (tmpPassword: Uint8Array<ArrayBuffer>) => Promise<T>,
): Promise<T | typeof TMP_PASSWORD_REQUIRED> {
  const storedTmpPassword = password ? undefined : getGiftTmpPassword();
  if (!password && !storedTmpPassword) return TMP_PASSWORD_REQUIRED;

  const tmpPassword = storedTmpPassword || await issueGiftTmpPassword(password!);

  try {
    return await invoke(tmpPassword);
  } catch (err: unknown) {
    // A gift request carries only the temporary password, so a password error means the server refused it
    if (!(err instanceof RPCError) || !GIFT_PASSWORD_ERRORS.has(err.errorMessage)) throw err;

    if (getGiftTmpPassword() === tmpPassword) resetGiftTmpPassword();

    if (storedTmpPassword) return TMP_PASSWORD_REQUIRED;

    throw err;
  }
}

async function issueGiftTmpPassword(password: string) {
  const result = await getTmpPassword(password, GIFT_TMP_PASSWORD_PERIOD);
  if (!(result instanceof GramJs.account.TmpPassword)) throw new Error('Temporary password is not issued');

  storeGiftTmpPassword(result.tmpPassword, result.validUntil);

  return result.tmpPassword;
}

export async function fetchStarGiftCollections({
  peer,
  hash,
}: {
  peer: ApiPeer;
  hash?: string;
}) {
  const result = await invokeRequest(new GramJs.payments.GetStarGiftCollections({
    peer: buildInputPeer(peer.id, peer.accessHash),
    hash: hash ? BigInt(hash) : DEFAULT_PRIMITIVES.BIGINT,
  }));

  if (!result || result instanceof GramJs.payments.StarGiftCollectionsNotModified) {
    return undefined;
  }

  return {
    collections: result.collections.map(buildApiStarGiftCollection).filter(Boolean),
  };
}

export function resolveStarGiftOffer({
  offerMsgId,
  shouldDecline,
}: {
  offerMsgId: number;
  shouldDecline?: boolean;
}) {
  return invokeRequest(new GramJs.payments.ResolveStarGiftOffer({
    offerMsgId,
    decline: shouldDecline || undefined,
  }), {
    shouldReturnTrue: true,
  });
}

export function declineStarGiftOnchainOffer({ offerMsgId }: { offerMsgId: number }) {
  return invokeRequest(new GramJs.payments.DeclineStarGiftOnchainOffer({ offerMsgId }), {
    shouldReturnTrue: true,
  });
}

export async function fetchCraftStarGifts({
  giftId,
  peerId,
  offset = DEFAULT_PRIMITIVES.STRING,
  limit = DEFAULT_PRIMITIVES.INT,
}: {
  giftId: string;
  peerId: string;
  offset?: string;
  limit?: number;
}) {
  const result = await invokeRequest(new GramJs.payments.GetCraftStarGifts({
    giftId: BigInt(giftId),
    offset,
    limit,
  }));

  if (!result) {
    return undefined;
  }

  return {
    gifts: result.gifts.map((g) => buildApiSavedStarGift(g, peerId)),
    nextOffset: result.nextOffset,
    count: result.count,
  };
}

export async function craftStarGift({
  inputSavedGifts,
}: {
  inputSavedGifts: ApiRequestInputSavedStarGift[];
}) {
  try {
    await invokeRequest(new GramJs.payments.CraftStarGift({
      stargift: inputSavedGifts.map(buildInputSavedStarGift),
    }), {
      shouldThrow: true,
    });
    return undefined;
  } catch (err) {
    if (err instanceof RPCError) {
      return { error: err.errorMessage };
    }
    throw err;
  }
}

export async function fetchStarGiftUpgradeAttributes({
  giftId,
}: {
  giftId: string;
}) {
  const result = await invokeRequest(new GramJs.payments.GetStarGiftUpgradeAttributes({
    giftId: BigInt(giftId),
  }));

  if (!result) {
    return undefined;
  }

  return {
    attributes: result.attributes.map(buildApiStarGiftAttribute).filter(Boolean),
  };
}
