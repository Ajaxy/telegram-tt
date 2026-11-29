import {
  memo, useCallback, useEffect, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiAvatarUpload, ApiPhoto, ApiUser } from '../../../api/types';
import { ManagementProgress } from '../../../types';

import { MUTE_INDEFINITE_TIMESTAMP, SERVICE_NOTIFICATIONS_USER_ID, UNMUTE_TIMESTAMP } from '../../../config';
import { isUserBot } from '../../../global/helpers';
import { getIsChatMuted } from '../../../global/helpers/notifications';
import {
  selectChat,
  selectNotifyDefaults,
  selectNotifyException,
  selectTabState,
  selectUser,
  selectUserFullInfo,
} from '../../../global/selectors';
import { DEFAULT_MAX_NOTE_LENGTH } from '../../../limits';

import useFlag from '../../../hooks/useFlag';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Avatar from '../../common/Avatar';
import PrivateChatInfo from '../../common/PrivateChatInfo';
import CheckboxRow from '../../gili/layout/CheckboxRow';
import Island, { IslandDescription } from '../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import Checkbox from '../../ui/Checkbox';
import ConfirmDialog from '../../ui/ConfirmDialog';
import FloatingActionButton from '../../ui/FloatingActionButton';
import InputText from '../../ui/InputText';
import SelectAvatar from '../../ui/SelectAvatar';
import TextArea from '../../ui/TextArea';

import './Management.scss';
import styles from './ManageUser.module.scss';

type OwnProps = {
  userId: string;
  onClose: NoneToVoidFunction;
  isActive: boolean;
};

type StateProps = {
  user?: ApiUser;
  progress?: ManagementProgress;
  isMuted?: boolean;
  personalPhoto?: ApiPhoto;
  notPersonalPhoto?: ApiPhoto;
  noteText?: string;
  contactNoteLimit: number;
  hasBirthday?: boolean;
};

const ERROR_FIRST_NAME_MISSING = 'ContactFirstNameRequired';

