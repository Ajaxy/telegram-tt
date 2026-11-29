import type { ApiUser } from '../../../api/types';
import type { StoryPrivacyVisibility } from '../../../types';
import type { LangFn } from '../../../util/localization';

import { getUserFullName } from '../../../global/helpers';
import { getPeerTitle } from '../../../global/helpers/peers';

type PrivacyLists = {
  excludedIds: string[];
  selectedIds: string[];
  closeFriendIds: string[];
  usersById: Record<string, ApiUser>;
};

export function getStoryPrivacySubtitle(
  lang: LangFn,
  option: StoryPrivacyVisibility,
  { excludedIds, selectedIds, closeFriendIds, usersById }: PrivacyLists,
) {
  switch (option) {
    case 'closeFriends':
      if (!closeFriendIds.length) return lang('StoryPrivacyOptionCloseFriendsDetail');
      if (closeFriendIds.length === 1) return getPeerTitle(lang, usersById[closeFriendIds[0]]);

      return lang('StoryPrivacyOptionPeople', {
        count: lang.number(closeFriendIds.length),
      }, { pluralValue: closeFriendIds.length });
    case 'everybody':
    case 'contacts':
      if (!excludedIds.length) return lang('StoryPrivacyOptionContactsDetail');
      if (excludedIds.length === 1) {
        return lang('StoryPrivacyOptionExcludePerson', {
          user: getUserFullName(lang, usersById[excludedIds[0]]),
        });
      }

      return lang('StoryPrivacyOptionExcludePeople', {
        count: lang.number(excludedIds.length),
      }, { pluralValue: excludedIds.length });
    case 'nobody':
      if (!selectedIds.length) return lang('StoryPrivacyOptionSelectedContactsDetail');
      if (selectedIds.length === 1) return getUserFullName(lang, usersById[selectedIds[0]]);

      return lang('StoryPrivacyOptionPeople', {
        count: lang.number(selectedIds.length),
      }, { pluralValue: selectedIds.length });
  }
}
