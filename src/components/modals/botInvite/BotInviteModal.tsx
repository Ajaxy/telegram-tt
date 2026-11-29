import {
  memo, useEffect, useMemo, useState,
} from '../../../lib/teact/teact';
import { getActions, getGlobal, withGlobal } from '../../../global';

import type { ApiUser } from '../../../api/types';
import type { TabState } from '../../../global/types';

import { SERVICE_NOTIFICATIONS_USER_ID } from '../../../config';
import {
  getUserFullName, isAnonymousForwardsChat, isDeletedUser, isSystemBot, isUserBot,
} from '../../../global/helpers';
import { filterPeersByQuery } from '../../../global/helpers/peers';
import { selectUser } from '../../../global/selectors';
import { unique } from '../../../util/iteratees';
import sortChatIds from '../../common/helpers/sortChatIds';

import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import usePeerSearch, { userGlobalSearch } from '../../../hooks/usePeerSearch';

import PeerPicker from '../../common/pickers/PeerPicker';
import PickerModal from '../../common/pickers/PickerModal';

import styles from './BotInviteModal.module.scss';

export type OwnProps = {
  modal: NonNullable<TabState['botInviteModal']>;
  isOpen: boolean;
};

type StateProps = {
  bot?: ApiUser;
  contactIds?: string[];
  activeListIds?: string[];
  archivedListIds?: string[];
  currentUserId?: string;
};

const MAX_INVITED_USERS = 10;

const BotInviteModal = ({
  isOpen,
  bot,
  contactIds,
  activeListIds,
  archivedListIds,
  currentUserId,
}: OwnProps & StateProps) => {
  const {
    closeBotInviteModal, inviteUsersToBot, loadContactList, showNotification,
  } = getActions();

  const lang = useLang();

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  const { result: foundIds, currentResultsQuery, isSearching } = usePeerSearch({
    query: searchQuery,
    queryFn: userGlobalSearch,
  });
  const relevantFoundIds = currentResultsQuery === searchQuery ? foundIds : undefined;

  useEffect(() => {
    if (!contactIds) loadContactList();
  }, [contactIds]);

  const displayedIds = useMemo(() => {
    const usersById = getGlobal().users.byId;
    const filteredIds = filterPeersByQuery({
      ids: unique([
        ...(contactIds || []),
        ...(activeListIds || []),
        ...(archivedListIds || []),
        ...(relevantFoundIds || []),
      ]),
      query: searchQuery,
      type: 'user',
    });

    return sortChatIds(filteredIds.filter((id) => {
      const user = usersById[id];
      if (!user) return false;

      return !user.isSupport
        && !isUserBot(user) && !isDeletedUser(user)
        && id !== currentUserId && id !== SERVICE_NOTIFICATIONS_USER_ID
        && !isSystemBot(id) && !isAnonymousForwardsChat(id);
    }));
  }, [contactIds, activeListIds, archivedListIds, relevantFoundIds, searchQuery, currentUserId]);

  const handleSelectedIdsChange = useLastCallback((newSelectedIds: string[]) => {
    if (newSelectedIds.length > MAX_INVITED_USERS) {
      showNotification({
        message: {
          key: 'BotInviteLimit',
          variables: { count: MAX_INVITED_USERS },
          options: { pluralValue: MAX_INVITED_USERS },
        },
      });
      return;
    }

    setSelectedIds(newSelectedIds);
  });

  const handleInvite = useLastCallback(() => {
    inviteUsersToBot({ userIds: selectedIds });
  });

  const botName = getUserFullName(lang, bot);

  return (
    <PickerModal
      isOpen={isOpen}
      className={styles.root}
      title={botName ? lang('BotInviteTitle', { bot: botName }) : lang('BotInviteToBot')}
      hasCloseButton
      withFixedHeight
      confirmButtonText={lang('BotInviteButton')}
      confirmButtonBadge={selectedIds.length ? lang.number(selectedIds.length) : undefined}
      isConfirmDisabled={!selectedIds.length}
      noConfirmButtonUpperCase
      onConfirm={handleInvite}
      onClose={closeBotInviteModal}
    >
      <PeerPicker
        withIslands
        itemIds={displayedIds}
        selectedIds={selectedIds}
        filterValue={searchQuery}
        filterPlaceholder={lang('Search')}
        isLoading={isSearching || !contactIds}
        onSelectedIdsChange={handleSelectedIdsChange}
        onFilterChange={setSearchQuery}
        isSearchable
        withDefaultPadding
        withStatus
        withPeerUsernames={Boolean(searchQuery)}
        allowMultiple
        itemInputType="checkbox"
      />
    </PickerModal>
  );
};

export default memo(withGlobal<OwnProps>((global, { modal }): Complete<StateProps> => {
  const {
    chats: {
      listIds,
    },
    currentUserId,
  } = global;

  return {
    bot: selectUser(global, modal.botId),
    contactIds: global.contactList?.userIds,
    activeListIds: listIds.active,
    archivedListIds: listIds.archived,
    currentUserId,
  };
})(BotInviteModal));
