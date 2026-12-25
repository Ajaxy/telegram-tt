import type { ElementRef } from '../../../lib/teact/teact';
import {
  memo, useCallback, useEffect, useMemo, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type {
  ApiChat, ApiFeedRecommendation, ApiMessage, ApiMessageEntity, ApiPeer,
} from '../../../api/types';
import type { GlobalState, NewsFeedPageType } from '../../../global/types';
import type { ObserveFn } from '../../../hooks/useIntersectionObserver';
import type { ThemeKey, TranslatedMessage } from '../../../types';
import { ApiMessageEntityTypes } from '../../../api/types';

import {
  getChatTitle, getMessageDocument, getMessageIsSpoiler, getMessagePhoto, getMessageVideo,
} from '../../../global/helpers';
import { NEWS_FEED_SURFACES } from '../../../global/helpers/feed';
import { getPeerTitle } from '../../../global/helpers/peers';
import { buildMessagePreview, previewToPlainText } from '../../../global/helpers/preview/messagePreview';
import {
  selectChat, selectChatMessage, selectForwardedSender, selectFullWebPageFromMessage, selectMessageTranslation,
  selectNewsFeedMessage, selectNewsFeedRecommendation, selectTheme,
} from '../../../global/selectors';
import { selectSharedSettings } from '../../../global/selectors/sharedState';
import { IS_TOUCH_ENV } from '../../../util/browser/windowEnvironment';
import buildClassName from '../../../util/buildClassName';
import buildStyle from '../../../util/buildStyle';
import { parseSearchResultKey, type SearchResultKey } from '../../../util/keys/searchResultKey';
import { getTranslationCacheKey } from '../../../util/keys/translationKey';
import { formatDateTime, secondsToDate } from '../../../util/localization/dateFormat';
import { formatIntegerCompact } from '../../../util/text/textFormat';
import renderText from '../../common/helpers/renderText';
import { renderTextWithEntities } from '../../common/helpers/renderTextWithEntities';

import useSelector from '../../../hooks/data/useSelector';
import useMessageMediaHash from '../../../hooks/media/useMessageMediaHash';
import useClickable from '../../../hooks/useClickable';
import useContextMenuHandlers from '../../../hooks/useContextMenuHandlers';
import useFlag from '../../../hooks/useFlag';
import { useIsIntersecting, useOnIntersect } from '../../../hooks/useIntersectionObserver';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useMedia from '../../../hooks/useMedia';
import usePeerColor from '../../../hooks/usePeerColor';
import useTextHighlight from '../../../hooks/useTextHighlight';
import useMessageReadMetrics from '../../middle/message/hooks/useMessageReadMetrics';
import useEntranceAnimation from './hooks/useEntranceAnimation';
import useNewsFeedTranslation from './hooks/useNewsFeedTranslation';

import Avatar from '../../common/Avatar';
import Icon from '../../common/icons/Icon';
import MessagePreview from '../../common/MessagePreview';
import NewsFeedPostBubble from './NewsFeedPostBubble';
import NewsFeedPostContextMenu from './NewsFeedPostContextMenu';
import NewsFeedPostDate from './NewsFeedPostDate';
import NewsFeedPostThumb from './NewsFeedPostThumb';

import styles from './NewsFeedPost.module.scss';

type OwnProps = {
  page: NewsFeedPageType;
  isActive: boolean;
  containerRef: ElementRef<HTMLDivElement>;
  messageKey: SearchResultKey;
  groupKeys?: SearchResultKey[];
  searchQuery?: string;
  appearIndex?: number;
  withFadeIn?: boolean;
  observeIntersectionForReading?: ObserveFn;
  observeIntersectionForMedia?: ObserveFn;
  isPeek?: boolean;
  isFaded?: boolean;
  onNotInterested?: (chatId: string, messageId: number, groupMessageIds?: number[]) => void;
  onHideChannel?: (chatId: string) => void;
  onContextMenuToggle?: (key: SearchResultKey, isOpen: boolean) => void;
};

type StateProps = {
  message?: ApiMessage;
  chat?: ApiChat;
  forwardSender?: ApiPeer;
  recommendation?: ApiFeedRecommendation;
  isExpanded?: boolean;
  translateToLanguage?: string;
  doNotTranslateLanguages?: string[];
  translation?: TranslatedMessage;
  theme: ThemeKey;
  shouldDetectLanguage?: boolean;
};

export const AVATAR_SIZE = 16;
export const EXPANDED_AVATAR_SIZE = 42;
export const INTERACTIVE_SELECTOR = 'a, button, [role="button"], [data-nested-control]';
const HIGHLIGHT_CUT_MIN_OFFSET = 40;
const HIGHLIGHT_CUT_LOOKBEHIND = 20;
const PREVIEW_ENTITY_TYPES = new Set<string>([
  ApiMessageEntityTypes.Italic,
  ApiMessageEntityTypes.Underline,
  ApiMessageEntityTypes.Strike,
  ApiMessageEntityTypes.Spoiler,
  ApiMessageEntityTypes.CustomEmoji,
]);

const NewsFeedPost = ({
  page,
  isActive,
  containerRef,
  messageKey,
  groupKeys,
  searchQuery,
  appearIndex,
  withFadeIn,
  observeIntersectionForReading,
  observeIntersectionForMedia,
  isPeek,
  isFaded,
  onNotInterested,
  onHideChannel,
  onContextMenuToggle,
  message,
  chat,
  forwardSender,
  recommendation,
  isExpanded,
  translateToLanguage,
  doNotTranslateLanguages,
  translation,
  theme,
  shouldDetectLanguage,
}: OwnProps & StateProps) => {
  const { openNewsFeedPost, focusMessage } = getActions();
  const lang = useLang();
  const ref = useRef<HTMLDivElement>();
  const entrance = useEntranceAnimation({ appearIndex, withFadeIn });
  const { className: peerColorClass, style: peerColorStyle } = usePeerColor({ peer: chat, theme });

  const isShown = Boolean(message && chat);
  useOnIntersect(ref, isShown ? observeIntersectionForReading : undefined);

  const [isHovered, markHovered, unmarkHovered] = useFlag();

  const [isTextExpanded, setIsTextExpanded] = useState(Boolean(isPeek));
  const [isCut, setIsCut] = useState(false);
  useMessageReadMetrics({
    messageRef: ref,
    containerRef,
    chatId: message?.chatId || '',
    messageId: message?.id || 0,
    isEnabled: isShown,
    isMessageListActive: isActive,
    feedSurface: NEWS_FEED_SURFACES[page],
    feedAttribution: { recommendation, role: !isExpanded ? 'card' : isCut ? 'cut' : 'whole' },
  });

  const thumbKeySelector = useCallback((global: GlobalState) => (
    (groupKeys || [messageKey]).filter((key) => hasPostThumbnail(global, key))
      .reduce<SearchResultKey | undefined>((firstKey, key) => (
        !firstKey || parseSearchResultKey(key)[1] < parseSearchResultKey(firstKey)[1] ? key : firstKey
      ), undefined)
  ), [groupKeys, messageKey]);
  const thumbKey = useSelector(thumbKeySelector);

  // The compact view shows this picture, so the display mode's switch finds it loaded, as the thumbnail preloads
  // the expanded one
  const thumbMessageSelector = useCallback((global: GlobalState) => (
    thumbKey ? selectNewsFeedMessage(global, thumbKey) : undefined
  ), [thumbKey]);
  const thumbMessage = useSelector(thumbMessageSelector);
  const thumbMediaHash = useMessageMediaHash(thumbMessage, 'pictogram');
  const isInView = useIsIntersecting(ref, isExpanded ? observeIntersectionForMedia : undefined);
  useMedia(thumbMediaHash, !isExpanded || !isInView || !thumbMessage || getMessageIsSpoiler(thumbMessage));

  const [isOriginalShown, setIsOriginalShown] = useState(false);
  const postTranslation = useNewsFeedTranslation(
    message, translation, translateToLanguage, doNotTranslateLanguages, shouldDetectLanguage ? messageKey : undefined,
  );
  const shownTranslation = isOriginalShown ? undefined : postTranslation;

  const text = useMemo(() => {
    const formattedText = shownTranslation?.text || message?.content.text;
    if (!formattedText?.text) return undefined;

    const entities = formattedText.entities?.filter(({ type }) => PREVIEW_ENTITY_TYPES.has(type));
    return cutTextToHighlight(formattedText.text.replace(/\n/g, ' '), entities, searchQuery);
  }, [message, shownTranslation, searchQuery]);

  const titleRef = useRef<HTMLSpanElement>();
  const textRef = useRef<HTMLDivElement>();
  const highlightQuery = isShown ? searchQuery : undefined;
  useTextHighlight(titleRef, { search: highlightQuery });
  useTextHighlight(textRef, { search: text ? highlightQuery : undefined });

  const {
    isContextMenuOpen, contextMenuAnchor,
    handleBeforeContextMenu, handleContextMenu,
    handleContextMenuClose, handleContextMenuHide,
  } = useContextMenuHandlers(ref);

  const getTriggerElement = useLastCallback(() => ref.current);

  useEffect(() => {
    if (!isContextMenuOpen || !onContextMenuToggle) return undefined;

    onContextMenuToggle(messageKey, true);
    return () => onContextMenuToggle(messageKey, false);
  }, [isContextMenuOpen, messageKey, onContextMenuToggle]);

  const groupMessageIds = useMemo(() => groupKeys?.map((key) => parseSearchResultKey(key)[1]), [groupKeys]);

  const handleExpandText = useLastCallback(() => {
    setIsTextExpanded(true);
  });

  const handleOpen = useLastCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (isContextMenuOpen) return;

    if (isExpanded) {
      const target = e.target as HTMLElement;
      // The bubble's media, files, polls and links handle their own clicks
      const isInBubbleControls = target.closest('.message-content') && !target.closest('.text-content');
      if (isInBubbleControls || target.closest(INTERACTIVE_SELECTOR)) return;
      if (window.getSelection()?.toString()) return;

      if (isCut) {
        setIsTextExpanded(true);
        return;
      }
    }

    openPost(e);
  });

  const openPost = useLastCallback((e: React.MouseEvent<HTMLElement>) => {
    const { chatId, id: messageId } = message!;

    if (e.altKey) {
      e.preventDefault();
      focusMessage({
        chatId, messageId, isQuickPreview: true, newsFeedPost: { page, messageId, groupMessageIds },
      });
      return;
    }

    openNewsFeedPost({
      page, chatId, messageId, groupMessageIds,
    });
  });

  const clickableProps = useClickable<HTMLDivElement>(handleOpen, { withA11y: !isExpanded });
  // Expanded posts hold interactive bubbles, so the title is their keyboard stop instead of the card
  const titleClickableProps = useClickable<HTMLSpanElement>(isExpanded ? openPost : undefined);

  if (!message || !chat) return undefined;

  const title = getChatTitle(lang, chat);
  const date = formatDateTime(lang, secondsToDate(message.date), { date: 'short', time: 'short' });
  const ariaLabel = [
    title, date, previewToPlainText(buildMessagePreview(message, { lang, thumbs: 'external' }), lang),
  ].filter(Boolean).join(', ');
  const [, lastMessageId] = parseSearchResultKey(groupKeys?.[groupKeys.length - 1] || messageKey);

  const forwardTitle = message.forwardInfo && (
    forwardSender ? getPeerTitle(lang, forwardSender) : message.forwardInfo.hiddenUserName
  );

  return (
    <div
      ref={ref}
      className={buildClassName(
        styles.post, isExpanded ? styles.postExpanded : styles.postCompact, isPeek && styles.postPeek,
        isFaded && styles.postFaded, entrance.className,
      )}
      inert={isFaded || undefined}
      // The peek is not a card of the list, so the list's queries and transitions leave it out
      style={!isPeek ? buildStyle(entrance.style, buildVtnNames(messageKey)) : undefined}
      data-feed-date={!isPeek ? message.date : undefined}
      data-feed-chat-id={!isPeek ? message.chatId : undefined}
      data-feed-message-id={!isPeek ? lastMessageId : undefined}
      data-news-key={!isPeek ? messageKey : undefined}
      aria-label={!isExpanded ? ariaLabel : undefined}
      {...clickableProps}
      onMouseDown={handleBeforeContextMenu}
      onContextMenu={handleContextMenu}
      onAnimationEnd={entrance.handleAnimationEnd}
      onMouseEnter={!isExpanded && !IS_TOUCH_ENV ? markHovered : undefined}
      onMouseLeave={!isExpanded && !IS_TOUCH_ENV ? unmarkHovered : undefined}
    >
      {isExpanded && <Avatar className={styles.avatar} peer={chat} size={EXPANDED_AVATAR_SIZE} />}
      <div className={styles.content}>
        <div className={buildClassName(styles.header, isExpanded && styles.headerExpanded)}>
          {!isExpanded && <Avatar className={styles.avatar} peer={chat} size={AVATAR_SIZE} />}
          <span
            ref={titleRef}
            className={buildClassName(styles.title, isExpanded && peerColorClass)}
            style={isExpanded ? peerColorStyle : undefined}
            dir="auto"
            aria-label={isExpanded ? ariaLabel : undefined}
            {...titleClickableProps}
          >
            {renderText(title)}
          </span>
          {isExpanded && message.viewsCount !== undefined && (
            <span className={styles.views}>
              <Icon name="eye" className={buildClassName(styles.viewsIcon, 'in-text-icon')} />
              {formatIntegerCompact(lang, message.viewsCount)}
            </span>
          )}
          <NewsFeedPostDate date={message.date} />
          {isExpanded && <Icon name="next" className={styles.chevron} />}
        </div>
        {isExpanded ? (
          <NewsFeedPostBubble
            page={page}
            messageKeys={groupKeys || [messageKey]}
            translatedMessageId={shownTranslation?.text ? message.id : undefined}
            translatedText={shownTranslation?.text}
            translateToLanguage={translateToLanguage}
            isTextExpanded={isTextExpanded}
            observeIntersectionForMedia={observeIntersectionForMedia}
            onCutChange={setIsCut}
            onExpand={handleExpandText}
          />
        ) : (
          <div ref={textRef} className={buildClassName(styles.text, !text && styles.textEmpty)} dir="auto">
            {forwardTitle && (
              <span className={styles.forwardFrom}>
                <Icon name="share-filled" className={styles.forwardIcon} />
                {renderText(forwardTitle)}
                {': '}
              </span>
            )}
            {text ? renderTextWithEntities({
              text: text.text,
              entities: text.entities,
              asPreview: true,
              observeIntersectionForLoading: observeIntersectionForMedia,
              observeIntersectionForPlaying: observeIntersectionForMedia,
            }) : <MessagePreview message={message} thumbs="external" />}
          </div>
        )}
      </div>
      {!isExpanded && thumbKey && (
        <div className={styles.thumbs}>
          <NewsFeedPostThumb
            key={thumbKey}
            messageKey={thumbKey}
            isHovered={isHovered}
            observeIntersection={observeIntersectionForMedia}
          />
        </div>
      )}
      {contextMenuAnchor && (
        <NewsFeedPostContextMenu
          isOpen={isContextMenuOpen}
          anchor={contextMenuAnchor}
          page={page}
          chatId={message.chatId}
          messageId={message.id}
          groupMessageIds={groupMessageIds}
          isTranslated={Boolean(postTranslation?.text)}
          isOriginalShown={isOriginalShown}
          onToggleOriginal={() => setIsOriginalShown(!isOriginalShown)}
          getTriggerElement={getTriggerElement}
          onNotInterested={onNotInterested}
          onHideChannel={onHideChannel}
          onClose={handleContextMenuClose}
          onCloseAnimationEnd={handleContextMenuHide}
        />
      )}
    </div>
  );
};

