import type { ElementRef } from '../../../../lib/teact/teact';
import { useEffect, useLayoutEffect, useRef, useState } from '../../../../lib/teact/teact';
import { getActions } from '../../../../global';

import type { NewsFeedDismissal } from '../../../../global/types';
import type { SearchResultKey } from '../../../../util/keys/searchResultKey';

import { forceMeasure, requestForcedReflow, requestMeasure } from '../../../../lib/fasterdom/fasterdom';
import { animateHeight } from '../../../../util/layoutChangeAnimation';

import useEffectWithPrevDeps from '../../../../hooks/useEffectWithPrevDeps';
import useLastCallback from '../../../../hooks/useLastCallback';
import useSyncEffect from '../../../../hooks/useSyncEffect';

type Swap = { key: SearchResultKey; fromHeight: number; isFaded: boolean };
type Leave = {
  timeouts: number[];
  fadedKeys: SearchResultKey[];
  selector?: string;
  isStarted?: boolean;
};

const SWAP_DURATION = 260;
const SWAP_EASING = 'cubic-bezier(0.2, 0, 0, 1)';
const SWAP_IN_KEYFRAMES = [{ opacity: 0, transform: 'scale(0.97)' }, { opacity: 1, transform: 'none' }];
const CHANNEL_POSTS_DELAY = 450;
const CHANNEL_POSTS_STEP = 120;
const LEAVE_AFTER_CHANNEL_POSTS = 600;
const LEAVE_MIN_DELAY = 1700;

