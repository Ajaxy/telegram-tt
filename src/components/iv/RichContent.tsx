import type { TeactNode } from '../../lib/teact/teact';
import {
  memo, useCallback, useLayoutEffect, useMemo, useRef,
} from '../../lib/teact/teact';
import { getActions } from '../../global';

import type {
  ApiGeoPoint,
  ApiPageBlock,
  ApiPageBlockBlockquote,
  ApiPageBlockBlockquoteBlocks,
  ApiPageBlockCollage,
  ApiPageBlockDetails,
  ApiPageBlockEmbed,
  ApiPageBlockMap,
  ApiPageBlockPhoto,
  ApiPageBlockPullquote,
  ApiPageBlockRelatedArticles,
  ApiPageBlockSlideshow,
  ApiPageBlockTable,
  ApiPageBlockVideo,
  ApiPageCaption,
  ApiPageListItem,
  ApiPageListOrderedItem,
  ApiPageRelatedArticle,
  ApiPageTableCell,
  ApiRichText,
  LinkContext,
} from '../../api/types';
import type { ObserveFn } from '../../hooks/useIntersectionObserver';
import type { LangFn } from '../../util/localization';
import { MAIN_THREAD_ID } from '../../api/types';
import {
  MediaViewerOrigin, type PlaybackItemRef, type PlaybackSource, type ThemeKey, type ThreadId,
} from '../../types';

import { DEBUG, TME_LINK_PREFIX } from '../../config';
import { getPageBlocksAudios, getPageBlocksWithMedia } from '../../global/helpers/buildPageAudioById';
import { getRichTextPlainText, hasRichText } from '../../global/helpers/richMessage';
import { selectSharedSettings } from '../../global/selectors/sharedState';
import { IS_MAC_OS, IS_TOUCH_ENV } from '../../util/browser/windowEnvironment';
import buildClassName from '../../util/buildClassName';
import { isLocalMessageId } from '../../util/keys/messageKey';
import { formatDateTime, secondsToDate } from '../../util/localization/dateFormat';
import { getRichQuoteText, getRichQuoteTexts, type RichQuoteRange } from '../../util/text/richQuote';
import { forEachPageBlocksRichText, hasSharedCanvasContent } from '../../util/text/richText';
import {
  EMPTY_RICH_MEDIA_CAPTION,
  getRichMediaRef,
  registerRichMedia,
} from '../../util/tiptap/richMedia';
import renderText from '../common/helpers/renderText';
import {
  getPageMediaBlockMedia,
  getPageMediaBlocks,
  getPageMediaSourceId,
  getPageMediaSourceIds,
  type PageMediaBlock,
} from './helpers/pageMedia';

import useSelector from '../../hooks/data/useSelector';
import { useSharedCanvas } from '../../hooks/useCoordsInSharedCanvas';
import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';
import useScrollableHint from '../../hooks/useScrollableHint';
import useUniqueId from '../../hooks/useUniqueId';

import CodeBlock from '../common/code/CodeBlock';
import CompactMapPreview from '../common/CompactMapPreview';
import CompactMediaPreview from '../common/CompactMediaPreview';
import Document from '../common/Document';
import PlayableAudio from '../common/PlayableAudio';
import Blockquote from '../common/quote/Blockquote';
import Pullquote from '../common/quote/Pullquote';
import SafeLink from '../common/SafeLink';
import SharedCanvas from '../common/SharedCanvas';
import UnsupportedPlate from '../common/UnsupportedPlate';
import { Breakout } from '../gili/layout/Surface';
import Photo from '../middle/message/Photo';
import Video from '../middle/message/Video';
import Button from '../ui/Button';
import Collage from './Collage';
import EmbedFrame from './EmbedFrame';
import EmbedPost from './EmbedPost';
import Latex from './Latex';
import RichButton from './RichButton';
import RichText, { getPageAnchorId } from './RichText';
import Slideshow from './Slideshow';
import Checkbox from '@gili/primitives/Checkbox';

import styles from './RichContent.module.scss';

const SHOULD_HIDE_SCROLLBARS = IS_MAC_OS || IS_TOUCH_ENV;

type OwnProps = {
  blocks: ApiPageBlock[];
  focusedQuoteRange?: RichQuoteRange;
  noQuoting?: boolean;
  isRtl?: boolean;
  isOwn?: boolean;
  noAvatars?: boolean;
  canAutoLoadMedia?: boolean;
  isProtected?: boolean;
  isMediaNsfw?: boolean;
  noPlaylist?: boolean;
  withMediaNavigation?: boolean;
  isAtBubbleTop?: boolean;
  theme: ThemeKey;
  fontSizeAdjust?: number;
  pageUrl?: string;
  webPageId?: string;
  chatId?: string;
  messageId?: number;
  threadId?: ThreadId;
  observeIntersectionForLoading?: ObserveFn;
  observeIntersectionForPlaying?: ObserveFn;
  onTelegramChannelClick?: (channelUsername: string) => void;
  onListItemCheck?: (item: ApiPageListItem | ApiPageListOrderedItem, isChecked: boolean) => void;
};

type RichTextContext = {
  unsupportedText: string;
  containerId: string;
  pageUrl?: string;
  chatId?: string;
  messageId?: number;
  threadId?: ThreadId;
  isProtected?: boolean;
  isMediaNsfw?: boolean;
  observeIntersectionForLoading?: ObserveFn;
  observeIntersectionForPlaying?: ObserveFn;
};

const RELATED_ARTICLE_PHOTO_SIZE = 48;
const SINGLE_SOURCE: PlaybackSource = { type: 'single' };
const MAP_FALLBACK_WIDTH = 480;
const MAP_FALLBACK_HEIGHT = 360;