function hasPostThumbnail(global: GlobalState, key: SearchResultKey) {
  const message = selectNewsFeedMessage(global, key);
  if (!message) return false;

  return Boolean(
    getMessagePhoto(message)
    || getMessageVideo(message)
    || getMessageDocument(message)?.thumbnail
    || selectFullWebPageFromMessage(global, message)?.photo,
  );
}

function cutTextToHighlight(text: string, entities?: ApiMessageEntity[], query?: string) {
  const matchIndex = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (matchIndex <= HIGHLIGHT_CUT_MIN_OFFSET) return { text, entities };

  const lookbehindStart = matchIndex - HIGHLIGHT_CUT_LOOKBEHIND;
  const spaceIndex = text.slice(lookbehindStart, matchIndex).search(/\s/);
  if (spaceIndex === -1) return { text, entities };

  const cut = lookbehindStart + spaceIndex + 1;
  const shiftedEntities = entities
    ?.filter(({ offset, length }) => offset + length > cut)
    .map((entity) => ({
      ...entity,
      offset: Math.max(entity.offset - cut, 0) + 1,
      length: entity.length - Math.max(cut - entity.offset, 0),
    }));

  return { text: `…${text.slice(cut)}`, entities: shiftedEntities };
}

// An album holds up to ten items
const MAX_ALBUM_ITEMS = 10;
const VTN_PARTS = [
  'post', 'avatar', 'title', 'text', ...Array.from({ length: MAX_ALBUM_ITEMS }, (_, index) => `media-${index + 1}`),
];

