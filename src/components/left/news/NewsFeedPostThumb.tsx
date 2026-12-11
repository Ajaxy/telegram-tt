import { memo, useRef } from '../../../lib/teact/teact';
import { withGlobal } from '../../../global';

import type { MediaContainer } from '../../../api/types';
import type { ObserveFn } from '../../../hooks/useIntersectionObserver';
import type { SearchResultKey } from '../../../util/keys/searchResultKey';

import { getMessageIsSpoiler, getMessageVideo } from '../../../global/helpers';
import { selectCanAutoLoadMedia, selectNewsFeedMessage } from '../../../global/selectors';
import { selectIsMediaNsfw } from '../../../global/selectors/media';
import buildClassName from '../../../util/buildClassName';
import { formatMediaDuration } from '../../../util/dates/duration';

import useMessageMediaHash from '../../../hooks/media/useMessageMediaHash';
import useThumbnail from '../../../hooks/media/useThumbnail';
import { useIsIntersecting } from '../../../hooks/useIntersectionObserver';
import useMedia from '../../../hooks/useMedia';

import styles from './NewsFeedPost.module.scss';

type OwnProps = {
  messageKey?: SearchResultKey;
  media?: MediaContainer;
  className?: string;
  withDuration?: boolean;
  observeIntersection?: ObserveFn;
};

type StateProps = {
  message?: MediaContainer;
  isMediaNsfw?: boolean;
  canPreloadExpandedMedia?: boolean;
};

const NewsFeedPostThumb = ({
  media, message = media, isMediaNsfw, canPreloadExpandedMedia, className, withDuration, observeIntersection,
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
  // `useMedia` returns a cached sharp image even with `noLoad`
  const src = (isSpoiler ? undefined : mediaBlobUrl) || thumbDataUri;

  return (
    <div ref={ref} className={buildClassName(styles.thumb, className)}>
      {src && (
        <img
          className={buildClassName(styles.thumbImage, isSpoiler && styles.thumbSpoiler)}
          src={src}
          alt=""
          draggable={false}
        />
      )}
      {withDuration && video?.duration !== undefined && (
        <span className={styles.duration}>{formatMediaDuration(video.duration)}</span>
      )}
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { messageKey }): Complete<StateProps> => {
    const message = messageKey ? selectNewsFeedMessage(global, messageKey) : undefined;

    return {
      message,
      isMediaNsfw: message && selectIsMediaNsfw(global, message),
      // Expanded mode loads a video's poster on sight, but a photo only as auto-download allows
      canPreloadExpandedMedia: message
        && (Boolean(getMessageVideo(message)) || selectCanAutoLoadMedia(global, message)),
    };
  },
)(NewsFeedPostThumb));
