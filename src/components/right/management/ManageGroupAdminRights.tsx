import {
  memo, useEffect, useMemo, useState,
} from '../../../lib/teact/teact';
import { getActions, getGlobal, withGlobal } from '../../../global';

import type {
  ApiChat, ApiChatAdminRights, ApiChatMember, ApiUser,
} from '../../../api/types';
import { ManagementScreens } from '../../../types';

import {
  getHasAdminRight, getUserFullName, isChatBasicGroup, isChatChannel, isChatPublic, isUserBot,
} from '../../../global/helpers';
import {
  selectCanEditRank, selectChat, selectChatFullInfo, selectUser,
} from '../../../global/selectors';

import useFlag from '../../../hooks/useFlag';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import PasswordConfirmModal from '../../common/PasswordConfirmModal';
import PrivateChatInfo from '../../common/PrivateChatInfo';
import CheckboxRow from '../../gili/layout/CheckboxRow';
import Island, { IslandDescription, IslandTitle } from '../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import Checkbox from '../../ui/Checkbox';
import ConfirmDialog from '../../ui/ConfirmDialog';
import FloatingActionButton from '../../ui/FloatingActionButton';
import InputText from '../../ui/InputText';
import ListItem from '../../ui/ListItem';
import GuardReplaceBotModal from './GuardReplaceBotModal';

type OwnProps = {
  chatId: string;
  selectedUserId?: string;
  isPromotedByCurrentUser?: boolean;
  isNewAdmin?: boolean;
  isActive: boolean;
  onScreenSelect: (screen: ManagementScreens) => void;
  onClose: NoneToVoidFunction;
};

type StateProps = {
  chat: ApiChat;
  usersById: Record<string, ApiUser>;
  selectedAdminMember?: ApiChatMember;
  hasFullInfo: boolean;
  currentUserId?: string;
  isFormFullyDisabled: boolean;
  defaultRights?: ApiChatAdminRights;
  canEditRank?: boolean;
  guardBotId?: string;
  guardBot?: ApiUser;
};

const CUSTOM_TITLE_MAX_LENGTH = 16;

const GUARD_BOT_DEFAULT_ADMIN_RIGHTS: ApiChatAdminRights = {
  changeInfo: true,
  deleteMessages: true,
  postStories: true,
  editStories: true,
  deleteStories: true,
  banUsers: true,
  inviteUsers: true,
  manageRanks: true,
  pinMessages: true,
  manageCall: true,
};

const GUARD_BOT_LOCKED_ADMIN_RIGHTS: (keyof ApiChatAdminRights)[] = ['changeInfo', 'pinMessages'];

