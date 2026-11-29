import { memo, useMemo, useRef } from '../../lib/teact/teact';
import { withGlobal } from '../../global';

import type { ApiChat, ApiUser } from '../../api/types';
import type { StoryUpload } from '../../types';

import { selectCanPostOwnStories, selectTabState } from '../../global/selectors';
import buildClassName from '../../util/buildClassName';
import { compact } from '../../util/iteratees';
import { getLastStoryUploadByPeerId, mergeStoryUploadPeerIds } from './helpers/storyUploads';

import { getIsMobile } from '../../hooks/useAppLayout';
import useHorizontalScroll from '../../hooks/useHorizontalScroll';
import useLang from '../../hooks/useLang';

import StoryRibbonButton from './StoryRibbonButton';

import styles from './StoryRibbon.module.scss';

interface OwnProps {
  isArchived?: boolean;
  className?: string;
  isClosing?: boolean;
}

interface StateProps {
  currentUserId: string;
  orderedPeerIds: string[];
  canPostOwnStories?: boolean;
  stealthModeActiveUntil?: number;
  usersById: Record<string, ApiUser>;
  chatsById: Record<string, ApiChat>;
  storyUploads?: StoryUpload[];
}

function StoryRibbon({
  isArchived,
  className,
  currentUserId,
  orderedPeerIds,
  canPostOwnStories,
  stealthModeActiveUntil,
  usersById,
  chatsById,
  storyUploads,
  isClosing,
}: OwnProps & StateProps) {
  const lang = useLang();
  const peerIds = useMemo(() => mergeStoryUploadPeerIds(orderedPeerIds, storyUploads), [orderedPeerIds, storyUploads]);
  const uploadByPeerId = useMemo(() => getLastStoryUploadByPeerId(storyUploads), [storyUploads]);
  const peers = useMemo(() => {
    const ribbonPeerIds = canPostOwnStories && !peerIds.includes(currentUserId) ? [currentUserId, ...peerIds] : peerIds;

    return compact(ribbonPeerIds.map((id) => usersById[id] || chatsById[id]));
  }, [currentUserId, peerIds, canPostOwnStories, usersById, chatsById]);
  const fullClassName = buildClassName(
    styles.root,
    !peerIds.length && styles.hidden,
    isClosing && styles.closing,
    className,
    'no-scrollbar',
  );

  const ref = useRef<HTMLDivElement>();

  useHorizontalScroll(ref, getIsMobile());

  return (
    <div
      ref={ref}
      id="StoryRibbon"
      className={fullClassName}
      dir={lang.isRtl ? 'rtl' : undefined}
      teactFastList
    >
      {peers.map((peer) => (
        <StoryRibbonButton
          key={peer.id}
          peer={peer}
          isArchived={isArchived}
          stealthModeActiveUntil={stealthModeActiveUntil}
          upload={uploadByPeerId[peer.id]}
        />
      ))}
    </div>
  );
}

export default memo(withGlobal<OwnProps>(
  (global, { isArchived }): Complete<StateProps> => {
    const { orderedPeerIds: { active, archived } } = global.stories;
    const usersById = global.users.byId;
    const chatsById = global.chats.byId;

    const stealthMode = global.stories.stealthMode;

    return {
      currentUserId: global.currentUserId!,
      orderedPeerIds: isArchived ? archived : active,
      canPostOwnStories: !isArchived && selectCanPostOwnStories(global),
      stealthModeActiveUntil: stealthMode.activeUntil,
      usersById,
      chatsById,
      storyUploads: isArchived ? undefined : selectTabState(global).storyUploads,
    };
  },
)(StoryRibbon));
