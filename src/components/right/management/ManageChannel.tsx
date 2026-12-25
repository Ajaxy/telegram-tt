import {
  memo, useEffect, useMemo, useState,
} from '../../../lib/teact/teact';
import { getActions, getGlobal, withGlobal } from '../../../global';

import type {
  ApiAvailableReaction, ApiAvatarUpload, ApiChat, ApiChatFullInfo, ApiExportedInvite, ApiPhoto,
} from '../../../api/types';
import { ManagementProgress, ManagementScreens } from '../../../types';

import {
  getChatAvatarHash, getHasAdminRight, isChatChannel, isChatPublic,
} from '../../../global/helpers';
import {
  selectChat, selectChatFullInfo, selectIsChatRestricted, selectPeerAvatarPhoto, selectTabState,
} from '../../../global/selectors';
import { formatInteger } from '../../../util/text/textFormat';

import useFlag from '../../../hooks/useFlag';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Island from '../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import Switch from '../../gili/primitives/Switch';
import AvatarEditable from '../../ui/AvatarEditable';
import ConfirmDialog from '../../ui/ConfirmDialog';
import FloatingActionButton from '../../ui/FloatingActionButton';
import InputText from '../../ui/InputText';
import TextArea from '../../ui/TextArea';

import './Management.scss';

type OwnProps = {
  chatId: string;
  onScreenSelect: (screen: ManagementScreens) => void;
  onClose: NoneToVoidFunction;
  isActive: boolean;
};

type StateProps = {
  chat: ApiChat;
  chatFullInfo?: ApiChatFullInfo;
  currentAvatarPhoto?: ApiPhoto;
  progress?: ManagementProgress;
  canChangeInfo?: boolean;
  canInvite?: boolean;
  exportedInvites?: ApiExportedInvite[];
  availableReactions?: ApiAvailableReaction[];
  hasAutoTranslation?: boolean;
  canToggleAutoTranslation?: boolean;
};

const CHANNEL_TITLE_EMPTY = 'NewChannelTitleEmptyError';
const CHANNEL_MAX_DESCRIPTION = 255;