const ManageGroupAdminRights = ({
  isActive,
  isNewAdmin,
  selectedUserId,
  defaultRights,
  chat,
  usersById,
  currentUserId,
  selectedAdminMember,
  hasFullInfo,
  isFormFullyDisabled,
  canEditRank,
  guardBotId,
  guardBot,
  onClose,
  onScreenSelect,
}: OwnProps & StateProps) => {
  const {
    updateChatAdmin, transferChatOwnership, showNotification,
    openTwoFaCheckModal, verifyTransferOwnership,
  } = getActions();

  const [permissions, setPermissions] = useState<ApiChatAdminRights>({});
  const [isTouched, setIsTouched] = useState(Boolean(isNewAdmin));
  const [isLoading, setIsLoading] = useState(false);
  const [isDismissConfirmationDialogOpen, openDismissConfirmationDialog, closeDismissConfirmationDialog] = useFlag();
  const [isTransferDialogOpen, openTransferDialog, closeTransferDialog] = useFlag();
  const [isPasswordModalOpen, openPasswordModal, closePasswordModal] = useFlag();
  const [rank, setRank] = useState('');
  const [isGuardBotEnabled, setIsGuardBotEnabled] = useState(!isNewAdmin && guardBotId === selectedUserId);
  const [isGuardConfirmOpen, openGuardConfirm, closeGuardConfirm] = useFlag();
  const [isReplaceBotOpen, openReplaceBot, closeReplaceBot] = useFlag();
  const [pendingGuardBotEnabled, setPendingGuardBotEnabled] = useState(false);
  const lang = useLang();

  const isChannel = isChatChannel(chat);
  const isForum = chat.isForum;
  const hasDirectMessages = Boolean(chat.linkedMonoforumId);
  const isAddingGuardBot = Boolean(isNewAdmin && selectedUserId && usersById[selectedUserId]?.isGuardBot);

  useHistoryBack({
    isActive,
    onBack: onClose,
  });

  const selectedChatMember: ApiChatMember | undefined = useMemo(() => {
    // If `selectedAdminMember` variable is filled with a value, then we have already saved the administrator,
    // so now we need to return to the list of administrators
    if (isNewAdmin && (selectedAdminMember || !selectedUserId)) {
      return undefined;
    }

    if (isNewAdmin) {
      const user = getGlobal().users.byId[selectedUserId!];

      return user ? {
        userId: user.id,
        adminRights: user.isGuardBot ? getGrantableGuardBotRights(chat) : defaultRights,
        rank: lang('ChannelAdmin'),
        isOwner: undefined,
        promotedByUserId: undefined,
      } : undefined;
    }

    return selectedAdminMember;
  }, [selectedAdminMember, defaultRights, isNewAdmin, lang, selectedUserId, chat]);

  const isOwner = Boolean(selectedChatMember?.isOwner);

  useEffect(() => {
    if (hasFullInfo && selectedUserId && !selectedChatMember) {
      onScreenSelect(ManagementScreens.ChatAdministrators);
    }
  }, [chat, hasFullInfo, onScreenSelect, selectedChatMember, selectedUserId]);

  useEffect(() => {
    setPermissions(selectedChatMember?.adminRights || {});
    setRank((selectedChatMember?.rank || '').slice(0, CUSTOM_TITLE_MAX_LENGTH));
    setIsTouched(Boolean(isNewAdmin));
    setIsLoading(false);
  }, [isNewAdmin, selectedChatMember]);

  useEffect(() => {
    setIsGuardBotEnabled(!isNewAdmin && guardBotId === selectedUserId);
  }, [guardBotId, isNewAdmin, selectedUserId]);

  const handlePermissionChange = useLastCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const { name } = e.target;

    function getUpdatedPermissionValue(value: true | undefined) {
      return value ? undefined : true;
    }

    setPermissions((p) => ({
      ...p,
      [name]: getUpdatedPermissionValue(p[name as keyof ApiChatAdminRights]),
    }));
    setIsTouched(true);
  });

  const handleSavePermissions = useLastCallback(() => {
    if (!selectedUserId) {
      return;
    }
    const hasRankChanged = rank !== selectedAdminMember?.rank;
    const wasGuardBotEnabled = guardBotId === selectedUserId;

    setIsLoading(true);
    updateChatAdmin({
      chatId: chat.id,
      userId: selectedUserId,
      adminRights: permissions,
      rank: hasRankChanged ? rank : undefined,
      processJoinRequests: isGuardBotEnabled !== wasGuardBotEnabled ? isGuardBotEnabled : undefined,
    });
  });

  const handleDismissAdmin = useLastCallback(() => {
    if (!selectedUserId) {
      return;
    }

    updateChatAdmin({
      chatId: chat.id,
      userId: selectedUserId,
      adminRights: {},
    });
    closeDismissConfirmationDialog();
  });

  const handleProcessJoinRequestsChange = useLastCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const isChecked = e.currentTarget.checked;
    // Keep the checkbox in its current state until the dialog is confirmed
    e.currentTarget.checked = isGuardBotEnabled;
    setPendingGuardBotEnabled(isChecked);

    const isReplacingGuardBot = isChecked && Boolean(guardBot) && guardBotId !== selectedUserId;
    if (isReplacingGuardBot) {
      openReplaceBot();
    } else {
      openGuardConfirm();
    }
  });

  const handleConfirmGuardToggle = useLastCallback(() => {
    closeGuardConfirm();
    setIsGuardBotEnabled(pendingGuardBotEnabled);
    setIsTouched(true);
  });

  const handleConfirmReplaceBot = useLastCallback(() => {
    closeReplaceBot();
    setIsGuardBotEnabled(true);
    setIsTouched(true);
  });

  const getControlIsDisabled = useLastCallback((key: keyof ApiChatAdminRights) => {
    if (isFormFullyDisabled) {
      return true;
    }

    if (isAddingGuardBot && GUARD_BOT_LOCKED_ADMIN_RIGHTS.includes(key)) {
      return true;
    }

    // Only supergroup owners can adjust their anonymity
    if (isOwner && (key !== 'anonymous' || isChatBasicGroup(chat))) {
      return true;
    }

    return !getHasAdminRight(chat, key);
  });

  const memberStatus = useMemo(() => {
    if (isNewAdmin || !selectedChatMember) {
      return undefined;
    }

    if (selectedChatMember.isOwner) {
      return lang('ChannelCreator');
    }

    const promotedByUser = selectedChatMember.promotedByUserId
      ? usersById[selectedChatMember.promotedByUserId]
      : undefined;

    if (promotedByUser) {
      return lang('EditAdminPromotedBy', { user: getUserFullName(lang, promotedByUser) });
    }

    return lang('ChannelAdmin');
  }, [isNewAdmin, selectedChatMember, usersById, lang]);

  const handleRankChange = useLastCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const { value } = e.target;
    setRank(value);
    setIsTouched(true);
  });

  const handleStartTransfer = useLastCallback(() => {
    if (!selectedUserId) return;

    verifyTransferOwnership({
      chatId: chat.id,
      userId: selectedUserId,
      onSuccess: openTransferDialog,
      onPasswordMissing: openTwoFaCheckModal,
      onPasswordTooFresh: openTwoFaCheckModal,
      onSessionTooFresh: openTwoFaCheckModal,
    });
  });

  const handleConfirmTransfer = useLastCallback(() => {
    closeTransferDialog();
    openPasswordModal();
  });

  const handleTransferOwnership = useLastCallback((password: string) => {
    if (!selectedUserId) return;

    const user = usersById[selectedUserId];
    const userName = user ? getUserFullName(lang, user) : '';

    transferChatOwnership({
      chatId: chat.id,
      userId: selectedUserId,
      password,
      onSuccess: () => {
        showNotification({
          message: lang(
            isChannel ? 'EditAdminTransferChannelOwnershipSuccess' : 'EditAdminTransferGroupOwnershipSuccess',
            { user: userName },
          ),
        });
      },
    });

    closePasswordModal();
  });

  const selectedUser = selectedUserId ? usersById[selectedUserId] : undefined;
  const canTransferOwnership = Boolean(
    chat.isOwner && selectedUser && !isUserBot(selectedUser) && selectedUserId !== currentUserId,
  );
  const canManageGuardBot = Boolean(selectedUser?.isGuardBot && !(isChannel && isChatPublic(chat)));
  const canDismissAdmin = currentUserId !== selectedUserId && !isFormFullyDisabled && !isNewAdmin;
  const shouldRenderAdminActions = !isChannel || canDismissAdmin;
  const selectedAdminRights = { adminRights: permissions, isOwner };

  if (!selectedChatMember) {
    return undefined;
  }

  return (
    <div className="Management">
      <div className="panel-content custom-scroll">
        <Island>
          <ListItem inactive className="chat-item-clickable">
            <PrivateChatInfo
              userId={selectedChatMember.userId}
              status={memberStatus}
              forceShowSelf
            />
          </ListItem>

        </Island>

        <IslandTitle dir="auto">{lang('EditAdminWhatCanDo')}</IslandTitle>

        <Island>
          <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
            <Checkbox
              name="changeInfo"
              checked={getHasAdminRight(selectedAdminRights, 'changeInfo')}
              label={lang(isChannel ? 'EditAdminChangeChannelInfo' : 'EditAdminChangeGroupInfo')}
              blocking
              disabled={getControlIsDisabled('changeInfo')}
              onChange={handlePermissionChange}
            />
          </CheckboxRow>
          <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
            <Checkbox
              name="manageWelcomeMessages"
              checked={getHasAdminRight(selectedAdminRights, 'manageWelcomeMessages')}
              label={lang('EditAdminManageWelcomeMessages')}
              blocking
              disabled={getControlIsDisabled('manageWelcomeMessages')}
              onChange={handlePermissionChange}
            />
          </CheckboxRow>
          {isChannel && (
            <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
              <Checkbox
                name="postMessages"
                checked={getHasAdminRight(selectedAdminRights, 'postMessages')}
                label={lang('EditAdminPostMessages')}
                blocking
                disabled={getControlIsDisabled('postMessages')}
                onChange={handlePermissionChange}
              />
            </CheckboxRow>
          )}
          {isChannel && (
            <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
              <Checkbox
                name="editMessages"
                checked={getHasAdminRight(selectedAdminRights, 'editMessages')}
                label={lang('EditAdminEditMessages')}
                blocking
                disabled={getControlIsDisabled('editMessages')}
                onChange={handlePermissionChange}
              />
            </CheckboxRow>
          )}
          <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
            <Checkbox
              name="deleteMessages"
              checked={getHasAdminRight(selectedAdminRights, 'deleteMessages')}
              label={lang(isChannel ? 'EditAdminDeleteMessages' : 'EditAdminGroupDeleteMessages')}
              blocking
              disabled={getControlIsDisabled('deleteMessages')}
              onChange={handlePermissionChange}
            />
          </CheckboxRow>
          <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
            <Checkbox
              name="postStories"
              checked={getHasAdminRight(selectedAdminRights, 'postStories')}
              label={lang('EditAdminPostStories')}
              blocking
              disabled={getControlIsDisabled('postStories')}
              onChange={handlePermissionChange}
            />
          </CheckboxRow>
          <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
            <Checkbox
              name="editStories"
              checked={getHasAdminRight(selectedAdminRights, 'editStories')}
              label={lang('EditAdminEditStories')}
              blocking
              disabled={getControlIsDisabled('editStories')}
              onChange={handlePermissionChange}
            />
          </CheckboxRow>
          <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
            <Checkbox
              name="deleteStories"
              checked={getHasAdminRight(selectedAdminRights, 'deleteStories')}
              label={lang('EditAdminDeleteStories')}
              blocking
              disabled={getControlIsDisabled('deleteStories')}
              onChange={handlePermissionChange}
            />
          </CheckboxRow>
          {hasDirectMessages && (
            <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
              <Checkbox
                name="manageDirectMessages"
                checked={getHasAdminRight(selectedAdminRights, 'manageDirectMessages')}
                label={lang('EditAdminManageDirect')}
                blocking
                disabled={getControlIsDisabled('manageDirectMessages')}
                onChange={handlePermissionChange}
              />
            </CheckboxRow>
          )}
          <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
            <Checkbox
              name="banUsers"
              checked={getHasAdminRight(selectedAdminRights, 'banUsers')}
              label={lang('EditAdminBanUsers')}
              blocking
              disabled={getControlIsDisabled('banUsers')}
              onChange={handlePermissionChange}
            />
          </CheckboxRow>
          <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
            <Checkbox
              name="inviteUsers"
              checked={getHasAdminRight(selectedAdminRights, 'inviteUsers')}
              label={lang('EditAdminAddUsers')}
              blocking
              disabled={getControlIsDisabled('inviteUsers')}
              onChange={handlePermissionChange}
            />
          </CheckboxRow>
          <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
            <Checkbox
              name="manageRanks"
              checked={getHasAdminRight(selectedAdminRights, 'manageRanks')}
              label={lang('EditAdminEditRank')}
              blocking
              disabled={getControlIsDisabled('manageRanks')}
              onChange={handlePermissionChange}
            />
          </CheckboxRow>
          {!isChannel && (
            <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
              <Checkbox
                name="pinMessages"
                checked={getHasAdminRight(selectedAdminRights, 'pinMessages')}
                label={lang('EditAdminPinMessages')}
                blocking
                disabled={getControlIsDisabled('pinMessages')}
                onChange={handlePermissionChange}
              />
            </CheckboxRow>
          )}
          <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
            <Checkbox
              name="manageCall"
              checked={getHasAdminRight(selectedAdminRights, 'manageCall')}
              label={lang('StartVoipChatPermission')}
              blocking
              disabled={getControlIsDisabled('manageCall')}
              onChange={handlePermissionChange}
            />
          </CheckboxRow>
          <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
            <Checkbox
              name="addAdmins"
              checked={getHasAdminRight(selectedAdminRights, 'addAdmins')}
              label={lang('EditAdminAddAdmins')}
              blocking
              disabled={getControlIsDisabled('addAdmins')}
              onChange={handlePermissionChange}
            />
          </CheckboxRow>
          {isForum && (
            <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
              <Checkbox
                name="manageTopics"
                checked={getHasAdminRight(selectedAdminRights, 'manageTopics')}
                label={lang('EditAdminManageTopics')}
                blocking
                disabled={getControlIsDisabled('manageTopics')}
                onChange={handlePermissionChange}
              />
            </CheckboxRow>
          )}
          {!isChannel && (
            <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
              <Checkbox
                name="anonymous"
                checked={getHasAdminRight(selectedAdminRights, 'anonymous')}
                label={lang('EditAdminSendAnonymously')}
                blocking
                disabled={getControlIsDisabled('anonymous')}
                onChange={handlePermissionChange}
              />
            </CheckboxRow>
          )}

          {canManageGuardBot && (
            <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
              <Checkbox
                name="guardBot"
                checked={isGuardBotEnabled}
                label={lang('GuardProcessJoinRequests')}
                blocking
                disabled={isFormFullyDisabled}
                onChange={handleProcessJoinRequestsChange}
              />
            </CheckboxRow>
          )}

          {isFormFullyDisabled && (
            <IslandDescription className="mb-4" dir="auto">
              {lang('EditAdminUnavailable')}
            </IslandDescription>
          )}
        </Island>

        {canManageGuardBot && (
          <IslandDescription dir="auto">
            {lang('GuardProcessJoinRequestsInfo')}
          </IslandDescription>
        )}

        {shouldRenderAdminActions && (
          <Island>
            {!isChannel && (
              <InputText
                id="admin-title"
                label={lang('EditAdminRank')}
                className="input-admin-title"
                onChange={handleRankChange}
                value={rank}
                disabled={isFormFullyDisabled || !canEditRank}
                maxLength={CUSTOM_TITLE_MAX_LENGTH}
              />
            )}

            {canTransferOwnership && canDismissAdmin && (
              <Row
                before={<RowIcon name="key" />}
                title={lang(isChannel ? 'EditAdminTransferChannelOwnership' : 'EditAdminTransferGroupOwnership')}
                dividerInset={RowDividerInset.IconRegular}
                ripple
                onClick={handleStartTransfer}
              />
            )}
            {canDismissAdmin && (
              <Row
                before={<RowIcon name="delete" />}
                title={lang('EditAdminRemoveAdmin')}
                dividerInset={RowDividerInset.IconRegular}
                tone="destructive"
                ripple
                onClick={openDismissConfirmationDialog}
              />
            )}
          </Island>
        )}
      </div>

      <FloatingActionButton
        isShown={isTouched}
        onClick={handleSavePermissions}
        ariaLabel={lang('Save')}
        disabled={isLoading}
        iconName="check"
        isLoading={isLoading}
      />

      {!isNewAdmin && (
        <ConfirmDialog
          isOpen={isDismissConfirmationDialogOpen}
          onClose={closeDismissConfirmationDialog}
          text={lang('EditAdminConfirmDismissText')}
          confirmLabel={lang('EditAdminConfirmDismiss')}
          confirmHandler={handleDismissAdmin}
          confirmIsDestructive
        />
      )}
      <ConfirmDialog
        isOpen={isTransferDialogOpen}
        onClose={closeTransferDialog}
        title={lang(isChannel ? 'EditAdminTransferChannelOwnership' : 'EditAdminTransferGroupOwnership')}
        textParts={lang('EditAdminTransferOwnershipText', {
          chat: chat.title,
          user: selectedUserId ? getUserFullName(lang, usersById[selectedUserId]) : '',
        }, { withNodes: true, withMarkdown: true })}
        confirmLabel={lang('EditAdminTransferChangeOwner')}
        confirmHandler={handleConfirmTransfer}
      />
      <PasswordConfirmModal
        isOpen={isPasswordModalOpen}
        title={lang(isChannel ? 'EditAdminTransferChannelOwnership' : 'EditAdminTransferGroupOwnership')}
        confirmLabel={lang('EditAdminTransferChangeOwner')}
        onClose={closePasswordModal}
        onSubmit={handleTransferOwnership}
      />
      <ConfirmDialog
        isOpen={isGuardConfirmOpen}
        onClose={closeGuardConfirm}
        title={lang('GuardApproveNewMembers')}
        text={lang.withRegular({
          key: getGuardConfirmTextKey(pendingGuardBotEnabled, isChannel),
          variables: { bot: selectedUser ? getUserFullName(lang, selectedUser) : '' },
        })}
        confirmLabel={lang(pendingGuardBotEnabled ? 'Enable' : 'Disable')}
        confirmHandler={handleConfirmGuardToggle}
      />
      {guardBot && selectedUser && (
        <GuardReplaceBotModal
          isOpen={isReplaceBotOpen}
          currentBot={guardBot}
          newBot={selectedUser}
          onConfirm={handleConfirmReplaceBot}
          onClose={closeReplaceBot}
        />
      )}
    </div>
  );
};

