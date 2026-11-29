import { memo, useMemo, useState } from '../../../lib/teact/teact';

import type { ApiUser } from '../../../api/types';

import { filterPeersByQuery } from '../../../global/helpers/peers';
import { MEMO_EMPTY_ARRAY } from '../../../util/memo';
import { buildPrivacyListIds } from '../helpers/privacyListIds';

import useLang from '../../../hooks/useLang';

import PeerPicker from '../../common/pickers/PeerPicker';

interface OwnProps {
  id: string;
  contactListIds?: string[];
  usersById: Record<string, ApiUser>;
  selectedIds?: string[];
  lockedIds?: string[];
  onSelect: (selectedIds: string[]) => void;
}

function AllowDenyList({
  id,
  contactListIds,
  usersById,
  selectedIds,
  lockedIds,
  onSelect,
}: OwnProps) {
  const lang = useLang();

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [initialSelectedIds] = useState(selectedIds);
  const displayedIds = useMemo(() => {
    const ids = buildPrivacyListIds(lang, usersById, contactListIds, initialSelectedIds);
    return filterPeersByQuery({ ids, query: searchQuery, type: 'user' });
  }, [lang, usersById, contactListIds, initialSelectedIds, searchQuery]);

  return (
    <PeerPicker
      key={id}
      itemIds={displayedIds}
      selectedIds={selectedIds ?? MEMO_EMPTY_ARRAY}
      lockedSelectedIds={lockedIds}
      filterValue={searchQuery}
      filterPlaceholder={lang('Search')}
      searchInputId={`${id}-picker-search`}
      isSearchable
      withIslands
      withDefaultPadding
      forceShowSelf
      onSelectedIdsChange={onSelect}
      onFilterChange={setSearchQuery}
      allowMultiple
      withStatus
      itemInputType="checkbox"
    />
  );
}

export default memo(AllowDenyList);
