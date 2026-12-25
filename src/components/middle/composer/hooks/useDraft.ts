import { useEffect, useLayoutEffect, useRef } from '../../../../lib/teact/teact';
import { getActions } from '../../../../global';

import type { ApiDraft, ApiInputRichMessage, ApiMessage } from '../../../../api/types';
import type { MessageListType, ThreadId } from '../../../../types';
import type { Signal } from '../../../../util/signals';
import { ApiMessageEntityTypes } from '../../../../api/types';

import { DRAFT_DEBOUNCE, EDITABLE_INPUT_CSS_SELECTOR } from '../../../../config';
import { requestMeasure } from '../../../../lib/fasterdom/fasterdom';
import { areDeepEqual } from '../../../../util/areDeepEqual';
import focusEditableElement from '../../../../util/focusEditableElement';
import {
  buildRichMessageFromFormatted,
  getRichInputAsFormatted,
} from '../../../ui/textInput/richText';

import useLastCallback from '../../../../hooks/useLastCallback';
import useLayoutEffectWithPrevDeps from '../../../../hooks/useLayoutEffectWithPrevDeps';
import useRunDebounced from '../../../../hooks/useRunDebounced';
import { useStateRef } from '../../../../hooks/useStateRef';
import useBackgroundMode from '../../../../hooks/window/useBackgroundMode';
import useBeforeUnload from '../../../../hooks/window/useBeforeUnload';

