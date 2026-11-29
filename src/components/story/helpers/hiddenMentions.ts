import type { ApiFormattedText, ApiUser } from '../../../api/types';
import { ApiMessageEntityTypes } from '../../../api/types';

import { unique } from '../../../util/iteratees';

const USERNAME_MENTION_REGEX = /(?:^|[^\w@])@(\w{4,32})/g;

// Mentioned people outside `userIds`, or in them for an excluded list, won't see the story; usernames are checked like on iOS
export function getHiddenStoryMentions(
  caption: ApiFormattedText | undefined,
  userIds: string[],
  usersById: Record<string, ApiUser>,
  isExcludedList?: boolean,
) {
  if (!caption?.text) return [];

  const listedUsernames = new Set(userIds.flatMap((id) => (
    usersById[id]?.usernames?.map(({ username }) => username.toLowerCase()) || []
  )));
  const getIsHidden = (isListed: boolean) => isListed === Boolean(isExcludedList);

  const hiddenNames = (caption.entities || [])
    .filter((entity) => (
      entity.type === ApiMessageEntityTypes.MentionName && getIsHidden(userIds.includes(entity.userId))
    ))
    .map(({ offset, length }) => caption.text.slice(offset, offset + length));

  Array.from(caption.text.matchAll(USERNAME_MENTION_REGEX)).forEach(([, username]) => {
    if (getIsHidden(listedUsernames.has(username.toLowerCase()))) hiddenNames.push(`@${username}`);
  });

  return unique(hiddenNames);
}
