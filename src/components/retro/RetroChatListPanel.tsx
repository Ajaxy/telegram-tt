import type { TeactNode } from '../../lib/teact/teact';
import { memo, useRef } from '../../lib/teact/teact';
import { getActions, withGlobal } from '../../global';

import type { ApiCountryCode, ApiUser } from '../../api/types';
import type { GlobalState } from '../../global/types';
import type { RetroIconName } from './retroIcons';
import { LeftColumnContent } from '../../types';

import { ALL_FOLDER_ID, ARCHIVED_FOLDER_ID } from '../../config';
import { getUserFullName } from '../../global/helpers';
import { selectUser, selectUserStatus } from '../../global/selectors';
import buildClassName from '../../util/buildClassName';
import { formatPhoneNumberWithCode } from '../../util/phoneNumber';
import { getIsRetroSidebarCollapsed, toggleRetroSidebar } from './retroSidebar';

import useAppLayout from '../../hooks/useAppLayout';
import useDerivedState from '../../hooks/useDerivedState';
import { useFolderManagerForUnreadCounters } from '../../hooks/useFolderManager';
import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';

import Avatar from '../common/Avatar';
import MainMenuDropdown from '../common/MainMenuDropdown';
import RetroButton from './RetroButton';
import RetroIcon from './RetroIcon';
import RetroRailTooltip from './RetroRailTooltip';

import styles from './RetroChatListPanel.module.scss';

type OwnProps = {
  isUnreadOnly?: boolean;
  children: TeactNode;
};

type AccountStateProps = {
  currentUser?: ApiUser;
  isOnline?: boolean;
};

type StateProps = AccountStateProps & {
  phoneCodeList: ApiCountryCode[];
};

type MenuTriggerProps = {
  onTrigger: () => void;
  isOpen?: boolean;
};

// `.pen` › Telegram Retro — Desktop › Sidebar, showing every chat in one flat list instead of the folder tree.
// Collapsed, it is the avatar rail of `.pen` › Telegram Retro — Desktop · Collapsed Sidebar.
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
  const { isDesktop } = useAppLayout();
  const isCollapsed = useDerivedState(getIsRetroSidebarCollapsed) && isDesktop;
  const ref = useRef<HTMLDivElement>();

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
    <div
      ref={ref}
      className={buildClassName(styles.root, isCollapsed && styles.collapsed, isCollapsed && 'retro-rail')}
    >
      <div className={styles.header}>
        {isCollapsed ? (
          <RetroButton
            variant="ghost"
            size="icon"
            icon="panel-left-open"
            title="Expand sidebar"
            onClick={toggleRetroSidebar}
          />
        ) : (
          <>
            <div className={styles.heading}>
              <span className={styles.headingTitle}>{lang('FilterAllChats')}</span>
              <span className={styles.headingMeta}>
                {totalUnread}
                {' '}
                unread
              </span>
            </div>
            <div className={styles.headerActions}>
              <RetroButton
                variant="ghost"
                size="iconSmall"
                icon="square-pen"
                title="New chat"
                onClick={handleNewChat}
              />
              <RetroButton
                variant="ghost"
                size="iconSmall"
                icon="list-filter"
                title="Show unread chats only"
                isActive={isUnreadOnly}
                onClick={handleToggleUnreadOnly}
              />
              <RetroButton
                variant="ghost"
                size="iconSmall"
                icon="panel-left-close"
                title="Collapse sidebar"
                onClick={toggleRetroSidebar}
              />
            </div>
          </>
        )}
      </div>
      <div className={styles.list}>{children}</div>
      <PanelRow
        icon="archive"
        title={lang('Archive')}
        badgeCount={archiveUnread || undefined}
        onClick={handleArchive}
      />
      {currentUser && (
        <div className={styles.account}>
          {isCollapsed ? (
            <MainMenuDropdown trigger={AccountAvatarTrigger} className={styles.accountAvatarMenu} />
          ) : (
            <>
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
            </>
          )}
        </div>
      )}
      {isCollapsed && <RetroRailTooltip containerRef={ref} />}
    </div>
  );
};

const AccountMenuTrigger = ({ onTrigger, isOpen }: MenuTriggerProps) => (
  <RetroButton size="iconSmall" icon="repeat" title="Accounts and menu" isActive={isOpen} onClick={onTrigger} />
);

// On the rail the account avatar opens the menu, with the presence dot on its corner
const AccountAvatarTrigger = memo(withGlobal<MenuTriggerProps>(
  (global): Complete<AccountStateProps> => selectAccount(global),
)(({
  onTrigger, isOpen, currentUser, isOnline,
}: MenuTriggerProps & AccountStateProps) => (
  <button
    type="button"
    className={buildClassName(styles.accountAvatarTrigger, isOpen && styles.accountAvatarTriggerActive)}
    title="Accounts and menu"
    onClick={onTrigger}
  >
    <Avatar peer={currentUser} size={32} />
    <span
      className={buildClassName(styles.presenceDot, styles.presenceDotOnAvatar, !isOnline && styles.presenceDotOffline)}
    />
  </button>
)));

function PanelRow({
  icon, title, badgeCount, onClick,
}: {
  icon: RetroIconName;
  title: string;
  badgeCount?: number;
  onClick: NoneToVoidFunction;
}) {
  return (
    <button type="button" className={styles.row} data-rail-tooltip={title} onClick={onClick}>
      <RetroIcon name={icon} size={16} className={styles.rowIcon} />
      <span className={styles.rowTitle}>{title}</span>
      {Boolean(badgeCount) && <span className={styles.badge}>{badgeCount}</span>}
    </button>
  );
}

function selectAccount(global: GlobalState): Complete<AccountStateProps> {
  const { currentUserId } = global;
  const currentUser = currentUserId ? selectUser(global, currentUserId) : undefined;
  const status = currentUserId ? selectUserStatus(global, currentUserId) : undefined;

  return {
    currentUser,
    isOnline: status?.type === 'userStatusOnline',
  };
}

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => ({
    ...selectAccount(global),
    phoneCodeList: global.countryList.phoneCodes,
  }),
)(RetroChatListPanel));