const ManageChannel = ({
  chatId,
  chat,
  chatFullInfo,
  currentAvatarPhoto,
  progress,
  canChangeInfo,
  canInvite,
  exportedInvites,
  isActive,
  availableReactions,
  onScreenSelect,
  onClose,
  hasAutoTranslation,
  canToggleAutoTranslation,
}: OwnProps & StateProps) => {
  const {
    updateChat,
    closeManagement,
    leaveChannel,
    deleteChannel,
    openChat,
    loadExportedChatInvites,
    loadChatJoinRequests,
    toggleAutoTranslation,
    openBoostModal,
  } = getActions();

  const currentTitle = chat?.title || '';
  const currentAbout = chatFullInfo?.about || '';
  const hasLinkedChat = Boolean(chatFullInfo?.linkedChatId);

  const [isDeleteDialogOpen, openDeleteDialog, closeDeleteDialog] = useFlag();
  const [isProfileFieldsTouched, setIsProfileFieldsTouched] = useState(false);
  const [title, setTitle] = useState(currentTitle);
  const [about, setAbout] = useState(currentAbout);
  const [photo, setPhoto] = useState<ApiAvatarUpload | undefined>();
  const [error, setError] = useState<string | undefined>();
  const imageHash = chat && getChatAvatarHash(chat);
  const lang = useLang();

  const hasAutoTranslationAvailable = chat && isChatChannel(chat);

  const handleAutoTranslationChange = useLastCallback(() => {
    if (!canToggleAutoTranslation) {
      openBoostModal({ chatId, lockedFeature: 'autoTranslation' });
      return;
    }

    toggleAutoTranslation({ chatId, isEnabled: !hasAutoTranslation });
  });

  useHistoryBack({
    isActive,
    onBack: onClose,
  });

  useEffect(() => {
    if (!canInvite) return;
    loadExportedChatInvites({ chatId });
    loadExportedChatInvites({ chatId, isRevoked: true });
    loadChatJoinRequests({ chatId });
  }, [chatId, canInvite]);

  useEffect(() => {
    if (progress === ManagementProgress.Complete) {
      setIsProfileFieldsTouched(false);
      setError(undefined);
    }
  }, [progress]);

  const adminsCount = useMemo(() => {
    return Object.keys(chatFullInfo?.adminMembersById || {}).length;
  }, [chatFullInfo?.adminMembersById]);
  const removedUsersCount = chatFullInfo?.kickedMembers?.length || 0;

  const handleClickEditType = useLastCallback(() => {
    onScreenSelect(ManagementScreens.ChatPrivacyType);
  });

  const handleClickDiscussion = useLastCallback(() => {
    onScreenSelect(ManagementScreens.Discussion);
  });

  const handleClickReactions = useLastCallback(() => {
    onScreenSelect(ManagementScreens.Reactions);
  });

  const handleClickAdministrators = useLastCallback(() => {
    onScreenSelect(ManagementScreens.ChatAdministrators);
  });

  const handleClickInvites = useLastCallback(() => {
    onScreenSelect(ManagementScreens.Invites);
  });

  const handleClickRequests = useLastCallback(() => {
    onScreenSelect(ManagementScreens.JoinRequests);
  });

  const handleSetPhoto = useLastCallback((newPhoto: ApiAvatarUpload) => {
    setPhoto(newPhoto);
    setIsProfileFieldsTouched(true);
  });

  const handleTitleChange = useLastCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setTitle(e.target.value);
    setIsProfileFieldsTouched(true);
  });

  const handleAboutChange = useLastCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setAbout(e.target.value);
    setIsProfileFieldsTouched(true);
  });

  const handleUpdateChannel = useLastCallback(() => {
    const trimmedTitle = title.trim();
    const trimmedAbout = about.trim();

    if (!trimmedTitle.length) {
      setError(CHANNEL_TITLE_EMPTY);
      return;
    }

    updateChat({
      chatId,
      title: trimmedTitle,
      about: trimmedAbout,
      photo,
    });
  });

  const handleClickSubscribers = useLastCallback(() => {
    onScreenSelect(ManagementScreens.ChannelSubscribers);
  });

  const handleRemovedUsersClick = useLastCallback(() => {
    onScreenSelect(ManagementScreens.ChannelRemovedUsers);
  });

  const handleDeleteChannel = useLastCallback(() => {
    if (chat.isOwner) {
      deleteChannel({ chatId: chat.id });
    } else {
      leaveChannel({ chatId: chat.id });
    }

    closeDeleteDialog();
    closeManagement();
    openChat({ id: undefined });
  });

  const chatReactionsDescription = useMemo(() => {
    if (!chatFullInfo?.enabledReactions) {
      return lang('ReactionsOff');
    }

    if (chatFullInfo.enabledReactions.type === 'all') {
      return lang('ReactionsAll');
    }

    const enabledLength = chatFullInfo.enabledReactions.allowed.length;
    const totalLength = availableReactions?.filter((reaction) => !reaction.isInactive).length || 0;

    return totalLength ? `${enabledLength} / ${totalLength}` : enabledLength.toString();
  }, [availableReactions, chatFullInfo?.enabledReactions, lang]);
  const isChannelPublic = useMemo(() => isChatPublic(chat), [chat]);

  const isRestricted = selectIsChatRestricted(getGlobal(), chatId);
  if (isRestricted || chat.isForbidden) {
    return undefined;
  }

  const isLoading = progress === ManagementProgress.InProgress;

  return (
    <div className="Management">
      <div className="panel-content custom-scroll">
        <AvatarEditable
          currentAvatarHash={imageHash}
          currentAvatarPhoto={currentAvatarPhoto}
          onChange={handleSetPhoto}
          disabled={!canChangeInfo}
          isLoading={isLoading}
        />
        <Island>
          <div className="settings-edit">
            <InputText
              id="channel-title"
              label={lang('EnterChannelName')}
              onChange={handleTitleChange}
              value={title}
              error={error === CHANNEL_TITLE_EMPTY ? lang(CHANNEL_TITLE_EMPTY) : undefined}
              disabled={!canChangeInfo}
            />
            <TextArea
              id="channel-about"
              label={lang('DescriptionPlaceholder')}
              onChange={handleAboutChange}
              value={about}
              maxLength={CHANNEL_MAX_DESCRIPTION}
              maxLengthIndicator={(CHANNEL_MAX_DESCRIPTION - about.length).toString()}
              disabled={!canChangeInfo}
              noReplaceNewlines
            />
          </div>
          {chat.isOwner && (
            <Row
              before={<RowIcon name="lock" />}
              title={lang('ChannelType')}
              subtitle={isChannelPublic ? lang('TypePublic') : lang('TypePrivate')}
              dividerInset={RowDividerInset.IconRegular}
              onClick={handleClickEditType}
            />
          )}
          <Row
            before={<RowIcon name="message" />}
            title={lang('Discussion')}
            subtitle={hasLinkedChat ? lang('DiscussionUnlink') : lang('Add')}
            dividerInset={RowDividerInset.IconRegular}
            onClick={handleClickDiscussion}
            disabled={!canChangeInfo}
          />
          {canInvite && (
            <Row
              before={<RowIcon name="link" />}
              title={lang('GroupInfoInviteLinks')}
              subtitle={exportedInvites ? formatInteger(exportedInvites.length) : lang('Loading')}
              dividerInset={RowDividerInset.IconRegular}
              onClick={handleClickInvites}
              disabled={!exportedInvites}
            />
          )}
          {Boolean(chat.joinRequests?.length) && (
            <Row
              before={<RowIcon name="add-user-filled" />}
              title={lang('SubscribeRequests')}
              subtitle={formatInteger(chat.joinRequests.length)}
              dividerInset={RowDividerInset.IconRegular}
              onClick={handleClickRequests}
            />
          )}
          <Row
            before={<RowIcon name="heart-outline" />}
            title={lang('Reactions')}
            subtitle={chatReactionsDescription}
            subtitleDir="auto"
            dividerInset={RowDividerInset.IconRegular}
            onClick={handleClickReactions}
            disabled={!canChangeInfo}
          />
          {hasAutoTranslationAvailable && (
            <Row
              before={<RowIcon name="language" />}
              title={lang('AutomaticTranslation')}
              after={(
                <Switch
                  id="auto-translation"
                  checked={Boolean(hasAutoTranslation)}
                  locked={!canToggleAutoTranslation}
                />
              )}
              dividerInset={RowDividerInset.IconCompact}
              ripple
              onClick={handleAutoTranslationChange}
            />
          )}
        </Island>
        <Island>
          <Row
            before={<RowIcon name="admin" />}
            title={lang('ChannelAdministrators')}
            subtitle={adminsCount}
            dividerInset={RowDividerInset.IconRegular}
            onClick={handleClickAdministrators}
          />
          <Row
            before={<RowIcon name="group" />}
            title={lang('ChannelSubscribers')}
            titleDir="auto"
            subtitle={formatInteger(chat.membersCount!)}
            subtitleDir="auto"
            dividerInset={RowDividerInset.IconRegular}
            onClick={handleClickSubscribers}
          />
          <Row
            before={<RowIcon name="delete-user" />}
            title={lang('ChannelBlockedUsers')}
            subtitle={removedUsersCount}
            dividerInset={RowDividerInset.IconRegular}
            onClick={handleRemovedUsersClick}
          />
        </Island>
        <Island>
          <Row
            before={<RowIcon name="delete" />}
            title={chat.isOwner ? lang('ChannelDelete') : lang('ChannelLeave')}
            dividerInset={RowDividerInset.IconRegular}
            tone="destructive"
            ripple
            onClick={openDeleteDialog}
          />
        </Island>
      </div>
      <FloatingActionButton
        isShown={isProfileFieldsTouched}
        onClick={handleUpdateChannel}
        disabled={isLoading}
        ariaLabel={lang('Save')}
        iconName="check"
        isLoading={isLoading}
      />
      <ConfirmDialog
        isOpen={isDeleteDialogOpen}
        onClose={closeDeleteDialog}
        text={chat.isOwner ? lang('ChannelDeleteAlert') : lang('ChannelLeaveAlert')}
        confirmLabel={chat.isOwner ? lang('ChannelDelete') : lang('ChannelLeave')}
        confirmHandler={handleDeleteChannel}
        confirmIsDestructive
      />
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { chatId }): Complete<StateProps> => {
    const chat = selectChat(global, chatId)!;
    const { management } = selectTabState(global);
    const { progress } = management;
    const { invites } = management.byChatId[chatId] || {};
    const minLevelToToggleAutoTranslation = global.appConfig.channelAutoTranslationLevelMin;
    const hasAutoTranslation = chat?.hasAutoTranslation;
    const chatBoostLevel = chat?.level;
    const canToggleAutoTranslation = (chatBoostLevel || 0) >= minLevelToToggleAutoTranslation;
    return {
      chat,
      chatFullInfo: selectChatFullInfo(global, chatId),
      currentAvatarPhoto: selectPeerAvatarPhoto(global, chatId),
      progress,
      canChangeInfo: getHasAdminRight(chat, 'changeInfo'),
      canInvite: getHasAdminRight(chat, 'inviteUsers'),
      exportedInvites: invites,
      availableReactions: global.reactions.availableReactions,
      hasAutoTranslation,
      canToggleAutoTranslation,
    };
  },
  (global, { chatId }) => {
    return Boolean(selectChat(global, chatId));
  },
)(ManageChannel));
