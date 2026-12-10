import type { FC } from '../../lib/teact/teact';
import { memo, useMemo } from '../../lib/teact/teact';
import { getActions, withGlobal } from '../../global';

import type { RetroIconName } from './retroIcons';
import { LeftColumnContent, SettingsScreens } from '../../types';

import { selectCurrentMessageList, selectTabState } from '../../global/selectors';
import { getIsRetroSidebarCollapsed, toggleRetroSidebar } from './retroSidebar';

import useAppLayout from '../../hooks/useAppLayout';
import useDerivedState from '../../hooks/useDerivedState';

import DropdownMenu from '../ui/DropdownMenu';
import MenuItem from '../ui/MenuItem';
import MenuSeparator from '../ui/MenuSeparator';
import RetroButton from './RetroButton';
import RetroIcon from './RetroIcon';

import styles from './RetroWindow.module.scss';

type OwnProps = {
  isAuth?: boolean;
};

type StateProps = {
  currentUserId?: string;
  chatId?: string;
  isSearchOpen?: boolean;
};

type Item = {
  label: string;
  icon?: RetroIconName;
  shortcut?: string;
  isDestructive?: boolean;
  isDisabled?: boolean;
  onClick?: NoneToVoidFunction;
} | 'separator';

const HELP_URL = 'https://telegram.org/faq';

const RetroMenuBar = ({
  isAuth, currentUserId, chatId, isSearchOpen,
}: OwnProps & StateProps) => {
  const {
    openLeftColumnContent, openSettingsScreen, openChat, toggleChatInfo, openMiddleSearch, openUrl,
    openSettingsConfirmation, toggleLeftColumn, setGlobalSearchQuery,
  } = getActions();

  const { isDesktop } = useAppLayout();
  const isSidebarCollapsed = useDerivedState(getIsRetroSidebarCollapsed);

  // Opens the sidebar search, whose header holds the input; a second click closes it
  const handleSearchClick = () => {
    if (isSearchOpen) {
      setGlobalSearchQuery({ query: '' });
      openLeftColumnContent({ contentKey: LeftColumnContent.ChatList });
    } else {
      openLeftColumnContent({ contentKey: LeftColumnContent.GlobalSearch });
    }
  };

  const menus = useMemo((): [string, Item[]][] => {
    const hasChat = Boolean(chatId);

    return [
      ['File', isAuth ? [
        { label: 'Reload', icon: 'refresh-cw', shortcut: 'F5', onClick: () => window.location.reload() },
      ] : [
        {
          label: 'New chat', icon: 'square-pen',
          onClick: () => openLeftColumnContent({ contentKey: LeftColumnContent.Contacts }),
        },
        {
          label: 'New group', icon: 'users',
          onClick: () => openLeftColumnContent({ contentKey: LeftColumnContent.NewGroupStep1 }),
        },
        {
          label: 'New channel', icon: 'megaphone',
          onClick: () => openLeftColumnContent({ contentKey: LeftColumnContent.NewChannelStep1 }),
        },
        'separator',
        {
          label: 'Log out…',
          icon: 'log-out',
          isDestructive: true,
          onClick: () => openSettingsConfirmation({ confirmation: 'logOut' }),
        },
      ]],
      ['Edit', [
        { label: 'Copy', shortcut: 'Ctrl C', onClick: () => document.execCommand('copy') },
        { label: 'Select all', shortcut: 'Ctrl A', onClick: () => document.execCommand('selectAll') },
        ...(isAuth ? [] : [
          'separator' as const,
          {
            label: 'Search chats…', icon: 'search' as const, shortcut: 'Ctrl Shift F',
            onClick: () => openLeftColumnContent({ contentKey: LeftColumnContent.GlobalSearch }),
          },
          {
            label: 'Find in chat…', icon: 'search' as const, isDisabled: !hasChat,
            onClick: () => openMiddleSearch(),
          },
        ]),
      ]],
      ['View', isAuth ? [
        { label: 'Full screen', icon: 'square', shortcut: 'F11', onClick: toggleFullscreen },
      ] : [
        // Desktop windows collapse the sidebar to its avatar rail, narrower ones show and hide it
        isDesktop ? {
          label: isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar',
          icon: isSidebarCollapsed ? 'panel-left-open' : 'panel-left-close',
          onClick: toggleRetroSidebar,
        } : { label: 'Toggle sidebar', icon: 'panel-right', onClick: () => toggleLeftColumn() },
        { label: 'Chat info', icon: 'info', isDisabled: !hasChat, onClick: () => toggleChatInfo() },
        'separator',
        { label: 'Full screen', icon: 'square', shortcut: 'F11', onClick: toggleFullscreen },
      ]],
      ['Chats', isAuth ? [] : [
        {
          label: 'Saved Messages', icon: 'bookmark', isDisabled: !currentUserId,
          onClick: () => openChat({ id: currentUserId }),
        },
        {
          label: 'Archive', icon: 'archive',
          onClick: () => openLeftColumnContent({ contentKey: LeftColumnContent.Archived }),
        },
        {
          label: 'Contacts', icon: 'user-round',
          onClick: () => openLeftColumnContent({ contentKey: LeftColumnContent.Contacts }),
        },
      ]],
      ['Tools', isAuth ? [] : [
        { label: 'Settings…', icon: 'settings', onClick: () => openSettingsScreen({ screen: SettingsScreens.Main }) },
        {
          label: 'Privacy and security', icon: 'lock',
          onClick: () => openSettingsScreen({ screen: SettingsScreens.Privacy }),
        },
        { label: 'Folders', icon: 'folder', onClick: () => openSettingsScreen({ screen: SettingsScreens.Folders }) },
      ]],
      ['Help', [
        { label: 'Telegram FAQ', icon: 'info', onClick: () => openUrl({ url: HELP_URL }) },
        { label: `About Telegram Retro (${APP_VERSION})`, icon: 'send', isDisabled: true },
      ]],
    ];
  }, [isAuth, chatId, currentUserId, isDesktop, isSidebarCollapsed]);

  return (
    <nav className={styles.menuBar}>
      {menus.map(([title, items]) => (
        <RetroMenu key={title} title={title} items={items} />
      ))}
      {!isAuth && (
        <RetroButton
          variant="ghost"
          size="iconSmall"
          icon="search"
          title="Search chats and messages"
          isActive={isSearchOpen}
          className={styles.menuSearch}
          onClick={handleSearchClick}
        />
      )}
    </nav>
  );
};

