import { memo, useMemo, useRef } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type {
  ApiMessage, ApiMessageWebPage, ApiTypeStory, ApiWebPage, ApiWebPageFull, LinkContext,
} from '../../../api/types';
import type { ObserveFn } from '../../../hooks/useIntersectionObserver';
import type { ThemeKey, WebPageMediaSize } from '../../../types';

import { getPhotoFullDimensions } from '../../../global/helpers';
import buildClassName from '../../../util/buildClassName';
import { tryParseDeepLink } from '../../../util/deepLinkParser';
import trimText from '../../../util/text/trimText';
import renderText from '../../common/helpers/renderText';
import { getWebpageButtonIcon, getWebpageButtonLangKey } from './helpers/webpageType';

import useDynamicColorListener from '../../../hooks/stickers/useDynamicColorListener';
import useEnsureStory from '../../../hooks/useEnsureStory';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Audio from '../../common/Audio';
import CustomEmoji from '../../common/CustomEmoji';
import Document from '../../common/Document';
import EmojiIconBackground from '../../common/embedded/EmojiIconBackground';
import Icon from '../../common/icons/Icon';
import PeerColorWrapper from '../../common/PeerColorWrapper';
import SafeLink from '../../common/SafeLink';
import StickerView from '../../common/StickerView';
import Button from '../../ui/Button';
import BaseStory from './BaseStory';
import Photo from './Photo';
import Video from './Video';
import WebPageStarGiftAuction from './WebPageStarGiftAuction';
import WebPageUniqueGift from './WebPageUniqueGift';

import './WebPage.scss';

const MAX_TEXT_LENGTH = 170; // symbols
const WEBPAGE_STORY_TYPE = 'telegram_story';
const WEBPAGE_GIFT_TYPE = 'telegram_nft';
const WEBPAGE_AUCTION_TYPE = 'telegram_auction';
const WEBPAGE_AI_TONE_TYPE = 'telegram_aicomposetone';
const WEBPAGE_PEER_TYPES = new Set([
  'telegram_user', 'telegram_bot', 'telegram_channel', 'telegram_megagroup', 'telegram_chat',
  'telegram_channel_request', 'telegram_megagroup_request', 'telegram_chat_request',
]);
const STICKER_SIZE = 80;
const EMOJI_SIZE = 38;

type OwnProps = {
  messageWebPage: ApiMessageWebPage;
  webPage: ApiWebPage;
  message?: ApiMessage;
  noAvatars?: boolean;
  canAutoLoad?: boolean;
  canAutoPlay?: boolean;
  isDownloading?: boolean;
  isProtected?: boolean;
  isMediaNsfw?: boolean;
  isConnected?: boolean;
  backgroundEmojiId?: string;
  theme: ThemeKey;
  story?: ApiTypeStory;
  shouldWarnAboutFiles?: boolean;
  autoLoadFileMaxSizeMb?: number;
  lastPlaybackTimestamp?: number;
  observeIntersectionForLoading?: ObserveFn;
  observeIntersectionForPlaying?: ObserveFn;
  onAudioPlay?: NoneToVoidFunction;
  onMediaClick?: NoneToVoidFunction;
  onDocumentClick?: NoneToVoidFunction;
  onCancelMediaTransfer?: NoneToVoidFunction;
  onContainerClick?: ((e: React.MouseEvent) => void);
};

