import type { ApiChatType, ApiPhoto } from '../../api/types';
import type { WebApp } from '../../types/webapp';

import { REPLIES_USER_ID, VERIFICATION_CODES_USER_ID } from '../../config';

export function getBotCoverMediaHash(photo: ApiPhoto) {
  return `photo${photo.id}?size=x`;
}

export function convertToApiChatType(type: string): ApiChatType | undefined {
  if (type === 'channels') return 'channels';
  if (type === 'chats' || type === 'groups') return 'chats';
  if (type === 'users') return 'users';
  if (type === 'bots') return 'bots';
  return undefined;
}

export function getWebAppKey(webApp: Partial<WebApp>) {
  const {
    botId, requestUrl = '', appShortName = '', peerId = '', threadId = '', startParam = '',
  } = webApp;
  const params = new URLSearchParams({
    url: requestUrl, app: appShortName, peer: peerId, thread: String(threadId), start: startParam,
  });

  return `${botId}?${params}`;
}

export function isSystemBot(botId: string) {
  return botId === REPLIES_USER_ID || botId === VERIFICATION_CODES_USER_ID;
}
