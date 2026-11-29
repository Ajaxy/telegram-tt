import { memo, useRef } from '@teact';

import type { ApiReaction } from '../../../../api/types';

import { getReactionKey } from '../../../../global/helpers';
import buildClassName from '../../../../util/buildClassName';
import buildStyle from '../../../../util/buildStyle';

import useSyncEffectWithPrevDeps from '../../../../hooks/useSyncEffectWithPrevDeps';

import ReactionAnimatedEmoji from '../../../common/reactions/ReactionAnimatedEmoji';
import Transition from '../../Transition';

import areaStyles from '../../../story/mediaArea/MediaArea.module.scss';
import styles from './ReactionBubble.module.scss';

type OwnProps = {
  reaction: ApiReaction;
  containerId: string;
  size: number;
  height?: number;
  renderSize?: number;
  isDark?: boolean;
  isFlipped?: boolean;
};

const EMOJI_SIZE_RATIO = 0.6;

const ReactionBubble = ({
  reaction, containerId, size, height = size, renderSize = size, isDark, isFlipped,
}: OwnProps) => {
  const emojiSize = Math.round(renderSize * EMOJI_SIZE_RATIO);
  const reactionKey = getReactionKey(reaction);

  const swapIndexRef = useRef(0);
  useSyncEffectWithPrevDeps(([prevReactionKey]) => {
    if (prevReactionKey !== undefined) swapIndexRef.current++;
  }, [reactionKey]);

  return (
    <div
      className={buildClassName(styles.root, isDark ? areaStyles.dark : areaStyles.light)}
      style={buildStyle(
        `width: ${size}px`,
        `height: ${height}px`,
        `--custom-emoji-size: ${emojiSize}px`,
        `--emoji-scale: ${height / renderSize}`,
      )}
    >
      <div className={buildClassName(areaStyles.reactionBackground, isFlipped && areaStyles.flipped)} />
      <Transition
        className={styles.emoji}
        slideClassName={styles.emojiSlide}
        name="slideVerticalFade"
        activeKey={swapIndexRef.current}
      >
        <ReactionAnimatedEmoji
          className={styles.reactionEmoji}
          containerId={containerId}
          reaction={reaction}
          size={emojiSize}
          shouldLoop
        />
      </Transition>
    </div>
  );
};

export default memo(ReactionBubble);
