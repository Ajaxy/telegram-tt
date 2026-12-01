import {
  Fragment, useCallback, useEffect, useMemo, useRef, useState,
} from '../../../lib/teact/teact';

import type {
  ApiChat,
  ApiInputSuggestedPostInfo,
  ApiMessage, ApiPeer, ApiReplyInfo, MediaContainer,
} from '../../../api/types';
import type { GlobalState } from '../../../global/types';
import type { ObserveFn } from '../../../hooks/useIntersectionObserver';
import type { TranslatedMessage, TranslationTone } from '../../../types';
import type { IconName } from '../../../types/icons';

import { TON_CURRENCY_CODE } from '../../../config';
import { requestMeasure } from '../../../lib/fasterdom/fasterdom';
import {
  isChatChannel,
  isChatGroup,
  isMessageTranslatable,
} from '../../../global/helpers';
import { getPeerTitle } from '../../../global/helpers/peers';
import { filterPreviewEntities, getMessagePreviewMedia } from '../../../global/helpers/preview/messagePreview';
import { selectReplyOptionText, selectWebPageFromMessage } from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import { isUserId } from '../../../util/entities/ids';
import { formatCalendarDate, secondsToDate } from '../../../util/localization/dateFormat';
import { formatStarsAsIcon, formatTonAsIcon } from '../../../util/localization/format';
import { normalizeRichQuote } from '../../../util/text/richQuote';
import sliceFormattedText from '../../../util/text/sliceFormattedText';
import renderText from '../helpers/renderText';
import { renderTextWithEntities } from '../helpers/renderTextWithEntities';

import useSelector from '../../../hooks/data/useSelector';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useResizeObserver from '../../../hooks/useResizeObserver';
import useUniqueId from '../../../hooks/useUniqueId';
import useMessageTranslation from '../../middle/message/hooks/useMessageTranslation';

import RichText from '../../iv/RichText';
import RippleEffect from '../../ui/RippleEffect';
import CompactMediaPreview from '../CompactMediaPreview';
import Icon from '../icons/Icon';
import MessagePreview from '../MessagePreview';
import PeerColorWrapper from '../PeerColorWrapper';

import './EmbeddedMessage.scss';

type OwnProps = {
  className?: string;
  replyInfo?: ApiReplyInfo;
  suggestedPostInfo?: ApiInputSuggestedPostInfo;
  message?: ApiMessage;
  sender?: ApiPeer;
  senderChat?: ApiChat;
  forwardSender?: ApiPeer;
  composerForwardSenders?: ApiPeer[];
  title?: string;
  customText?: string;
  noUserColors?: boolean;
  isProtected?: boolean;
  isInComposer?: boolean;
  translation?: TranslatedMessage;
  requestedChatTranslationLanguage?: string;
  requestedChatTranslationTone?: TranslationTone;
  isOpen?: boolean;
  isMediaNsfw?: boolean;
  noCaptions?: boolean;
  pictogramActionIcon?: IconName;
  observeIntersectionForLoading?: ObserveFn;
  observeIntersectionForPlaying?: ObserveFn;
  onClick?: ((e: React.MouseEvent) => void);
  onPictogramClick?: ((e: React.MouseEvent) => void);
};

const NBSP = '\u00A0';
const EMOJI_SIZE = 17;

function selectQuoteLengthMax(global: GlobalState) {
  return global.appConfig.quoteLengthMax;
}

