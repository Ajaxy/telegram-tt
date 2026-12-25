import type {
  ApiTonConnectEmulation, ApiTonConnectReview, ApiTonConnectTransaction,
} from '../../types';
import type { fetchTonConnectAssets } from '../methods/wallet';

import { toBounceableAddress, toRawAddress } from '../../../lib/ton/address';

export function buildTonConnectReview(
  transaction: ApiTonConnectTransaction, ownAddress: string, assets: Awaited<ReturnType<typeof fetchTonConnectAssets>>,
  emulation: ApiTonConnectEmulation | undefined, isSignMessage: boolean,
): ApiTonConnectReview {
  const own = toRawAddress(ownAddress);
  const actions: ApiTonConnectReview['actions'] = [];
  const remaining = emulation?.actions.slice() || [];
  const outgoing = emulation?.messages?.slice() || [];
  let isIncomplete = emulation?.isIncomplete || emulation?.messageCount !== transaction.messages.length
    || outgoing.length !== transaction.messages.length;
  let hasMissingAsset = false;
  let hasUnknownCall = false;
  let issue: ApiTonConnectReview['issue'];

  for (const { address, amount, asset, payload, comment, stateInit } of transaction.messages) {
    const raw = toRawAddress(address)!;
    const contract = toBounceableAddress(raw);
    const value = BigInt(amount).toString();
    const index = outgoing.findIndex((message) => message.address === raw && message.amount === value);
    if (index < 0) {
      isIncomplete = true;
    } else {
      outgoing.splice(index, 1);
      const callIndex = remaining.findIndex((action) => action.address === contract && action.amount === value
        && (action.type === 'withdraw' || (action.type === 'callContract' && action.isOutgoing)));
      if (callIndex >= 0) remaining.splice(callIndex, 1);
    }

    const resolved = asset && (asset.type === 'nftTransfer' ? assets.items : assets.wallets).get(raw);
    // DEX proxies reuse the transfer opcodes, so only an asset the wallet owns is shown as a transfer
    const isOwnAsset = resolved !== undefined && resolved.owner === own;
    if (asset && !resolved && assets.isFailed) issue ??= 'assetUnavailable';
    const isUnknownCall = Boolean(stateInit || (!isOwnAsset && payload && comment === undefined));
    hasUnknownCall ||= isUnknownCall;

    if (!asset || !isOwnAsset) {
      actions.push({
        type: isUnknownCall ? 'callContract' : 'withdraw', address, amount: value, isOutgoing: true, comment,
      });
      continue;
    }

    const { type, recipient } = asset;
    const destination = recipient && toBounceableAddress(recipient);
    const match = remaining.findIndex((action) => action.isOutgoing && action.type === type
      && action.asset?.address === resolved.asset.address && action.assetAmount === asset.amount
      && action.address === destination);
    let details = resolved.asset;

    // Consume each trace action once, including repeated identical transfers
    if (match < 0) {
      hasMissingAsset = true;
    } else {
      const matched = remaining.splice(match, 1)[0].asset!;
      details = {
        address: resolved.asset.address,
        name: resolved.asset.name ?? matched.name,
        decimals: resolved.asset.decimals ?? matched.decimals,
        collection: resolved.asset.collection ?? matched.collection,
      };
    }

    actions.push({
      type,
      address: destination,
      asset: details,
      assetAmount: asset.amount,
      isOutgoing: true,
      comment: asset.comment,
      isToSelf: recipient ? toRawAddress(recipient) === own : undefined,
      isUnconfirmed: match < 0 || emulation?.isFailed || emulation?.isIncomplete,
    });
  }

  const hasConflictingAsset = hasMissingAsset && remaining.some((action) => action.isOutgoing && action.asset
    && (action.type === 'nftTransfer' || action.assetAmount !== undefined)
    && (action.type === 'jettonBurn' || action.address));
  if (hasConflictingAsset || outgoing.some(({ address, amount }) => address && amount !== undefined)) {
    issue = 'mismatch';
  }

  if (remaining.some(({ isOutgoing, type, asset, assetAmount }) => isOutgoing
    && (type === 'jettonTransfer' || type === 'jettonBurn' || type === 'nftTransfer')
    && (!asset || (type !== 'nftTransfer' && assetAmount === undefined)))) {
    issue ??= 'assetUnavailable';
  }

  // Mode 3 may skip messages in an external simulation before the relayer funds the internal message
  const canSignWithoutForecast = isSignMessage && !issue;
  issue ??= !emulation ? 'unavailable' : emulation.isFailed ? 'failed'
    : isIncomplete ? 'incomplete' : undefined;

  return {
    actions,
    effects: issue ? remaining.filter((action) => action.isOutgoing || action.type === 'withdraw') : remaining,
    hasUnknownCall,
    issue,
    canConfirm: !issue || canSignWithoutForecast,
  };
}