const RichContent = ({
  blocks,
  focusedQuoteRange,
  noQuoting,
  isRtl,
  isOwn,
  noAvatars,
  canAutoLoadMedia,
  isProtected,
  isMediaNsfw,
  noPlaylist,
  withMediaNavigation,
  isAtBubbleTop,
  theme,
  fontSizeAdjust,
  pageUrl,
  webPageId,
  chatId,
  messageId,
  threadId,
  observeIntersectionForLoading,
  observeIntersectionForPlaying,
  onTelegramChannelClick,
  onListItemCheck,
}: OwnProps) => {
  const {
    openMapModal, openMediaViewer, openUrl, searchChatMediaMessages,
  } = getActions();

  const lang = useLang();
  const ref = useRef<HTMLDivElement>();
  const { shouldWarnAboutFiles } = useSelector(selectSharedSettings);
  const containerId = useUniqueId();
  const unsupportedText = lang('PageContentUnsupported');
  const embedTitle = lang('PageContentEmbed');
  const style = fontSizeAdjust !== undefined ? `--iv-font-size-scale: ${fontSizeAdjust}` : undefined;
  const isMessageContent = messageId !== undefined;
  const quoteTexts = useMemo(
    () => isMessageContent ? getRichQuoteTexts(blocks) : undefined, [blocks, isMessageContent],
  );
  const quoteIndexes = useMemo(() => quoteTexts
    ? new Map(quoteTexts.map((text, index) => [text, index])) : undefined, [quoteTexts]);

  useLayoutEffect(() => {
    if (!focusedQuoteRange) return;
    ref.current?.querySelectorAll<HTMLElement>('[data-rich-quote-index]').forEach((element) => {
      if (!isInQuoteRange(focusedQuoteRange, Number(element.dataset.richQuoteIndex))) return;
      let details = element.closest('details') || undefined;
      while (details) {
        details.open = true;
        details = details.parentElement?.closest('details') || undefined;
      }
    });
  }, [blocks, focusedQuoteRange]);

  // Tracks of a sent message play through the chat playlist, like regular audio messages
  const audioSource = useMemo<PlaybackSource>(() => (
    withMediaNavigation && !noPlaylist && chatId !== undefined && messageId !== undefined
    && !isLocalMessageId(messageId)
      ? {
        type: 'chat', chatId, threadId: threadId ?? MAIN_THREAD_ID, mediaType: 'audio',
      }
      : SINGLE_SOURCE
  ), [withMediaNavigation, chatId, messageId, threadId, noPlaylist]);

  const audioItemsById = useMemo(() => {
    const itemsById = new Map<string, PlaybackItemRef>();
    getPageBlocksAudios(blocks).forEach(({ id: documentId }) => {
      if (chatId !== undefined && messageId !== undefined) {
        itemsById.set(documentId, {
          type: 'message', chatId, threadId: threadId ?? MAIN_THREAD_ID, messageId, documentId,
        });
      } else if (webPageId) {
        itemsById.set(documentId, { type: 'instantView', webPageId, documentId });
      }
    });

    return itemsById;
  }, [blocks, chatId, messageId, threadId, webPageId]);

  const richTextContext: RichTextContext = {
    unsupportedText,
    containerId,
    pageUrl,
    chatId,
    messageId,
    threadId,
    isProtected,
    isMediaNsfw,
    observeIntersectionForLoading,
    observeIntersectionForPlaying,
  };

  const formatPublishedDate = useCallback((date: number) => {
    return formatDateTime(lang, secondsToDate(date), { date: 'long' });
  }, [lang]);

  const handleOpenMap = useLastCallback((geoPoint: ApiGeoPoint, zoom: number) => {
    openMapModal({ geoPoint, zoom });
  });

  const handleOpenMediaLink = useLastCallback((block: ApiPageBlockPhoto) => {
    if (!block.url) {
      return false;
    }

    openUrl({
      url: block.url,
      tryInstant: true,
      previewId: block.webPageId,
      linkContext: getLinkContext(chatId, messageId, threadId),
    });

    return true;
  });

  const handleOpenMedia = useLastCallback((mediaBlocks: PageMediaBlock[], sourceIds: string[], mediaIndex: number) => {
    const block = mediaBlocks[mediaIndex];
    const messageMediaIndex = withMediaNavigation ? getPageBlocksWithMedia(blocks).indexOf(block) : -1;
    if (chatId && messageId && messageMediaIndex !== -1) {
      searchChatMediaMessages({
        chatId,
        threadId,
        currentMediaMessageId: messageId,
        mediaType: block.type === 'video' && block.video.isGif ? 'gif' : 'media',
      });
      openMediaViewer({
        chatId,
        threadId,
        messageId,
        mediaIndex: messageMediaIndex,
        origin: MediaViewerOrigin.Inline,
        withDynamicLoading: true,
      });
      return;
    }

    openMediaViewer({
      origin: messageId ? MediaViewerOrigin.RichPageBlock : MediaViewerOrigin.IVPageBlock,
      mediaIndex,
      pageMedia: {
        blocks: mediaBlocks,
        sourceIds,
        pageUrl,
        chatId,
        messageId,
        threadId,
        isProtected,
      },
    });
  });

  const renderContext: RenderBlockContext = {
    quoteIndexes,
    focusedQuoteRange,
    richTextContext,
    unsupportedText,
    isOwn,
    noAvatars,
    canAutoLoadMedia,
    isProtected,
    isMediaNsfw,
    theme,
    observeIntersectionForLoading,
    observeIntersectionForPlaying,
    lang,
    onTelegramChannelClick,
    onListItemCheck,
  };
  function renderTopLevelBlock(block: ApiPageBlock, index: number) {
    if (block.type === 'unsupported') {
      return renderUnsupportedPlate(true);
    }

    const sourceKey = String(index);
    const content = renderBlock(block, sourceKey, true);

    if (!isBreakoutMediaBlock(block)) {
      return content;
    }

    return (
      <Breakout
        className={buildClassName(styles.mediaBreakout, isMessageContent && styles.paddedCaption)}
        data-bubble-top-media={(isAtBubbleTop && index === 0 && isMediaFrameBlock(block)) || undefined}
      >
        {content}
      </Breakout>
    );
  }

  function renderBlock(block: ApiPageBlock, sourceKey: string, shouldBreakoutMedia = false): TeactNode {
    switch (block.type) {
      case 'buttonRow':
        return (
          <div
            className={buildClassName(
              styles.buttonRow,
              block.align === 'left' && styles.buttonsLeft,
              block.align === 'center' && styles.buttonsCenter,
              block.align === 'right' && styles.buttonsRight,
            )}
            data-rich-button-row={block.align || ''}
          >
            {block.buttons.map((button) => (
              <RichButton button={button} {...richTextContext} />
            ))}
          </div>
        );
      case 'title':
        return renderTextBlock(block.text, styles.title, renderContext, block.type);
      case 'subtitle':
        return renderTextBlock(block.text, styles.subtitle, renderContext, block.type);
      case 'kicker':
        return renderTextBlock(block.text, styles.kicker, renderContext);
      case 'authorDate': {
        const hasAuthor = hasRichText(block.author);
        const publishedDate = block.publishedDate
          ? formatDateTime(lang, secondsToDate(block.publishedDate), { date: 'long', time: 'short' })
          : undefined;

        return (
          <p className={styles.authorDate}>
            {hasAuthor && <RichText text={block.author} {...richTextContext} />}
            {hasAuthor && publishedDate && (
              <>
                {' '}
                &bull;
                {' '}
              </>
            )}
            {publishedDate}
          </p>
        );
      }
      case 'header':
      case 'heading1':
        return renderTextBlock(block.text, styles.heading1, renderContext, block.type);
      case 'subheader':
      case 'heading2':
        return renderTextBlock(block.text, styles.heading2, renderContext, block.type);
      case 'heading3':
        return renderTextBlock(block.text, styles.heading3, renderContext, block.type);
      case 'heading4':
      case 'heading5':
      case 'heading6':
        return renderTextBlock(block.text, styles.heading4, renderContext, block.type);
      case 'paragraph':
        return renderTextBlock(block.text, styles.paragraph, renderContext, block.type);
      case 'footer':
        return renderTextBlock(block.text, styles.footer, renderContext, block.type);
      case 'preformatted':
        return (
          <CodeBlock
            text={isMessageContent ? getRichQuoteText(block.text) : getRichTextPlainText(block.text)}
            language={block.language}
            noCopy={isProtected}
            richQuoteIndex={quoteIndexes?.get(block.text)}
          />
        );
      case 'divider':
        return <hr className={styles.divider} />;
      case 'anchor':
        return <span id={getPageAnchorId(containerId, block.name)} />;
      case 'list':
        return (
          <ul className={buildClassName(styles.list, getIsChecklist(block.items) && styles.checklist)}>
            {block.items.map((item, index) => (
              renderListItem(item, renderContext, `${sourceKey}-list-${index}`, renderBlock)
            ))}
          </ul>
        );
      case 'orderedList': {
        const isChecklist = getIsChecklist(block.items);
        if (block.items.some((item) => !item.num)) {
          return (
            <ol
              className={buildClassName(styles.list, isChecklist && styles.checklist)}
              start={block.start}
              reversed={block.isReversed}
              type={getOrderedListType(block.orderType)}
            >
              {block.items.map((item, index) => (
                renderNativeOrderedListItem(item, renderContext, `${sourceKey}-ordered-list-${index}`, renderBlock)
              ))}
            </ol>
          );
        }

        return (
          <ol className={buildClassName(styles.list, styles.orderedList)}>
            {block.items.map((item, index) => renderOrderedListItem(
              item, renderContext, `${sourceKey}-ordered-list-${index}`, renderBlock, isChecklist,
            ))}
          </ol>
        );
      }
      case 'blockquote':
        return renderQuoteBlock(block, renderContext);
      case 'blockquoteBlocks':
        return renderBlockquoteBlocks(block, renderContext, sourceKey, renderBlock);
      case 'pullquote':
        return renderPullquoteBlock(block, renderContext);
      case 'cover':
        return (
          <Breakout className={buildClassName(styles.mediaBreakout, styles.paddedCaption, styles.cover)}>
            {renderBlock(block.cover, `${sourceKey}-cover`, true)}
          </Breakout>
        );
      case 'table':
        return (
          <TableBlock block={block} renderContext={renderContext} />
        );
      case 'photo':
        return renderPhotoBlock(
          block, renderContext, sourceKey, shouldBreakoutMedia, handleOpenMedia, handleOpenMediaLink,
        );
      case 'video':
        return renderVideoBlock(block, renderContext, sourceKey, shouldBreakoutMedia, handleOpenMedia);
      case 'math':
        return (
          <MathBlock source={block.source} richQuoteIndex={quoteIndexes?.get(block)} />
        );
      case 'thinking':
        return renderTextBlock(block.text, styles.thinking, renderContext);
      case 'details':
        return renderDetailsBlock(block, renderContext, sourceKey, renderBlock);
      case 'map':
        return renderMapBlock(block, renderContext, handleOpenMap);
      case 'embed':
        return renderEmbedBlock(block, renderContext, embedTitle);
      case 'relatedArticles':
        return renderRelatedArticlesBlock(block, renderContext, formatPublishedDate);
      case 'collage':
        return renderCollageBlock(block, renderContext, sourceKey, shouldBreakoutMedia, handleOpenMedia);
      case 'slideshow':
        return renderSlideshowBlock(block, renderContext, sourceKey, shouldBreakoutMedia, handleOpenMedia);
      case 'channel':
        return (
          <ChannelBlock
            channelUsername={block.channelUsername}
            title={block.title}
            onTelegramChannelClick={renderContext.onTelegramChannelClick}
          />
        );
      case 'embedPost':
        return (
          <EmbedPost
            block={block}
            richTextContext={richTextContext}
            sourceKey={sourceKey}
            observeIntersectionForLoading={observeIntersectionForLoading}
            renderBlock={renderBlock}
          />
        );
      case 'document':
        return (
          <figure className={styles.figure} data-tg-rich-media={buildRichMediaCopyData(block)}>
            <div data-rich-copy-ignore>
              <Document
                document={block.document}
                noDownload={isProtected}
                isMediaNsfw={isMediaNsfw}
                observeIntersection={observeIntersectionForLoading}
                shouldWarnAboutFiles={shouldWarnAboutFiles}
              />
            </div>
            {renderCaption(block.caption, renderContext)}
          </figure>
        );
      case 'audio': {
        const item = audioItemsById.get(block.audio.id);
        if (!item) return renderUnsupportedBlock(unsupportedText, block.type);
        return (
          <figure className={styles.figure} data-tg-rich-media={buildRichMediaCopyData(block)}>
            <div data-rich-copy-ignore>
              <PlayableAudio
                audio={block.audio}
                item={item}
                source={audioSource}
                variant="inline"
                isOwn={isOwn}
                canDownload={!isProtected}
              />
            </div>
            {renderCaption(block.caption, renderContext)}
          </figure>
        );
      }
      case 'unsupported':
        return renderUnsupportedPlate();
    }
  }

  function renderUnsupportedPlate(isTopLevel?: boolean) {
    return (
      <div
        className={styles.unsupportedBlock}
        data-rich-copy-ignore
        // The bubble canvas tears a message around its top-level plates
        data-bubble-tear={(isTopLevel && isMessageContent) || undefined}
      >
        <UnsupportedPlate
          title={lang('UnsupportedBlockTitle')}
          text={lang('UnsupportedBlockMessage')}
          className={isMessageContent ? undefined : styles.unsupportedPlateStatic}
        />
      </div>
    );
  }

  return (
    <div
      id={containerId}
      ref={ref}
      className={styles.richContent}
      style={style}
      dir={isRtl ? 'rtl' : 'auto'}
      data-rich-copy-root
      data-rich-quote-root={(isMessageContent && !noQuoting) || undefined}
    >
      {blocks.map(renderTopLevelBlock)}
    </div>
  );
};

