import { memo } from '../../../lib/teact/teact';
import { withGlobal } from '../../../global';

import { selectSharedSettings } from '../../../global/selectors/sharedState';
import buildClassName from '../../../util/buildClassName';

import Skeleton from '../../ui/placeholder/Skeleton';

import styles from './NewsFeedPost.module.scss';

type StateProps = {
  isExpanded?: boolean;
};

const NewsFeedPostSkeleton = ({ isExpanded }: StateProps) => {
  if (isExpanded) {
    return (
      <div className={styles.skeleton}>
        <Skeleton className={buildClassName(styles.skeletonAvatar, styles.skeletonAvatarExpanded)} animation="wave" />
        <div className={styles.skeletonContent}>
          <div className={styles.skeletonHeader}>
            <Skeleton className={styles.skeletonTitle} animation="wave" />
            <Skeleton className={styles.skeletonMeta} animation="wave" />
          </div>
          <Skeleton className={styles.skeletonLine} animation="wave" />
          <Skeleton className={styles.skeletonLine} animation="wave" />
          <Skeleton className={buildClassName(styles.skeletonLine, styles.skeletonLineShort)} animation="wave" />
          <Skeleton className={styles.skeletonMedia} animation="wave" />
        </div>
      </div>
    );
  }

  return (
    <div className={buildClassName(styles.skeleton, styles.skeletonCompact)}>
      <div className={styles.skeletonContent}>
        <div className={styles.skeletonHeader}>
          <Skeleton className={styles.skeletonAvatar} animation="wave" />
          <Skeleton className={styles.skeletonTitle} animation="wave" />
        </div>
        <Skeleton className={styles.skeletonLine} animation="wave" />
        <Skeleton className={styles.skeletonLine} animation="wave" />
        <Skeleton className={styles.skeletonLine} animation="wave" />
      </div>
      <Skeleton className={styles.skeletonThumb} animation="wave" />
    </div>
  );
};

export default memo(withGlobal(
  (global): Complete<StateProps> => ({
    isExpanded: selectSharedSettings(global).isNewsFeedExpanded,
  }),
)(NewsFeedPostSkeleton));
