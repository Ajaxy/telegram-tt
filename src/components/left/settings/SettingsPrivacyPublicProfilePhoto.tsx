import {
  memo, useCallback, useEffect, useRef,
} from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type { ApiAvatarUpload, ApiPhoto } from '../../../api/types';

import useFlag from '../../../hooks/useFlag';
import useLang from '../../../hooks/useLang';

import Avatar from '../../common/Avatar';
import Island, { IslandDescription } from '../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import ConfirmDialog from '../../ui/ConfirmDialog';
import SelectAvatar from '../../ui/SelectAvatar';

import styles from './SettingsPrivacyPublicPhoto.module.scss';

type OwnProps = {
  currentUserId: string;
  hasCurrentUserFullInfo?: boolean;
  currentUserFallbackPhoto?: ApiPhoto;
};

const SettingsPrivacyPublicProfilePhoto = ({
  currentUserId,
  hasCurrentUserFullInfo,
  currentUserFallbackPhoto,
}: OwnProps) => {
  const {
    loadFullUser, uploadProfilePhoto, deleteProfilePhoto, showNotification,
  } = getActions();

  const lang = useLang();

  const [isDeleteFallbackPhotoModalOpen, openDeleteFallbackPhotoModal, closeDeleteFallbackPhotoModal] = useFlag(false);

  const inputRef = useRef<HTMLInputElement>();

  useEffect(() => {
    if (!hasCurrentUserFullInfo) {
      loadFullUser({ userId: currentUserId });
    }
  }, [hasCurrentUserFullInfo, currentUserId, loadFullUser]);

  const handleSelectAvatar = useCallback((photo: ApiAvatarUpload) => {
    uploadProfilePhoto({
      photo,
      isFallback: true,
    });
    showNotification({
      message: lang('PrivacyProfilePhotoPublicPhotoSuccess'),
    });
  }, [lang, showNotification, uploadProfilePhoto]);

  const handleConfirmDelete = useCallback(() => {
    closeDeleteFallbackPhotoModal();
    deleteProfilePhoto({ photo: currentUserFallbackPhoto! });
  }, [closeDeleteFallbackPhotoModal, deleteProfilePhoto, currentUserFallbackPhoto]);

  const handleOpenFileSelector = useCallback(() => {
    inputRef.current?.click();
  }, []);

  return (
    <>
      <Island>
        <Row
          before={<RowIcon name="camera-add" />}
          title={(
            <>
              <SelectAvatar
                isOwn
                onChange={handleSelectAvatar}
                inputRef={inputRef}
              />
              {lang(currentUserFallbackPhoto
                ? 'PrivacyProfilePhotoUpdatePublicPhoto' : 'PrivacyProfilePhotoSetPublicPhoto')}
            </>
          )}
          dividerInset={RowDividerInset.IconCompact}
          onClick={handleOpenFileSelector}
        />
        {currentUserFallbackPhoto && (
          <>
            <Row
              before={(
                <RowIcon>
                  <Avatar photo={currentUserFallbackPhoto} size="mini" className={styles.fallbackPhoto} />
                </RowIcon>
              )}
              title={lang(currentUserFallbackPhoto.isVideo
                ? 'PrivacyProfilePhotoRemovePublicVideo' : 'PrivacyProfilePhotoRemovePublicPhoto')}
              dividerInset={RowDividerInset.WideCompact}
              tone="destructive"
              onClick={openDeleteFallbackPhotoModal}
            />
            <ConfirmDialog
              isOpen={isDeleteFallbackPhotoModalOpen}
              onClose={closeDeleteFallbackPhotoModal}
              text={lang('PrivacyResetPhotoConfirm')}
              confirmLabel={lang('Delete')}
              confirmHandler={handleConfirmDelete}
              confirmIsDestructive
            />
          </>
        )}
      </Island>
      <IslandDescription dir={lang.isRtl ? 'rtl' : undefined}>
        {lang('PrivacyProfilePhotoPublicPhotoInfo')}
      </IslandDescription>
    </>
  );
};

export default memo(SettingsPrivacyPublicProfilePhoto);