const RetroMenu = ({ title, items }: { title: string; items: Item[] }) => {
  const trigger: FC<{ onTrigger: () => void; isOpen?: boolean }> = useMemo(() => {
    return ({ onTrigger, isOpen }) => (
      <button
        type="button"
        className={isOpen ? `${styles.menuTrigger} ${styles.menuTriggerOpen}` : styles.menuTrigger}
        disabled={!items.length}
        onClick={onTrigger}
      >
        {title}
      </button>
    );
  }, [title, items.length]);

  return (
    <DropdownMenu trigger={trigger} className="retro-menu" withPortal>
      {items.map((item, i) => {
        if (item === 'separator') {
          return <MenuSeparator key={`separator-${i}`} />;
        }

        return (
          <MenuItem
            key={item.label}
            customIcon={item.icon ? <RetroIcon name={item.icon} size={14} className="icon" /> : undefined}
            destructive={item.isDestructive}
            disabled={item.isDisabled}
            onClick={item.onClick}
          >
            <span className="retro-menu-label">{item.label}</span>
            {item.shortcut && <span className="retro-menu-shortcut">{item.shortcut}</span>}
          </MenuItem>
        );
      })}
    </DropdownMenu>
  );
};

function toggleFullscreen() {
  if (document.fullscreenElement) {
    void document.exitFullscreen();
  } else {
    void document.documentElement.requestFullscreen();
  }
}

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    return {
      currentUserId: global.currentUserId,
      chatId: selectCurrentMessageList(global)?.chatId,
      isSearchOpen: selectTabState(global).leftColumn.contentKey === LeftColumnContent.GlobalSearch,
    };
  },
)(RetroMenuBar));
