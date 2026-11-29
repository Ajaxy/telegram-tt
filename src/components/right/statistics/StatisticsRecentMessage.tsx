import { memo, useCallback, useMemo } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type { ApiMessage, StatisticsMessageInteractionCounter } from '../../../api/types';
import type { GlobalState } from '../../../global/types';

import { getMessagePreviewMedia, hasStaticPicture } from '../../../global/helpers/preview/messagePreview';
import { selectWebPageFromMessage } from '../../../global/selectors';
import { selectIsMediaNsfw } from '../../../global/selectors/media';
import buildClassName from '../../../util/buildClassName';
import { formatDateTime, secondsToDate } from '../../../util/localization/dateFormat';
import { REM } from '../../common/helpers/mediaDimensions';

import useSelector from '../../../hooks/data/useSelector';
import useLang from '../../../hooks/useLang';

import CompactMediaPreview from '../../common/CompactMediaPreview';
import Icon from '../../common/icons/Icon';
import MessagePreview from '../../common/MessagePreview';
import StatisticsRecentPostMeta from './StatisticsRecentPostMeta';

import styles from './StatisticsRecentPost.module.scss';

export type OwnProps = {
  postStatistic: StatisticsMessageInteractionCounter;
  message: ApiMessage;
};

const IMAGE_SIZE = 2.5 * REM;

const StatisticsRecentMessage = ({ postStatistic, message }: OwnProps) => {
  const { toggleMessageStatistics } = getActions();

  const lang = useLang();

  const selectWebPage = useCallback((global: GlobalState) => selectWebPageFromMessage(global, message), [message]);
  const webPage = useSelector(selectWebPage);
  const selectIsNsfw = useCallback((global: GlobalState) => selectIsMediaNsfw(global, message), [message]);
  const isMediaNsfw = useSelector(selectIsNsfw);
  const previewMedia = useMemo(() => {
    const media = getMessagePreviewMedia(message, { webPage });
    return media && hasStaticPicture(media) ? media : undefined;
  }, [message, webPage]);

  const handleClick = useCallback(() => {
    toggleMessageStatistics({ messageId: message.id });
  }, [toggleMessageStatistics, message.id]);

  return (
    <div
      className={buildClassName(
        styles.root,
        previewMedia && styles.withImage,
      )}
      onClick={handleClick}
    >
      {previewMedia && (
        <div className={buildClassName(styles.image, previewMedia.isRound && styles.circle)}>
          <CompactMediaPreview
            media={previewMedia.media}
            size={IMAGE_SIZE}
            isRound={previewMedia.isRound}
            isSpoiler={previewMedia.isSpoiler || isMediaNsfw}
            isStatic
          />
          {previewMedia.hasPlay && <Icon name="play" className={styles.play} />}
        </div>
      )}
      <div className={styles.title}>
        <div className={buildClassName(styles.summary, 'shared-canvas-container')}>
          <MessagePreview message={message} thumbs={previewMedia ? 'external' : undefined} />
        </div>
        <div className={styles.meta}>
          {lang(
            'ChannelStatsViewsCount',
            { count: postStatistic.viewsCount },
            { pluralValue: postStatistic.viewsCount },
          )}
        </div>
      </div>

      <div className={styles.info}>
        <div className={styles.date}>
          {formatDateTime(lang, secondsToDate(message.date), { date: 'short', time: 'short' })}
        </div>
        <StatisticsRecentPostMeta postStatistic={postStatistic} />
      </div>
    </div>
  );
};

export default memo(StatisticsRecentMessage);