function isInQuoteRange(range?: RichQuoteRange, index?: number) {
  return Boolean(range && index !== undefined && index >= range.first && index <= range.last);
}

function getLinkContext(chatId?: string, messageId?: number, threadId?: ThreadId): LinkContext | undefined {
  if (!chatId || messageId === undefined) {
    return undefined;
  }

  return {
    type: 'message',
    chatId,
    messageId,
    threadId,
  };
}

type RenderBlockContext = {
  quoteIndexes?: Map<ApiRichText, number>;
  focusedQuoteRange?: RichQuoteRange;
  richTextContext: RichTextContext;
  unsupportedText: string;
  isOwn?: boolean;
  noAvatars?: boolean;
  canAutoLoadMedia?: boolean;
  isProtected?: boolean;
  isMediaNsfw?: boolean;
  theme: ThemeKey;
  observeIntersectionForLoading?: ObserveFn;
  observeIntersectionForPlaying?: ObserveFn;
  lang: LangFn;
  onTelegramChannelClick?: (channelUsername: string) => void;
  onListItemCheck?: (item: ApiPageListItem | ApiPageListOrderedItem, isChecked: boolean) => void;
};

type RenderBlockFn = (block: ApiPageBlock, sourceKey: string) => TeactNode;
type OpenMapHandler = (geoPoint: ApiGeoPoint, zoom: number) => void;
type OpenMediaHandler = (mediaBlocks: PageMediaBlock[], sourceIds: string[], mediaIndex: number) => void;
type OpenMediaLinkHandler = (block: ApiPageBlockPhoto) => boolean;
type TableCellPosition = {
  isFirstRow: boolean;
  isLastRow: boolean;
  isFirstColumn: boolean;
  isLastColumn: boolean;
};

