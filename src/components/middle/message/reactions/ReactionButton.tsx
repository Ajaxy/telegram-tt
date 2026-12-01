import { memo } from '../../../../lib/teact/teact';

import type {
  ApiAvailableReaction, ApiPeer, ApiReaction, ApiReactionCount,
} from '../../../../api/types';
import type { ObserveFn } from '../../../../hooks/useIntersectionObserver';

import { isReactionChosen } from '../../../../global/helpers';
import buildClassName from '../../../../util/buildClassName';
import { formatIntegerCompact } from '../../../../util/text/textFormat';
import { REM } from '../../../common/helpers/mediaDimensions';

import useCurrentOrPrev from '../../../../hooks/useCurrentOrPrev';
import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';

import AnimatedCounter from '../../../common/AnimatedCounter';
import AvatarList from '../../../common/AvatarList';
import ReactionAnimatedEmoji from '../../../common/reactions/ReactionAnimatedEmoji';
import ReactionStaticEmoji from '../../../common/reactions/ReactionStaticEmoji';
import Button from '../../../ui/Button';

import styles from './ReactionButton.module.scss';

const REACTION_SIZE = 1.25 * REM;

type OwnProps = {
  reaction: ApiReactionCount;
  containerId: string;
  availableReactions?: ApiAvailableReaction[];
  isOwnMessage?: boolean;
  recentReactors?: ApiPeer[];
  className?: string;
  chosenClassName?: string;
  isOutside?: boolean;
  withAnimatedEmoji?: boolean;
  observeIntersection?: ObserveFn;
  onClick?: (reaction: ApiReaction) => void;
};

function ReactionButton({
  reaction,
  containerId,
  availableReactions,
  isOwnMessage,
  recentReactors,
  className,
  chosenClassName,
  isOutside,
  withAnimatedEmoji,
  observeIntersection,
  onClick,
}: OwnProps) {
  const lang = useLang();

  const apiReaction = reaction.reaction as ApiReaction;
  // The animated stack stays mounted once shown so its closing transitions finish.
  // Custom emoji reactions always render it, since a swap would remount and restart `CustomEmoji`.
  const shouldRenderAnimatedEmoji = useCurrentOrPrev(withAnimatedEmoji || undefined, true)
    || apiReaction.type === 'custom';

  const handleClick = useLastCallback(() => {
    onClick?.(apiReaction);
  });

  return (
    <Button
      className={buildClassName(
        styles.root,
        isOwnMessage && styles.own,
        isOutside && styles.outside,
        isReactionChosen(reaction) && styles.chosen,
        isReactionChosen(reaction) && chosenClassName,
        className,
      )}
      size="tiny"
      testId="message-reaction"
      onClick={handleClick}
    >
      {shouldRenderAnimatedEmoji ? (
        <ReactionAnimatedEmoji
          className={styles.animatedEmoji}
          containerId={containerId}
          reaction={apiReaction}
          size={REACTION_SIZE}
          observeIntersection={observeIntersection}
        />
      ) : (
        <ReactionStaticEmoji
          className={styles.animatedEmoji}
          reaction={apiReaction}
          availableReactions={availableReactions}
          size={REACTION_SIZE}
        />
      )}
      {recentReactors?.length ? (
        <AvatarList size="mini" peers={recentReactors} />
      ) : (
        <AnimatedCounter
          text={formatIntegerCompact(lang, reaction.count)}
          className={styles.counter}
        />
      )}
    </Button>
  );
}

export default memo(ReactionButton);