const useDraft = ({
  draft,
  chatId,
  threadId,
  messageListType,
  getRichMessage,
  replaceRichMessage,
  editedMessage,
  isEditHidden,
  isDisabled,
  hasUnresolvedMedia,
}: {
  draft?: ApiDraft;
  chatId: string;
  threadId: ThreadId;
  messageListType: MessageListType;
  getRichMessage: Signal<ApiInputRichMessage>;
  replaceRichMessage: (richMessage?: ApiDraft['richMessage']) => void;
  editedMessage?: ApiMessage;
  isEditHidden?: boolean;
  isDisabled?: boolean;
  hasUnresolvedMedia?: boolean;
}) => {
  const { saveDraft, clearDraft, loadCustomEmojis } = getActions();

  const isTouchedRef = useRef(false);

  // Runs before the check, so a draft restored on chat change is compared rather than reset
  useEffect(() => {
    isTouchedRef.current = false;
  }, [chatId, threadId]);
  useEffect(() => {
    if (
      !hasUnresolvedMedia
      && areDeepEqual(getDraftRichMessage(draft), getRichMessage())
      && !draft?.isLocal
    ) {
      isTouchedRef.current = false;
    } else {
      isTouchedRef.current = true;
    }
  }, [draft, getRichMessage, hasUnresolvedMedia]);

  const isEditing = Boolean(editedMessage);

  const updateDraft = useLastCallback((prevState: { chatId?: string; threadId?: ThreadId } = {}) => {
    if (isDisabled || !isTouchedRef.current) return;

    const richMessage = getRichMessage();
    const currentRichMessage = richMessage.blocks.length ? richMessage : undefined;
    const formattedRichMessage = currentRichMessage ? getRichInputAsFormatted(currentRichMessage) : undefined;

    if (currentRichMessage && !formattedRichMessage) {
      requestMeasure(() => {
        saveDraft({
          chatId: prevState.chatId ?? chatId,
          threadId: prevState.threadId ?? threadId,
          text: undefined,
          richMessage: currentRichMessage,
        });
      });
    } else if (formattedRichMessage?.text) {
      requestMeasure(() => {
        saveDraft({
          chatId: prevState.chatId ?? chatId,
          threadId: prevState.threadId ?? threadId,
          text: formattedRichMessage,
        });
      });
    } else {
      clearDraft({
        chatId: prevState.chatId ?? chatId,
        threadId: prevState.threadId ?? threadId,
        shouldKeepReply: true,
        shouldKeepSuggestedPost: true,
      });
    }
  });

  // Not checked in `updateDraft`, as effect cleanups already see `isEditing` of the next message list there
  const updateCurrentDraft = useLastCallback(() => {
    if (!isEditing) updateDraft();
  });

  const runDebouncedForSaveDraft = useRunDebounced(DRAFT_DEBOUNCE, true, undefined, [chatId, threadId]);

  // Restore draft on chat change
  useLayoutEffectWithPrevDeps(([prevChatId, prevThreadId, prevDraft, prevMessageListType, prevEditedMessage]) => {
    // `Composer` keeps the input when only the list type changes, as the lists of a thread share the draft
    const isLeavingEdit = Boolean(prevEditedMessage) && (isEditHidden || messageListType !== prevMessageListType);
    // Precedes the `isDisabled` check, as channel direct messages have edits but no saved drafts
    if (isLeavingEdit) {
      replaceRichMessage(undefined);
    }

    if (isDisabled) {
      return;
    }
    const isTouched = isTouchedRef.current;
    const shouldUpdateSuggestedPost = draft?.suggestedPostInfo && !prevDraft?.suggestedPostInfo;

    if (!isLeavingEdit && chatId === prevChatId && threadId === prevThreadId) {
      // Saved drafts omit unfinished media, so restoring them would discard local uploads
      if (hasUnresolvedMedia) return;
      if (isTouched && !draft) return; // Prevent reset from other client if we have local edits
      if (!draft && prevDraft) {
        replaceRichMessage(undefined);
      }

      if (isTouched && !shouldUpdateSuggestedPost) return;
    }

    if (editedMessage || !draft) {
      return;
    }

    if (draft.richMessage) {
      replaceRichMessage(draft.richMessage);
    } else {
      replaceRichMessage(buildRichMessageFromFormatted(draft.text));
    }

    if (shouldUpdateSuggestedPost) {
      requestMeasure(() => {
        const messageInput = document.querySelector<HTMLDivElement>(EDITABLE_INPUT_CSS_SELECTOR);
        if (messageInput) {
          focusEditableElement(messageInput, true);
        }
      });
    }

    if (draft.richMessage) {
      return;
    }

    const customEmojiIds = draft.text?.entities
      ?.map((entity) => entity.type === ApiMessageEntityTypes.CustomEmoji && entity.documentId)
      .filter(Boolean) || [];
    if (customEmojiIds.length) loadCustomEmojis({ ids: customEmojiIds });
  }, [
    chatId, threadId, draft, messageListType, editedMessage, isEditHidden, replaceRichMessage, isDisabled,
    hasUnresolvedMedia,
  ]);

  // Save draft on chat change. Should be layout effect to read correct editor value on cleanup
  useLayoutEffect(() => {
    if (isDisabled) {
      return undefined;
    }

    return () => {
      if (!isEditing) {
        updateDraft({ chatId, threadId });
      }
    };
  }, [chatId, threadId, isEditing, updateDraft, isDisabled]);

  const chatIdRef = useStateRef(chatId);
  const threadIdRef = useStateRef(threadId);
  useEffect(() => {
    if (isDisabled) {
      return;
    }

    if (!getRichMessage().blocks.length) {
      updateCurrentDraft();

      return;
    }

    const scopedСhatId = chatIdRef.current;
    const scopedThreadId = threadIdRef.current;

    runDebouncedForSaveDraft(() => {
      if (chatIdRef.current === scopedСhatId && threadIdRef.current === scopedThreadId) {
        updateCurrentDraft();
      }
    });
  }, [
    chatIdRef, getRichMessage, isDisabled, runDebouncedForSaveDraft, threadIdRef, updateCurrentDraft,
  ]);

  useBackgroundMode(updateCurrentDraft);
  useBeforeUnload(updateCurrentDraft);
};

export default useDraft;

function getDraftRichMessage(draft?: ApiDraft) {
  if (draft?.richMessage) {
    return draft.richMessage;
  }

  return buildRichMessageFromFormatted(draft?.text);
}
