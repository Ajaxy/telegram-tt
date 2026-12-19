import {
  beginHeavyAnimation, memo, useMemo, useRef,
} from '../../lib/teact/teact';
import { getActions, withGlobal } from '../../global';

import type { ApiChat, ApiUser } from '../../api/types';
import type { GlobalState } from '../../global/types';
import type { StoryUpload } from '../../types';

import { ANIMATION_END_DELAY, PREVIEW_AVATAR_COUNT } from '../../config';
import { selectIsForumPanelOpen, selectPerformanceSettingsValue, selectTabState } from '../../global/selectors';
import { compact } from '../../util/iteratees';
import { animateClosing, animateOpening, ANIMATION_DURATION } from './helpers/ribbonAnimation';
import { getLastStoryUploadByPeerId, mergeStoryUploadPeerIds } from './helpers/storyUploads';

import useEffectWithPrevDeps from '../../hooks/useEffectWithPrevDeps';
import useForceUpdate from '../../hooks/useForceUpdate';
import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';
import useShowTransition from '../../hooks/useShowTransition';
import useSyncEffect from '../../hooks/useSyncEffect';
import useStoryPreloader from './hooks/useStoryPreloader';

import StoryTogglerAvatar from './StoryTogglerAvatar';

import styles from './StoryToggler.module.scss';

interface OwnProps {
  isArchived?: boolean;
  canShow?: boolean;
}

interface StateProps {
  currentUserId: string;
  orderedPeerIds: string[];
  isShown: boolean;
  isForumPanelOpen?: boolean;
  withAnimation?: boolean;
  usersById: Record<string, ApiUser>;
  chatsById: Record<string, ApiChat>;
  peerStories: GlobalState['stories']['byPeerId'];
  storyUploads?: StoryUpload[];
}

type StackPlace = {
  slot: number;
  isFarEnd: boolean;
};

const PRELOAD_PEERS = 5;

