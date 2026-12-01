import {
  memo, useCallback, useEffect, useMemo,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiChat, ApiMessage, ApiPeer } from '../../../api/types';
import type { GlobalState } from '../../../global/types';
import type { MessageListType, ThreadId, TranslationTone } from '../../../types';
import type { Signal } from '../../../util/signals';
import { MAIN_THREAD_ID } from '../../../api/types';

import {
  getIsSavedDialog,
  getMessageSingleInlineButton,
  isMessageTranslatable,
} from '../../../global/helpers';
import { getPeerTitle } from '../../../global/helpers/peers';
import { getMessagePreviewMedia } from '../../../global/helpers/preview/messagePreview';
import {
  selectAllowedMessageActionsSlow,
  selectChat,
  selectChatMessage,
  selectChatMessages,
  selectChatTranslationCacheKey,
  selectForwardedSender,
  selectMessageTranslation,
  selectPinnedIds,
  selectRequestedChatTranslationLanguage,
  selectRequestedChatTranslationTone,
} from '../../../global/selectors';
import { selectIsMediaNsfw } from '../../../global/selectors/media';
import { IS_TOUCH_ENV } from '../../../util/browser/windowEnvironment';
import buildClassName from '../../../util/buildClassName';
import cycleRestrict from '../../../util/cycleRestrict';
import { REM } from '../../common/helpers/mediaDimensions';
import renderText from '../../common/helpers/renderText';
import renderKeyboardButtonText from '../composer/helpers/renderKeyboardButtonText';

import useSelector from '../../../hooks/data/useSelector';
import useDerivedState from '../../../hooks/useDerivedState';
import useEnsureMessage from '../../../hooks/useEnsureMessage';
import { useFastClick } from '../../../hooks/useFastClick';
import useFlag from '../../../hooks/useFlag';
import useFrozenProps from '../../../hooks/useFrozenProps';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useAsyncRendering from '../../right/hooks/useAsyncRendering';
import useHeaderPane, { type PaneState } from '../hooks/useHeaderPane';
import useMessageTranslation from '../message/hooks/useMessageTranslation';

import AnimatedCounter from '../../common/AnimatedCounter';
import CompactMediaPreview from '../../common/CompactMediaPreview';
import Icon from '../../common/icons/Icon';
import MessagePreview from '../../common/MessagePreview';
import Button from '../../ui/Button';
import ConfirmDialog from '../../ui/ConfirmDialog';
import RippleEffect from '../../ui/RippleEffect';
import Spinner from '../../ui/Spinner';
import Transition from '../../ui/Transition';
import PinnedMessageNavigation from '../PinnedMessageNavigation';

import styles from './HeaderPinnedMessage.module.scss';

const SHOW_LOADER_DELAY = 450;
const EMOJI_SIZE = 1.125 * REM;

type OwnProps = {
  chatId: string;
  threadId: ThreadId;

  messageListType: MessageListType;
  className?: string;
  shouldHide?: boolean;
  getLoadingPinnedId: Signal<number | undefined>;
  getCurrentPinnedIndex: Signal<number>;
  onFocusPinnedMessage: (messageId: number) => void;
  onPaneStateChange?: (state: PaneState) => void;
};

type StateProps = {
  chat?: ApiChat;
  pinnedMessageIds?: number[] | number;
  messagesById?: Record<number, ApiMessage>;
  canUnpin?: boolean;
  topMessageSender?: ApiPeer;
  isSynced?: boolean;
  requestedChatTranslationLanguage?: string;
  requestedChatTranslationTone?: TranslationTone;
};

