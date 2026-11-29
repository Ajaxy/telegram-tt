import type { ApiMessage, ApiSponsoredMessage } from '../../../api/types';
import type { ThreadId } from '../../../types';

import { getMessageTextWithFallback } from '../../../global/helpers';
import { getMessageKey } from '../../../util/keys/messageKey';
import { getTranslationFn } from '../../../util/localization';
import { renderTextWithEntities } from './renderTextWithEntities';

export function renderMessageText({
  message,
  emojiSize,
  isProtected,
  forcePlayback,
  shouldRenderAsHtml,
  isForMediaViewer,
  threadId,
  maxTimestamp,
}: {
  message: ApiMessage | ApiSponsoredMessage;
  emojiSize?: number;
  isProtected?: boolean;
  forcePlayback?: boolean;
  shouldRenderAsHtml?: boolean;
  isForMediaViewer?: boolean;
  threadId?: ThreadId;
  maxTimestamp?: number;
}) {
  const { text, entities } = message.content.text || {};

  if (!text) {
    const contentNotSupportedText = getMessageTextWithFallback(getTranslationFn(), message)?.text;
    return contentNotSupportedText ? [contentNotSupportedText] : undefined;
  }

  const messageKey = getMessageKey(message);

  return renderTextWithEntities({
    text,
    entities,
    emojiSize,
    shouldRenderAsHtml,
    containerId: `${isForMediaViewer ? 'mv-' : ''}${messageKey}`,
    isProtected,
    forcePlayback,
    messageId: 'id' in message ? message.id : undefined,
    chatId: message.chatId,
    threadId,
    maxTimestamp,
  });
}
