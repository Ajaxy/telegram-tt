import type { ApiWalletStakingInfo, ApiWalletTransaction, WalletStakingError } from '../../../../api/types';
import type { WalletFlowError } from '../../../../global/helpers/wallet';
import type { TabState } from '../../../../global/types';

import { STAKING_DEPOSIT_RESERVE_NANOS, STAKING_STAKE_ALL_KEPT_NANOS } from '../../../../config';
import { HOUR } from '../../../../util/dates/units';
import { getBigIntMax } from '../../../../util/numbers';
import { formatPercent } from '../../../../util/text/textFormat';
import { ONE_GRAM_NANOS } from './amount';

// The pool pays the rewards once per validation round of the network, which lasts about this long
export const STAKING_ROUND_HOURS = 18;
// The rate is a float share, so the amount is multiplied by its millionths
const RATE_SCALE = 1_000_000;
const PERMILLE_SCALE = 1000;
const PERMILLE_IN_PERCENT = 10;
const AMOUNT_ERRORS = new Set<WalletStakingError>(['STAKE_AMOUNT_TOO_SMALL', 'UNSTAKE_AMOUNT_TOO_SMALL']);
// The passcode and password screens show these themselves, and take the next try
const CREDENTIAL_ERRORS = new Set<WalletFlowError>([
  'PASSCODE_INVALID', 'PASSCODE_LOCKED', 'PASSWORD_INVALID', 'PASSWORD_MISSING',
]);

// Staking everything leaves the fee of the deposit in the wallet, and the pool keeps the gas reserve out of what the
// wallet attaches, so neither goes into the stake
export function getMaxStakeNanos(balance: bigint) {
  return getBigIntMax(balance - STAKING_STAKE_ALL_KEPT_NANOS - STAKING_DEPOSIT_RESERVE_NANOS, 0n);
}

// What `nanos` earn in a year at `rate`, a share per year. Whole Grams once there is at least one of them, as an
// estimate has no use for more.
export function getYearlyRewardNanos(nanos: bigint, rate: number) {
  const reward = (nanos * BigInt(Math.round(rate * RATE_SCALE))) / BigInt(RATE_SCALE);

  return reward < ONE_GRAM_NANOS ? reward : ((reward + ONE_GRAM_NANOS / 2n) / ONE_GRAM_NANOS) * ONE_GRAM_NANOS;
}

// One decimal at most, e.g. `4.2%` for 0.042
export function formatStakingRate(rate: number) {
  return formatPercent(Math.round(rate * PERMILLE_SCALE) / PERMILLE_IN_PERCENT);
}

// The position while an amount in it waits for the close of the round
export function getPendingStake(staking?: ApiWalletStakingInfo) {
  return staking && staking.pending > 0n ? staking : undefined;
}

// As in the Android app, a request to stake or unstake waits while the last one is on its way or the position does not
// show it yet (`updating`), and while another transfer is on its way, which the balance does not count yet
export function getStakingBlock(transactions: ApiWalletTransaction[] | undefined, isPolling?: boolean) {
  if (isPolling) return 'updating';

  const pending = transactions?.filter(({ isPending }) => isPending);
  if (!pending?.length) return undefined;

  return pending.some(({ peer }) => peer.type === 'staking') ? 'updating' : 'transferPending';
}

// A refusal of the request itself, which the form shows under the amount
export function getStakingFormError(walletStaking?: TabState['walletStaking']) {
  const error = walletStaking?.status === 'error' ? walletStaking.error : undefined;

  return error && !CREDENTIAL_ERRORS.has(error) ? error : undefined;
}

// The pool tells an amount too small only when it is asked
export function getIsStakingAmountRefused(error?: WalletStakingError) {
  return Boolean(error && AMOUNT_ERRORS.has(error));
}

// The pending amount holds both the payouts of withdrawal requests and the deposits made near the end of a round, and
// the server does not tell them apart. A deposit told as a withdrawal promises Grams that never arrive, while a
// withdrawal told neutrally only says less, so it counts as a withdrawal only on evidence: the newest staking operation
// that can add to the amount is a withdrawal request, and no deposit falls within the round. Failed operations add
// nothing, and `transactions`, local rows included, go newest first.
export function getIsPendingStakeWithdrawal(transactions: ApiWalletTransaction[] | undefined, roundClosesAt: number) {
  const operations = transactions?.flatMap(({ peer, timestamp, isFailed }) => (
    peer.type === 'staking' && !isFailed ? [{ action: peer.action, timestamp }] : []
  )) ?? [];

  // A paid withdrawal from the close on is the payout itself, while a deposit or a request adds whatever its date
  const newest = operations.find(({ action, timestamp }) => action !== 'withdraw' || timestamp < roundClosesAt);
  if (newest?.action !== 'withdrawPending') return false;

  // The length of a round is an estimate, and a window too long only keeps the wording neutral
  const roundStartedAt = roundClosesAt - STAKING_ROUND_HOURS * HOUR;

  return !operations.some(({ action, timestamp }) => action === 'deposit' && timestamp >= roundStartedAt);
}

// As in the Android app, a withdrawal request waits for its payout while the position has an amount pending. Requests
// from earlier rounds have been paid, and the round length is an estimate.
export function getIsStakingPayoutAwaited(
  { peer, timestamp, isPending, isFailed }: ApiWalletTransaction, pendingRoundClosesAt?: number,
) {
  return pendingRoundClosesAt !== undefined && !isPending && !isFailed
    && peer.type === 'staking' && peer.action === 'withdrawPending'
    && timestamp >= pendingRoundClosesAt - STAKING_ROUND_HOURS * HOUR;
}
