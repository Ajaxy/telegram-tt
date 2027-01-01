import {
  memo, useEffect, useMemo, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions, getGlobal, withGlobal } from '../../../global';

import type {
  ApiAvailableReaction, ApiAvatarUpload, ApiChat, ApiChatBannedRights, ApiChatFullInfo, ApiExportedInvite, ApiPhoto,
} from '../../../api/types';
import { ManagementProgress, ManagementScreens } from '../../../types';

import {
  getChatAvatarHash,
  getHasAdminRight,
  isChatBasicGroup,
  isChatPublic,
} from '../../../global/helpers';
import {
  selectCanBanUsers, selectChat, selectChatFullInfo, selectIsChatRestricted, selectPeerAvatarPhoto, selectTabState,
} from '../../../global/selectors';
import { debounce } from '../../../util/schedulers';
import { formatInteger } from '../../../util/text/textFormat';
import renderText from '../../common/helpers/renderText';

import useFlag from '../../../hooks/useFlag';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import CheckboxRow from '../../gili/layout/CheckboxRow';
import Island, { IslandDescription } from '../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import Switch from '../../gili/primitives/Switch';
import AvatarEditable from '../../ui/AvatarEditable';
import Checkbox from '../../ui/Checkbox';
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
  isBasicGroup: boolean;
  hasLinkedChannel: boolean;
  canChangeInfo?: boolean;
  canBanUsers?: boolean;
  canInvite?: boolean;
  canEditForum?: boolean;
  exportedInvites?: ApiExportedInvite[];
  isChannelsPremiumLimitReached: boolean;
  availableReactions?: ApiAvailableReaction[];
};

const GROUP_TITLE_EMPTY = 'GroupTitleEmptyError';
const GROUP_MAX_DESCRIPTION = 255;

const ALL_PERMISSIONS: Array<keyof ApiChatBannedRights> = [
  'sendMessages',
  'embedLinks',
  'sendPolls',
  'changeInfo',
  'inviteUsers',
  'pinMessages',
  'manageTopics',
  'sendPhotos',
  'sendVideos',
  'sendRoundvideos',
  'sendVoices',
  'sendAudios',
  'sendDocs',
];
// Some checkboxes control multiple rights, and some rights are not controlled from Permissions screen,
// so we need to define the amount manually
const TOTAL_PERMISSIONS_COUNT = ALL_PERMISSIONS.length + 1;

const runDebounced = debounce((cb) => cb(), 500, false);

