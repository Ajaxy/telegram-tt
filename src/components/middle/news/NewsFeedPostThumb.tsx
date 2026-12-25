import { memo, useEffect, useRef } from '../../../lib/teact/teact';
import { withGlobal } from '../../../global';

import type { MediaContainer } from '../../../api/types';
import type { ObserveFn } from '../../../hooks/useIntersectionObserver';
import type { SearchResultKey } from '../../../util/keys/searchResultKey';

import { getMediaFormat, getMessageIsSpoiler, getMessageVideo } from '../../../global/helpers';
import { selectCanAutoLoadMedia, selectCanAutoPlayMedia, selectNewsFeedMessage } from '../../../global/selectors';
import { selectIsMediaNsfw } from '../../../global/selectors/media';
import buildClassName from '../../../util/buildClassName';
import { formatMediaDuration } from '../../../util/dates/duration';

import useMessageMediaHash from '../../../hooks/media/useMessageMediaHash';
import useThumbnail from '../../../hooks/media/useThumbnail';
import useFlag from '../../../hooks/useFlag';
import { useIsIntersecting } from '../../../hooks/useIntersectionObserver';
import useMedia from '../../../hooks/useMedia';

import OptimizedVideo from '../../ui/OptimizedVideo';

import styles from './NewsFeedPost.module.scss';

type OwnProps = {
  messageKey?: SearchResultKey;
  media?: MediaContainer;
  isHovered?: boolean;
  observeIntersection?: ObserveFn;
};

type StateProps = {
  message?: MediaContainer;
  isMediaNsfw?: boolean;
  canPreloadExpandedMedia?: boolean;
  canPlayOnHover?: boolean;
};

// A pointer that rests on a card starts its video
const HOVER_PLAY_DELAY = 300;

const NewsFeedPostThumb = ({
  media, message = media, isMediaNsfw, canPreloadExpandedMedia, canPlayOnHover, isHovered,
  observeIntersection,
}: OwnProps & StateProps) => {
  const ref = useRef<HTMLDivElement>();
  const isIntersecting = useIsIntersecting(ref, observeIntersection);
  const thumbDataUri = useThumbnail(message);
  const isSpoiler = isMediaNsfw || (message && getMessageIsSpoiler(message));
  const mediaHash = useMessageMediaHash(message, 'pictogram');
  const mediaBlobUrl = useMedia(mediaHash, !isIntersecting || isSpoiler);
  // Expanded mode shows the larger picture, so the display mode's switch finds it loaded
  const expandedMediaHash = useMessageMediaHash(message, 'preview');
  useMedia(expandedMediaHash, !isIntersecting || isSpoiler || !canPreloadExpandedMedia);
  const video = message ? getMessageVideo(message) : undefined;

  const [isPlaying, markPlaying, unmarkPlaying] = useFlag();
  useEffect(() => {
    if (!isHovered || !canPlayOnHover || !isIntersecting) {
      unmarkPlaying();
      return undefined;
    }

    const timeout = window.setTimeout(markPlaying, HOVER_PLAY_DELAY);
    return () => window.clearTimeout(timeout);
  }, [isHovered, canPlayOnHover, isIntersecting]);

  const videoHash = useMessageMediaHash(message, 'inline');
  const videoUrl = useMedia(videoHash, !isPlaying, video && getMediaFormat(video, 'inline'));
  // `useMedia` returns a cached sharp image even with `noLoad`
  const src = (isSpoiler ? undefined : mediaBlobUrl) || thumbDataUri;

  return (
    <div ref={ref} className={styles.thumb}>
      {src && (
        <img
          className={buildClassName(styles.thumbImage, isSpoiler && styles.thumbSpoiler)}
          src={src}
          alt=""
          draggable={false}
        />
      )}
      {isPlaying && videoUrl && (
        <OptimizedVideo
          className={styles.thumbVideo}
          src={videoUrl}
          canPlay
          muted
          loop
          playsInline
          disablePictureInPicture
        />
      )}
      {video?.duration !== undefined && (
        <span className={styles.duration}>{formatMediaDuration(video.duration)}</span>
      )}
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { messageKey }): Complete<StateProps> => {
    const message = messageKey ? selectNewsFeedMessage(global, messageKey) : undefined;
    const video = message && getMessageVideo(message);

    return {
      message,
      isMediaNsfw: message && selectIsMediaNsfw(global, message),
      // Expanded mode loads a video's poster on sight, but a photo only as auto-download allows
      canPreloadExpandedMedia: message
        && (Boolean(video) || selectCanAutoLoadMedia(global, message)),
      canPlayOnHover: Boolean(message && video && !video.isRound
        && !getMessageIsSpoiler(message) && !selectIsMediaNsfw(global, message)
        && selectCanAutoLoadMedia(global, message) && selectCanAutoPlayMedia(global, message)),
    };
  },
)(NewsFeedPostThumb));