// The display mode's view transition names each part through these, see `NewsFeedPost.module.scss`
export function buildVtnNames(key: string) {
  const id = key.replace(/[^\w-]/g, '_');
  return VTN_PARTS.map((part) => `--vtn-${part}: news-${part}-${id}`).join('; ');
}

export default memo(withGlobal<OwnProps>(
  (global, { page, messageKey, isPeek }): Complete<StateProps> => {
    const [chatId, messageId] = parseSearchResultKey(messageKey);

    const message = selectChatMessage(global, chatId, messageId);
    // Added is not translated
    const { forYouTranslateToLang, forYouDoNotTranslateLangs } = page !== 'added'
      ? global.newsFeed?.settings || {} : {};
    const isTranslationAsked = selectSharedSettings(global).isNewsFeedTranslationAsked;

    return {
      message,
      chat: selectChat(global, chatId),
      forwardSender: message && selectForwardedSender(global, message),
      recommendation: selectNewsFeedRecommendation(global, page, messageKey),
      isExpanded: isPeek || selectSharedSettings(global).isNewsFeedExpanded,
      theme: selectTheme(global),
      translateToLanguage: forYouTranslateToLang,
      doNotTranslateLanguages: forYouDoNotTranslateLangs,
      translation: forYouTranslateToLang
        ? selectMessageTranslation(global, chatId, messageId, getTranslationCacheKey(forYouTranslateToLang))
        : undefined,
      shouldDetectLanguage: page === 'forYou' && !isPeek && !isTranslationAsked && !forYouTranslateToLang
        && Boolean(global.newsFeed?.settings),
    };
  },
)(NewsFeedPost));