const HeaderPinnedMessage = ({
  chatId,
  threadId,
  canUnpin,
  getLoadingPinnedId,
  pinnedMessageIds,
  messagesById,
  topMessageSender,
  getCurrentPinnedIndex,
  className,
  chat,
  isSynced,
  shouldHide,
  requestedChatTranslationLanguage,
  requestedChatTranslationTone,
  onPaneStateChange,
  onFocusPinnedMessage,
}: OwnProps & StateProps) => {
  const {
    clickBotInlineButton, focusMessage, openThread, pinMessage, loadPinnedMessages,
  } = getActions();
  const lang = useLang();

  const currentPinnedIndex = useDerivedState(getCurrentPinnedIndex);
  const pinnedMessageId = Array.isArray(pinnedMessageIds) ? pinnedMessageIds[currentPinnedIndex] : pinnedMessageIds;
  const pinnedMessage = messagesById && pinnedMessageId ? messagesById[pinnedMessageId] : undefined;
  const pinnedMessagesCount = Array.isArray(pinnedMessageIds)
    ? pinnedMessageIds.length : (pinnedMessageIds ? 1 : 0);
  const pinnedMessageNumber = Math.max(pinnedMessagesCount - currentPinnedIndex, 1);

  const topMessageTitle = topMessageSender ? getPeerTitle(lang, topMessageSender) : undefined;

  const isLoading = Boolean(useDerivedState(getLoadingPinnedId));
  const canRenderLoader = useAsyncRendering([isLoading], SHOW_LOADER_DELAY);
  const shouldShowLoader = canRenderLoader && isLoading;

  const isOpen = Boolean(pinnedMessage) && !shouldHide;

  // The current pinned message depends on a signal, so its translation is selected here
  const selectPinnedMessageTranslation = useCallback((global: GlobalState) => (
    pinnedMessageId
      ? selectMessageTranslation(global, chatId, pinnedMessageId, selectChatTranslationCacheKey(global, chatId))
      : undefined
  ), [chatId, pinnedMessageId]);
  const pinnedMessageTranslation = useSelector(selectPinnedMessageTranslation);

  const {
    chatId: renderingChatId,
    threadId: renderingThreadId,
    pinnedMessage: renderingPinnedMessage,
    pinnedMessageId: renderingPinnedMessageId,
    pinnedMessageIds: renderingPinnedMessageIds,
    pinnedMessagesCount: renderingPinnedMessagesCount,
    pinnedMessageNumber: renderingPinnedMessageNumber,
    currentPinnedIndex: renderingPinnedIndex,
    topMessageTitle: renderingTopMessageTitle,
    canUnpin: renderingCanUnpin,
    pinnedMessageTranslation: renderingPinnedMessageTranslation,
    requestedChatTranslationLanguage: renderingTranslationLanguage,
    requestedChatTranslationTone: renderingTranslationTone,
  } = useFrozenProps({
    chatId,
    threadId,
    pinnedMessage,
    pinnedMessageId,
    pinnedMessageIds,
    pinnedMessagesCount,
    pinnedMessageNumber,
    currentPinnedIndex,
    topMessageTitle,
    canUnpin,
    pinnedMessageTranslation,
    requestedChatTranslationLanguage,
    requestedChatTranslationTone,
  }, !isOpen);
  const previewMedia = useMemo(() => (
    renderingPinnedMessage && getMessagePreviewMedia(renderingPinnedMessage)
  ), [renderingPinnedMessage]);
  const hasPictogram = Boolean(previewMedia);
  const selectIsPinnedMediaNsfw = useCallback((global: GlobalState) => (
    renderingPinnedMessage && selectIsMediaNsfw(global, renderingPinnedMessage)
  ), [renderingPinnedMessage]);
  const isMediaNsfw = useSelector(selectIsPinnedMediaNsfw);

  const shouldTranslate = renderingPinnedMessage && isMessageTranslatable(renderingPinnedMessage);
  const { translatedText, translatedRichMessage } = useMessageTranslation(
    renderingPinnedMessageTranslation, renderingChatId, shouldTranslate ? renderingPinnedMessageId : undefined,
    renderingTranslationLanguage, renderingTranslationTone,
  );

  useEffect(() => {
    if (isSynced && (threadId === MAIN_THREAD_ID || chat?.isForum)) {
      loadPinnedMessages({ chatId, threadId });
    }
  }, [chatId, threadId, isSynced, chat?.isForum]);

  useEnsureMessage(chatId, pinnedMessageId, pinnedMessage);

  const { ref, shouldRender } = useHeaderPane({
    isOpen,
    isPending: Boolean(pinnedMessageId) && !pinnedMessage && !shouldHide,
    measureKey: `${chatId}_${threadId}`,
    onStateChange: onPaneStateChange,
  });

  const [isUnpinDialogOpen, openUnpinDialog, closeUnpinDialog] = useFlag();

  useEffect(() => {
    closeUnpinDialog();
  }, [chatId, threadId, closeUnpinDialog]);

  const handleUnpinMessage = useLastCallback(() => {
    closeUnpinDialog();
    pinMessage({ chatId: renderingChatId, messageId: renderingPinnedMessage!.id, isUnpin: true });
  });

  const inlineButton = renderingPinnedMessage && getMessageSingleInlineButton(renderingPinnedMessage);

  const handleInlineButtonClick = useLastCallback(() => {
    if (inlineButton) {
      clickBotInlineButton({
        chatId: renderingPinnedMessage.chatId, messageId: renderingPinnedMessage.id, button: inlineButton,
      });
    }
  });

  const handleAllPinnedClick = useLastCallback(() => {
    openThread({ chatId: renderingChatId, threadId: renderingThreadId, type: 'pinned' });
  });

  const handleMessageClick = useLastCallback((e: React.MouseEvent<HTMLElement, MouseEvent>): void => {
    const nextMessageId = e.shiftKey && Array.isArray(renderingPinnedMessageIds)
      ? renderingPinnedMessageIds[cycleRestrict(
        renderingPinnedMessageIds.length, renderingPinnedMessageIds.indexOf(renderingPinnedMessageId!) - 2,
      )]
      : renderingPinnedMessageId!;

    if (!getLoadingPinnedId()) {
      focusMessage({
        chatId: renderingChatId, threadId: renderingThreadId, messageId: nextMessageId, noForumTopicPanel: true,
      });
      onFocusPinnedMessage(nextMessageId);
    }
  });

  const [noHoverColor, markNoHoverColor, unmarkNoHoverColor] = useFlag();

  const { handleClick, handleMouseDown } = useFastClick(handleMessageClick);

  if (!shouldRender || !renderingPinnedMessage) return undefined;

  return (
    <div
      ref={ref}
      className={buildClassName(
        'HeaderPinnedMessageWrapper', styles.root,
        className,
      )}
      data-testid="pinned-message"
    >
      {(renderingPinnedMessagesCount > 1 || shouldShowLoader) && (
        <Button
          round
          size="smaller"
          color="translucent"
          ariaLabel={lang('EventLogFilterPinnedMessages')}
          onClick={!shouldShowLoader ? handleAllPinnedClick : undefined}
        >
          {isLoading && (
            <Spinner
              color="blue"
              className={buildClassName(
                styles.loading, styles.pinListIcon, !shouldShowLoader && styles.pinListIconHidden,
              )}
            />
          )}
          <Icon
            name="pin-list"
            className={buildClassName(
              styles.pinListIcon, shouldShowLoader && styles.pinListIconHidden,
            )}
          />
        </Button>
      )}
      {renderingCanUnpin && (
        <Button
          round
          size="smaller"
          color="translucent"
          ariaLabel={lang('UnpinMessageAlertTitle')}
          onClick={openUnpinDialog}
          iconName="close"
        />
      )}
      <ConfirmDialog
        isOpen={isUnpinDialogOpen}
        onClose={closeUnpinDialog}
        text={lang('PinnedConfirmUnpin')}
        confirmLabel={lang('DialogUnpin')}
        confirmHandler={handleUnpinMessage}
      />
      <div
        className={buildClassName(styles.pinnedMessage, noHoverColor && styles.noHover)}
        onClick={handleClick}
        onMouseDown={handleMouseDown}
        dir={lang.isRtl ? 'rtl' : undefined}
      >
        <PinnedMessageNavigation
          count={renderingPinnedMessagesCount}
          index={renderingPinnedIndex}
        />
        <Transition activeKey={renderingPinnedMessage.id} name="slideVertical" className={styles.pictogramTransition}>
          <CompactMediaPreview
            media={previewMedia?.media}
            className={buildClassName(styles.pinnedThumb, previewMedia?.isRound && styles.roundThumb)}
            isPictogram
            isRound={previewMedia?.isRound}
            isSpoiler={Boolean(previewMedia) && (previewMedia.isSpoiler || isMediaNsfw)}
          />
        </Transition>
        <div
          className={buildClassName(styles.messageText, hasPictogram && styles.withMedia)}
          dir={lang.isRtl ? 'rtl' : undefined}
        >
          <div className={styles.title} dir={lang.isRtl ? 'rtl' : undefined}>
            {!renderingTopMessageTitle && (
              <AnimatedCounter
                text={renderingPinnedMessagesCount === 1
                  ? lang('PinnedMessageTitleSingle')
                  : lang('PinnedMessageTitle',
                    { index: renderingPinnedMessageNumber },
                    { pluralValue: renderingPinnedMessagesCount })}
              />
            )}

            {renderingTopMessageTitle && renderText(renderingTopMessageTitle)}
          </div>
          <Transition
            activeKey={renderingPinnedMessage.id}
            name="slideVerticalFade"
            className={styles.messageTextTransition}
          >
            <p dir="auto" className={buildClassName(styles.summary, 'shared-canvas-container')}>
              <MessagePreview
                message={renderingPinnedMessage}
                thumbs={hasPictogram ? 'external' : undefined}
                translatedText={translatedText}
                translatedRichMessage={translatedRichMessage}
                emojiSize={EMOJI_SIZE}
              />
            </p>
          </Transition>
        </div>
        <RippleEffect />
        {inlineButton && (
          <Button
            size="tiny"
            className={styles.inlineButton}
            onClick={handleInlineButtonClick}
            shouldStopPropagation
            onMouseEnter={!IS_TOUCH_ENV ? markNoHoverColor : undefined}
            onMouseLeave={!IS_TOUCH_ENV ? unmarkNoHoverColor : undefined}
          >
            {renderKeyboardButtonText(
              lang, inlineButton, Boolean(renderingPinnedMessage.content.invoice?.receiptMessageId),
            )}
          </Button>
        )}
      </div>
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, {
    chatId, threadId, messageListType,
  }): Complete<StateProps> => {
    const chat = selectChat(global, chatId);

    const isSynced = global.isSynced;
    const isSavedDialog = getIsSavedDialog(chatId, threadId, global.currentUserId);

    const messagesById = selectChatMessages(global, chatId);

    const state = {
      chat,
      isSynced,
      requestedChatTranslationLanguage: selectRequestedChatTranslationLanguage(global, chatId),
      requestedChatTranslationTone: selectRequestedChatTranslationTone(global, chatId),
    };

    if (messageListType !== 'thread' || !messagesById) {
      return state as Complete<StateProps>;
    }

    if (threadId !== MAIN_THREAD_ID && !isSavedDialog && !chat?.isForum) {
      const pinnedMessageId = Number(threadId);
      const message = pinnedMessageId ? selectChatMessage(global, chatId, pinnedMessageId) : undefined;
      const topMessageSender = message ? selectForwardedSender(global, message) : undefined;

      return {
        ...state,
        pinnedMessageIds: pinnedMessageId,
        messagesById,
        canUnpin: false,
        topMessageSender,
      };
    }

    const pinnedMessageIds = !isSavedDialog ? selectPinnedIds(global, chatId, threadId) : undefined;
    if (pinnedMessageIds?.length) {
      const firstPinnedMessage = messagesById[pinnedMessageIds[0]];
      const {
        canUnpin = false,
      } = (
        firstPinnedMessage
        && pinnedMessageIds.length === 1
        && selectAllowedMessageActionsSlow(global, firstPinnedMessage, threadId)
      ) || {};

      return {
        ...state,
        pinnedMessageIds,
        messagesById,
        canUnpin,
      } as Complete<StateProps>;
    }

    return state as Complete<StateProps>;
  },
)(HeaderPinnedMessage));
