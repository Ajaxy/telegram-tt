import type { ApiUser } from '../../../api/types';
import type { LangFn } from '../../../util/localization';

import { SERVICE_NOTIFICATIONS_USER_ID } from '../../../config';
import { getUserFullName, isDeletedUser, isUserBot } from '../../../global/helpers';
import { unique } from '../../../util/iteratees';

const LETTER_START_REGEX = /^\p{L}/u;

// As in the native apps, users selected when the list opens go first and both parts are alphabetical
export function buildPrivacyListIds(
  lang: LangFn,
  usersById: Record<string, ApiUser>,
  contactListIds: string[] = [],
  initialSelectedIds: string[] = [],
) {
  const initialSelectedIdSet = new Set(initialSelectedIds);
  const ids = unique([...initialSelectedIds, ...contactListIds]).filter((id) => {
    const user = usersById[id];
    if (!user) return false;

    return initialSelectedIdSet.has(id) || (
      !user.isSelf && !isUserBot(user) && !isDeletedUser(user) && id !== SERVICE_NOTIFICATIONS_USER_ID
    );
  });

  const names = new Map(ids.map((id) => [id, getUserFullName(lang, usersById[id]) || '']));
  const sortedIds = ids.sort((a, b) => compareNames(names.get(a)!, names.get(b)!));

  return [
    ...sortedIds.filter((id) => initialSelectedIdSet.has(id)),
    ...sortedIds.filter((id) => !initialSelectedIdSet.has(id)),
  ];
}

// Like the "#" section in Telegram for iOS, names that don't start with a letter, such as phone numbers, go last
function compareNames(a: string, b: string) {
  const isLetterA = LETTER_START_REGEX.test(a);
  const isLetterB = LETTER_START_REGEX.test(b);
  if (isLetterA !== isLetterB) return isLetterA ? -1 : 1;

  return a.localeCompare(b);
}