const WebPage = ({
  messageWebPage,
  webPage,
  message,
  noAvatars,
  canAutoLoad,
  canAutoPlay,
  isDownloading = false,
  isProtected,
  isMediaNsfw,
  isConnected,
  story,
  theme,
  backgroundEmojiId,
  shouldWarnAboutFiles,
  autoLoadFileMaxSizeMb,
  lastPlaybackTimestamp,
  observeIntersectionForLoading,
  observeIntersectionForPlaying,
  onMediaClick,
  onDocumentClick,
  onContainerClick,
  onAudioPlay,
  onCancelMediaTransfer,
}: OwnProps) => {
  const { openUrl } = getActions();
  const stickersRef = useRef<HTMLDivElement>();

  const lang = useLang();

  const handleMediaClick = useLastCallback(() => {
    onMediaClick!();
  });

  const handleContainerClick = useLastCallback((e: React.MouseEvent) => {
    onContainerClick?.(e);
  });

  const fullWebPage = webPage?.webpageType === 'full' ? webPage : undefined;

  const { story: storyData, stickers } = fullWebPage || {};
  const cachedPage = fullWebPage?.cachedPage;

  useEnsureStory(storyData?.peerId, storyData?.id, story);

  const hasCustomColor = stickers?.isWithTextColor || stickers?.documents?.[0]?.shouldUseTextColor;
  const customColor = useDynamicColorListener(stickersRef, undefined, !hasCustomColor);

  const linkTimestamp = useMemo(() => {
    const parsedLink = webPage?.url && tryParseDeepLink(webPage?.url);
    if (!parsedLink || !('timestamp' in parsedLink)) return undefined;
    return parsedLink.timestamp;
  }, [webPage?.url]);

  const linkContext: LinkContext | undefined = message && {
    type: 'message', chatId: message.chatId, messageId: message.id,
  };

  const handleArticleClick = useLastCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    // The nested site-name `SafeLink` handles its own clicks (including modifier clicks)
    if ((e.target as HTMLElement).closest('a')) return;

    openUrl({
      url: webPage.url!,
      shouldSkipModal: messageWebPage.isSafe,
      tryInstant: Boolean(cachedPage),
      previewId: webPage.id,
      linkContext,
    });
  });

  const handleOpenLink = useLastCallback(() => {
    openUrl({
      url: webPage.url!,
      shouldSkipModal: true,
      tryInstant: Boolean(cachedPage),
      previewId: webPage.id,
      linkContext,
    });
  });

  if (webPage?.webpageType !== 'full') return undefined;

  const {
    siteName,
    url,
    displayUrl,
    title,
    description,
    photo,
    video,
    audio,
    type,
    document,
  } = webPage;
  const { mediaSize } = messageWebPage;
  const isStory = type === WEBPAGE_STORY_TYPE;
  const isGift = type === WEBPAGE_GIFT_TYPE;
  const isAuction = type === WEBPAGE_AUCTION_TYPE;
  const isAiTone = type === WEBPAGE_AI_TONE_TYPE;
  const isExpiredStory = story && 'isDeleted' in story;

  const resultType = stickers?.isEmoji ? 'telegram_emojiset' : type;
  const auctionEndDate = isAuction && webPage.auction ? webPage.auction.endDate : undefined;
  const quickButtonLangKey = !isExpiredStory
    ? getWebpageButtonLangKey(resultType, { auctionEndDate, cachedPage: fullWebPage?.cachedPage })
    : undefined;
  const quickButtonTitle = quickButtonLangKey && lang(quickButtonLangKey);
  const quickButtonIcon = getWebpageButtonIcon(resultType, { cachedPage: fullWebPage?.cachedPage });

  const truncatedDescription = trimText(description, MAX_TEXT_LENGTH);
  const aiToneEmojiId = isAiTone ? webPage.aiComposeToneEmojiId : undefined;
  const isArticle = Boolean(truncatedDescription || title || siteName);
  let isSquarePhoto = Boolean(stickers) || Boolean(aiToneEmojiId);
  if (isArticle && webPage?.photo && !webPage.video && !webPage.document) {
    isSquarePhoto = getIsSmallPhoto(webPage, mediaSize);
  }
  const hasWideMedia = Boolean((photo || video) && !isSquarePhoto);
  const isPeerLink = Boolean(type && WEBPAGE_PEER_TYPES.has(type));
  const isMediaInteractive = hasWideMedia && Boolean(onMediaClick);

  const className = buildClassName(
    'WebPage',
    isSquarePhoto && 'with-square-photo',
    isSquarePhoto && isPeerLink && 'with-peer-photo',
    !photo && !video && 'without-media',
    video && 'with-video',
    !isArticle && 'no-article',
    document && 'with-document',
    quickButtonTitle && 'with-quick-button',
    (isGift || isAuction) && 'with-gift',
    isAiTone && 'WebPage--ai-tone',
  );

  function renderQuickButton() {
    return (
      <Button
        className="WebPage--quick-button"
        size="tiny"
        color="translucent"
        isRectangular
        inline
        noForcedUpperCase={!isAuction}
        onClick={handleOpenLink}
      >
        {quickButtonIcon && <Icon name={quickButtonIcon} className="in-text-icon" />}
        {quickButtonTitle}
      </Button>
    );
  }

  return (
    <PeerColorWrapper
      className={className}
      data-initial={(siteName || displayUrl)[0]}
      data-testid="message-webpage"
      dir={lang.isRtl ? 'rtl' : 'auto'}
      onClick={handleContainerClick}
    >
      <div className={buildClassName(
        'WebPage--content',
        hasWideMedia && 'has-adaptive-width',
        hasWideMedia && 'with-wide-media',
        isStory && 'is-story',
        (isGift || isAuction) && 'is-gift',
      )}
      >
        {backgroundEmojiId && (
          <EmojiIconBackground
            emojiDocumentId={backgroundEmojiId}
            className="WebPage--background-icons"
          />
        )}
        {isStory && (
          <BaseStory story={story} isProtected={isProtected} isConnected={isConnected} isPreview />
        )}
        {isGift && (
          <WebPageUniqueGift
            gift={webPage.gift!}
            observeIntersectionForLoading={observeIntersectionForLoading}
            observeIntersectionForPlaying={observeIntersectionForPlaying}
            onClick={handleOpenLink}
          />
        )}
        {isAuction && webPage.auction && (
          <WebPageStarGiftAuction
            auction={webPage.auction}
            observeIntersectionForLoading={observeIntersectionForLoading}
            observeIntersectionForPlaying={observeIntersectionForPlaying}
            onClick={handleOpenLink}
          />
        )}
        {isArticle && (
          <div
            className={buildClassName('WebPage-text', 'WebPage-text_interactive')}
            onClick={handleArticleClick}
          >
            <SafeLink
              className="site-name"
              url={url}
              text={siteName || displayUrl}
              shouldSkipModal={messageWebPage.isSafe}
              tryInstantView={Boolean(cachedPage)}
              previewId={webPage.id}
              chatId={message?.chatId}
              messageId={message?.id}
            />
            {title && (
              <p className="site-title">{renderText(title)}</p>
            )}
            {truncatedDescription && !isGift && !isAuction && (
              <p className="site-description">{renderText(truncatedDescription, ['emoji', 'br'])}</p>
            )}
          </div>
        )}
        {photo && !isGift && !isAuction && !video && (
          <Photo
            photo={photo}
            observeIntersection={observeIntersectionForLoading}
            canAutoLoad={canAutoLoad}
            size={isSquarePhoto ? 'pictogram' : 'inline'}
            nonInteractive={!isMediaInteractive}
            isDownloading={isDownloading}
            isProtected={isProtected}
            isMediaNsfw={isMediaNsfw}
            theme={theme}
            onClick={isMediaInteractive ? handleMediaClick : undefined}
            onCancelUpload={onCancelMediaTransfer}
          />
        )}
        {video && (
          <Video
            video={video}
            observeIntersectionForLoading={observeIntersectionForLoading}
            canAutoLoad={canAutoLoad}
            canAutoPlay={canAutoPlay}
            isDownloading={isDownloading}
            isProtected={isProtected}
            isMediaNsfw={isMediaNsfw}
            lastPlaybackTimestamp={lastPlaybackTimestamp || linkTimestamp}
            onClick={isMediaInteractive ? handleMediaClick : undefined}
            onCancelUpload={onCancelMediaTransfer}
          />
        )}
        {audio && (
          <Audio
            theme={theme}
            message={message!}
            variant="inline"
            noPlaylist
            noAvatars={noAvatars}
            isDownloading={isDownloading}
            onPlay={onAudioPlay}
            onCancelUpload={onCancelMediaTransfer}
          />
        )}
        {document && !photo && (
          <Document
            document={document}
            message={message}
            observeIntersection={observeIntersectionForLoading}
            autoLoadFileMaxSizeMb={autoLoadFileMaxSizeMb}
            onMediaClick={onDocumentClick}
            onCancelUpload={onCancelMediaTransfer}
            isDownloading={isDownloading}
            shouldWarnAboutFiles={shouldWarnAboutFiles}
            isMediaNsfw={isMediaNsfw}
          />
        )}
        {stickers && (
          <div
            ref={stickersRef}
            className={buildClassName(
              'media-inner', 'square-image', stickers.isEmoji && 'WebPage--emoji-grid', 'WebPage--stickers',
            )}
          >
            {stickers.documents.map((sticker) => (
              <div key={sticker.id} className="WebPage--sticker">
                <StickerView
                  containerRef={stickersRef}
                  sticker={sticker}
                  shouldLoop
                  size={stickers.isEmoji ? EMOJI_SIZE : STICKER_SIZE}
                  customColor={customColor}
                  observeIntersectionForPlaying={observeIntersectionForPlaying}
                  observeIntersectionForLoading={observeIntersectionForLoading}
                />
              </div>
            ))}
          </div>
        )}
        {aiToneEmojiId && (
          <div className="media-inner square-image WebPage--ai-tone-emoji">
            <CustomEmoji documentId={aiToneEmojiId} size={STICKER_SIZE} />
          </div>
        )}
      </div>
      {quickButtonTitle && renderQuickButton()}
    </PeerColorWrapper>
  );
};

function getIsSmallPhoto(webPage: ApiWebPageFull, mediaSize?: WebPageMediaSize) {
  if (!webPage?.photo) return false;
  if (mediaSize === 'small') return true;
  if (mediaSize === 'large') return false;

  const { width, height } = getPhotoFullDimensions(webPage.photo) || {};
  if (!width || !height) return false;

  return width === height && !webPage.hasLargeMedia;
}

export default memo(WebPage);
