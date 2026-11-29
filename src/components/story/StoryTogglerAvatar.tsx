import { memo } from '../../lib/teact/teact';

import type { ApiPeer } from '../../api/types';
import type { StoryUpload } from '../../types';

import buildClassName from '../../util/buildClassName';
import { ANIMATION_DURATION } from './helpers/ribbonAnimation';

import useCurrentOrPrev from '../../hooks/useCurrentOrPrev';
import useLastCallback from '../../hooks/useLastCallback';
import useShowTransition from '../../hooks/useShowTransition';

import Avatar from '../common/Avatar';

import styles from './StoryToggler.module.scss';

type OwnProps = {
  peer: ApiPeer;
  slot: number;
  isShown: boolean;
  isFarEnd: boolean;
  isCloseFriend?: boolean;
  upload?: StoryUpload;
  noMountTransition?: boolean;
  onHidden: (peerId: string) => void;
};

function StoryTogglerAvatar({
  peer,
  slot,
  isShown,
  isFarEnd,
  isCloseFriend,
  upload,
  noMountTransition,
  onHidden,
}: OwnProps) {
  const renderedUpload = useCurrentOrPrev(upload, true, isShown);

  const handleCloseAnimationEnd = useLastCallback(() => {
    onHidden(peer.id);
  });

  const { ref } = useShowTransition({
    isOpen: isShown,
    noMountTransition,
    closeDuration: ANIMATION_DURATION,
    className: false,
    onCloseAnimationEnd: handleCloseAnimationEnd,
  });

  return (
    <div
      ref={ref}
      className={buildClassName(styles.item, isFarEnd && styles.farEnd, !isShown && styles.leaving)}
      style={`--_slot: ${slot}`}
    >
      <Avatar
        peer={peer}
        size="tiny"
        className={buildClassName(styles.avatar, slot > 0 && styles.covering)}
        withStorySolid
        forceFriendStorySolid={isCloseFriend}
        storyUploadProgress={renderedUpload?.progress}
        isStoryUploadFailed={renderedUpload?.state === 'failed'}
      />
    </div>
  );
}

export default memo(StoryTogglerAvatar);
