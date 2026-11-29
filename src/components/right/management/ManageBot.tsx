import {
  memo, useEffect, useMemo, useState,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiAvatarUpload, ApiPhoto, ApiUser } from '../../../api/types';
import { ManagementProgress } from '../../../types';

import {
  getChatAvatarHash, getMainUsername, getUserFirstOrLastName,
} from '../../../global/helpers';
import {
  selectBot,
  selectPeerAvatarPhoto,
  selectTabState,
  selectUserFullInfo,
} from '../../../global/selectors';
import { selectCurrentLimit } from '../../../global/selectors/limits';
import renderText from '../../common/helpers/renderText';

import useFlag from '../../../hooks/useFlag';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Island, { IslandDescription } from '../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import AvatarEditable from '../../ui/AvatarEditable';
import FloatingActionButton from '../../ui/FloatingActionButton';
import InputText from '../../ui/InputText';
import TextArea from '../../ui/TextArea';

import './Management.scss';

type OwnProps = {
  userId: string;
  onClose: NoneToVoidFunction;
  isActive: boolean;
};

type StateProps = {
  userId?: string;
  user?: ApiUser;
  currentAvatarPhoto?: ApiPhoto;
  currentBio?: string;
  progress?: ManagementProgress;
  maxBioLength: number;
};

const ERROR_NAME_MISSING = 'BotNameRequired';

const ManageBot = ({
  userId,
  user,
  currentAvatarPhoto,
  progress,
  currentBio,
  isActive,
  maxBioLength,
  onClose,
}: OwnProps & StateProps) => {
  const {
    setBotInfo,
    uploadProfilePhoto,
    startBotFatherConversation,
  } = getActions();

  const [isFieldTouched, markFieldTouched, unmarkProfileTouched] = useFlag(false);
  const [isAvatarTouched, markAvatarTouched, unmarkAvatarTouched] = useFlag(false);
  const [error, setError] = useState<string | undefined>();
  const lang = useLang();

  const username = useMemo(() => (user ? getMainUsername(user) : undefined), [user]);

  useHistoryBack({
    isActive,
    onBack: onClose,
  });

  const currentName = user ? getUserFirstOrLastName(lang, user) : '';

  const [photo, setPhoto] = useState<ApiAvatarUpload | undefined>();
  const [name, setName] = useState(currentName || '');
  const [bio, setBio] = useState(currentBio || '');

  const currentAvatarHash = user && getChatAvatarHash(user);

  useEffect(() => {
    unmarkProfileTouched();
    unmarkAvatarTouched();
  }, [userId]);

  useEffect(() => {
    setName(currentName || '');
    setBio(currentBio || '');
  }, [currentName, currentBio, user]);

  useEffect(() => {
    setPhoto(undefined);
  }, [currentAvatarHash]);

  useEffect(() => {
    if (progress === ManagementProgress.Complete) {
      unmarkProfileTouched();
      unmarkAvatarTouched();
      setError(undefined);
    }
  }, [progress]);

  const handleNameChange = useLastCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setName(e.target.value);
    markFieldTouched();

    if (error === ERROR_NAME_MISSING) {
      setError(undefined);
    }
  });

  const handleBioChange = useLastCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setBio(e.target.value);
    markFieldTouched();
  });

  const handlePhotoChange = useLastCallback((newPhoto: ApiAvatarUpload) => {
    setPhoto(newPhoto);
    markAvatarTouched();
  });

  const handleProfileSave = useLastCallback(() => {
    const trimmedName = name.trim();
    const trimmedBio = bio.trim();

    if (!trimmedName.length) {
      setError(ERROR_NAME_MISSING);
      return;
    }

    setBotInfo({
      ...(isFieldTouched && {
        bot: user,
        name: trimmedName,
        description: trimmedBio,
      }),
    });

    if (photo) {
      uploadProfilePhoto({
        photo,
        bot: user,
      });
    }
  });

  const handleChangeEditIntro = useLastCallback(() => {
    startBotFatherConversation({ param: `${username}-intro` });
  });

  const handleChangeEditCommands = useLastCallback(() => {
    startBotFatherConversation({ param: `${username}-commands` });
  });

  const handleChangeSettings = useLastCallback(() => {
    startBotFatherConversation({ param: username! });
  });

  if (!user) {
    return undefined;
  }

  const isLoading = progress === ManagementProgress.InProgress;

  return (
    <div className="Management">
      <div className="custom-scroll">
        <Island>
          <AvatarEditable
            currentAvatarHash={currentAvatarHash}
            currentAvatarPhoto={currentAvatarPhoto}
            onChange={handlePhotoChange}
            title={lang('ChatSetPhotoOrVideo')}
            isLoading={isLoading}
          />
          <InputText
            id="user-name"
            label={lang('PaymentCheckoutName')}
            onChange={handleNameChange}
            value={name}
            error={error === ERROR_NAME_MISSING ? lang(ERROR_NAME_MISSING) : undefined}
            teactExperimentControlled
          />
          <TextArea
            value={bio}
            onChange={handleBioChange}
            label={lang('DescriptionPlaceholder')}
            disabled={isLoading}
            maxLength={maxBioLength}
            maxLengthIndicator={maxBioLength ? (maxBioLength - bio.length).toString() : undefined}
          />
        </Island>
        <Island>
          <div className="dialog-buttons">
            <Row
              before={<RowIcon name="bot-commands-filled" />}
              title={lang('BotEditIntro')}
              dividerInset={RowDividerInset.IconRegular}
              ripple
              onClick={handleChangeEditIntro}
            />
            <Row
              before={<RowIcon name="bot-command" />}
              title={lang('BotEditCommands')}
              dividerInset={RowDividerInset.IconRegular}
              ripple
              onClick={handleChangeEditCommands}
            />
            <Row
              before={<RowIcon name="bots" />}
              title={lang('BotChangeSettings')}
              dividerInset={RowDividerInset.IconRegular}
              ripple
              onClick={handleChangeSettings}
            />
            <IslandDescription>
              {renderText(lang('BotManageInfo'), ['links'])}
            </IslandDescription>
          </div>
        </Island>
      </div>
      <FloatingActionButton
        isShown={isFieldTouched || isAvatarTouched}
        onClick={handleProfileSave}
        disabled={isLoading}
        ariaLabel={lang('Save')}
        iconName="check"
        isLoading={isLoading}
      />
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { userId }): Complete<StateProps> => {
    const user = selectBot(global, userId);
    const userFullInfo = selectUserFullInfo(global, userId);
    const { progress } = selectTabState(global).management;
    const maxBioLength = selectCurrentLimit(global, 'aboutLength');

    return {
      userId,
      user,
      currentAvatarPhoto: selectPeerAvatarPhoto(global, userId),
      progress,
      currentBio: userFullInfo?.bio,
      maxBioLength,
    };
  },
)(ManageBot));