const ManageUser = ({
  userId,
  user,
  progress,
  isMuted,
  onClose,
  isActive,
  personalPhoto,
  notPersonalPhoto,
  noteText,
  contactNoteLimit,
  hasBirthday,
}: OwnProps & StateProps) => {
  const {
    updateContact,
    updateContactNote,
    deleteContact,
    closeManagement,
    uploadContactProfilePhoto,
    updateChatMutedState,
    openBirthdaySetupModal,
  } = getActions();

  const [isDeleteDialogOpen, openDeleteDialog, closeDeleteDialog] = useFlag();
  const [isResetPersonalPhotoDialogOpen, openResetPersonalPhotoDialog, closeResetPersonalPhotoDialog] = useFlag();
  const [isProfileFieldsTouched, markProfileFieldsTouched, unmarkProfileFieldsTouched] = useFlag();
  const [error, setError] = useState<string | undefined>();
  const [isNotificationsTouched, markNotificationsTouched, unmarkNotificationsTouched] = useFlag();

  const lang = useLang();

  useHistoryBack({
    isActive,
    onBack: onClose,
  });

  const currentFirstName = user ? (user.firstName || '') : '';
  const currentLastName = user ? (user.lastName || '') : '';
  const currentNote = noteText || '';

  const [firstName, setFirstName] = useState(currentFirstName);
  const [lastName, setLastName] = useState(currentLastName);
  const [note, setNote] = useState(currentNote);
  const [isNotificationsEnabled, setIsNotificationsEnabled] = useState(!isMuted);

  useEffect(() => {
    setIsNotificationsEnabled(!isMuted);
  }, [isMuted]);

  useEffect(() => {
    unmarkProfileFieldsTouched();
    unmarkNotificationsTouched();
    closeDeleteDialog();
  }, [closeDeleteDialog, userId]);

  useEffect(() => {
    setFirstName(currentFirstName);
    setLastName(currentLastName);
    setNote(currentNote);
  }, [currentFirstName, currentLastName, currentNote]);

  useEffect(() => {
    if (progress === ManagementProgress.Complete) {
      unmarkProfileFieldsTouched();
      setError(undefined);
      closeDeleteDialog();
    }
  }, [closeDeleteDialog, progress]);

  const handleFirstNameChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setFirstName(e.target.value);
    markProfileFieldsTouched();

    if (error === ERROR_FIRST_NAME_MISSING) {
      setError(undefined);
    }
  }, [error]);

  const handleLastNameChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setLastName(e.target.value);
    markProfileFieldsTouched();
  }, []);

  const handleNoteChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setNote(e.target.value);
    markProfileFieldsTouched();
  }, []);

  const handleNotificationChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setIsNotificationsEnabled(e.target.checked);
    markNotificationsTouched();
    markProfileFieldsTouched();
  }, []);

  const handleProfileSave = useCallback(() => {
    const trimmedFirstName = firstName.trim();
    const trimmedLastName = lastName.trim();
    const trimmedNote = note.trim();

    if (!trimmedFirstName.length) {
      setError(ERROR_FIRST_NAME_MISSING);
      return;
    }

    firstNameRef.current?.blur();
    lastNameRef.current?.blur();
    noteRef.current?.blur();

    updateContact({
      userId,
      firstName: trimmedFirstName,
      lastName: trimmedLastName,
    });

    if (trimmedNote !== currentNote) {
      updateContactNote({
        userId,
        note: { text: trimmedNote, entities: [] },
      });
    }

    if (isNotificationsTouched) {
      updateChatMutedState({
        chatId: userId, mutedUntil: isNotificationsEnabled ? UNMUTE_TIMESTAMP : MUTE_INDEFINITE_TIMESTAMP,
      });
    }
  }, [currentNote, firstName, isNotificationsEnabled, isNotificationsTouched, lastName, note, userId]);

  const handleDeleteContact = useCallback(() => {
    deleteContact({ userId });
    closeDeleteDialog();
    closeManagement();
  }, [closeDeleteDialog, closeManagement, deleteContact, userId]);

  const firstNameRef = useRef<HTMLInputElement>();
  const lastNameRef = useRef<HTMLInputElement>();
  const noteRef = useRef<HTMLTextAreaElement>();

  const inputRef = useRef<HTMLInputElement>();
  const isSuggestRef = useRef(false);

  const handleSuggestPhoto = useCallback(() => {
    inputRef.current?.click();
    isSuggestRef.current = true;
  }, []);

  const handleSetPersonalPhoto = useCallback(() => {
    inputRef.current?.click();
    isSuggestRef.current = false;
  }, []);

  const handleResetPersonalAvatar = useCallback(() => {
    closeResetPersonalPhotoDialog();
    markProfileFieldsTouched();
    uploadContactProfilePhoto({ userId });
  }, [closeResetPersonalPhotoDialog, uploadContactProfilePhoto, userId]);

  const handleSelectAvatar = useCallback((photo: ApiAvatarUpload) => {
    markProfileFieldsTouched();
    uploadContactProfilePhoto({ userId, photo, isSuggest: isSuggestRef.current });
  }, [uploadContactProfilePhoto, userId]);

  const handleSuggestBirthday = useCallback(() => {
    openBirthdaySetupModal({ suggestForUserId: userId });
  }, [openBirthdaySetupModal, userId]);

  const handleNameKeyDown = useLastCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || e.isComposing || !isProfileFieldsTouched
      || progress === ManagementProgress.InProgress) {
      return;
    }

    e.preventDefault();
    handleProfileSave();
  });

  if (!user) {
    return undefined;
  }

  const canSetPersonalPhoto = !isUserBot(user) && user.id !== SERVICE_NOTIFICATIONS_USER_ID;
  const canSuggestBirthday = canSetPersonalPhoto && hasBirthday === false;
  const isLoading = progress === ManagementProgress.InProgress;
  const noteSymbolsLeft = contactNoteLimit - note.length;

  return (
    <div className="Management">
      <div className="custom-scroll">
        <PrivateChatInfo
          userId={user.id}
          avatarSize="jumbo"
          noStatusOrTyping
          noEmojiStatus
          withFullInfo
        />
        <Island>
          <div className="settings-edit">
            <InputText
              ref={firstNameRef}
              id="user-first-name"
              label={lang('UserInfoFirstNamePlaceholder')}
              onChange={handleFirstNameChange}
              onKeyDown={handleNameKeyDown}
              value={firstName}
              error={error === ERROR_FIRST_NAME_MISSING ? lang(ERROR_FIRST_NAME_MISSING) : undefined}
            />
            <InputText
              ref={lastNameRef}
              id="user-last-name"
              label={lang('UserInfoLastNamePlaceholder')}
              onChange={handleLastNameChange}
              onKeyDown={handleNameKeyDown}
              value={lastName}
            />
            <TextArea
              ref={noteRef}
              id="user-note"
              label={lang('UserNoteTitle')}
              onChange={handleNoteChange}
              value={note}
              maxLength={contactNoteLimit}
              maxLengthIndicator={noteSymbolsLeft.toString()}
              noReplaceNewlines
            />
          </div>
        </Island>
        <IslandDescription dir="auto">{lang('EditUserNoteHint')}</IslandDescription>
        <Island>
          <CheckboxRow dividerInset={RowDividerInset.WideCompact}>
            <Checkbox
              checked={isNotificationsEnabled}
              label={lang('Notifications')}
              subLabel={lang(isNotificationsEnabled ? 'UserInfoNotificationsEnabled' : 'UserInfoNotificationsDisabled')}
              onChange={handleNotificationChange}
            />
          </CheckboxRow>
        </Island>
        {canSetPersonalPhoto && (
          <>
            <Island>
              <Row
                before={<RowIcon name="camera-add" />}
                title={lang('UserInfoSuggestPhoto', { user: user.firstName })}
                titleClassName={styles.photoActionTitle}
                dividerInset={RowDividerInset.IconRegular}
                ripple
                onClick={handleSuggestPhoto}
              />
              <Row
                before={<RowIcon name="camera-add" />}
                title={lang('UserInfoSetCustomPhoto', { user: user.firstName })}
                titleClassName={styles.photoActionTitle}
                dividerInset={RowDividerInset.IconRegular}
                ripple
                onClick={handleSetPersonalPhoto}
              />
              {personalPhoto && (
                <Row
                  before={(
                    <RowIcon>
                      <Avatar
                        photo={notPersonalPhoto}
                        noPersonalPhoto
                        peer={user}
                        size="mini"
                        className="personal-photo"
                      />
                    </RowIcon>
                  )}
                  title={lang('UserInfoResetCustomPhoto')}
                  dividerInset={RowDividerInset.WideRegular}
                  ripple
                  onClick={openResetPersonalPhotoDialog}
                />
              )}
            </Island>
            <IslandDescription dir="auto">
              {lang('UserInfoCustomPhotoInfo', { user: user.firstName })}
            </IslandDescription>
          </>
        )}
        {canSuggestBirthday && (
          <Island>
            <Row
              before={<RowIcon name="gift" />}
              title={lang('BirthdaySuggest')}
              dividerInset={RowDividerInset.IconRegular}
              ripple
              onClick={handleSuggestBirthday}
            />
          </Island>
        )}
        <Island>
          <Row
            before={<RowIcon name="delete" />}
            title={lang('DeleteContact')}
            dividerInset={RowDividerInset.IconRegular}
            tone="destructive"
            ripple
            onClick={openDeleteDialog}
          />
        </Island>
      </div>
      <FloatingActionButton
        isShown={isProfileFieldsTouched}
        onClick={handleProfileSave}
        disabled={isLoading}
        ariaLabel={lang('Save')}
        iconName="check"
        isLoading={isLoading}
      />
      <ConfirmDialog
        isOpen={isDeleteDialogOpen}
        onClose={closeDeleteDialog}
        text={lang('AreYouSureDeleteContact')}
        confirmLabel={lang('DeleteContact')}
        confirmHandler={handleDeleteContact}
        confirmIsDestructive
      />
      <ConfirmDialog
        isOpen={isResetPersonalPhotoDialogOpen}
        onClose={closeResetPersonalPhotoDialog}
        text={lang('UserInfoResetToOriginalAlertText', { user: user.firstName })}
        confirmLabel={lang('Reset')}
        confirmHandler={handleResetPersonalAvatar}
        confirmIsDestructive
      />
      <SelectAvatar
        onChange={handleSelectAvatar}
        inputRef={inputRef}
      />
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { userId }): Complete<StateProps> => {
    const user = selectUser(global, userId);
    const chat = selectChat(global, userId);
    const userFullInfo = selectUserFullInfo(global, userId);
    const { progress } = selectTabState(global).management;
    const isMuted = chat && getIsChatMuted(chat, selectNotifyDefaults(global), selectNotifyException(global, chat.id));
    const personalPhoto = userFullInfo?.personalPhoto;
    const notPersonalPhoto = userFullInfo?.profilePhoto || userFullInfo?.fallbackPhoto;
    const noteText = userFullInfo?.note?.text;
    const contactNoteLimit = global.appConfig?.contactNoteLimit || DEFAULT_MAX_NOTE_LENGTH;
    const hasBirthday = userFullInfo && Boolean(userFullInfo.birthday);

    return {
      user, progress, isMuted, personalPhoto, notPersonalPhoto, noteText, contactNoteLimit, hasBirthday,
    };
  },
)(ManageUser));
