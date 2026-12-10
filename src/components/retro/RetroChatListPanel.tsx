import type { FC, TeactNode } from '../../lib/teact/teact';
import { memo } from '../../lib/teact/teact';
import { getActions, withGlobal } from '../../global';

import type { ApiCountryCode, ApiUser } from '../../api/types';
import type { RetroIconName } from './retroIcons';
import { LeftColumnContent } from '../../types';

import { ALL_FOLDER_ID, ARCHIVED_FOLDER_ID } from '../../config';
import { getUserFullName } from '../../global/helpers';
import { selectUser, selectUserStatus } from '../../global/selectors';
import buildClassName from '../../util/buildClassName';
import { formatPhoneNumberWithCode } from '../../util/phoneNumber';

import { useFolderManagerForUnreadCounters } from '../../hooks/useFolderManager';
import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';

import Avatar from '../common/Avatar';
import MainMenuDropdown from '../common/MainMenuDropdown';
import RetroButton from './RetroButton';
import RetroIcon from './RetroIcon';

import styles from './RetroChatListPanel.module.scss';

type OwnProps = {
  isUnreadOnly?: boolean;
  children: TeactNode;
};

type StateProps = {
  currentUser?: ApiUser;
  isOnline?: boolean;
  phoneCodeList: ApiCountryCode[];
};

// `.pen` › Telegram Retro — Desktop › Sidebar, showing every chat in one flat list instead of the folder tree
const RetroChatListPanel = ({
  isUnreadOnly,
  children,
  currentUser,
  isOnline,
  phoneCodeList,
}: OwnProps & StateProps) => {
  const { openLeftColumnContent, toggleChatFolderUnreadOnly } = getActions();

  const lang = useLang();
  const unreadCounters = useFolderManagerForUnreadCounters();

  const totalUnread = unreadCounters[ALL_FOLDER_ID]?.notificationsCount || 0;
  const archiveUnread = unreadCounters[ARCHIVED_FOLDER_ID]?.notificationsCount || 0;

  const handleNewChat = useLastCallback(() => {
    openLeftColumnContent({ contentKey: LeftColumnContent.Contacts });
  });

  const handleToggleUnreadOnly = useLastCallback(() => {
    toggleChatFolderUnreadOnly({ folderId: ALL_FOLDER_ID });
  });

  const handleArchive = useLastCallback(() => {
    openLeftColumnContent({ contentKey: LeftColumnContent.Archived });
  });

  const phone = currentUser?.phoneNumber ? formatPhoneNumberWithCode(phoneCodeList, currentUser.phoneNumber) : '';

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <div className={styles.heading}>
          <span className={styles.headingTitle}>{lang('FilterAllChats')}</span>
          <span className={styles.headingMeta}>
            {totalUnread}
            {' '}
            unread
          </span>
        </div>
        <div className={styles.headerActions}>
          <RetroButton variant="ghost" size="iconSmall" icon="square-pen" title="New chat" onClick={handleNewChat} />
          <RetroButton
            variant="ghost"
            size="iconSmall"
            icon="list-filter"
            title="Show unread chats only"
            isActive={isUnreadOnly}
            onClick={handleToggleUnreadOnly}
          />
        </div>
      </div>
      <div className={styles.list}>{children}</div>
      <PanelRow icon="archive" badgeCount={archiveUnread || undefined} onClick={handleArchive}>
        {lang('Archive')}
      </PanelRow>
      {currentUser && (
        <div className={styles.account}>
          <Avatar peer={currentUser} size={32} className={styles.accountAvatar} />
          <div className={styles.accountText}>
            <span className={styles.accountName}>{getUserFullName(lang, currentUser)}</span>
            <span className={styles.accountPresence}>
              <span className={buildClassName(styles.presenceDot, !isOnline && styles.presenceDotOffline)} />
              {isOnline ? 'online' : 'offline'}
              {phone ? ` · ${phone}` : ''}
            </span>
          </div>
          <MainMenuDropdown trigger={AccountMenuTrigger} className={styles.accountMenu} />
        </div>
      )}
    </div>
  );
};

const AccountMenuTrigger: FC<{ onTrigger: () => void; isOpen?: boolean }> = ({ onTrigger, isOpen }) => (
  <RetroButton size="iconSmall" icon="repeat" title="Accounts and menu" isActive={isOpen} onClick={onTrigger} />
);

function PanelRow({
  icon, badgeCount, children, onClick,
}: {
  icon: RetroIconName;
  badgeCount?: number;
  children: TeactNode;
  onClick: NoneToVoidFunction;
}) {
  return (
    <button type="button" className={styles.row} onClick={onClick}>
      <RetroIcon name={icon} size={16} className={styles.rowIcon} />
      <span className={styles.rowTitle}>{children}</span>
      {Boolean(badgeCount) && <span className={styles.badge}>{badgeCount}</span>}
    </button>
  );
}

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const { currentUserId } = global;
    const currentUser = currentUserId ? selectUser(global, currentUserId) : undefined;
    const status = currentUserId ? selectUserStatus(global, currentUserId) : undefined;

    return {
      currentUser,
      isOnline: status?.type === 'userStatusOnline',
      phoneCodeList: global.countryList.phoneCodes,
    };
  },
)(RetroChatListPanel));
