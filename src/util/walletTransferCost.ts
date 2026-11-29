import type { ApiWalletGiftSale } from '../api/types';

import { GRAM_TRANSFER_FEE_RESERVE } from '../config';
import { getBigIntMax } from './numbers';

type TransferMessage = { amount: bigint | string };

export function getMessagesAmount(messages: TransferMessage[]) {
  return messages.reduce((sum, { amount }) => sum + BigInt(amount), 0n);
}

// How much the wallet needs to send a batch: the amounts of the messages plus the fee. The fee estimate can be missing
// or too low, so the fee is at least a reserve for each message.
export function getBatchTransferCost(messages: TransferMessage[], fee: bigint | undefined) {
  return getMessagesAmount(messages) + getBigIntMax(fee ?? 0n, GRAM_TRANSFER_FEE_RESERVE * BigInt(messages.length));
}

// If the relayer pays, only the gasless messages count, as in the Android app
export function getWalletGiftSaleCost(
  { messages, gaslessMessages, isGaslessAvailable }: Pick<
    ApiWalletGiftSale, 'messages' | 'gaslessMessages' | 'isGaslessAvailable'
  >,
  fee: bigint | undefined,
  isGasless?: boolean,
) {
  return isGasless && (gaslessMessages || isGaslessAvailable)
    ? getMessagesAmount(gaslessMessages ?? messages) : getBatchTransferCost(messages, fee);
}