const EmbeddedMessage = ({
  className,
  message,
  replyInfo,
  suggestedPostInfo,
  sender,
  senderChat,
  forwardSender,
  composerForwardSenders,
  title,
  customText,
  isProtected,
  isInComposer,
  noUserColors,
  translation,
  requestedChatTranslationLanguage,
  requestedChatTranslationTone,
  isMediaNsfw,
  noCaptions,
  pictogramActionIcon,
  observeIntersectionForLoading,
  observeIntersectionForPlaying,
  onClick,
  onPictogramClick,
}: OwnProps) => {
  const containerId = useUniqueId();
  const quoteRich = replyInfo?.type === 'message' ? replyInfo.quoteRich : undefined;
  const normalizedQuoteRich = useMemo(() => quoteRich?.map(normalizeRichQuote), [quoteRich]);
  const containedMedia: MediaContainer | undefined = useMemo(() => {
    const media = (replyInfo?.type === 'message' && replyInfo.replyMedia) || message?.content;
    if (!media) {
      return undefined;
    }

    return {
      content: media,
    };
  }, [message, replyInfo]);
  const optionMedia = message || containedMedia;
  const selectOptionText = useCallback((global: GlobalState) => (
    optionMedia && replyInfo?.type === 'message'
      ? selectReplyOptionText(global, optionMedia, replyInfo) : undefined
  ), [optionMedia, replyInfo]);
  const replyOptionText = useSelector(selectOptionText);
  // Poll options always show a check, like in other clients; todo items reflect their completion
  const isReplyOptionCompleted = replyInfo?.type === 'message' && (
    replyInfo.pollOption !== undefined
    || optionMedia?.content.todo?.completions?.some((completion) => completion.itemId === replyInfo.todoItemId)
  );
  const selectContainedWebPage = useCallback((global: GlobalState) => (
    containedMedia ? selectWebPageFromMessage(global, containedMedia) : undefined
  ), [containedMedia]);
  const replyWebPage = replyInfo?.type === 'message' ? replyInfo.replyWebPage : undefined;
  const webPage = useSelector(selectContainedWebPage);
  const previewMedia = useMemo(() => (
    containedMedia && getMessagePreviewMedia(containedMedia, { webPage: replyWebPage || webPage })
  ), [containedMedia, replyWebPage, webPage]);
  const hasPictogram = Boolean(previewMedia);

  const isSpoiler = previewMedia?.isSpoiler || isMediaNsfw;
  const isQuote = Boolean(replyInfo?.type === 'message' && replyInfo.isQuote);
  const replyForwardInfo = replyInfo?.type === 'message' ? replyInfo.replyFrom : undefined;
  const isMultiline = isQuote || Boolean(replyForwardInfo);
  const quoteLengthMax = useSelector(selectQuoteLengthMax);

  // A rebuilt reply info is still the same reply, so only its target and quote reset the expansion
  const replyToMsgId = replyInfo?.type === 'message' ? replyInfo.replyToMsgId : undefined;
  const replyQuoteText = replyInfo?.type === 'message' ? replyInfo.quoteText?.text : undefined;

  const textRef = useRef<HTMLParagraphElement>();
  const [isClamped, setIsClamped] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const checkIsClamped = useLastCallback(() => {
    requestMeasure(() => {
      const element = textRef.current;
      if (element) setIsClamped(element.scrollHeight > element.clientHeight);
    });
  });
  useResizeObserver(textRef, checkIsClamped, !isMultiline || isExpanded);

  // The component is reused when the composer switches to another reply
  useEffect(() => {
    setIsExpanded(false);
    setIsClamped(false);
    if (isMultiline) checkIsClamped();
  }, [isMultiline, message?.id, replyToMsgId, replyQuoteText, checkIsClamped]);

  const canExpand = isMultiline && isClamped && !isExpanded;

  const handleClick = useLastCallback((e: React.MouseEvent) => {
    if (canExpand) {
      e.stopPropagation();
      setIsExpanded(true);
      return;
    }

    onClick?.(e);
  });

  const shouldTranslate = message && isMessageTranslatable(message);
  const { translatedText, translatedRichMessage } = useMessageTranslation(
    translation, message?.chatId, shouldTranslate ? message?.id : undefined,
    requestedChatTranslationLanguage, requestedChatTranslationTone,
  );

  // Edits and translations can grow the text without resizing the clamped box
  useEffect(() => {
    if (isMultiline) checkIsClamped();
  }, [isMultiline, message, translatedText, translatedRichMessage, checkIsClamped]);

  const lang = useLang();

  const senderTitle = sender ? getPeerTitle(lang, sender)
    : (replyForwardInfo?.hiddenUserName || message?.forwardInfo?.hiddenUserName);

  const forwardSendersTitle = useMemo(() => {
    if (!composerForwardSenders) return undefined;

    const peerTitles = composerForwardSenders.map((peer) => getPeerTitle(lang, peer)).filter(Boolean);
    return lang.conjunction(peerTitles);
  }, [composerForwardSenders, lang]);

  const senderChatTitle = senderChat ? getPeerTitle(lang, senderChat) : undefined;
  const forwardSenderTitle = forwardSender ? getPeerTitle(lang, forwardSender)
    : message?.forwardInfo?.hiddenUserName;
  const areSendersSame = sender && sender.id === forwardSender?.id;

  function renderTextContent() {
    const isFree = !(suggestedPostInfo?.price?.amount);
    if (suggestedPostInfo) {
      if (isFree && !suggestedPostInfo.scheduleDate) {
        return lang('ComposerEmbeddedMessageSuggestedPostDescription');
      }
      const priceText = suggestedPostInfo.price
        ? (suggestedPostInfo.price.currency === TON_CURRENCY_CODE
          ? formatTonAsIcon(lang, suggestedPostInfo.price.amount, {
            className: 'suggested-price-ton-icon',
          })
          : formatStarsAsIcon(lang, suggestedPostInfo.price.amount, {
            className: 'suggested-price-star-icon',
          }))
        : '';
      const scheduleText = suggestedPostInfo.scheduleDate
        ? formatCalendarDate(lang, secondsToDate(suggestedPostInfo.scheduleDate), { isShort: true, withTime: true })
        : '';
      if (priceText && !scheduleText) {
        return (
          <span className="suggested-post-price-wrapper">
            {
              lang('TitleSuggestedPostAmountForAnyTime',
                { amount: priceText },
                {
                  withNodes: true,
                  withMarkdown: true,
                })
            }
          </span>
        );
      }
      return (
        <span className="suggested-post-price-wrapper">
          {priceText}
          {scheduleText ? ` • ${scheduleText}` : ''}
        </span>
      );
    }

    if (replyOptionText) {
      return (
        <>
          <Icon
            name={isReplyOptionCompleted ? 'select-filled' : 'placeholder'}
            className={buildClassName('embedded-option-icon in-text-icon', !isReplyOptionCompleted && 'is-incomplete')}
          />
          {renderTextWithEntities({
            ...filterPreviewEntities(replyOptionText),
            asPreview: true,
            emojiSize: EMOJI_SIZE,
            observeIntersectionForLoading,
            observeIntersectionForPlaying,
          })}
        </>
      );
    }

    if (normalizedQuoteRich?.length) {
      return normalizedQuoteRich.map((text, index) => (
        <Fragment key={index}>
          {index > 0 && '\n'}
          <RichText
            text={text}
            asPreview
            unsupportedText={lang('MessageUnsupported')}
            containerId={containerId}
            observeIntersectionForLoading={observeIntersectionForLoading}
            observeIntersectionForPlaying={observeIntersectionForPlaying}
          />
        </Fragment>
      ));
    }

    if (replyInfo?.type === 'message' && replyInfo.quoteText) {
      const quoteText = sliceFormattedText(filterPreviewEntities(replyInfo.quoteText), quoteLengthMax);

      return renderTextWithEntities({
        text: quoteText.text,
        entities: quoteText.entities,
        asPreview: true,
        emojiSize: EMOJI_SIZE,
      });
    }

    if (!message) {
      if (customText) return customText;

      return containedMedia
        ? (
          <MessagePreview
            message={containedMedia}
            replyWebPage={replyWebPage}
            thumbs="external"
            emojiSize={EMOJI_SIZE}
          />
        )
        : NBSP;
    }

    if (noCaptions) {
      return lang('EmbeddedMessageNoCaption');
    }

    return (
      <MessagePreview
        message={message}
        thumbs={hasPictogram ? 'external' : undefined}
        translatedText={translatedText}
        translatedRichMessage={translatedRichMessage}
        observeIntersectionForLoading={observeIntersectionForLoading}
        observeIntersectionForPlaying={observeIntersectionForPlaying}
        emojiSize={EMOJI_SIZE}
      />
    );
  }

  function checkShouldRenderSenderTitle() {
    if (!senderChat) return true;
    if (isUserId(senderChat?.id)) return true;
    if (senderChat.id === sender?.id) return false;
    return true;
  }
  function renderSender() {
    if (title) {
      return renderText(title);
    }

    if (suggestedPostInfo && replyInfo) {
      return lang('TitleSuggestedChanges');
    }

    if (suggestedPostInfo) {
      return lang('ComposerEmbeddedMessageSuggestedPostTitle');
    }

    if (!senderTitle && !forwardSendersTitle) {
      // Keep the sender subtree structure stable while the peer is still loading — replacing
      // a bare text node with an element subtree later makes WebKit shift `scrollTop`
      return (
        <span className="embedded-sender-wrapper">
          <span className="embedded-sender">{NBSP}</span>
        </span>
      );
    }

    let icon: IconName | undefined;
    if (senderChat) {
      if (isChatChannel(senderChat)) {
        icon = 'megaphone-filled';
      }

      if (isChatGroup(senderChat)) {
        icon = 'group-filled';
      }
    }

    const isReplyToQuote = isInComposer && replyInfo?.type === 'message'
      && Boolean(replyInfo.quoteText || replyInfo.quoteRich?.length);

    return (
      <span className="embedded-sender-wrapper">
        {checkShouldRenderSenderTitle() && (
          <span className="embedded-sender">
            {!composerForwardSenders && senderTitle
              && renderText(isReplyToQuote ? lang('ReplyToQuote', { senderTitle }) : senderTitle)}
            {forwardSendersTitle && renderText(lang('ComposerTitleForwardFrom', {
              users: forwardSendersTitle,
            }, {
              withNodes: true,
              withMarkdown: true,
            }))}
          </span>
        )}
        {icon && <Icon name={icon} className="embedded-chat-icon" />}
        {icon && senderChatTitle && (
          <span className="embedded-sender-chat">
            {renderText(senderChatTitle)}
          </span>
        )}
      </span>
    );
  }

  function renderForwardSender() {
    return forwardSenderTitle && !areSendersSame && (
      <span className="embedded-forward-sender-wrapper">
        <Icon name={forwardSender ? 'share-filled' : 'forward'} className="embedded-origin-icon" />
        <span className="forward-sender-title">
          {renderText(forwardSenderTitle)}
        </span>
      </span>
    );
  }

  return (
    <PeerColorWrapper
      peer={sender}
      emojiIconClassName="EmbeddedMessage--background-icons"
      shouldReset
      isReply={Boolean(replyInfo)}
      noUserColors={noUserColors}
      className={buildClassName(
        'EmbeddedMessage',
        className,
        isQuote && 'is-quote',
        hasPictogram && 'with-thumb',
        'no-selection',
        composerForwardSenders && 'is-input-forward',
        suggestedPostInfo && 'is-suggested-post',
      )}
      dir={lang.isRtl ? 'rtl' : undefined}
      data-testid="embedded-message"
      onClick={onClick || canExpand ? handleClick : undefined}
    >
      <RippleEffect />
      {previewMedia && (
        <CompactMediaPreview
          media={previewMedia.media}
          className="embedded-thumb"
          isPictogram
          isRound={previewMedia.isRound}
          isProtected={isProtected}
          isSpoiler={isSpoiler}
          actionIcon={pictogramActionIcon}
          observeIntersectionForLoading={observeIntersectionForLoading}
          observeIntersectionForPlaying={observeIntersectionForPlaying}
          onClick={onPictogramClick}
        />
      )}
      <div className="message-text">
        <p
          ref={textRef}
          className={buildClassName(
            'embedded-text-wrapper shared-canvas-container',
            isMultiline && 'multiline',
            isExpanded && 'expanded',
          )}
        >
          {renderTextContent()}
        </p>
        <div className="message-title">
          {renderSender()}
          {renderForwardSender()}
        </div>
      </div>
    </PeerColorWrapper>
  );
};

export default EmbeddedMessage;
