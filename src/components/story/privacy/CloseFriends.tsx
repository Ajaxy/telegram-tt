import { memo, useMemo, useState } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type { ApiUser } from '../../../api/types';

import { filterPeersByQuery } from '../../../global/helpers/peers';
import { buildPrivacyListIds } from '../helpers/privacyListIds';

import useEffectWithPrevDeps from '../../../hooks/useEffectWithPrevDeps';
import useFlag from '../../../hooks/useFlag';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import PeerPicker from '../../common/pickers/PeerPicker';
import Button from '../../ui/Button';

import settingsStyles from '../StorySettings.module.scss';

export type OwnProps = {
  isActive?: boolean;
  usersById: Record<string, ApiUser>;
  contactListIds?: string[];
  onClose: NoneToVoidFunction;
};

function CloseFriends({
  isActive, contactListIds, usersById, onClose,
}: OwnProps) {
  const { saveCloseFriends } = getActions();

  const lang = useLang();
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [hasChanges, setHasChanges] = useState(false);
  const [newSelectedContactIds, setNewSelectedContactIds] = useState<string[]>([]);
  const [isSaving, markSaving, unmarkSaving] = useFlag();

  const closeFriendIds = useMemo(() => {
    return (contactListIds || []).filter((userId) => usersById[userId]?.isCloseFriend);
  }, [contactListIds, usersById]);

  const [initialCloseFriendIds, setInitialCloseFriendIds] = useState(closeFriendIds);
  const displayedIds = useMemo(() => {
    const ids = buildPrivacyListIds(lang, usersById, contactListIds, initialCloseFriendIds);
    return filterPeersByQuery({ ids, query: searchQuery, type: 'user' });
  }, [lang, usersById, contactListIds, initialCloseFriendIds, searchQuery]);

  useEffectWithPrevDeps(([prevIsActive]) => {
    if (!prevIsActive && isActive) {
      setHasChanges(false);
      setNewSelectedContactIds(closeFriendIds);
      setInitialCloseFriendIds(closeFriendIds);
    }
  }, [isActive, closeFriendIds]);

  const handleSelectedContactIdsChange = useLastCallback((value: string[]) => {
    if (isSaving) return;

    setNewSelectedContactIds(value);
    setHasChanges(true);
  });

  const handleSaved = useLastCallback(() => {
    unmarkSaving();
    if (isActive) onClose();
  });

  const handleSubmit = useLastCallback(() => {
    if (isSaving) return;

    if (!hasChanges) {
      onClose();
      return;
    }

    markSaving();
    saveCloseFriends({ userIds: newSelectedContactIds, onSuccess: handleSaved, onError: unmarkSaving });
  });

  return (
    <>
      <div className={settingsStyles.listScreenList}>
        <PeerPicker
          itemIds={displayedIds}
          selectedIds={newSelectedContactIds}
          filterValue={searchQuery}
          filterPlaceholder={lang('Search')}
          searchInputId="close-friends-picker-search"
          isSearchable
          withIslands
          withDefaultPadding
          onSelectedIdsChange={handleSelectedContactIdsChange}
          onFilterChange={setSearchQuery}
          allowMultiple
          withStatus
          itemInputType="checkbox"
        />
      </div>
      <div className={settingsStyles.submit}>
        <Button className={settingsStyles.submitButton} isLoading={isSaving} onClick={handleSubmit}>
          {lang('Save')}
        </Button>
      </div>
    </>
  );
}

export default memo(CloseFriends);
