import { useRef } from '../../../../lib/teact/teact';

import type { ApiDraft, ApiMessage } from '../../../../api/types';
import type { MessageListType, ThreadId } from '../../../../types';

import { getExplicitReplyInfo } from '../../../../global/helpers';

import useSyncEffect from '../../../../hooks/useSyncEffect';

// A reply takes over the input until it is sent or dismissed, unless the edit is started later in the open message list.
// A recording or files begun meanwhile keep the input until they are sent or discarded, as an edit would take them over.
// So does the reply text when the reply target is deleted or unloaded, until the input is empty.
export default function useIsEditHiddenByReply({
  editedMessage,
  draft,
  chatId,
  threadId,
  messageListType,
  canShowReply,
  hasUnsentContent,
  hasInputContent,
}: {
  editedMessage?: ApiMessage;
  draft?: ApiDraft;
  chatId: string;
  threadId: ThreadId;
  messageListType: MessageListType;
  canShowReply?: boolean;
  hasUnsentContent: boolean;
  hasInputContent: boolean;
}) {
  const isHiddenRef = useRef(false);
  const editedMessageId = editedMessage?.id;
  const replyingToId = getExplicitReplyInfo(threadId, draft?.replyInfo)?.replyToMsgId;

  // Has to be known during render, as `useDraft` saves the input in a cleanup before `useEditing` replaces it
  useSyncEffect(([prevReplyingToId, prevEditedMessageId, prevChatId, prevThreadId, prevMessageListType]) => {
    const isSameList = chatId === prevChatId && threadId === prevThreadId && messageListType === prevMessageListType;
    if (!editedMessageId || (isSameList && editedMessageId !== prevEditedMessageId)) {
      isHiddenRef.current = false;
      return;
    }

    const wasHidden = isSameList && isHiddenRef.current;
    const isReplyStarted = !isSameList || replyingToId !== prevReplyingToId;
    // A reply target that loads later must not replace an edit already on show
    isHiddenRef.current = canShowReply
      ? wasHidden || isReplyStarted
      : wasHidden && (hasUnsentContent || Boolean(replyingToId && hasInputContent));
  }, [
    replyingToId, editedMessageId, chatId, threadId, messageListType, canShowReply, hasUnsentContent, hasInputContent,
  ]);

  return isHiddenRef.current;
}
