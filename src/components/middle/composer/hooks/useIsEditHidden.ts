import { useRef } from '../../../../lib/teact/teact';

import type { ApiDraft, ApiMessage } from '../../../../api/types';
import type { TabState } from '../../../../global/types';
import type { MessageListType, ThreadId } from '../../../../types';

import { getExplicitReplyInfo } from '../../../../global/helpers';

import useSyncEffect from '../../../../hooks/useSyncEffect';

// A reply takes over the input until it is sent or dismissed, unless the edit is started later in the open message list.
// Text and files from `openChatWithDraft` take it over from both, until they are sent or discarded.
// A recording or files begun meanwhile keep the input until they are sent or discarded, as an edit would take them over.
// So does the reply text when the reply target is deleted or unloaded, until the input is empty.
export default function useIsEditHidden({
  editingId,
  editedMessage,
  draft,
  composerTargetRequest,
  chatId,
  threadId,
  messageListType,
  canShowReply,
  hasRequestedText,
  hasRequestedFiles,
  hasUnsentContent,
  hasInputContent,
}: {
  editingId?: number;
  editedMessage?: ApiMessage;
  draft?: ApiDraft;
  composerTargetRequest?: TabState['composerTargetRequest'];
  chatId: string;
  threadId: ThreadId;
  messageListType: MessageListType;
  canShowReply?: boolean;
  hasRequestedText: boolean;
  hasRequestedFiles: boolean;
  hasUnsentContent: boolean;
  hasInputContent: boolean;
}) {
  const targetRef = useRef<'edit' | 'reply'>();
  const requestedContentRef = useRef<'text' | 'files'>();
  const isEditLoaded = Boolean(editedMessage);
  const replyingToId = getExplicitReplyInfo(threadId, draft?.replyInfo)?.replyToMsgId;

  // Has to be known during render, as `useDraft` saves the input in a cleanup before `useEditing` replaces it
  useSyncEffect(([
    prevChatId, prevThreadId, prevMessageListType, prevEditingId, prevReplyingToId, prevComposerTargetRequest,
  ]) => {
    if (!editingId) {
      targetRef.current = undefined;
      requestedContentRef.current = undefined;
      return;
    }

    const isSameList = chatId === prevChatId && threadId === prevThreadId && messageListType === prevMessageListType;
    const newRequestType = isSameList && composerTargetRequest?.id !== prevComposerTargetRequest?.id
      ? composerTargetRequest?.type : undefined;
    // Not told by the edited message, which can load long after the list opens
    const isEditStarted = newRequestType === 'edit' || (isSameList && editingId !== prevEditingId);
    if (isEditStarted || !isSameList) {
      targetRef.current = isEditStarted ? 'edit' : undefined;
      requestedContentRef.current = undefined;
    }

    const isReplyStarted = !isEditStarted && (newRequestType === 'reply' || replyingToId !== prevReplyingToId);
    const isReplyTextKept = hasUnsentContent || Boolean(replyingToId && hasInputContent);
    if (canShowReply && (isReplyStarted || targetRef.current !== 'edit')) {
      targetRef.current = 'reply';
    } else if (targetRef.current !== 'reply' || !isReplyTextKept) {
      // A reply target that loads later must not replace an edit already on show
      targetRef.current = isEditLoaded || targetRef.current === 'edit' ? 'edit' : undefined;
    }

    const isRequestedTextKept = requestedContentRef.current === 'text'
      && (hasInputContent || hasUnsentContent || hasRequestedFiles);
    const areRequestedFilesKept = requestedContentRef.current === 'files' && hasUnsentContent;
    if (hasRequestedText || isRequestedTextKept) {
      requestedContentRef.current = 'text';
    } else {
      requestedContentRef.current = hasRequestedFiles || areRequestedFilesKept ? 'files' : undefined;
    }
  }, [
    chatId, threadId, messageListType, editingId, replyingToId, composerTargetRequest, isEditLoaded, canShowReply,
    hasRequestedText, hasRequestedFiles, hasUnsentContent, hasInputContent,
  ]);

  return isEditLoaded && (targetRef.current === 'reply' || Boolean(requestedContentRef.current));
}