function StoryToggler({
  currentUserId,
  orderedPeerIds,
  usersById,
  chatsById,
  canShow,
  isShown,
  isForumPanelOpen,
  isArchived,
  withAnimation,
  peerStories,
  storyUploads,
}: OwnProps & StateProps) {
  const { toggleStoryRibbon } = getActions();

  const lang = useLang();

  const forceUpdate = useForceUpdate();

  const peerIds = useMemo(() => mergeStoryUploadPeerIds(orderedPeerIds, storyUploads), [orderedPeerIds, storyUploads]);
  const uploadByPeerId = useMemo(() => getLastStoryUploadByPeerId(storyUploads), [storyUploads]);

  const isSelfInStack = Boolean(uploadByPeerId[currentUserId] || usersById[currentUserId]?.hasUnreadStories)
    || peerIds.length <= PREVIEW_AVATAR_COUNT;

  const stackPeerIds = useMemo(() => (
    peerIds
      .filter((id) => (usersById[id] || chatsById[id]) && (id !== currentUserId || isSelfInStack))
      .slice(0, PREVIEW_AVATAR_COUNT)
  ), [peerIds, usersById, chatsById, currentUserId, isSelfInStack]);

  const isVisible = canShow && isShown;
  // For some reason, setting 'slow' here also fixes scroll freezes on iOS when collapsing Story Ribbon
  const { ref, shouldRender } = useShowTransition<HTMLButtonElement>({
    isOpen: isVisible,
    className: 'slow',
    withShouldRender: true,
  });

  const wasRenderedRef = useRef(false);
  const isMounting = shouldRender && !wasRenderedRef.current;
  wasRenderedRef.current = shouldRender;

  const renderedPeerIdsRef = useRef<string[]>([]);
  const placeByPeerIdRef = useRef<Record<string, StackPlace>>({});

  useSyncEffect(() => {
    stackPeerIds.forEach((id, index) => {
      placeByPeerIdRef.current[id] = { slot: stackPeerIds.length - 1 - index, isFarEnd: index === 0 };
    });

    const prevRenderedPeerIds = isMounting ? [] : renderedPeerIdsRef.current;
    const addedPeerIds = stackPeerIds.filter((id) => !prevRenderedPeerIds.includes(id));
    renderedPeerIdsRef.current = addedPeerIds.length ? prevRenderedPeerIds.concat(addedPeerIds) : prevRenderedPeerIds;
  }, [stackPeerIds, isMounting]);

  const handleAvatarHidden = useLastCallback((peerId: string) => {
    if (stackPeerIds.includes(peerId)) return;

    renderedPeerIdsRef.current = renderedPeerIdsRef.current.filter((id) => id !== peerId);
    forceUpdate();
  });

  const renderedPeerIds = renderedPeerIdsRef.current;

  const closeFriends = useMemo(() => {
    return renderedPeerIds.reduce((acc, id) => {
      const stories = peerStories[id];
      if (!stories) return acc;

      const isCloseFriend = stories.orderedIds.some((storyId) => {
        const story = stories.byId[storyId];
        if (!story || !('isForCloseFriends' in story)) return false;
        const isRead = stories.lastReadId && story.id <= stories.lastReadId;
        return story.isForCloseFriends && !isRead;
      });

      acc[id] = isCloseFriend;
      return acc;
    }, {} as Record<string, boolean>);
  }, [peerStories, renderedPeerIds]);

  const preloadPeerIds = useMemo(() => {
    return orderedPeerIds.slice(0, PRELOAD_PEERS);
  }, [orderedPeerIds]);

  useStoryPreloader(preloadPeerIds);

  useEffectWithPrevDeps(([prevIsVisible]) => {
    if (!withAnimation || isForumPanelOpen || prevIsVisible === undefined || prevIsVisible === isVisible) return;

    beginHeavyAnimation(ANIMATION_DURATION + ANIMATION_END_DELAY);
    if (isVisible) {
      animateClosing(isArchived);
    } else {
      animateOpening(isArchived);
    }
  }, [isVisible, isArchived, withAnimation, isForumPanelOpen]);

  if (!shouldRender) {
    return undefined;
  }

  const renderedPeers = compact(renderedPeerIds.map((id) => usersById[id] || chatsById[id]));

  return (
    <button
      ref={ref}
      type="button"
      id="StoryToggler"
      className={styles.root}
      aria-label={lang('AriaStoryTogglerOpen')}
      onClick={() => toggleStoryRibbon({ isShown: true, isArchived })}
      dir={lang.isRtl ? 'rtl' : undefined}
      teactFastList
    >
      {renderedPeers.map((peer) => {
        const { slot, isFarEnd } = placeByPeerIdRef.current[peer.id];

        return (
          <StoryTogglerAvatar
            key={peer.id}
            peer={peer}
            slot={slot}
            isShown={stackPeerIds.includes(peer.id)}
            isFarEnd={isFarEnd}
            isCloseFriend={closeFriends[peer.id]}
            upload={uploadByPeerId[peer.id]}
            noMountTransition={isMounting}
            onHidden={handleAvatarHidden}
          />
        );
      })}
    </button>
  );
}

export default memo(withGlobal<OwnProps>((global, { isArchived }): Complete<StateProps> => {
  const { orderedPeerIds: { archived, active }, byPeerId } = global.stories;
  const { storyViewer: { isRibbonShown, isArchivedRibbonShown } } = selectTabState(global);
  const isForumPanelOpen = selectIsForumPanelOpen(global);
  const withAnimation = selectPerformanceSettingsValue(global, 'storyRibbonAnimations');

  return {
    currentUserId: global.currentUserId!,
    orderedPeerIds: isArchived ? archived : active,
    isShown: isArchived ? !isArchivedRibbonShown : !isRibbonShown,
    isForumPanelOpen,
    withAnimation,
    usersById: global.users.byId,
    chatsById: global.chats.byId,
    peerStories: byPeerId,
    storyUploads: isArchived ? undefined : selectTabState(global).storyUploads,
  };
})(StoryToggler));
