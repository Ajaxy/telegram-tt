import {
  memo, useCallback, useLayoutEffect, useMemo, useRef,
} from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type { ApiFormattedText, ApiMessage } from '../../../api/types';
import type { GlobalState, NewsFeedPageType } from '../../../global/types';
import type { ObserveFn } from '../../../hooks/useIntersectionObserver';
import type { IAlbum, IDocumentGroup } from '../../../types';
import { MAIN_THREAD_ID } from '../../../api/types';

import { forceMeasure, requestForcedReflow } from '../../../lib/fasterdom/fasterdom';
import { selectNewsFeedMessage } from '../../../global/selectors';
import { parseSearchResultKey, type SearchResultKey } from '../../../util/keys/searchResultKey';
import { animateHeight } from '../../../util/layoutChangeAnimation';
import { groupMessages, isAlbum, isDocumentGroup } from '../../middle/helpers/groupMessages';
import cutNewsFeedText from './helpers/cutNewsFeedText';

import { useShallowSelector } from '../../../hooks/data/useSelector';
import useLastCallback from '../../../hooks/useLastCallback';
import useSyncEffect from '../../../hooks/useSyncEffect';

import Message from '../../middle/message/Message';

import styles from './NewsFeedPost.module.scss';

type OwnProps = {
  page: NewsFeedPageType;
  messageKeys: SearchResultKey[];
  // The post's message with a translation to show, see `useNewsFeedTranslation`
  translatedMessageId?: number;
  translatedText?: ApiFormattedText;
  translateToLanguage?: string;
  isTextExpanded?: boolean;
  observeIntersectionForMedia?: ObserveFn;
  onCutChange: (isCut: boolean) => void;
  onExpand: NoneToVoidFunction;
};

const TEXT_EXPAND_DURATION = 260;
const TEXT_EXPAND_EASING = 'cubic-bezier(0.2, 0, 0, 1)';
const SHOW_MORE_SELECTOR = '.news-feed-show-more';

const NewsFeedPostBubble = ({
  page,
  messageKeys,
  translatedMessageId,
  translatedText,
  translateToLanguage,
  isTextExpanded,
  observeIntersectionForMedia,
  onCutChange,
  onExpand,
}: OwnProps) => {
  const { markNewsFeedPostClick } = getActions();
  const ref = useRef<HTMLDivElement>();

  const messagesSelector = useCallback((global: GlobalState) => (
    messageKeys.map((key) => selectNewsFeedMessage(global, key)).filter(Boolean)
  ), [messageKeys]);
  const messages = useShallowSelector(messagesSelector);

  const items = useMemo(() => (
    messages.length ? groupMessages(messages).flatMap(({ senderGroups }) => senderGroups.flat()) : []
  ), [messages]);

  const cutTexts = useMemo(() => {
    if (isTextExpanded) return undefined;

    const textMessages = items.flatMap((item) => {
      if (isAlbum(item)) return item.hasMultipleCaptions ? [] : [item.captionMessage || item.mainMessage];
      return isDocumentGroup(item) ? item.messages : [item];
    });

    const result = new Map<number, ApiFormattedText>();
    textMessages.forEach(({ id, content }) => {
      const text = id === translatedMessageId && translatedText ? translatedText : content.text;
      const cutText = text && !content.richMessage ? cutNewsFeedText(text) : undefined;
      if (cutText) result.set(id, cutText);
    });

    return result.size ? result : undefined;
  }, [isTextExpanded, items, translatedMessageId, translatedText]);
  const isCut = Boolean(cutTexts);

  useLayoutEffect(() => {
    onCutChange(isCut);
  }, [isCut, onCutChange]);

  const expandFromHeightsRef = useRef<Map<HTMLElement, number>>();

  useSyncEffect(([prevIsTextExpanded]) => {
    if (!isTextExpanded || prevIsTextExpanded !== false || !ref.current) return;

    const cutTextElements = Array.from(
      ref.current.querySelectorAll<HTMLElement>(SHOW_MORE_SELECTOR), (button) => button.parentElement!,
    );
    expandFromHeightsRef.current = forceMeasure(() => new Map(
      cutTextElements.map((element) => [element, element.getBoundingClientRect().height]),
    ));
  }, [isTextExpanded]);

  useLayoutEffect(() => {
    const fromHeights = expandFromHeightsRef.current;
    if (!fromHeights) return;
    expandFromHeightsRef.current = undefined;

    requestForcedReflow(() => {
      const toHeights = Array.from(fromHeights.keys(), (element) => element.getBoundingClientRect().height);
      return () => {
        Array.from(fromHeights).forEach(([element, fromHeight], index) => {
          animateHeight(element, fromHeight, toHeights[index], TEXT_EXPAND_DURATION, TEXT_EXPAND_EASING);
        });
      };
    });
  }, [isTextExpanded]);

  const handleClickCapture = useLastCallback(() => {
    const [chatId, messageId] = parseSearchResultKey(messageKeys[0]);
    markNewsFeedPostClick({
      page, chatId, messageId, messageIds: messages.map(({ id }) => id),
    });
  });

  function renderMessage(
    message: ApiMessage, album?: IAlbum, documentGroup?: IDocumentGroup, index = 0, count = 1,
  ) {
    return (
      <Message
        key={message.id}
        message={message}
        album={album}
        documentGroup={documentGroup}
        threadId={MAIN_THREAD_ID}
        messageListType="thread"
        noAvatars
        noComments
        noReplies
        isNewsFeedPost
        newsFeedTranslationLanguage={(album?.captionMessage || message).id === translatedMessageId
          ? translateToLanguage : undefined}
        newsFeedCutText={cutTexts?.get((album?.captionMessage || message).id)}
        onNewsFeedTextExpand={onExpand}
        appearanceOrder={0}
        isJustAdded={false}
        isFirstInGroup
        isLastInGroup
        isFirstInDocumentGroup={Boolean(documentGroup) && index === 0}
        isLastInDocumentGroup={Boolean(documentGroup) && index === count - 1}
        isLastInList={false}
        observeIntersectionForLoading={observeIntersectionForMedia}
        observeIntersectionForPlaying={observeIntersectionForMedia}
      />
    );
  }

  return (
    <div
      ref={ref}
      className={styles.bubble}
      onClickCapture={handleClickCapture}
    >
      {items.map((item) => {
        if (isAlbum(item)) return renderMessage(item.mainMessage, item);
        if (isDocumentGroup(item)) {
          return item.messages.map((message, index) => (
            renderMessage(message, undefined, item, index, item.messages.length)
          ));
        }

        return renderMessage(item);
      })}
    </div>
  );
};

export default memo(NewsFeedPostBubble);
