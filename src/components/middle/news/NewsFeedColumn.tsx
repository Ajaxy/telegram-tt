import {
  memo, useEffect, useLayoutEffect, useRef,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { AnimationLevel } from '../../../types';

import { ANIMATION_LEVEL_MAX, LAYER_ANIMATION_DURATION_MS } from '../../../config';
import {
  selectCanAnimateInterface, selectCurrentMessageList, selectIsMediaViewerOpen, selectIsNewsFeedAvailable,
  selectIsNewsSettingsOpen, selectTabState,
} from '../../../global/selectors';
import { selectSharedSettings } from '../../../global/selectors/sharedState';
import buildClassName from '../../../util/buildClassName';
import captureEscKeyListener from '../../../util/captureEscKeyListener';

import useAppLayout from '../../../hooks/useAppLayout';
import useEffectWithPrevDeps from '../../../hooks/useEffectWithPrevDeps';
import useForceUpdate from '../../../hooks/useForceUpdate';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLastCallback from '../../../hooks/useLastCallback';
import useShowTransition from '../../../hooks/useShowTransition';
import useSyncEffect from '../../../hooks/useSyncEffect';

import NewsFeed from './NewsFeed.async';

import styles from './NewsFeedColumn.module.scss';

type StateProps = {
  isOpen?: boolean;
  isChatOpen: boolean;
  isChatAppearing?: boolean;
  isAvailable: boolean;
  isMediaViewerOpen: boolean;
  isNewsSettingsOpen: boolean;
  canAnimate: boolean;
  animationLevel: AnimationLevel;
};

const CLOSE_DURATION = 250;
const REDUCED_CLOSE_DURATION = 150;

const NewsFeedColumn = ({
  isOpen,
  isChatOpen,
  isChatAppearing,
  isAvailable,
  isMediaViewerOpen,
  isNewsSettingsOpen,
  canAnimate,
  animationLevel,
}: StateProps) => {
  const { closeNewsFeed, setNewsFeedChatPending } = getActions();
  const { isMobile, isTablet } = useAppLayout();

  const isAnimated = !isMobile && canAnimate;
  const isReduced = animationLevel !== ANIMATION_LEVEL_MAX;

  const { ref, shouldRender } = useShowTransition({
    isOpen,
    className: false,
    // A phone keeps the island while the chat list slides over the column, as it keeps a chat
    closeDuration: isMobile ? LAYER_ANIMATION_DURATION_MS : isReduced ? REDUCED_CLOSE_DURATION : CLOSE_DURATION,
    noOpenTransition: !isAnimated,
    // An island closed by a chat is under it already, so it would only stay in the way of the chat
    noCloseTransition: !canAnimate || isChatOpen,
    withShouldRender: true,
  });

  const isCovered = isChatOpen && !isChatAppearing;
  // A chat still sliding over the feed is already where the reader went, so the feed counts nothing from then
  const isInView = Boolean(isOpen) && !isChatOpen && !isMediaViewerOpen && !(isMobile && isNewsSettingsOpen);

  const handleClose = useLastCallback(() => {
    closeNewsFeed();
  });

  // Kept in the column, which is in the main bundle, so Back and Esc close the island while the feed's bundle loads.
  // A chat closed under the left search keeps its hash, so the feed's record drops it.
  useHistoryBack({
    isActive: isOpen,
    shouldResetUrlHash: true,
    onBack: handleClose,
  });

  const handleEsc = useLastCallback(() => {
    if (isCovered) return false;

    closeNewsFeed();
    return undefined;
  });

  // Registered once while the feed is open, so screens opened before it keep their place, and in the layout phase,
  // before the effects of the feed's content register the listener of its search query above it
  useLayoutEffect(() => (isOpen ? captureEscKeyListener(handleEsc) : undefined), [isOpen, handleEsc]);

  const isKeyboardUsedRef = useRef(false);

  // A chat opened right after an interaction inside the feed counts as opened from it, links and async opens included
  useEffect(() => {
    if (!isOpen || isCovered) return undefined;

    const isInsideIsland = (target: EventTarget | null) => Boolean(
      target instanceof Node && ref.current?.contains(target),
    );

    const handlePointerDown = (e: PointerEvent) => {
      isKeyboardUsedRef.current = false;
      setNewsFeedChatPending({ isPending: isInsideIsland(e.target) });
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      isKeyboardUsedRef.current = true;
      const isActivation = (e.key === 'Enter' || e.key === ' ')
        && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey;
      setNewsFeedChatPending({ isPending: isActivation && isInsideIsland(document.activeElement) });
    };

    const handleBlur = () => {
      setNewsFeedChatPending({ isPending: false });
    };

    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('blur', handleBlur);

    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('blur', handleBlur);
    };
  }, [isOpen, isCovered, ref]);

  const returnFocusRef = useRef<HTMLElement>();
  const coveredFocusRef = useRef<HTMLElement>();
  const shouldReturnFocusRef = useRef(false);

  // A button focused by a script looks hovered, so the focus is moved only after a key press that left it visible.
  // A text field shows its focus after a click as well, hence the key press.
  const getIsFocusMovedByKeyboard = useLastCallback(() => (
    isKeyboardUsedRef.current && Boolean(document.activeElement?.matches(':focus-visible'))
  ));

  // Read during render, while the island that closes still holds the focus.
  // A chat that closed the island takes the focus itself.
  useSyncEffect(([prevIsOpen]) => {
    if (prevIsOpen && !isOpen) shouldReturnFocusRef.current = !isChatOpen && getIsFocusMovedByKeyboard();
  }, [isOpen, isChatOpen]);

  useEffectWithPrevDeps(([prevIsOpen]) => {
    if (isOpen && !prevIsOpen) {
      const active = document.activeElement;
      // A focused field reopens its screen, such as the left search the reader may have closed meanwhile
      const isReturnable = active instanceof HTMLElement && active !== document.body
        && !active.matches('input, textarea');
      returnFocusRef.current = isReturnable ? active : undefined;
      return;
    }
    if (isOpen || !prevIsOpen) return;

    const target = returnFocusRef.current?.isConnected
      ? returnFocusRef.current
      : document.querySelector<HTMLElement>('.news-toggle');
    returnFocusRef.current = undefined;
    if (shouldReturnFocusRef.current) target?.focus({ preventScroll: true });
  }, [isOpen]);

  // Read during render, before the opened chat takes the focus
  useSyncEffect(([prevIsChatOpen]) => {
    if (!isChatOpen || prevIsChatOpen) return;

    const active = document.activeElement;
    coveredFocusRef.current = active instanceof HTMLElement && ref.current?.contains(active)
      && getIsFocusMovedByKeyboard() ? active : undefined;
  }, [isChatOpen, ref]);

  useEffectWithPrevDeps(([prevIsCovered]) => {
    if (isCovered || !prevIsCovered) return;

    const target = coveredFocusRef.current;
    coveredFocusRef.current = undefined;
    if (target?.isConnected) target.focus({ preventScroll: true });
  }, [isCovered]);

  // Set in the render that uncovers the feed, so it never shows at full opacity before fading in.
  // Tablets switch screens as usual on the way back.
  const returningRef = useRef(false);
  useSyncEffect(([prevIsCovered]) => {
    if (prevIsCovered && !isCovered && canAnimate && !isTablet && isOpen) returningRef.current = true;
  }, [isCovered, canAnimate, isTablet, isOpen]);
  const forceUpdate = useForceUpdate();

  // An island closed by a chat may leave in the middle of its way back
  useSyncEffect(() => {
    if (shouldRender) return;
    returningRef.current = false;
    coveredFocusRef.current = undefined;
  }, [shouldRender]);

  const handleAnimationEnd = useLastCallback((e: React.AnimationEvent<HTMLDivElement>) => {
    if ((e.target !== e.currentTarget && e.target !== ref.current) || !returningRef.current) return;

    returningRef.current = false;
    forceUpdate();
  });

  // The server may turn News off while it is open
  useEffect(() => {
    if (isOpen && !isAvailable) closeNewsFeed();
  }, [isOpen, isAvailable]);

  if (!shouldRender) return undefined;

  return (
    <div
      className={buildClassName(
        styles.slot,
        isReduced && styles.fading,
        isChatAppearing && styles.yielding,
        returningRef.current && styles.returning,
      )}
      onAnimationEnd={handleAnimationEnd}
    >
      <div
        ref={ref}
        className={buildClassName(
          styles.island,
          isMobile && styles.phone,
          isReduced && styles.reduced,
          isCovered && styles.covered,
        )}
      >
        <NewsFeed
          isOpen={Boolean(isOpen)}
          isActive={isInView}
          isPhone={isMobile}
          paneClassName={!isMobile ? styles.pane : undefined}
          onClose={handleClose}
        />
      </div>
    </div>
  );
};

export default memo(withGlobal(
  (global): Complete<StateProps> => {
    const { newsFeed } = selectTabState(global);

    const currentMessageList = selectCurrentMessageList(global);

    return {
      isOpen: newsFeed.isOpen,
      isChatOpen: Boolean(currentMessageList),
      isChatAppearing: newsFeed.isChatAppearing,
      isAvailable: selectIsNewsFeedAvailable(global),
      isMediaViewerOpen: selectIsMediaViewerOpen(global),
      isNewsSettingsOpen: selectIsNewsSettingsOpen(global),
      canAnimate: selectCanAnimateInterface(global),
      animationLevel: selectSharedSettings(global).animationLevel,
    };
  },
)(NewsFeedColumn));
