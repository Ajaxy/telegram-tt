import type { Api as GramJs } from '../../../lib/gramjs';
import type { ApiMessage } from '../../types';
import { MAIN_THREAD_ID } from '../../types';

import { buildApiThreadInfoFromDialog, buildThreadReadState } from '../apiBuilders/chats';
import { getApiChatIdFromMtpPeer } from '../apiBuilders/peers';
import { sendApiUpdate } from './apiUpdateEmitter';

export function sendDialogUpdates(dialog: GramJs.Dialog, lastMessage?: ApiMessage) {
  const chatId = getApiChatIdFromMtpPeer(dialog.peer);

  sendApiUpdate({
    '@type': 'updateThreadInfo',
    threadInfo: buildApiThreadInfoFromDialog(chatId, dialog),
  });

  sendApiUpdate({
    '@type': 'updateThreadReadState',
    chatId,
    threadId: MAIN_THREAD_ID,
    readState: buildThreadReadState(dialog),
  });

  if (lastMessage) {
    sendApiUpdate({
      '@type': 'updateChatLastMessage',
      id: chatId,
      lastMessage,
    });
  }
}
