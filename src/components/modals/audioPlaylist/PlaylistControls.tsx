import { memo } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiAudio, ApiMessage, ApiPeer } from '../../../api/types';
import type { OrderMode, PlaybackItemRef, RepeatMode, ThreadId } from '../../../types';
import { ApiMediaFormat } from '../../../api/types';

import {
  getIsDownloading, getMediaHash, getMessageContent, isMessageLocal,
} from '../../../global/helpers';
import { getPeerTitle } from '../../../global/helpers/peers';
import {
  selectActiveDownloads, selectCanForwardMessage, selectIsMessageProtected, selectSender,
  selectTabState,
} from '../../../global/selectors';
import {
  selectCanGoNext, selectCanGoPrev, selectPlaybackMedia, selectPlaybackMessage, selectPlaybackSource,
} from '../../../global/selectors/audioPlayer';
import { getProgressSignal } from '../../../util/audioPlayback/playbackController';
import buildClassName from '../../../util/buildClassName';
import { formatMediaDuration } from '../../../util/dates/duration';
import { getOrderButtonIcon, ORDER_BUTTON_ICONS } from '../../common/helpers/playbackOrder';
import renderText from '../../common/helpers/renderText';

import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useMedia from '../../../hooks/useMedia';

import Icon from '../../common/icons/Icon';
import PlayPauseIcon from '../../common/PlayPauseIcon';
import Island from '../../gili/layout/Island';
import { useModalContext } from '../../gili/modal/Modal';
import PlayerSeekLine from '../../middle/panes/PlayerSeekLine';
import PlayerTime from '../../middle/panes/PlayerTime';
import Button from '../../ui/Button';
import DropdownMenu from '../../ui/DropdownMenu';
import MenuItem from '../../ui/MenuItem';
import MenuSeparator from '../../ui/MenuSeparator';
import Transition from '../../ui/Transition';

import styles from './AudioPlaylistModal.module.scss';

type OwnProps = {
  isPlaying: boolean;
  duration: number;
  onPlayPause: NoneToVoidFunction;
  onSeek: (time: number) => void;
};

type StateProps = {
  message?: ApiMessage;
  audio?: ApiAudio;
  sender?: ApiPeer;
  repeatMode: RepeatMode;
  orderMode: OrderMode;
  canGoNext: boolean;
  canGoPrev: boolean;
  savedMusicById?: Record<string, true>;
  isSavedMusicLoading?: boolean;
  isDownloading?: boolean;
  canForwardMessage?: boolean;
  isMessageProtected?: boolean;
  playbackItem?: PlaybackItemRef;
  savedMusicPeerId?: string;
  threadId?: ThreadId;
};