const ManageGroup = ({
  chatId,
  chat,
  chatFullInfo,
  currentAvatarPhoto,
  progress,
  isBasicGroup,
  hasLinkedChannel,
  canChangeInfo,
  canBanUsers,
  canInvite,
  canEditForum,
  isActive,
  exportedInvites,
  isChannelsPremiumLimitReached,
  availableReactions,
  onScreenSelect,
  onClose,
}: OwnProps & StateProps) => {
  const {
    togglePreHistoryHidden,
    updateChat,
    deleteChat,
    leaveChannel,
    deleteChannel,
    closeManagement,
    openChat,
    loadExportedChatInvites,
    loadChatJoinRequests,
    toggleForum,
  } = getActions();

  const [isDeleteDialogOpen, openDeleteDialog, closeDeleteDialog] = useFlag();
  const currentTitle = chat.title;
  const currentAbout = chatFullInfo?.about || '';

  const [isProfileFieldsTouched, setIsProfileFieldsTouched] = useState(false);
  const [title, setTitle] = useState(currentTitle);
  const [about, setAbout] = useState(currentAbout);
  const [photo, setPhoto] = useState<ApiAvatarUpload | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [isForumEnabled, setIsForumEnabled] = useState(chat.isForum);
  const imageHash = getChatAvatarHash(chat);
  const isPublicGroup = useMemo(() => isChatPublic(chat), [chat]);
  const lang = useLang();
  const isPreHistoryHiddenCheckboxRef = useRef<HTMLDivElement>();

  useHistoryBack({
    isActive,
    onBack: onClose,
  });

  useEffect(() => {
    if (canInvite) {
      loadExportedChatInvites({ chatId });
      loadExportedChatInvites({ chatId, isRevoked: true });
      loadChatJoinRequests({ chatId });
    }
  }, [chatId, canInvite]);

  // Resetting `isForum` switch on flood wait error
  useEffect(() => {
    setIsForumEnabled(Boolean(chat.isForum));
  }, [chat.isForum]);

  useEffect(() => {
    if (progress === ManagementProgress.Complete) {
      setIsProfileFieldsTouched(false);
      setError(undefined);
    }
  }, [progress]);

  const handleClickEditType = useLastCallback(() => {
    onScreenSelect(ManagementScreens.ChatPrivacyType);
  });

  const handleClickDiscussion = useLastCallback(() => {
    onScreenSelect(ManagementScreens.Discussion);
  });

  const handleClickReactions = useLastCallback(() => {
    onScreenSelect(ManagementScreens.Reactions);
  });

  const handleClickPermissions = useLastCallback(() => {
    onScreenSelect(ManagementScreens.GroupPermissions);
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

  const handleUpdateGroup = useLastCallback(() => {
    const trimmedTitle = title.trim();
    const trimmedAbout = about.trim();

    if (!trimmedTitle.length) {
      setError(GROUP_TITLE_EMPTY);
      return;
    }

    updateChat({
      chatId,
      title: trimmedTitle,
      about: trimmedAbout,
      photo,
    });
  });

  const handleClickMembers = useLastCallback(() => {
    onScreenSelect(ManagementScreens.GroupMembers);
  });

  const handleTogglePreHistory = useLastCallback(() => {
    if (!chatFullInfo) {
      return;
    }

    const { isPreHistoryHidden } = chatFullInfo;

    togglePreHistoryHidden({ chatId: chat.id, isEnabled: !isPreHistoryHidden });
  });

  const handleForumToggle = useLastCallback(() => {
    setIsForumEnabled((current) => {
      const newIsForumEnabled = !current;

      runDebounced(() => {
        toggleForum({ chatId, isEnabled: newIsForumEnabled });
      });

      return newIsForumEnabled;
    });
  });

  useEffect(() => {
    if (!isChannelsPremiumLimitReached) {
      return;
    }

    // Teact does not have full support of controlled form components, we need to "disable" input value change manually
    // TODO Teact support added, this can now be removed
    const checkbox = isPreHistoryHiddenCheckboxRef.current?.querySelector('input') as HTMLInputElement;
    checkbox.checked = !chatFullInfo?.isPreHistoryHidden;
  }, [isChannelsPremiumLimitReached, chatFullInfo?.isPreHistoryHidden]);

  const chatReactionsDescription = useMemo(() => {
    if (!chatFullInfo?.enabledReactions) {
      return lang('ReactionsOff');
    }

    if (chatFullInfo.enabledReactions.type === 'all') {
      return lang('ReactionsAll');
    }

    const enabledLength = chatFullInfo.enabledReactions.allowed.length;
    const totalLength = availableReactions?.filter((reaction) => !reaction.isInactive).length || 0;

    return totalLength
      ? `${enabledLength} / ${totalLength}`
      : enabledLength.toString();
  }, [availableReactions, chatFullInfo?.enabledReactions, lang]);

  const enabledPermissionsCount = useMemo(() => {
    if (!chat.defaultBannedRights) {
      return 0;
    }

    let totalCount = ALL_PERMISSIONS.filter(
      (key) => {
        if (key === 'manageTopics' && !isForumEnabled) return false;
        return !chat.defaultBannedRights![key];
      },
    ).length;

    const { sendStickers, sendGifs } = chat.defaultBannedRights;

    // These two rights are controlled with a single checkbox
    if (!sendStickers && !sendGifs) {
      totalCount += 1;
    }

    return totalCount;
  }, [chat.defaultBannedRights, isForumEnabled]);

  const adminsCount = useMemo(() => {
    return Object.keys(chatFullInfo?.adminMembersById || {}).length;
  }, [chatFullInfo?.adminMembersById]);

  const handleDeleteGroup = useLastCallback(() => {
    if (isBasicGroup) {
      deleteChat({ chatId: chat.id });
    } else if (!chat.isOwner) {
      leaveChannel({ chatId: chat.id });
    } else {
      deleteChannel({ chatId: chat.id });
    }
    closeDeleteDialog();
    closeManagement();
    openChat({ id: undefined });
  });

  const isRestricted = selectIsChatRestricted(getGlobal(), chatId);
  if (isRestricted || chat.isForbidden) {
    return undefined;
  }

  const isLoading = progress === ManagementProgress.InProgress;

  return (
    <div className="Management">
      <div className="panel-content custom-scroll">
        <AvatarEditable
          isForForum={isForumEnabled}
          currentAvatarHash={imageHash}
          currentAvatarPhoto={currentAvatarPhoto}
          onChange={handleSetPhoto}
          disabled={!canChangeInfo}
          isLoading={isLoading}
        />
        <Island>
          <InputText
            id="group-title"
            label={lang('GroupName')}
            onChange={handleTitleChange}
            value={title}
            error={error === GROUP_TITLE_EMPTY ? lang(GROUP_TITLE_EMPTY) : undefined}
            disabled={!canChangeInfo}
          />
          <TextArea
            id="group-about"
            label={lang('DescriptionPlaceholder')}
            maxLength={GROUP_MAX_DESCRIPTION}
            maxLengthIndicator={(GROUP_MAX_DESCRIPTION - about.length).toString()}
            onChange={handleAboutChange}
            value={about}
            disabled={!canChangeInfo}
            noReplaceNewlines
          />
          {chat.isOwner && (
            <Row
              before={<RowIcon name="lock" />}
              title={lang('GroupType')}
              subtitle={isPublicGroup ? lang('TypePublic') : lang('TypePrivate')}
              dividerInset={RowDividerInset.IconRegular}
              onClick={handleClickEditType}
            />
          )}
          {hasLinkedChannel && (
            <Row
              before={<RowIcon name="message" />}
              title={lang('LinkedChannel')}
              subtitle={lang('DiscussionUnlink')}
              dividerInset={RowDividerInset.IconRegular}
              onClick={handleClickDiscussion}
            />
          )}
          <Row
            before={<RowIcon name="permissions" />}
            title={lang('ChannelPermissions')}
            subtitle={`${enabledPermissionsCount}/${TOTAL_PERMISSIONS_COUNT - (isForumEnabled ? 0 : 1)}`}
            subtitleDir="auto"
            dividerInset={RowDividerInset.IconRegular}
            onClick={handleClickPermissions}
            disabled={!canBanUsers}
          />
          <Row
            before={<RowIcon name="heart-outline" />}
            title={lang('Reactions')}
            subtitle={chatReactionsDescription}
            subtitleDir="auto"
            dividerInset={RowDividerInset.IconRegular}
            onClick={handleClickReactions}
            disabled={!canChangeInfo}
          />
          <Row
            before={<RowIcon name="admin" />}
            title={lang('ChannelAdministrators')}
            subtitle={formatInteger(adminsCount)}
            dividerInset={RowDividerInset.IconRegular}
            onClick={handleClickAdministrators}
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
              title={lang('MemberRequests')}
              subtitle={formatInteger(chat.joinRequests.length)}
              dividerInset={RowDividerInset.IconRegular}
              onClick={handleClickRequests}
            />
          )}
          {canEditForum && (
            <>
              <Row
                before={<RowIcon name="forums" />}
                title={lang('ChannelTopics')}
                after={(
                  <Switch
                    id="group-notifications"
                    checked={Boolean(isForumEnabled)}
                  />
                )}
                dividerInset={RowDividerInset.IconRegular}
                ripple
                onClick={handleForumToggle}
              />
              <IslandDescription>{lang('ForumToggleDescription')}</IslandDescription>
            </>
          )}
        </Island>
        <Island>
          <Row
            before={<RowIcon name="group" />}
            title={lang('GroupMembers')}
            subtitle={formatInteger(chat.membersCount ?? 0)}
            dividerInset={RowDividerInset.IconRegular}
            onClick={handleClickMembers}
          />

          {!isPublicGroup && !hasLinkedChannel && Boolean(chatFullInfo) && (
            <CheckboxRow dividerInset={RowDividerInset.WideCompact} ref={isPreHistoryHiddenCheckboxRef}>
              <Checkbox
                checked={!chatFullInfo.isPreHistoryHidden}
                label={lang('ChatHistory')}
                onChange={handleTogglePreHistory}
                subLabel={
                  chatFullInfo.isPreHistoryHidden ? lang('ChatHistoryHiddenInfo2') : lang('ChatHistoryVisibleInfo')
                }
                disabled={!canBanUsers}
              />
            </CheckboxRow>
          )}
        </Island>
        <Island
          className={isProfileFieldsTouched ? 'group-delete-with-save' : undefined}
          dir={lang.isRtl ? 'rtl' : undefined}
        >
          <Row
            before={<RowIcon name="delete" />}
            title={lang('DeleteMega')}
            dividerInset={RowDividerInset.IconRegular}
            tone="destructive"
            ripple
            onClick={openDeleteDialog}
          />
        </Island>
      </div>
      <FloatingActionButton
        isShown={isProfileFieldsTouched}
        onClick={handleUpdateGroup}
        disabled={isLoading}
        ariaLabel={lang('Save')}
        iconName="check"
        isLoading={isLoading}
      />
      <ConfirmDialog
        isOpen={isDeleteDialogOpen}
        onClose={closeDeleteDialog}
        textParts={renderText(
          isBasicGroup || !chat.isOwner
            ? lang('AreYouSureDeleteAndExit')
            : lang('AreYouSureDeleteThisChatWithGroup', { chat: chat.title }),
          ['br', 'simple_markdown'],
        )}
        confirmLabel={isBasicGroup || !chat.isOwner ? lang('DeleteMega') : lang('DeleteGroupForAll')}
        confirmHandler={handleDeleteGroup}
        confirmIsDestructive
      />
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { chatId }): Complete<StateProps> => {
    const chat = selectChat(global, chatId)!;
    const chatFullInfo = selectChatFullInfo(global, chatId);
    const { management, limitReachedModal } = selectTabState(global);
    const { progress } = management;
    const hasLinkedChannel = Boolean(chatFullInfo?.linkedChatId);
    const isBasicGroup = isChatBasicGroup(chat);
    const { invites } = management.byChatId[chatId] || {};
    const canEditForum = !hasLinkedChannel && getHasAdminRight(chat, 'changeInfo');
    const canChangeInfo = getHasAdminRight(chat, 'changeInfo');
    const canBanUsers = selectCanBanUsers(global, chatId);
    const canInvite = getHasAdminRight(chat, 'inviteUsers');

    return {
      chat,
      chatFullInfo,
      currentAvatarPhoto: selectPeerAvatarPhoto(global, chatId),
      progress,
      isBasicGroup,
      hasLinkedChannel,
      canChangeInfo,
      canBanUsers,
      canInvite,
      exportedInvites: invites,
      isChannelsPremiumLimitReached: limitReachedModal?.limit === 'channels',
      availableReactions: global.reactions.availableReactions,
      canEditForum,
    };
  },
  (global, { chatId }) => {
    return Boolean(selectChat(global, chatId));
  },
)(ManageGroup));
