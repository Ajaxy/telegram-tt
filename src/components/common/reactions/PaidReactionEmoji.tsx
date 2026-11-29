import {
  memo, useMemo, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type { ApiReactionPaid } from '../../../api/types';
import type { ObserveFn } from '../../../hooks/useIntersectionObserver';

import { isSameReaction } from '../../../global/helpers';
import { selectActiveReactions, selectAreReactionEffectsEnabled } from '../../../global/selectors';
import { IS_ANDROID, IS_IOS } from '../../../util/browser/windowEnvironment';
import buildClassName from '../../../util/buildClassName';
import { LOCAL_TGS_URLS } from '../helpers/animatedAssets';
import { REM } from '../helpers/mediaDimensions';

import useSelector, { useSelectorSignal } from '../../../hooks/data/useSelector';
import useDerivedState from '../../../hooks/useDerivedState';
import useEffectWithPrevDeps from '../../../hooks/useEffectWithPrevDeps';
import { useIsIntersecting } from '../../../hooks/useIntersectionObserver';
import useLastCallback from '../../../hooks/useLastCallback';
import useShowTransition from '../../../hooks/useShowTransition';

import AnimatedIcon from '../AnimatedIcon';
import StarIcon from '../icons/StarIcon';

import styles from './ReactionAnimatedEmoji.module.scss';

type OwnProps = {
  containerId: string;
  reaction: ApiReactionPaid;
  className?: string;
  size?: number;
  effectSize?: number;
  localAmount?: number;
  observeIntersection?: ObserveFn;
};

const ICON_SIZE = 1.5 * REM;
const EFFECT_SIZE = 6.5 * REM;
const MAX_EFFECT_COUNT = (IS_IOS || IS_ANDROID) ? 2 : 5;
const QUALITY = (IS_IOS || IS_ANDROID) ? 2 : 3;

const PaidReactionEmoji = ({
  containerId,
  reaction,
  className,
  size = ICON_SIZE,
  effectSize = EFFECT_SIZE,
  localAmount,
  observeIntersection,
}: OwnProps) => {
  const { stopActiveReaction } = getActions();

  const withEffects = useSelector(selectAreReactionEffectsEnabled);
  // A change of one container's reactions re-renders only the emoji of that container
  const activeReactionsSignal = useSelectorSignal(selectActiveReactions);
  const activeReactions = useDerivedState(
    () => activeReactionsSignal()[containerId], [activeReactionsSignal, containerId],
  );

  const ref = useRef<HTMLDivElement>();
  const effectRef = useRef<HTMLDivElement>();

  const [effectsIds, setEffectsIds] = useState<number[]>([]);

  const isIntersecting = useIsIntersecting(ref, observeIntersection);

  const activeReaction = useMemo(() => (
    activeReactions?.find((active) => isSameReaction(active, reaction))
  ), [activeReactions, reaction]);

  const shouldPlayEffect = Boolean(
    withEffects && activeReaction,
  );
  const canAddMoreEffects = effectsIds.length < MAX_EFFECT_COUNT;

  useEffectWithPrevDeps(([prevLocalAmount]) => {
    if (!shouldPlayEffect) {
      setEffectsIds((prev) => (prev.length ? [] : prev));
      return;
    }

    if (!localAmount || localAmount <= (prevLocalAmount || 0)) {
      return;
    }

    if (canAddMoreEffects) {
      setEffectsIds((prev) => [...prev, Date.now()]);
    }
  }, [localAmount, canAddMoreEffects, shouldPlayEffect]);

  const {
    shouldRender: shouldRenderEffect,
  } = useShowTransition({
    ref: effectRef,
    noMountTransition: true,
    isOpen: shouldPlayEffect,
    className: 'slow',
    withShouldRender: true,
  });

  const handleEnded = useLastCallback(() => {
    const newEffectsIds = effectsIds.slice(1);
    setEffectsIds(newEffectsIds);
    if (!newEffectsIds.length) {
      stopActiveReaction({ containerId, reaction });
    }
  });

  const rootClassName = buildClassName(
    styles.root,
    shouldRenderEffect && styles.animating,
    className,
  );

  return (
    <div className={rootClassName} ref={ref} teactFastList>
      <StarIcon key="icon" type="gold" size="adaptive" style={`width: ${size}px; height: ${size}px`} />
      {shouldRenderEffect && effectsIds.map((id) => (
        <AnimatedIcon
          key={id}
          ref={effectRef}
          className={styles.effect}
          size={effectSize}
          tgsUrl={LOCAL_TGS_URLS.StarReactionEffect}
          play={isIntersecting}
          noLoop
          forceAlways
          nonInteractive
          quality={QUALITY}
          onEnded={handleEnded}
        />
      ))}
    </div>
  );
};

export default memo(PaidReactionEmoji);
