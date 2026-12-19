import {
  memo, useCallback, useLayoutEffect, useMemo, useRef,
} from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type { ApiMessage } from '../../../api/types';
import type { GlobalState, NewsFeedPageType } from '../../../global/types';
import type { ObserveFn } from '../../../hooks/useIntersectionObserver';
import type { IAlbum, IDocumentGroup } from '../../../types';
import { MAIN_THREAD_ID } from '../../../api/types';

import { requestMeasure } from '../../../lib/fasterdom/fasterdom';
import { selectNewsFeedMessage } from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import { parseSearchResultKey, type SearchResultKey } from '../../../util/keys/searchResultKey';
import { groupMessages, isAlbum, isDocumentGroup } from '../../middle/helpers/groupMessages';

import { useShallowSelector } from '../../../hooks/data/useSelector';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Message from '../../middle/message/Message';

import styles from './NewsFeedPost.module.scss';

type OwnProps = {
  page: NewsFeedPageType;
  messageKeys: SearchResultKey[];
  // The post's message with a translation to show, see `useNewsFeedTranslation`
  translatedMessageId?: number;
  translateToLanguage?: string;
  isTextExpanded?: boolean;
  isCut?: boolean;
  observeIntersectionForMedia?: ObserveFn;
  onCutChange: (isCut: boolean) => void;
};

const NewsFeedPostBubble = ({
  page,
  messageKeys,
  translatedMessageId,
  translateToLanguage,
  isTextExpanded,
  isCut,
  observeIntersectionForMedia,
  onCutChange,
}: OwnProps) => {
  const { markNewsFeedPostClick } = getActions();
  const lang = useLang();
  const ref = useRef<HTMLDivElement>();

  const messagesSelector = useCallback((global: GlobalState) => (
    messageKeys.map((key) => selectNewsFeedMessage(global, key)).filter(Boolean)
  ), [messageKeys]);
  const messages = useShallowSelector(messagesSelector);

  const items = useMemo(() => (
    messages.length ? groupMessages(messages).flatMap(({ senderGroups }) => senderGroups.flat()) : []
  ), [messages]);

  // shortcut: measured on content changes only, a column resize keeps the cut until then
  useLayoutEffect(() => {
    if (isTextExpanded) {
      onCutChange(false);
      return;
    }

    requestMeasure(() => {
      const texts = ref.current?.querySelectorAll<HTMLElement>('.text-content');
      const isOverflown = Array.from(texts || []).some((text) => text.scrollHeight > text.clientHeight);
      onCutChange(isOverflown);
    });
  }, [isTextExpanded, messages, translatedMessageId, translateToLanguage, onCutChange]);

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
      className={buildClassName(styles.bubble, !isTextExpanded && styles.bubbleClamped, isCut && styles.bubbleCut)}
      style={`--show-more: ${JSON.stringify(lang('ShowMore'))}`}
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
