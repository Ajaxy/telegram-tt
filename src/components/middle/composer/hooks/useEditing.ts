import { useEffect, useLayoutEffect, useState } from '../../../../lib/teact/teact';
import { getActions } from '../../../../global';

import type {
  ApiDraft, ApiInputRichMessage, ApiMessage,
} from '../../../../api/types';
import type { EditingDraft, MessageListType, ThreadId } from '../../../../types';
import type { Signal } from '../../../../util/signals';
import { ApiMessageEntityTypes } from '../../../../api/types';

import { EDITABLE_INPUT_CSS_SELECTOR } from '../../../../config';
import { requestMeasure } from '../../../../lib/fasterdom/fasterdom';
import { getExplicitReplyInfo, hasMessageMedia } from '../../../../global/helpers';
import focusEditableElement from '../../../../util/focusEditableElement';
import { buildRichMessageFromFormatted, getRichInputAsFormatted } from '../../../ui/textInput/richText';

import { useDebouncedResolver } from '../../../../hooks/useAsyncResolvers';
import useDerivedSignal from '../../../../hooks/useDerivedSignal';
import useEffectWithPrevDeps from '../../../../hooks/useEffectWithPrevDeps';
import useLastCallback from '../../../../hooks/useLastCallback';
import { useStateRef } from '../../../../hooks/useStateRef';
import useBackgroundMode from '../../../../hooks/window/useBackgroundMode';
import useBeforeUnload from '../../../../hooks/window/useBeforeUnload';

const URL_ENTITIES = new Set<string>([ApiMessageEntityTypes.TextUrl, ApiMessageEntityTypes.Url]);
const DEBOUNCE_MS = 300;