// A non-owner admin can only grant the rights they hold themselves; seed the guard bot defaults
// with the intersection so the save isn't rejected for rights the current admin can't assign
function getGrantableGuardBotRights(chat: ApiChat): ApiChatAdminRights {
  const result: ApiChatAdminRights = {};
  (Object.keys(GUARD_BOT_DEFAULT_ADMIN_RIGHTS) as (keyof ApiChatAdminRights)[]).forEach((key) => {
    if (getHasAdminRight(chat, key)) {
      result[key] = true;
    }
  });

  return result;
}

function getGuardConfirmTextKey(isEnabling: boolean, isChannel: boolean) {
  if (isChannel) {
    return isEnabling ? 'GuardProcessJoinRequestsEnableChannel' : 'GuardProcessJoinRequestsDisableChannel';
  }
  return isEnabling ? 'GuardProcessJoinRequestsEnableGroup' : 'GuardProcessJoinRequestsDisableGroup';
}

export default memo(withGlobal<OwnProps>(
  (global, { chatId, isPromotedByCurrentUser, selectedUserId }): Complete<StateProps> => {
    const chat = selectChat(global, chatId)!;
    const fullInfo = selectChatFullInfo(global, chatId);
    const { byId: usersById } = global.users;
    const { currentUserId } = global;
    const isFormFullyDisabled = !(chat.isOwner || isPromotedByCurrentUser);
    const adminMembersById = fullInfo?.adminMembersById;

    const selectedAdminMember = selectedUserId ? adminMembersById?.[selectedUserId] : undefined;
    const canEditRank = selectedAdminMember && selectCanEditRank(global, {
      chatId,
      userId: selectedAdminMember.userId,
      isAdmin: selectedAdminMember.isAdmin,
      isOwner: selectedAdminMember.isOwner,
    });

    return {
      chat,
      usersById,
      currentUserId,
      isFormFullyDisabled,
      defaultRights: chat.adminRights,
      hasFullInfo: Boolean(fullInfo),
      selectedAdminMember,
      canEditRank,
      guardBotId: fullInfo?.guardBotId,
      guardBot: fullInfo?.guardBotId ? selectUser(global, fullInfo?.guardBotId) : undefined,
    };
  },
  (global, { chatId }) => {
    return Boolean(selectChat(global, chatId));
  },
)(ManageGroupAdminRights));
