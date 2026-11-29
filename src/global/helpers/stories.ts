import type { ApiStoryPostingRefusal } from '../../api/types';
import type { GlobalState } from '../types';

import { STORY_POSTING_CHECK_TTL } from '../../config';
import { getServerTime } from '../../util/serverTime';
import { selectCurrentLimit } from '../selectors/limits';
import { selectPeerStories } from '../selectors/stories';
import { selectIsCurrentUserFrozen, selectIsCurrentUserPremium } from '../selectors/users';

export type StoryPostingRefusal = ApiStoryPostingRefusal | { type: 'frozen' };

export function getStoryPostingCheck<T extends GlobalState>(global: T, peerId: string) {
  const entry = global.stories.postingCheckByPeerId?.[peerId];
  // Tabs merge each other's state diffs, so an entry one tab removed while another updated it comes without its check
  if (!entry?.check) return undefined;

  const { check, date } = entry;
  const now = getServerTime();
  if ((check.type === 'weeklyLimit' || check.type === 'monthlyLimit') && check.until) {
    return check.until > now ? check : undefined;
  }

  return date + STORY_POSTING_CHECK_TTL > now ? check : undefined;
}

// Expired stories stay in the list until the next reload, so only live ones count
function countActiveStories<T extends GlobalState>(global: T, peerId: string) {
  const peerStories = selectPeerStories(global, peerId);
  if (!peerStories) return 0;

  const now = getServerTime();
  return peerStories.orderedIds.filter((id) => {
    const story = peerStories.byId[id];
    return story && 'expireDate' in story && story.expireDate > now;
  }).length;
}

export function getStoryPostingBlocker<T extends GlobalState>(
  global: T, peerId: string,
): StoryPostingRefusal | undefined {
  if (selectIsCurrentUserFrozen(global)) return { type: 'frozen' };
  if (global.appConfig.storiesPosting === 'disabled') return { type: 'error' };

  const isSelf = peerId === global.currentUserId;
  // As in Telegram for Android, a used up limit is explained before the Premium requirement
  if (isSelf && countActiveStories(global, peerId) >= selectCurrentLimit(global, 'storiesExpiring')) {
    return { type: 'countLimit' };
  }

  if (isSelf && global.appConfig.storiesPosting === 'premium' && !selectIsCurrentUserPremium(global)) {
    return { type: 'premiumRequired' };
  }

  const check = getStoryPostingCheck(global, peerId);
  // A failed check only explains itself to whoever waits for it
  return check && check.type !== 'allowed' && check.type !== 'error' ? check : undefined;
}