export default function useNewsFeedDismissals({
  containerRef,
  dismissals,
  isSelected,
  canAnimate,
  onHidePosts,
}: {
  containerRef: ElementRef<HTMLDivElement>;
  canAnimate: boolean;
  dismissals?: Record<SearchResultKey, NewsFeedDismissal>;
  // For you is the chosen tab of an open feed; a chat or media over it keeps the cards
  isSelected: boolean;
  onHidePosts?: (selector: string, onHide: NoneToVoidFunction) => void;
}) {
  const { finishNewsFeedDismissals } = getActions();
  const swapsRef = useRef<Swap[]>();
  const leavesRef = useRef(new Map<SearchResultKey, Leave>());
  const [fadedKeys, setFadedKeys] = useState<Set<SearchResultKey>>();

  const cancelLeave = useLastCallback((key: SearchResultKey) => {
    const leave = leavesRef.current.get(key);
    if (!leave) return;

    leavesRef.current.delete(key);
    leave.timeouts.forEach((timeout) => window.clearTimeout(timeout));
    if (leave.fadedKeys.length) {
      setFadedKeys((current) => new Set([...current || []].filter((fadedKey) => !leave.fadedKeys.includes(fadedKey))));
    }
  });

  useEffectWithPrevDeps(([prevDismissals]) => {
    Object.keys(prevDismissals || {}).forEach((key) => {
      if (!dismissals?.[key as SearchResultKey]?.reason) cancelLeave(key as SearchResultKey);
    });
  }, [dismissals, cancelLeave]);

  useSyncEffect(([prevDismissals]) => {
    if (prevDismissals === dismissals) return;

    const keys = new Set([...Object.keys(prevDismissals || {}), ...Object.keys(dismissals || {})] as SearchResultKey[]);
    const container = containerRef.current;
    const swaps: Swap[] = [];

    keys.forEach((key) => {
      const prev = prevDismissals?.[key];
      const next = dismissals?.[key];
      if (prev === next || (prev && next && prev.reason === next.reason)) return;

      const element = canAnimate ? container?.querySelector(`[data-news-key="${key}"]`) : undefined;
      if (!element) return;

      swaps.push({
        key,
        fromHeight: forceMeasure(() => element.getBoundingClientRect().height),
        isFaded: !prev || !next,
      });
    });

    swapsRef.current = swaps;
  }, [dismissals, containerRef, canAnimate]);

  const scheduleLeave = useLastCallback((key: SearchResultKey, { chatId, reason }: NewsFeedDismissal) => {
    const leave: Leave = { timeouts: [], fadedKeys: [] };
    leavesRef.current.set(key, leave);
    const channelSelector = `[data-feed-chat-id="${chatId}"][data-feed-message-id]`;

    requestMeasure(() => {
      const container = containerRef.current;
      if (!container || leavesRef.current.get(key) !== leave) return;

      const { top, bottom } = container.getBoundingClientRect();
      const channelPosts = reason === 'channel'
        ? Array.from(container.querySelectorAll<HTMLElement>(channelSelector)).filter((post) => {
          const rect = post.getBoundingClientRect();
          return rect.bottom > top && rect.top < bottom;
        })
        : [];

      channelPosts.forEach((post, index) => {
        const postKey = post.dataset.newsKey as SearchResultKey;
        leave.timeouts.push(window.setTimeout(() => {
          leave.fadedKeys.push(postKey);
          setFadedKeys((current) => new Set(current).add(postKey));
        }, CHANNEL_POSTS_DELAY + index * CHANNEL_POSTS_STEP));
      });

      const leaveDelay = Math.max(
        LEAVE_MIN_DELAY, CHANNEL_POSTS_DELAY + channelPosts.length * CHANNEL_POSTS_STEP + LEAVE_AFTER_CHANNEL_POSTS,
      );
      leave.timeouts.push(window.setTimeout(() => {
        leave.selector = [`[data-news-key="${key}"]`, reason === 'channel' && channelSelector]
          .filter(Boolean).join(', ');
        startLeave(key);
      }, leaveDelay));
    });
  });

  // A card whose request still runs waits for the answer, which may bring it back
  const startLeave = useLastCallback((key: SearchResultKey) => {
    const leave = leavesRef.current.get(key);
    if (!leave?.selector || leave.isStarted || dismissals?.[key]?.isPending) return;

    leave.isStarted = true;
    const finish = () => finishNewsFeedDismissals({ keys: [key] });
    if (onHidePosts) {
      onHidePosts(leave.selector, finish);
    } else {
      finish();
    }
  });

  useLayoutEffect(() => {
    const swaps = swapsRef.current;
    swapsRef.current = undefined;

    if (swaps?.length) {
      const elements = swaps.map(({ key }) => (
        containerRef.current?.querySelector<HTMLElement>(`[data-news-key="${key}"]`) || undefined
      ));
      // `content-visibility: auto` skips a post inserted in this frame until the frame renders, so its content is
      // laid out for the measure
      elements.forEach((element) => element?.style.setProperty('content-visibility', 'visible'));

      // The new heights are known only after this render, and the swap starts in its frame
      requestForcedReflow(() => {
        const swapped = swaps.map(({ fromHeight, isFaded }, index) => {
          const element = elements[index];
          return element && { element, fromHeight, toHeight: element.getBoundingClientRect().height, isFaded };
        });

        return () => swapped.forEach((swap) => {
          if (!swap) return;

          swap.element.style.removeProperty('content-visibility');
          animateHeight(swap.element, swap.fromHeight, swap.toHeight, SWAP_DURATION, SWAP_EASING);
          if (swap.isFaded) swap.element.animate(SWAP_IN_KEYFRAMES, { duration: SWAP_DURATION, easing: SWAP_EASING });
        });
      });
    }

    Object.entries(dismissals || {}).forEach(([key, dismissal]) => {
      const leave = leavesRef.current.get(key as SearchResultKey);
      if (!dismissal.reason || dismissal.isFinishing) return;

      if (!leave) {
        scheduleLeave(key as SearchResultKey, dismissal);
      } else if (leave.selector) {
        startLeave(key as SearchResultKey);
      }
    });
  }, [dismissals, containerRef, scheduleLeave, startLeave]);

  const finishAll = useLastCallback(() => {
    leavesRef.current.forEach((leave, key) => cancelLeave(key));
    if (dismissals) finishNewsFeedDismissals({});
  });

  useEffect(() => {
    if (!isSelected) finishAll();
  }, [isSelected, finishAll]);

  useEffect(() => finishAll, [finishAll]);

  return fadedKeys;
}
