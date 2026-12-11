import type { ApiWalletGiftDeposit, ApiWalletStakingOperation } from '../../../api/types';

export enum WalletScreen {
  Main,
  Receive,
  Currency,
  Send,
  SendAmount,
  Transaction,
  Collectible,
  PhraseInfo,
  Phrase,
  EnterPhrase,
  Password,
  Passcode,
  DisableBackup,
  ReleaseKey,
  Settings,
  DeleteWallet,
  ReplaceWallet,
  PasscodeRequired,
  TonConnect,
  ConnectedApps,
  ConnectedApp,
  Intro,
  Staking,
  Stake,
  Unstake,
  StakingPending,
}

export type PasswordIntent = 'phrase' | 'send' | 'decrypt' | 'enableBackup' | 'disableBackup' | 'confirmKeyRotation'
  | 'replace' | 'removeSaved' | 'tonConnect' | 'giftSale' | 'staking';

export type WalletTransferPayload = {
  toAddress: string;
  toUserId?: string;
  // Nanotons
  amount: bigint;
  comment?: string;
  shouldEncryptComment?: boolean;
  shouldSendAll?: boolean;
  collectibleAddress?: string;
  giftDeposit?: ApiWalletGiftDeposit;
  // The relayer was to pay the fee
  isGasless?: boolean;
  isAnimated?: boolean;
};

export type WalletSendDraft = {
  // A wallet swapped in meanwhile must not send the draft
  fromAddress?: string;
  collectibleAddress?: string;
  recipient: string;
  // The text of the recipient field: a user picked from the list leaves it as typed, so Back shows the same list
  recipientQuery: string;
  // The user chosen as the recipient, valid while `recipient` is still their address
  recipientUser?: { id: string; address: string };
  amount: string;
  comment: string;
  isCommentPublic: boolean;
};

export const EMPTY_SEND_DRAFT: WalletSendDraft = {
  recipient: '', recipientQuery: '', amount: '', comment: '', isCommentPublic: false,
};

export type WalletStakingDraft = {
  // A wallet swapped in meanwhile must not send the draft
  fromAddress?: string;
  amount: string;
  // Set by the link to stake or unstake everything, and dropped by any edit or a swap to fiat. The amount follows the
  // maximum meanwhile, so a position that grows before the submit still goes out whole.
  isAll?: boolean;
};

export const EMPTY_STAKING_DRAFT: WalletStakingDraft = { amount: '' };

export type WalletStakingPayload = {
  operation: ApiWalletStakingOperation;
  // Nanotons. To stake: what goes into the stake. To unstake: what the pool pays out.
  amount: bigint;
  // The whole balance or the whole position
  isAll?: boolean;
  // The form told that the pool pays the request to unstake out after the round, in whole or in part
  isPayoutDelayed?: boolean;
  isAnimated?: boolean;
};