const useEditing = (
  getRichMessage: Signal<ApiInputRichMessage>,
  replaceRichMessage: (richMessage?: ApiInputRichMessage) => void,
  editedMessage: ApiMessage | undefined,
  resetComposer: (shouldPreserveInput?: boolean, shouldSkipCollapseLatch?: boolean) => void,
  validateTextLength: (text: string) => boolean,
  chatId: string,
  threadId: ThreadId,
  type: MessageListType,
  draft?: ApiDraft,
  editingDraft?: EditingDraft,
): [VoidFunction, VoidFunction, boolean] => {
  const {
    editMessage, setEditingDraft, toggleMessageWebPage, openDeleteMessageModal,
  } = getActions();
  const [shouldForceShowEditing, setShouldForceShowEditing] = useState(false);

  const replyingToId = getExplicitReplyInfo(threadId, draft?.replyInfo)?.replyToMsgId;

  useEffectWithPrevDeps(([prevEditedMessage, prevReplyingToId]) => {
    if (!editedMessage) {
      return;
    }

    if (replyingToId && prevReplyingToId !== replyingToId) {
      replaceRichMessage(undefined);
      setShouldForceShowEditing(false);
      return;
    }

    if (prevEditedMessage?.id === editedMessage.id && replyingToId === prevReplyingToId) {
      return;
    }

    const restoredRichMessage = editingDraft?.richMessage
      || (editingDraft?.text?.length ? buildRichMessageFromFormatted(editingDraft) : undefined);
    const nextRichMessage = !prevEditedMessage && restoredRichMessage
      ? restoredRichMessage
      : editedMessage.content.richMessage || buildRichMessageFromFormatted(editedMessage.content.text);

    replaceRichMessage(nextRichMessage);
    setShouldForceShowEditing(true);

    requestMeasure(() => {
      const messageInput = document.querySelector<HTMLDivElement>(EDITABLE_INPUT_CSS_SELECTOR);
      if (messageInput) {
        focusEditableElement(messageInput, true);
      }
    });
  }, [editedMessage, replyingToId, editingDraft, replaceRichMessage]);

  useEffect(() => {
    if (!editedMessage) {
      return;
    }

    const shouldSetNoWebPage = !('webPage' in editedMessage.content)
      && editedMessage.content.text?.entities?.some((entity) => URL_ENTITIES.has(entity.type));

    toggleMessageWebPage({
      chatId,
      threadId,
      noWebPage: shouldSetNoWebPage,
    });
  }, [chatId, threadId, editedMessage]);

  const saveEditingDraft = useLastCallback((
    scopedChatId: string,
    scopedThreadId: ThreadId,
    scopedType: MessageListType,
  ) => {
    setEditingDraft({
      chatId: scopedChatId,
      threadId: scopedThreadId,
      type: scopedType,
      draft: buildEditingDraft(getRichMessage()),
    });
  });

  // Layout cleanup reads the value before `Composer` resets it on chat change
  useLayoutEffect(() => (
    editedMessage ? () => saveEditingDraft(chatId, threadId, type) : undefined
  ), [chatId, editedMessage, threadId, type]);

  const editedMessageRef = useStateRef(editedMessage);

  // Resolves to the edited message itself, so a value left from another edit never matches the current one
  const detectRemovedLinkDebounced = useDebouncedResolver(() => {
    const currentEditedMessage = editedMessageRef.current;
    if (!currentEditedMessage) return undefined;

    const edited = getRichInputAsFormatted(getRichMessage());
    const isLinkRemoved = !('webPage' in currentEditedMessage.content)
      && currentEditedMessage.content.text?.entities?.some((entity) => URL_ENTITIES.has(entity.type))
      && !(edited?.entities?.some((entity) => URL_ENTITIES.has(entity.type)));

    return isLinkRemoved ? currentEditedMessage : undefined;
  }, [editedMessageRef, getRichMessage], DEBOUNCE_MS, true);

  const getMessageWithRemovedLink = useDerivedSignal(
    detectRemovedLinkDebounced, [detectRemovedLinkDebounced, editedMessage, getRichMessage], true,
  );

  useEffectWithPrevDeps(([prevEditedMessage]) => {
    if (!editedMessage || prevEditedMessage?.id !== editedMessage.id) {
      return;
    }

    if (getMessageWithRemovedLink() === editedMessage) {
      toggleMessageWebPage({
        chatId,
        threadId,
        noWebPage: false,
      });
    }
  }, [editedMessage, chatId, threadId, getMessageWithRemovedLink]);

  const restoreNewDraftAfterEditing = useLastCallback(() => {
    if (!draft) return;

    // Run one frame after editing draft reset
    requestMeasure(() => {
      replaceRichMessage(draft.richMessage || buildRichMessageFromFormatted(draft.text));

      // Wait one more frame until new editor content is rendered
      requestMeasure(() => {
        const messageInput = document.querySelector<HTMLDivElement>(EDITABLE_INPUT_CSS_SELECTOR);
        if (messageInput) {
          focusEditableElement(messageInput, true);
        }
      });
    });
  });

  const handleEditCancel = useLastCallback(() => {
    resetComposer(false, true);
    setEditingDraft({ chatId, threadId, type, draft: undefined });
    restoreNewDraftAfterEditing();
  });

  const handleEditComplete = useLastCallback(() => {
    const { text, entities } = getRichInputAsFormatted(getRichMessage()) || { text: '' };

    if (!editedMessage) {
      return;
    }

    if (!text && !hasMessageMedia(editedMessage)) {
      openDeleteMessageModal({
        chatId,
        messageIds: [editedMessage.id],
        isSchedule: type === 'scheduled',
      });
      return;
    }

    if (text && !validateTextLength(text)) {
      return;
    }

    editMessage({
      messageList: { chatId, threadId, type },
      text,
      entities,
    });

    resetComposer(false, true);
    setEditingDraft({ chatId, threadId, type, draft: undefined });
    restoreNewDraftAfterEditing();
  });

  const handleBlur = useLastCallback(() => {
    if (!editedMessage) return;

    setEditingDraft({
      chatId, threadId, type, draft: buildEditingDraft(getRichMessage()),
    });
  });

  useBackgroundMode(handleBlur);
  useBeforeUnload(handleBlur);

  return [handleEditComplete, handleEditCancel, shouldForceShowEditing];
};

function buildEditingDraft(richMessage: ApiInputRichMessage): EditingDraft | undefined {
  const formattedMessage = getRichInputAsFormatted(richMessage);
  if (formattedMessage?.text.length) return formattedMessage;
  if (formattedMessage || !richMessage.blocks.length) return undefined;

  return {
    richMessage,
  };
}

export default useEditing;
