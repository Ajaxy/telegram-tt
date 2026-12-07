import { useMemo } from '../lib/teact/teact';
import { getActions } from '../global';

import type { ApiChat, ApiUser } from '../api/types';
import type { MenuItemContextAction } from '../components/ui/ListItem';
import type { GlobalState } from '../global/types';
import type { ThreadReadState } from '../types';

import { ARCHIVED_FOLDER_ID, SERVICE_NOTIFICATIONS_USER_ID } from '../config';
import {
  getCanDeleteChat, isChatArchived, isChatChannel, isChatCommunity, isChatGroup,
} from '../global/helpers';
import { selectChat, selectIsChatPinned } from '../global/selectors';
import { IS_TAURI } from '../util/browser/globalEnvironment';
import { IS_OPEN_IN_NEW_TAB_SUPPORTED } from '../util/browser/windowEnvironment';
import { isUserId } from '../util/entities/ids';
import { compact } from '../util/iteratees';
import useSelector from './data/useSelector';
import useLang from './useLang';

// Rows without a value to select share one selector instead of each running its own on every global update
const selectNothing = () => undefined;

const useChatContextActions = ({
  chat,
  user,
  folderId,
  isPinned,
  isMuted,
  canChangeFolder,
  isSavedDialog,
  currentUserId,
  isPreview,
  isInCommunityPanel,
  chatReadState,
  topicsReadStates,
  handleDelete,
  handleMute,
  handleUnmute,
  handleChatFolderChange,
  handleReport,
}: {
  chat: ApiChat | undefined;
  user: ApiUser | undefined;
  folderId?: number;
  isPinned?: boolean;
  isMuted?: boolean;
  canChangeFolder?: boolean;
  isSavedDialog?: boolean;
  currentUserId?: string;
  isPreview?: boolean;
  isInCommunityPanel?: boolean;
  chatReadState?: ThreadReadState;
  topicsReadStates?: Record<number, ThreadReadState | undefined>;
  handleDelete?: NoneToVoidFunction;
  handleMute?: NoneToVoidFunction;
  handleUnmute?: NoneToVoidFunction;
  handleChatFolderChange: NoneToVoidFunction;
  handleReport?: NoneToVoidFunction;
}, isInSearch = false) => {
  const {
    toggleChatPinned,
    toggleSavedDialogPinned,
    toggleChatArchived,
    markChatMessagesRead,
    markChatUnread,
    openChatInNewTab,
    openQuickPreview,
  } = getActions();

  const lang = useLang();

  const { isSelf } = user || {};
  const isServiceNotifications = user?.id === SERVICE_NOTIFICATIONS_USER_ID;

  const linkedCommunityId = chat?.linkedCommunityId;
  const isLinkedCommunityCollapsedSelector = useMemo(() => {
    if (!linkedCommunityId) return selectNothing;
    return (global: GlobalState) => Boolean(selectChat(global, linkedCommunityId)?.isCollapsedInDialogs);
  }, [linkedCommunityId]);
  const isLinkedCommunityCollapsed = useSelector(isLinkedCommunityCollapsedSelector);

  const pinnedChatId = isPinned === undefined && isInCommunityPanel ? chat?.id : undefined;
  const pinnedFolderId = chat && isChatArchived(chat) ? ARCHIVED_FOLDER_ID : undefined;
  const isPinnedInFolderSelector = useMemo(() => {
    if (!pinnedChatId) return selectNothing;
    return (global: GlobalState) => selectIsChatPinned(global, pinnedChatId, pinnedFolderId);
  }, [pinnedChatId, pinnedFolderId]);
  const isPinnedInFolder = useSelector(isPinnedInFolderSelector);
  const isResolvedPinned = isPinned ?? isPinnedInFolder;

  const deleteTitle = useMemo(() => {
    if (!chat) return undefined;

    if (isSavedDialog) {
      return lang('Delete');
    }

    if (isUserId(chat.id)) {
      return lang('DeleteChat');
    }

    if (getCanDeleteChat(chat)) {
      return lang('DeleteChat');
    }

    if (isChatChannel(chat)) {
      return lang('ChannelLeave');
    }

    return lang('GroupLeaveGroup');
  }, [chat, isSavedDialog, lang]);

  const preparedActions = useMemo(() => {
    if (!chat || isPreview) {
      return undefined;
    }

    const actionOpenInNewTab = IS_OPEN_IN_NEW_TAB_SUPPORTED && {
      title: IS_TAURI ? lang('ChatListOpenInNewWindow') : lang('ChatListOpenInNewTab'),
      icon: 'open-in-new-tab',
      handler: () => {
        if (isSavedDialog) {
          openChatInNewTab({ chatId: currentUserId!, threadId: chat.id });
        } else {
          openChatInNewTab({ chatId: chat.id });
        }
      },
    } satisfies MenuItemContextAction;

    const actionQuickPreview = !isSavedDialog && !chat.isForum && {
      title: lang('QuickPreview'),
      icon: 'eye-outline',
      handler: () => {
        openQuickPreview({
          id: chat.id,
        });
      },
    } satisfies MenuItemContextAction;

    const togglePinned = () => {
      if (isSavedDialog) {
        toggleSavedDialogPinned({ id: chat.id });
      } else {
        toggleChatPinned({ id: chat.id, folderId: folderId! });
      }
    };

    const actionPin: MenuItemContextAction = isResolvedPinned
      ? {
        title: lang('ChatListUnpinFromTop'),
        icon: 'unpin',
        handler: togglePinned,
      }
      : {
        title: lang('ChatListPinToTop'),
        icon: 'pin',
        handler: togglePinned,
      };

    const actionDelete = deleteTitle ? {
      title: deleteTitle,
      icon: 'delete',
      destructive: true,
      handler: handleDelete,
    } satisfies MenuItemContextAction : undefined;

    if (isSavedDialog) {
      return compact([actionOpenInNewTab, actionQuickPreview, actionPin, actionDelete]);
    }

    const actionAddToFolder = canChangeFolder ? {
      title: lang('ChatListContextAddToFolder'),
      icon: 'folder',
      handler: handleChatFolderChange,
    } satisfies MenuItemContextAction : undefined;

    const actionMute: MenuItemContextAction = isMuted
      ? {
        title: lang('ChatsUnmute'),
        icon: 'unmute',
        handler: handleUnmute,
      }
      : {
        title: `${lang('ChatsMute')}...`,
        icon: 'mute',
        handler: handleMute,
      };

    // A community has no message history, so most chat actions do not apply
    if (isChatCommunity(chat)) {
      return compact([actionPin, actionMute]);
    }

    if (isInSearch) {
      return compact([
        actionOpenInNewTab, actionQuickPreview, actionPin, actionAddToFolder, actionMute,
      ]);
    }

    const actionMarkAsRead = (
      chatReadState?.unreadCount || chatReadState?.hasUnreadMark
      || Object.values(topicsReadStates || {}).some((readState) => readState?.unreadCount)
    ) ? {
        title: lang('ChatListContextMarkAsRead'),
        icon: 'readchats',
        handler: () => markChatMessagesRead({ id: chat.id }),
      } satisfies MenuItemContextAction
      : undefined;
    const actionMarkAsUnread = !(chatReadState?.unreadCount || chatReadState?.hasUnreadMark) && !chat.isForum
      ? {
        title: lang('ChatListContextMarkAsUnread'), icon: 'unread', handler: () => markChatUnread({ id: chat.id }),
      } satisfies MenuItemContextAction
      : undefined;

    // A view-only community chat has history but no dialog-list placement to manage
    if (isInCommunityPanel && chat.isNotJoined) {
      return compact([actionOpenInNewTab, actionQuickPreview]);
    }

    const actionArchive: MenuItemContextAction = isChatArchived(chat)
      ? { title: lang('Unarchive'), icon: 'unarchive', handler: () => toggleChatArchived({ id: chat.id }) }
      : { title: lang('Archive'), icon: 'archive', handler: () => toggleChatArchived({ id: chat.id }) };

    const canReport = handleReport && !user && (isChatChannel(chat) || isChatGroup(chat));
    const actionReport = canReport
      ? { title: lang('ReportPeerReport'), icon: 'flag', handler: handleReport } satisfies MenuItemContextAction
      : undefined;

    const isInFolder = folderId !== undefined;
    const canManageListPlacement = !(isInCommunityPanel && isLinkedCommunityCollapsed);

    return compact<MenuItemContextAction>([
      actionOpenInNewTab,
      actionQuickPreview,
      canManageListPlacement && actionAddToFolder,
      actionMarkAsRead,
      actionMarkAsUnread,
      canManageListPlacement && actionPin,
      !isSelf && actionMute,
      !isSelf && !isServiceNotifications && !isInFolder && canManageListPlacement && actionArchive,
      actionReport,
      actionDelete,
    ]);
  }, [
    chat, isPreview, lang, isSavedDialog, isResolvedPinned, deleteTitle, handleDelete, canChangeFolder,
    handleChatFolderChange, isMuted, handleUnmute, handleMute, isInSearch, chatReadState, topicsReadStates,
    handleReport, user, folderId, isSelf, isServiceNotifications, currentUserId, isInCommunityPanel,
    isLinkedCommunityCollapsed,
  ]);

  return preparedActions;
};

export default useChatContextActions;
