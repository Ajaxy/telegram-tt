import { useRef } from '../../../../lib/teact/teact';

import buildClassName from '../../../../util/buildClassName';

import useFlag from '../../../../hooks/useFlag';
import useLastCallback from '../../../../hooks/useLastCallback';

import feedStyles from '../NewsFeed.module.scss';

// A hidden tab's slide gets `display: none`, which replays CSS animations once shown, so the entrance class goes after it ends
export default function useEntranceAnimation({ appearIndex, withFadeIn }: {
  appearIndex?: number;
  withFadeIn?: boolean;
}) {
  const { current: initial } = useRef({ appearIndex, withFadeIn });
  const [isEntered, markEntered] = useFlag();
  const isAppearing = initial.appearIndex !== undefined;
  const isEntering = !isEntered && (isAppearing || Boolean(initial.withFadeIn));

  const handleAnimationEnd = useLastCallback((e: React.AnimationEvent<HTMLElement>) => {
    if (e.target === e.currentTarget) markEntered();
  });

  return {
    className: isEntering ? buildClassName(isAppearing && feedStyles.appear, initial.withFadeIn && feedStyles.fadeIn)
      : undefined,
    style: isAppearing ? `--appear-index: ${initial.appearIndex}` : undefined,
    handleAnimationEnd: isEntering ? handleAnimationEnd : undefined,
  };
}