const PlaylistControls = ({
  isPlaying,
  duration,
  message,
  audio,
  sender,
  repeatMode,
  orderMode,
  canGoNext,
  canGoPrev,
  savedMusicById,
  isSavedMusicLoading,
  isDownloading,
  canForwardMessage,
  isMessageProtected,
  playbackItem,
  savedMusicPeerId,
  threadId,
  onPlayPause,
  onSeek,
}: OwnProps & StateProps) => {
  const {
    playNextTrack,
    playPreviousTrack,
    setAudioPlayerRepeatMode,
    setAudioPlayerOrderMode,
    toggleMusicInProfile,
    focusMessage,
    openForwardMenu,
    downloadMedia,
    cancelMediaDownload,
    closeAudioPlaylistModal,
  } = getActions();

  const lang = useLang();
  const isPictureInPicture = useModalContext()?.isPictureInPicture;

  const { voice, video } = message ? getMessageContent(message) : {};
  const coverBlobUrl = useMedia(audio && getMediaHash(audio, 'pictogram'), false, ApiMediaFormat.BlobUrl);

  const isMusicSaved = Boolean(audio && savedMusicById?.[audio.id]);
  const canSaveToProfile = Boolean(audio && !isMessageProtected
    && (!message || !isMessageLocal(message)) && savedMusicById);
  const canShareTrack = Boolean(audio && canForwardMessage);
  const canDownload = Boolean(audio) && (!message || (!isMessageLocal(message) && !isMessageProtected));
  const canForward = canShareTrack || Boolean(savedMusicPeerId && audio);

  const title = audio ? (audio.title || audio.fileName) : (sender && getPeerTitle(lang, sender));
  const subtitle = audio?.performer;

  const orderIcon = getOrderButtonIcon(orderMode, repeatMode);
  const totalDuration = duration || audio?.duration || 0;

  const handlePlayNext = useLastCallback(() => playNextTrack({}));
  const handlePlayPrevious = useLastCallback(() => playPreviousTrack());

  const handleRepeatListClick = useLastCallback(() => {
    setAudioPlayerRepeatMode({ repeatMode: repeatMode === 'all' ? 'none' : 'all' });
  });

  const handleRepeatSongClick = useLastCallback(() => {
    setAudioPlayerRepeatMode({ repeatMode: repeatMode === 'one' ? 'none' : 'one' });
  });

  const handleShowInChat = useLastCallback(() => {
    closeAudioPlaylistModal();
    focusMessage({ chatId: message!.chatId, threadId, messageId: message!.id });
  });

  const handleForward = useLastCallback(() => {
    closeAudioPlaylistModal();

    const isWholeMessage = playbackItem?.type === 'message' && !playbackItem.documentId;
    if (isWholeMessage) {
      openForwardMenu({ fromChatId: message!.chatId, messageIds: [message!.id] });
      return;
    }

    openForwardMenu({ fromChatId: message?.chatId || savedMusicPeerId!, audioItem: playbackItem });
  });

  const handleDownload = useLastCallback(() => {
    if (isDownloading) {
      cancelMediaDownload({ media: audio! });
    } else {
      downloadMedia({ media: audio!, originMessage: message });
    }
  });

  const handleShuffleClick = useLastCallback(() => {
    setAudioPlayerOrderMode({ orderMode: orderMode === 'shuffle' ? 'default' : 'shuffle' });
  });

  const handleReverseClick = useLastCallback(() => {
    setAudioPlayerOrderMode({ orderMode: orderMode === 'reverse' ? 'default' : 'reverse' });
  });

  const handleToggleMusicInProfile = useLastCallback(() => {
    toggleMusicInProfile({ audio: audio! });
  });

  const OrderButton = useLastCallback(({ onTrigger, isOpen }: { onTrigger: () => void; isOpen?: boolean }) => (
    <Button
      round
      color="translucent"
      className={buildClassName(
        styles.sideButton,
        'playlist-side-key',
        (orderMode !== 'default' || repeatMode !== 'none' || isOpen) && styles.sideButtonActive,
        (orderMode !== 'default' || repeatMode !== 'none' || isOpen) && 'active',
      )}
      ariaLabel={lang('AudioPlaybackOrder')}
      onClick={onTrigger}
    >
      <Transition
        name="fade"
        activeKey={ORDER_BUTTON_ICONS.indexOf(orderIcon)}
        slideClassName={styles.orderIconSlide}
        shouldCleanup
      >
        <Icon name={orderIcon} />
      </Transition>
    </Button>
  ));

  const MoreButton = useLastCallback(({ onTrigger, isOpen }: { onTrigger: () => void; isOpen?: boolean }) => (
    <Button
      round
      color="translucent"
      className={buildClassName(
        styles.sideButton, 'playlist-side-key', isOpen && styles.sideButtonActive, isOpen && 'active',
      )}
      ariaLabel={lang('AccDescrMoreOptions')}
      iconName="more"
      onClick={onTrigger}
    />
  ));

  if (!(audio || voice || video)) {
    return undefined;
  }

  return (
    <>
      <Island className={buildClassName(styles.controls, 'playlist-controls')}>
        <div className={buildClassName(styles.nowPlaying, 'playlist-now-playing')}>
          <div className={buildClassName(styles.nowPlayingCover, 'playlist-cover')}>
            {coverBlobUrl ? (
              <img src={coverBlobUrl} alt="" className={styles.trackCoverImage} draggable={false} />
            ) : (
              <Icon name="music-note" className={styles.trackCoverIcon} />
            )}
          </div>
          <div className={styles.nowPlayingInfo}>
            <div className={buildClassName(styles.nowPlayingTitle, 'playlist-title')} dir="auto">
              {renderText(title || lang('AttachAudio'))}
            </div>
            {subtitle && (
              <div className={buildClassName(styles.nowPlayingSubtitle, 'playlist-subtitle')} dir="auto">
                {renderText(subtitle)}
              </div>
            )}
          </div>
        </div>

        <div className={buildClassName(styles.seekWrapper, 'playlist-seek')}>
          <PlayerSeekLine
            duration={totalDuration}
            withThumb
            isCentered
            getProgress={getProgressSignal()}
            onSeek={onSeek}
          />
        </div>

        <div className={buildClassName(styles.times, 'playlist-times')}>
          <PlayerTime duration={totalDuration} getProgress={getProgressSignal()} />
          <span>{formatMediaDuration(totalDuration)}</span>
        </div>

        <div className={buildClassName(styles.buttonsRow, 'playlist-buttons')}>
          <DropdownMenu
            className={buildClassName(styles.orderMenu, 'with-menu-transitions')}
            withPortal
            positionX="left"
            positionY="bottom"
            trigger={OrderButton}
          >
            <MenuItem
              icon="shuffle"
              className={orderMode === 'shuffle' ? styles.menuItemSelected : undefined}
              onClick={handleShuffleClick}
            >
              {lang('AudioShuffleList')}
            </MenuItem>
            <MenuItem
              icon="order"
              className={orderMode === 'reverse' ? styles.menuItemSelected : undefined}
              onClick={handleReverseClick}
            >
              {lang('AudioReverseOrder')}
            </MenuItem>
            <MenuSeparator />
            <MenuItem
              icon="repeat"
              className={repeatMode === 'all' ? styles.menuItemSelected : undefined}
              onClick={handleRepeatListClick}
            >
              {lang('AudioRepeatList')}
            </MenuItem>
            <MenuItem
              icon="repeat-one"
              className={repeatMode === 'one' ? styles.menuItemSelected : undefined}
              onClick={handleRepeatSongClick}
            >
              {lang('AudioRepeatSong')}
            </MenuItem>
          </DropdownMenu>

          <Button
            round
            color="translucent"
            className={buildClassName(styles.transportButton, 'playlist-key')}
            disabled={!canGoPrev}
            onClick={handlePlayPrevious}
            ariaLabel={lang('AudioPlayerPrevious')}
            iconName="skip-previous"
          />
          <Button
            round
            color="translucent"
            className={buildClassName(styles.transportButton, styles.playButton, 'playlist-key', 'playlist-play-key')}
            autoFocus={isPictureInPicture}
            onClick={onPlayPause}
            ariaLabel={lang(isPlaying ? 'AudioPause' : 'AudioPlay')}
          >
            <PlayPauseIcon isPlaying={isPlaying} />
          </Button>
          <Button
            round
            color="translucent"
            className={buildClassName(styles.transportButton, 'playlist-key')}
            disabled={!canGoNext}
            onClick={handlePlayNext}
            ariaLabel={lang('AudioPlayerNext')}
            iconName="skip-next"
          />

          <DropdownMenu
            className={buildClassName(styles.orderMenu, 'with-menu-transitions')}
            withPortal
            positionX="right"
            positionY="bottom"
            trigger={MoreButton}
          >
            {message && (
              <MenuItem icon="eye-outline" onClick={handleShowInChat}>
                {lang('AudioShowInChat')}
              </MenuItem>
            )}
            {canForward && (
              <MenuItem icon="forward" onClick={handleForward}>
                {lang('Forward')}
              </MenuItem>
            )}
            {canDownload && (
              <MenuItem icon="download" onClick={handleDownload}>
                {lang(isDownloading ? 'ContextCancelDownload' : 'MediaDownload')}
              </MenuItem>
            )}
          </DropdownMenu>
        </div>

      </Island>
      {canSaveToProfile && !isPictureInPicture && (
        <Button
          className={buildClassName(styles.profileButton, 'playlist-profile-button')}
          disabled={isSavedMusicLoading}
          onClick={handleToggleMusicInProfile}
        >
          <Transition
            name="fade"
            activeKey={isMusicSaved ? 1 : 0}
            slideClassName={styles.profileButtonSlide}
            shouldCleanup
          >
            {!isMusicSaved && <Icon name="profile-music" className={styles.profileButtonIcon} />}
            {lang(isMusicSaved ? 'AudioRemoveFromProfile' : 'AudioAddToProfile')}
          </Transition>
        </Button>
      )}
    </>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const { activeItem } = selectTabState(global).audioPlayer;
    const message = selectPlaybackMessage(global, activeItem);
    const playbackMedia = selectPlaybackMedia(global, activeItem);
    const audio = playbackMedia?.mediaType === 'audio' ? playbackMedia : undefined;
    const source = selectPlaybackSource(global);

    return {
      message,
      audio,
      sender: message && selectSender(global, message),
      repeatMode: global.audioPlayer.repeatMode,
      orderMode: global.audioPlayer.orderMode,
      canGoNext: selectCanGoNext(global),
      canGoPrev: selectCanGoPrev(global),
      savedMusicById: global.users.savedMusicById,
      isSavedMusicLoading: global.users.isSavedMusicLoading,
      isDownloading: audio && getIsDownloading(selectActiveDownloads(global), audio),
      canForwardMessage: message && selectCanForwardMessage(global, message),
      isMessageProtected: selectIsMessageProtected(global, message),
      playbackItem: activeItem,
      savedMusicPeerId: source?.type === 'savedMusic' ? source.peerId : undefined,
      threadId: source?.type === 'chat' ? source.threadId : undefined,
    };
  },
)(PlaylistControls));