function isBreakoutMediaBlock(block: ApiPageBlock) {
  return block.type === 'photo'
    || block.type === 'video'
    || block.type === 'collage'
    || block.type === 'slideshow';
}

function isMediaFrameBlock(block: ApiPageBlock) {
  if (block.type === 'collage' || block.type === 'slideshow') {
    return getPageMediaBlocks(block.items).length > 0;
  }

  return block.type === 'photo' || block.type === 'video';
}

function TableBlock({
  block,
  renderContext,
}: {
  block: ApiPageBlockTable;
  renderContext: RenderBlockContext;
}) {
  const ref = useRef<HTMLDivElement>();

  useScrollableHint(ref);

  const sharedCanvas = useSharedCanvas();
  const withTitleCanvas = useMemo(() => (
    Boolean(sharedCanvas) && hasSharedCanvasContent(block.title)
  ), [block, sharedCanvas]);
  const withTableCanvas = useMemo(() => (
    Boolean(sharedCanvas) && block.rows.some((row) => row.cells.some((cell) => hasSharedCanvasContent(cell.text)))
  ), [block, sharedCanvas]);

  const title = hasRichText(block.title) && renderTextBlock(
    block.title, styles.tableTitle, renderContext, 'tableTitle',
  );
  const table = (
    <table
      className={buildClassName(styles.table, block.isBordered && styles.bordered, block.isCompact && styles.compact)}
      data-bordered={String(Boolean(block.isBordered))}
      data-striped={String(Boolean(block.isStriped))}
      data-compact={String(Boolean(block.isCompact))}
    >
      <tbody>
        {block.rows.map((row, rowIndex) => {
          const isFirstRow = rowIndex === 0;
          const isLastRow = rowIndex === block.rows.length - 1;

          return (
            <tr className={block.isStriped && rowIndex % 2 === 0 ? styles.stripedRow : undefined}>
              {row.cells.map((cell, cellIndex) => renderTableCell(
                cell,
                renderContext,
                {
                  isFirstRow,
                  isLastRow,
                  isFirstColumn: cellIndex === 0,
                  isLastColumn: cellIndex === row.cells.length - 1,
                },
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  return (
    <div
      ref={ref}
      data-rich-block-type="table"
      className={buildClassName(styles.tableWrapper, 'custom-scroll-x', SHOULD_HIDE_SCROLLBARS && 'no-scrollbar')}
    >
      {withTitleCanvas ? (
        <div className={buildClassName(styles.block, styles.tableCanvasContainer, 'shared-canvas-container')}>
          <SharedCanvas isGpu={sharedCanvas!.isGpu} contentKey={block}>{title}</SharedCanvas>
        </div>
      ) : title}
      {withTableCanvas ? (
        // The canvas spans the scrolled table to scroll with it
        <div className={buildClassName(styles.tableContent, styles.tableCanvasContainer, 'shared-canvas-container')}>
          <SharedCanvas isGpu={sharedCanvas!.isGpu} contentKey={block}>{table}</SharedCanvas>
        </div>
      ) : table}
    </div>
  );
}

function hasCanvasContent(block: ApiPageBlock) {
  let result = false;
  forEachPageBlocksRichText([block], (text) => {
    result ||= hasSharedCanvasContent(text);
  });

  return result;
}

function MathBlock({ source, richQuoteIndex }: { source: string; richQuoteIndex?: number }) {
  const ref = useRef<HTMLDivElement>();

  useScrollableHint(ref);

  return (
    <div
      ref={ref}
      data-rich-block-type="math"
      data-rich-quote-index={richQuoteIndex}
      data-source={source}
      className={buildClassName(
        styles.block, styles.latexBlockWrapper, 'custom-scroll-x', SHOULD_HIDE_SCROLLBARS && 'no-scrollbar',
      )}
    >
      <Latex source={source} isBlock />
    </div>
  );
}

function renderVideoBlock(
  block: ApiPageBlockVideo,
  context: RenderBlockContext,
  sourceKey: string,
  shouldBreakoutMedia: boolean,
  onOpenMedia: OpenMediaHandler,
) {
  const sourceId = getPageMediaSourceId(context.richTextContext.containerId, sourceKey, block);

  return (
    <figure className={styles.figure} data-tg-rich-media={buildRichMediaCopyData(block)}>
      <Video
        id={sourceId}
        video={getPageMediaBlockMedia(block)}
        canAutoLoad={context.canAutoLoadMedia}
        canAutoPlay={block.isAutoplay && context.canAutoLoadMedia}
        isProtected={context.isProtected}
        isMediaNsfw={context.isMediaNsfw}
        observeIntersectionForLoading={context.observeIntersectionForLoading}
        observeIntersectionForPlaying={context.observeIntersectionForPlaying}
        className={buildClassName(
          styles.mediaBlock,
          shouldBreakoutMedia && styles.noBorderRadius,
        )}
        onClick={() => onOpenMedia([block], [sourceId], 0)}
      />
      {renderCaption(block.caption, context)}
    </figure>
  );
}

function renderPhotoBlock(
  block: ApiPageBlockPhoto,
  context: RenderBlockContext,
  sourceKey: string,
  shouldBreakoutMedia: boolean,
  onOpenMedia: OpenMediaHandler,
  onOpenMediaLink: OpenMediaLinkHandler,
) {
  if (!block.photo) {
    return renderUnsupportedBlock(context.unsupportedText, 'photo');
  }

  const sourceId = getPageMediaSourceId(context.richTextContext.containerId, sourceKey, block);

  return (
    <figure className={styles.figure} data-tg-rich-media={buildRichMediaCopyData(block)}>
      <Photo
        id={sourceId}
        photo={getPageMediaBlockMedia(block)}
        canAutoLoad={context.canAutoLoadMedia}
        isProtected={context.isProtected}
        isMediaNsfw={context.isMediaNsfw}
        theme={context.theme}
        observeIntersection={context.observeIntersectionForLoading}
        className={buildClassName(
          styles.mediaBlock,
          shouldBreakoutMedia && styles.noBorderRadius,
        )}
        onClick={() => {
          if (!onOpenMediaLink(block)) {
            onOpenMedia([block], [sourceId], 0);
          }
        }}
      />
      {renderCaption(block.caption, context)}
    </figure>
  );
}

function renderSlideshowBlock(
  block: ApiPageBlockSlideshow,
  context: RenderBlockContext,
  sourceKey: string,
  shouldBreakoutMedia: boolean,
  onOpenMedia: OpenMediaHandler,
) {
  const items = getPageMediaBlocks(block.items);
  if (!items.length) {
    return renderCaption(block.caption, context) || <p className={styles.paragraph}>{context.lang('Album')}</p>;
  }

  const sourceIds = getPageMediaSourceIds(context.richTextContext.containerId, sourceKey, items);

  return (
    <figure className={styles.figure} data-tg-rich-media={buildRichMediaCopyData(block)}>
      <Slideshow
        items={items}
        sourceIds={sourceIds}
        canAutoLoadMedia={context.canAutoLoadMedia}
        isProtected={context.isProtected}
        isMediaNsfw={context.isMediaNsfw}
        theme={context.theme}
        observeIntersectionForLoading={context.observeIntersectionForLoading}
        observeIntersectionForPlaying={context.observeIntersectionForPlaying}
        className={shouldBreakoutMedia ? styles.noBorderRadius : undefined}
        onMediaClick={(index) => onOpenMedia(items, sourceIds, index)}
        // Print-only copies stay out of quote lookups, which take the first element with a matching index
        renderCaption={(caption, isPrintOnly) => renderCaption(
          caption, isPrintOnly ? { ...context, quoteIndexes: undefined } : context,
        )}
      />
      {renderCaption(block.caption, context, true)}
    </figure>
  );
}

function renderCollageBlock(
  block: ApiPageBlockCollage,
  context: RenderBlockContext,
  sourceKey: string,
  shouldBreakoutMedia: boolean,
  onOpenMedia: OpenMediaHandler,
) {
  const items = getPageMediaBlocks(block.items);
  if (!items.length) {
    return renderCaption(block.caption, context) || <p className={styles.paragraph}>{context.lang('Album')}</p>;
  }

  const sourceIds = getPageMediaSourceIds(context.richTextContext.containerId, sourceKey, items);

  return (
    <figure className={styles.figure} data-tg-rich-media={buildRichMediaCopyData(block)}>
      <Collage
        items={items}
        sourceIds={sourceIds}
        canAutoLoadMedia={context.canAutoLoadMedia}
        isProtected={context.isProtected}
        isMediaNsfw={context.isMediaNsfw}
        theme={context.theme}
        observeIntersectionForLoading={context.observeIntersectionForLoading}
        observeIntersectionForPlaying={context.observeIntersectionForPlaying}
        className={shouldBreakoutMedia ? styles.noBorderRadius : undefined}
        onMediaClick={(index) => onOpenMedia(items, sourceIds, index)}
      />
      {renderCaption(block.caption, context)}
    </figure>
  );
}

function renderRelatedArticlesBlock(
  block: ApiPageBlockRelatedArticles,
  context: RenderBlockContext,
  formatPublishedDate: (date: number) => string,
) {
  if (!block.articles.length) {
    return undefined;
  }

  return (
    <section className={styles.relatedArticles}>
      {hasRichText(block.title) && (
        <h3 className={styles.relatedArticlesTitle}>
          <RichText text={block.title} {...context.richTextContext} />
        </h3>
      )}
      <div className={styles.relatedArticlesList}>
        {block.articles.map((article) => renderRelatedArticle(article, context, formatPublishedDate))}
      </div>
    </section>
  );
}

function renderRelatedArticle(
  article: ApiPageRelatedArticle,
  context: RenderBlockContext,
  formatPublishedDate: (date: number) => string,
) {
  const title = article.title || article.url;
  const publishedDate = article.publishedDate ? formatPublishedDate(article.publishedDate) : undefined;
  const meta = [article.author, publishedDate].filter(Boolean).join(' · ');

  return (
    <SafeLink
      key={article.url}
      url={article.url}
      text={title}
      className={styles.relatedArticle}
      chatId={context.richTextContext.chatId}
      messageId={context.richTextContext.messageId}
      threadId={context.richTextContext.threadId}
      previewId={article.webPageId}
      tryInstantView
    >
      <span className={styles.relatedArticleContent}>
        <span className={styles.relatedArticleTitle}>{renderText(title)}</span>
        {!meta && article.description && (
          <span className={styles.relatedArticleDescription}>{renderText(article.description)}</span>
        )}
        {meta && <span className={styles.relatedArticleMeta}>{meta}</span>}
      </span>
      {article.photo && (
        <CompactMediaPreview
          className={styles.relatedArticlePhoto}
          media={{ photo: article.photo }}
          size={RELATED_ARTICLE_PHOTO_SIZE}
          isSpoiler={context.isMediaNsfw || undefined}
          observeIntersectionForLoading={context.observeIntersectionForLoading}
        />
      )}
    </SafeLink>
  );
}

function renderTextBlock(
  text: ApiRichText,
  className: string,
  context: RenderBlockContext,
  blockType?: ApiPageBlock['type'] | 'tableTitle',
) {
  if (blockType !== 'paragraph' && !hasRichText(text)) {
    return undefined;
  }

  return (
    <p
      className={buildClassName(styles.block, className)}
      data-rich-block-type={blockType}
      data-rich-quote-index={context.quoteIndexes?.get(text)}
    >
      <RichText text={text} {...context.richTextContext} />
    </p>
  );
}

function renderQuoteBlock(
  block: ApiPageBlockBlockquote,
  context: RenderBlockContext,
) {
  return (
    <Blockquote
      className={styles.block}
      contentClassName={styles.blockquote}
      canBeCollapsible={block.canCollapse}
      hasCanvasContent={block.canCollapse && hasCanvasContent(block)}
      contentKey={block}
      shouldExpand={isInQuoteRange(context.focusedQuoteRange, context.quoteIndexes?.get(block.text))
        || isInQuoteRange(context.focusedQuoteRange, context.quoteIndexes?.get(block.caption))}
      richQuoteIndex={context.quoteIndexes?.get(block.text)}
    >
      <RichText text={block.text} {...context.richTextContext} />
      {hasRichText(block.caption) && (
        <footer
          className={styles.quoteCaption}
          data-rich-block-type="quoteCaption"
          data-rich-quote-index={context.quoteIndexes?.get(block.caption)}
        >
          <RichText text={block.caption} {...context.richTextContext} />
        </footer>
      )}
    </Blockquote>
  );
}

function renderPullquoteBlock(
  block: ApiPageBlockPullquote,
  context: RenderBlockContext,
) {
  return (
    <Pullquote
      className={buildClassName(styles.block, styles.pullquote)}
      richQuoteIndex={context.quoteIndexes?.get(block.text)}
    >
      <RichText text={block.text} {...context.richTextContext} />
      {hasRichText(block.caption) && (
        <footer
          className={buildClassName(styles.quoteCaption, styles.pullquoteCaption)}
          data-rich-block-type="quoteCaption"
          data-rich-quote-index={context.quoteIndexes?.get(block.caption)}
        >
          <RichText text={block.caption} {...context.richTextContext} />
        </footer>
      )}
    </Pullquote>
  );
}

function renderBlockquoteBlocks(
  block: ApiPageBlockBlockquoteBlocks,
  context: RenderBlockContext,
  sourceKey: string,
  renderBlock: RenderBlockFn,
) {
  let shouldExpand = false;
  if (block.canCollapse && context.focusedQuoteRange) {
    forEachPageBlocksRichText([block], (text) => {
      shouldExpand ||= isInQuoteRange(context.focusedQuoteRange, context.quoteIndexes?.get(text));
    });
  }

  return (
    <Blockquote
      className={styles.block}
      contentClassName={buildClassName(styles.blockquote, styles.blockquoteBlocks)}
      canBeCollapsible={block.canCollapse}
      hasCanvasContent={block.canCollapse && hasCanvasContent(block)}
      contentKey={block}
      shouldExpand={shouldExpand}
      // Keeps expanded height automatic, so nested `details` can grow after toggling
      recalculationKey={block}
    >
      {block.blocks.map((nestedBlock, index) => renderBlock(nestedBlock, `${sourceKey}-quote-${index}`))}
      {hasRichText(block.caption) && (
        <footer
          className={styles.quoteCaption}
          data-rich-block-type="quoteCaption"
          data-rich-quote-index={context.quoteIndexes?.get(block.caption)}
        >
          <RichText text={block.caption} {...context.richTextContext} />
        </footer>
      )}
    </Blockquote>
  );
}

function renderDetailsBlock(
  block: ApiPageBlockDetails,
  context: RenderBlockContext,
  sourceKey: string,
  renderBlock: RenderBlockFn,
) {
  return (
    <details className={styles.details} open={block.isOpen}>
      <summary className={styles.detailsSummary} data-rich-quote-index={context.quoteIndexes?.get(block.title)}>
        <RichText text={block.title} {...context.richTextContext} />
      </summary>
      <div className={styles.detailsContent} data-rich-block-type="detailsContent">
        {block.blocks.map((nestedBlock, index) => (
          renderBlock(nestedBlock, `${sourceKey}-details-${index}`)
        ))}
      </div>
    </details>
  );
}

function renderMapBlock(
  block: ApiPageBlockMap,
  context: RenderBlockContext,
  onOpenMap: OpenMapHandler,
) {
  const { geo } = block;

  if (!geo) {
    return renderUnsupportedBlock(context.unsupportedText, 'map');
  }

  return (
    <figure className={buildClassName(styles.figure, styles.centeredBlock)}>
      <CompactMapPreview
        className={styles.mapPreview}
        geo={geo}
        width={block.width || MAP_FALLBACK_WIDTH}
        height={block.height || MAP_FALLBACK_HEIGHT}
        zoom={block.zoom}
        shouldShowPin
        isFullWidth
        onClick={() => onOpenMap(geo, block.zoom)}
      />
      {renderCaption(block.caption, context)}
    </figure>
  );
}

function renderEmbedBlock(
  block: ApiPageBlockEmbed,
  context: RenderBlockContext,
  embedTitle: string,
) {
  return (
    <figure className={styles.figure}>
      <EmbedFrame
        block={block}
        title={embedTitle}
      />
      {renderCaption(block.caption, context)}
    </figure>
  );
}

function renderListItem(
  item: ApiPageListItem,
  context: RenderBlockContext,
  sourceKey: string,
  renderBlock: RenderBlockFn,
) {
  return (
    <li
      className={buildClassName(styles.listItem, item.isCheckbox && styles.listItemWithCheckbox)}
      data-rich-quote-index={item.type === 'text' ? context.quoteIndexes?.get(item.text) : undefined}
      data-checkbox={item.isCheckbox ? 'true' : undefined}
      data-checked={item.isChecked ? 'true' : undefined}
    >
      <div className={styles.unorderedListContent} data-rich-copy-wrapper>
        {renderListItemContent(item, context, sourceKey, renderBlock)}
      </div>
    </li>
  );
}

function renderNativeOrderedListItem(
  item: ApiPageListOrderedItem,
  context: RenderBlockContext,
  sourceKey: string,
  renderBlock: RenderBlockFn,
) {
  return (
    <li
      className={buildClassName(styles.listItem, item.isCheckbox && styles.listItemWithCheckbox)}
      data-rich-quote-index={item.type === 'text' ? context.quoteIndexes?.get(item.text) : undefined}
      data-checkbox={item.isCheckbox ? 'true' : undefined}
      data-checked={item.isChecked ? 'true' : undefined}
      value={item.value}
      type={item.orderType}
    >
      {renderListItemContent(item, context, sourceKey, renderBlock)}
    </li>
  );
}

function renderOrderedListItem(
  item: ApiPageListOrderedItem,
  context: RenderBlockContext,
  sourceKey: string,
  renderBlock: RenderBlockFn,
  isChecklist: boolean,
) {
  return (
    <li
      className={buildClassName(styles.listItem, styles.orderedListItem)}
      data-rich-quote-index={item.type === 'text' ? context.quoteIndexes?.get(item.text) : undefined}
      data-checkbox={item.isCheckbox ? 'true' : undefined}
      data-checked={item.isChecked ? 'true' : undefined}
    >
      {!isChecklist && (
        <span className={styles.orderedListMarker} data-rich-copy-ignore>
          {item.isCheckbox ? undefined : `${item.num}.`}
        </span>
      )}
      <div className={styles.orderedListContent} data-rich-copy-wrapper>
        {renderListItemContent(item, context, sourceKey, renderBlock)}
      </div>
    </li>
  );
}

function renderListItemContent(
  item: ApiPageListItem | ApiPageListOrderedItem,
  context: RenderBlockContext,
  sourceKey: string,
  renderBlock: RenderBlockFn,
) {
  const content = item.type === 'text' ? (
    <RichText text={item.text} {...context.richTextContext} />
  ) : (
    item.blocks.map((block, index) => renderBlock(block, `${sourceKey}-${index}`))
  );

  if (!item.isCheckbox) {
    return content;
  }

  const contentId = context.onListItemCheck
    ? `${context.richTextContext.containerId}-list-item-${sourceKey}` : undefined;

  return (
    <div className={styles.checkboxListItem} data-rich-copy-wrapper>
      <span data-rich-copy-ignore>{renderCheckbox(item, context, contentId)}</span>
      <div id={contentId} className={styles.listItemContent} data-rich-copy-wrapper>{content}</div>
    </div>
  );
}

function getIsChecklist(items: (ApiPageListItem | ApiPageListOrderedItem)[]) {
  return items.every((item) => item.isCheckbox);
}

function getOrderedListType(orderType?: string) {
  switch (orderType) {
    case '1':
    case 'a':
    case 'A':
    case 'i':
    case 'I':
      return orderType;
    default:
      return undefined;
  }
}

function renderCheckbox(
  item: ApiPageListItem | ApiPageListOrderedItem,
  context: RenderBlockContext,
  contentId?: string,
) {
  const { onListItemCheck } = context;
  if (!onListItemCheck) {
    return (
      <span className={styles.checkboxWrapper}>
        <Checkbox checked={item.isChecked} nonInteractive />
      </span>
    );
  }

  return (
    <label
      className={buildClassName(styles.checkboxWrapper, styles.interactiveCheckbox)}
      onMouseDown={stopPropagation}
      onClick={stopPropagation}
      onDoubleClick={stopPropagation}
    >
      <Checkbox
        checked={Boolean(item.isChecked)}
        aria-labelledby={contentId}
        teactExperimentControlled
        onChange={(isChecked) => onListItemCheck(item, isChecked)}
      />
    </label>
  );
}

function stopPropagation(e: React.MouseEvent) {
  e.stopPropagation();
}

function renderTableCell(
  cell: ApiPageTableCell,
  context: RenderBlockContext,
  position: TableCellPosition,
) {
  const CellTag = cell.isHeader ? 'th' : 'td';
  const className = buildClassName(
    styles.tableCell,
    cell.isHeader && styles.tableHeaderCell,
    position.isLastRow && styles.tableCellLastRow,
    position.isLastColumn && styles.tableCellLastColumn,
    position.isFirstRow && position.isFirstColumn && styles.tableCellTopLeft,
    position.isFirstRow && position.isLastColumn && styles.tableCellTopRight,
    position.isLastRow && position.isFirstColumn && styles.tableCellBottomLeft,
    position.isLastRow && position.isLastColumn && styles.tableCellBottomRight,
    cell.alignCenter && styles.alignCenter,
    cell.alignRight && styles.alignRight,
    cell.verticalAlignMiddle && styles.verticalAlignMiddle,
    cell.verticalAlignBottom && styles.verticalAlignBottom,
  );

  return (
    <CellTag
      className={className}
      data-rich-quote-index={cell.text && context.quoteIndexes?.get(cell.text)}
      colSpan={cell.colspan}
      rowSpan={cell.rowspan}
    >
      {cell.text && <RichText text={cell.text} {...context.richTextContext} />}
    </CellTag>
  );
}

function renderCaption(caption: ApiPageCaption, context: RenderBlockContext, isSharedCaption?: boolean) {
  const hasText = hasRichText(caption.text);
  const hasCredit = hasRichText(caption.credit);
  if (!hasText && !hasCredit) {
    return undefined;
  }

  return (
    <figcaption
      className={styles.caption}
      data-rich-block-type="mediaCaption"
      data-rich-quote-index={context.quoteIndexes?.get(caption.text)}
      data-rich-media-block-caption={isSharedCaption}
    >
      {hasText && <RichText text={caption.text} {...context.richTextContext} />}
      {hasCredit && (
        <span
          className={styles.credit}
          data-rich-block-type="mediaCredit"
          data-rich-quote-index={context.quoteIndexes?.get(caption.credit)}
        >
          <RichText text={caption.credit} {...context.richTextContext} />
        </span>
      )}
    </figcaption>
  );
}

function buildRichMediaCopyData(
  block: Extract<ApiPageBlock, { type: 'photo' | 'video' | 'audio' | 'document' | 'collage' | 'slideshow' }>,
) {
  const isGroup = block.type === 'collage' || block.type === 'slideshow';
  const mediaBlocks = isGroup
    ? getPageMediaBlocks(block.items)
    : [block];
  const items = mediaBlocks.map((item) => {
    const media = item.type === 'document' ? item.document
      : item.type === 'audio' ? item.audio : getPageMediaBlockMedia(item);
    registerRichMedia(media);
    return {
      type: item.type,
      ref: getRichMediaRef(item.type, media.id!),
      caption: isGroup ? item.caption : EMPTY_RICH_MEDIA_CAPTION,
      isSpoiler: item.type === 'photo' || item.type === 'video' ? item.isSpoiler : undefined,
      url: item.type === 'photo' ? item.url : undefined,
      webPageId: item.type === 'photo' ? item.webPageId : undefined,
      isAutoplay: item.type === 'video' ? item.isAutoplay : undefined,
      isLoop: item.type === 'video' ? item.isLoop : undefined,
    };
  });
  return JSON.stringify({
    kind: block.type,
    items,
    credit: block.caption.credit,
  });
}

function renderUnsupportedBlock(unsupportedText: string, blockType?: ApiPageBlock['type']) {
  return (
    <p className={styles.unsupported} data-rich-copy-ignore>
      {unsupportedText}
      {DEBUG && blockType && `: ${blockType}`}
    </p>
  );
}

type ChannelBlockOwnProps = {
  channelUsername: string;
  title: string;
  onTelegramChannelClick?: (channelUsername: string) => void;
};

const ChannelBlock = ({
  channelUsername,
  title,
  onTelegramChannelClick,
}: ChannelBlockOwnProps) => {
  const { openTelegramLink } = getActions();
  const lang = useLang();
  const url = `${TME_LINK_PREFIX}${channelUsername}`;

  const handleClick = useLastCallback(() => {
    if (onTelegramChannelClick) {
      onTelegramChannelClick(channelUsername);
      return;
    }

    openTelegramLink({ url });
  });

  return (
    <div className={styles.channelBlock}>
      <span className={styles.channelTitle} dir="auto">
        {renderText(title)}
      </span>
      <Button
        className={styles.channelButton}
        size="smaller"
        fluid
        isText
        onClick={handleClick}
      >
        {lang('ViewButtonChannel')}
      </Button>
    </div>
  );
};

export default memo(RichContent);
