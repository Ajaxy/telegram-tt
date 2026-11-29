import { memo, useEffect, useMemo } from '../../lib/teact/teact';
import { getActions, withGlobal } from '../../global';

import type {
  ApiFormattedText, ApiMessage, ApiMessagePoll, ApiRichMessage, ApiTypeStory, ApiWebPage, MediaContainer,
} from '../../api/types';
import type { PreviewMedia } from '../../global/helpers/preview/messagePreview';
import type { ObserveFn } from '../../hooks/useIntersectionObserver';

import { getIsGpuCanvasAvailable } from '../../lib/gpuCanvas/gpuCanvas';
import { getMessageActionPhoto, groupStatefulContent, isActionMessage } from '../../global/helpers';
import { buildMessagePreview } from '../../global/helpers/preview/messagePreview';
import {
  selectMessageAlbum, selectPeerStory, selectPollFromMessage, selectWebPageFromMessage,
} from '../../global/selectors';
import { selectIsMediaNsfw } from '../../global/selectors/media';
import buildClassName from '../../util/buildClassName';
import { REM } from './helpers/mediaDimensions';
import { renderTextWithEntities } from './helpers/renderTextWithEntities';

import useDerivedState from '../../hooks/useDerivedState';
import useLang from '../../hooks/useLang';

import ActionMessageText from '../middle/message/ActionMessageText';
import CompactMediaPreview from './CompactMediaPreview';
import Icon from './icons/Icon';
import { getShouldUseSharedCanvas } from './MessageText';
import SharedCanvas from './SharedCanvas';

import styles from './MessagePreview.module.scss';

type OwnProps = {
  // A draft passes its content as a media container
  message: ApiMessage | MediaContainer;
  // A reply snapshot of the link preview, which wins over the shared one
  replyWebPage?: ApiWebPage;
  limit?: number;
  // Inline thumbnails go before the text, while external ones are shown by the parent. Both replace the emoji.
  thumbs?: 'inline' | 'external';
  withAlbum?: boolean;
  translatedText?: ApiFormattedText;
  translatedRichMessage?: ApiRichMessage;
  emojiSize?: number;
  withTranslucentThumbs?: boolean;
  observeIntersectionForLoading?: ObserveFn;
  observeIntersectionForPlaying?: ObserveFn;
};

type StateProps = {
  poll?: ApiMessagePoll;
  story?: ApiTypeStory;
  webPage?: ApiWebPage;
  album?: ApiMessage[];
  isMediaNsfw?: boolean;
};

const THUMB_SIZE = 1.25 * REM;

function MessagePreview({
  message,
  replyWebPage,
  limit,
  thumbs,
  withAlbum,
  translatedText,
  translatedRichMessage,
  emojiSize,
  withTranslucentThumbs,
  poll,
  story,
  webPage,
  album,
  isMediaNsfw,
  observeIntersectionForLoading,
  observeIntersectionForPlaying,
}: OwnProps & StateProps) {
  const { loadMessageAlbum } = getActions();

  const lang = useLang();
  const canUseGpuCanvas = useDerivedState(getIsGpuCanvasAvailable);

  const fullMessage = 'chatId' in message ? message : undefined;
  const isAction = fullMessage && isActionMessage(fullMessage);

  const preview = useMemo(() => (!isAction ? buildMessagePreview(message, {
    lang,
    statefulContent: groupStatefulContent({ poll, story, webPage: replyWebPage || webPage }),
    album,
    limit,
    thumbs,
    translatedText,
    translatedRichMessage,
  }) : undefined), [isAction, message, lang, poll, story, webPage, replyWebPage, album, limit, thumbs, translatedText,
    translatedRichMessage]);

  // shortcut: a partially cached album shows a partial count, load it on every open if users notice
  const shouldLoadAlbum = Boolean(withAlbum && fullMessage?.groupedId && album && album.length < 2);
  useEffect(() => {
    if (shouldLoadAlbum) loadMessageAlbum({ chatId: fullMessage!.chatId, messageId: fullMessage!.id });
  }, [shouldLoadAlbum, fullMessage]);

  function renderThumb(item: PreviewMedia, index: number, isActionPhoto?: boolean) {
    return (
      <span key={index} className={buildClassName(styles.thumb, item.isRound && styles.round)}>
        <CompactMediaPreview
          media={item.media}
          size={THUMB_SIZE}
          isRound={item.isRound}
          isSpoiler={item.isSpoiler || isMediaNsfw}
          isStatic
          isAction={isActionPhoto}
          observeIntersectionForLoading={observeIntersectionForLoading}
        />
        {item.hasPlay && <Icon name="play" className={styles.play} />}
      </span>
    );
  }

  if (isAction) {
    const actionPhoto = thumbs === 'inline' ? getMessageActionPhoto(fullMessage) : undefined;

    return (
      <>
        {actionPhoto && renderThumb({ media: { photo: actionPhoto } }, 0, true)}
        <span className={styles.action}>
          <ActionMessageText message={fullMessage} asPreview />
        </span>
      </>
    );
  }

  const { text, media, isLabel } = preview!;

  const renderedText = renderTextWithEntities({
    text: text.text,
    entities: text.entities,
    asPreview: true,
    emojiSize,
    withTranslucentThumbs,
    observeIntersectionForLoading,
    observeIntersectionForPlaying,
  });
  const content = isLabel ? <span className={styles.label}>{renderedText}</span> : renderedText;

  return (
    <>
      {thumbs === 'inline' && media.map((item, index) => renderThumb(item, index))}
      {getShouldUseSharedCanvas(text.entities, canUseGpuCanvas) ? (
        <SharedCanvas isGpu={canUseGpuCanvas} contentKey={text}>{content}</SharedCanvas>
      ) : content}
    </>
  );
}

export default memo(withGlobal<OwnProps>(
  (global, { message, withAlbum }): Complete<StateProps> => {
    const { storyData } = message.content;
    const fullMessage = 'chatId' in message ? message : undefined;
    const album = withAlbum && fullMessage ? selectMessageAlbum(global, fullMessage) : undefined;
    const isMediaNsfw = fullMessage && (
      selectIsMediaNsfw(global, fullMessage) || album?.some((item) => selectIsMediaNsfw(global, item))
    );

    return {
      poll: selectPollFromMessage(global, message),
      webPage: selectWebPageFromMessage(global, message),
      story: storyData && selectPeerStory(global, storyData.peerId, storyData.id),
      album,
      isMediaNsfw,
    };
  },
)(MessagePreview));
