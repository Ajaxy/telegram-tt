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
  isBlocked,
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
  isBlocked?: boolean;
  hasUnresolvedMedia?: boolean;
}) => {
  const { saveDraft, clearDraft, loadCustomEmojis } = getActions();

  const isTouchedRef = useRef(false);
  const restoredRichMessageRef = useRef<ApiInputRichMessage>();

  // Runs before the check, so a draft restored on chat change is compared rather than reset
  useEffect(() => {
    isTouchedRef.current = false;
  }, [chatId, threadId]);
  useEffect(() => {
    if (
      !hasUnresolvedMedia
      && (isBlocked || areDeepEqual(getDraftRichMessage(draft), getRichMessage()))
      && !draft?.isLocal
    ) {
      isTouchedRef.current = false;
    } else {
      isTouchedRef.current = true;
    }
  }, [draft, getRichMessage, hasUnresolvedMedia, isBlocked]);

  const isEditing = Boolean(editedMessage);

  const updateDraft = useLastCallback((
    target: { chatId: string; threadId: ThreadId; isBlocked?: boolean }, shouldDefer?: boolean,
  ) => {
    // The text of an open chat is left alone while disabled, as a requested one is about to replace it
    const isStillOpen = target.chatId === chatId && target.threadId === threadId;
    if (!isTouchedRef.current || (isDisabled && isStillOpen)) return;

    const richMessage = getRichMessage();
    // `Composer` empties a blocked input, so its draft keeps the text
    const currentRichMessage = !target.isBlocked && richMessage.blocks.length ? richMessage : undefined;
    const formattedRichMessage = currentRichMessage ? getRichInputAsFormatted(currentRichMessage) : undefined;

    if (!currentRichMessage || formattedRichMessage?.text === '') {
      clearDraft({
        chatId: target.chatId,
        threadId: target.threadId,
        shouldKeepText: target.isBlocked,
        shouldKeepReply: true,
        shouldKeepSuggestedPost: true,
      });
      return;
    }

    const save = () => {
      saveDraft({
        chatId: target.chatId,
        threadId: target.threadId,
        text: formattedRichMessage,
        richMessage: formattedRichMessage ? undefined : currentRichMessage,
      });
    };

    // Not deferred otherwise, as a closing or hidden page gets no more frames
    if (shouldDefer) {
      requestMeasure(save);
    } else {
      save();
    }
  });

  // Not checked in `updateDraft`, as effect cleanups already see `isEditing` of the next message list there
  const updateCurrentDraft = useLastCallback(() => {
    if (!isEditing) updateDraft({ chatId, threadId, isBlocked });
  });

  const restoreDraft = useLastCallback((restoredDraft: ApiDraft, shouldKeepTyped?: boolean) => {
    // The text of a previously suggested post is not typed and must not go to the next one
    if (shouldKeepTyped && !areDeepEqual(getRichMessage(), restoredRichMessageRef.current)) return;

    replaceRichMessage(restoredDraft.richMessage || buildRichMessageFromFormatted(restoredDraft.text));
    restoredRichMessageRef.current = getRichMessage();
  });

  const runDebouncedForSaveDraft = useRunDebounced(DRAFT_DEBOUNCE, true, undefined, [chatId, threadId]);

  // Restore draft on chat change
  useLayoutEffectWithPrevDeps(([
    prevChatId, prevThreadId, prevDraft, prevMessageListType, prevEditedMessage, prevIsBlocked,
  ]) => {
    // `Composer` keeps the input when only the list type changes, as the lists of a thread share the draft
    const isLeavingEdit = Boolean(prevEditedMessage) && (isEditHidden || messageListType !== prevMessageListType);
    // Precedes the `isDisabled` check, as channel direct messages have edits but no saved drafts
    if (isLeavingEdit) {
      replaceRichMessage(undefined);
    }

    if (isDisabled || isBlocked) {
      return;
    }
    const isTouched = isTouchedRef.current && !prevIsBlocked;
    const shouldUpdateSuggestedPost = draft?.suggestedPostInfo && !prevDraft?.suggestedPostInfo;
    const canKeepInput = !isLeavingEdit && chatId === prevChatId && threadId === prevThreadId;

    if (canKeepInput) {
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

    const isOfferWithoutText = Boolean(draft.suggestedPostInfo) && !draft.text && !draft.richMessage;
    restoreDraft(draft, canKeepInput && isOfferWithoutText && (isTouched || draft.isLocal));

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
    chatId, threadId, draft, messageListType, editedMessage, isBlocked, isEditHidden, replaceRichMessage, restoreDraft,
    isDisabled, hasUnresolvedMedia,
  ]);

  // Save draft on chat change. Should be layout effect to read correct editor value on cleanup
  useLayoutEffect(() => {
    if (isDisabled) {
      return undefined;
    }

    return () => {
      if (!isEditing) {
        updateDraft({ chatId, threadId, isBlocked }, true);
      }
    };
  }, [chatId, threadId, isEditing, updateDraft, isDisabled, isBlocked]);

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
