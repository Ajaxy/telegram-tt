import type { ApiWalletStakingAction, ApiWalletTransaction } from '../../../../api/types';
import type { RegularLangKey } from '../../../../types/language';

export function getWalletStakingActionKey(action: ApiWalletStakingAction): RegularLangKey {
  switch (action) {
    case 'deposit':
      return 'WalletTransactionStakingDeposit';
    case 'withdraw':
      return 'WalletTransactionStakingWithdrawal';
    case 'withdrawPending':
      return 'WalletTransactionStakingRequest';
  }
}

// A withdrawal request leads to an incoming payout, while the server does not say how it marks the request itself
export function getIsWalletTransactionIncoming({ peer, isIncoming }: ApiWalletTransaction) {
  return peer.type === 'staking' ? peer.action !== 'deposit' : isIncoming;
}

// A staking operation without Grams, as a withdrawal request, has no amount: its payout comes as a record of its own
export function getHasWalletTransactionAmount({ peer, amount }: ApiWalletTransaction) {
  return peer.type !== 'staking' || amount !== 0n;
}
