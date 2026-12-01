import {
  memo, useEffect, useLayoutEffect,
  useMemo,
  useRef,
  useSignal,
} from '../../lib/teact/teact';

import type { StoryboardInfo } from '../../api/types';
import type { BufferedRange } from '../../hooks/useBuffering';
import type { IconName } from '../../types/icons';

import { IS_IOS, IS_TOUCH_ENV } from '../../util/browser/windowEnvironment';
import buildClassName from '../../util/buildClassName';
import { formatMediaDuration } from '../../util/dates/duration';

import useAppLayout from '../../hooks/useAppLayout';
import useCurrentTimeSignal from '../../hooks/useCurrentTimeSignal';
import useDerivedState from '../../hooks/useDerivedState';
import useFlag from '../../hooks/useFlag';
import useKeyboardShortcutHint from '../../hooks/useKeyboardShortcutHint';
import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';
import useControlsSignal, { isMouseInsideControls, registerControlsElement } from './hooks/useControlsSignal';

import AnimatedFileSize from '../common/AnimatedFileSize';
import Button from '../ui/Button';
import Menu from '../ui/Menu';
import MenuItem from '../ui/MenuItem';
import RangeSlider from '../ui/RangeSlider';
import SeekLine from './SeekLine';

import './VideoPlayerControls.scss';

type OwnProps = {
  storyboardInfo?: StoryboardInfo;
  bufferedRanges: BufferedRange[];
  bufferedProgress: number;
  duration: number;
  isReady: boolean;
  fileSize: number;
  isForceMobileVersion?: boolean;
  isPlaying: boolean;
  isFullscreenSupported: boolean;
  isPictureInPictureSupported: boolean;
  isFullscreen: boolean;
  isBuffered: boolean;
  volume: number;
  isMuted: boolean;
  playbackRate: number;
  onChangeFullscreen: (e: React.MouseEvent<HTMLButtonElement, MouseEvent>) => void;
  onPictureInPictureChange?: () => void;
  onVolumeClick: () => void;
  onVolumeChange: (volume: number) => void;
  onPlaybackRateChange: (playbackRate: number) => void;
  onPlayPause: (e: React.MouseEvent<HTMLButtonElement, MouseEvent>) => void;
  onSeek: (position: number) => void;
  onSeekingChange: (isSeeking: boolean) => void;
};

const stopEvent = (e: React.MouseEvent<HTMLElement>) => {
  e.stopPropagation();
};

const PLAYBACK_RATES = [
  0.5,
  1,
  1.5,
  2,
];

const HIDE_CONTROLS_TIMEOUT_MS = 3000;

const VideoPlayerControls = ({
  storyboardInfo,
  bufferedRanges,
  bufferedProgress,
  duration,
  isReady,
  fileSize,
  isForceMobileVersion,
  isPlaying,
  isFullscreenSupported,
  isFullscreen,
  isBuffered,
  volume,
  isMuted,
  playbackRate,
  isPictureInPictureSupported,
  onChangeFullscreen,
  onVolumeClick,
  onVolumeChange,
  onPlaybackRateChange,
  onPictureInPictureChange,
  onPlayPause,
  onSeek,
  onSeekingChange,
}: OwnProps) => {
  const lang = useLang();
  const playLabel = useKeyboardShortcutHint(
    lang(isPlaying ? 'AccActionPause' : 'AccActionPlay'), 'toggleVideoPlayback',
  );
  const [isPlaybackMenuOpen, openPlaybackMenu, closePlaybackMenu] = useFlag();
  const [getCurrentTime] = useCurrentTimeSignal();
  const currentTime = useDerivedState(() => Math.trunc(getCurrentTime()), [getCurrentTime]);
  const [getIsSeeking, setIsSeeking] = useSignal(false);

  const rootRef = useRef<HTMLDivElement>();
  const closeTimeoutRef = useRef<number | undefined>();

  const { isMobile } = useAppLayout();
  const [getIsVisible, setVisibility] = useControlsSignal();
  const isVisible = useDerivedState(getIsVisible);

  useEffect(() => {
    registerControlsElement(rootRef.current);
    return () => registerControlsElement(undefined);
  }, []);

  useEffect(() => {
    if (!isVisible || !isPlaying || isPlaybackMenuOpen || getIsSeeking()) {
      if (closeTimeoutRef.current) window.clearTimeout(closeTimeoutRef.current);
      return undefined;
    }
    const scheduleHide = () => {
      closeTimeoutRef.current = window.setTimeout(() => {
        // Keep controls while the mouse is over them
        if (isMouseInsideControls()) {
          scheduleHide();
          return;
        }
        setVisibility(false);
      }, HIDE_CONTROLS_TIMEOUT_MS);
    };
    const restartHide = () => {
      window.clearTimeout(closeTimeoutRef.current);
      scheduleHide();
    };
    scheduleHide();
    if (!IS_TOUCH_ENV) window.addEventListener('mousemove', restartHide);
    window.addEventListener('keydown', restartHide);
    return () => {
      if (closeTimeoutRef.current) window.clearTimeout(closeTimeoutRef.current);
      window.removeEventListener('mousemove', restartHide);
      window.removeEventListener('keydown', restartHide);
    };
  }, [isPlaying, isVisible, setVisibility, isPlaybackMenuOpen, getIsSeeking]);

  useLayoutEffect(() => {
    if (isVisible) {
      document.body.classList.add('video-controls-visible');
    } else {
      document.body.classList.remove('video-controls-visible');
    }
    return () => {
      document.body.classList.remove('video-controls-visible');
    };
  }, [isVisible]);

  useEffect(() => {
    if (!isVisible) {
      closePlaybackMenu();
    }
  }, [closePlaybackMenu, isVisible]);

  const handleSeek = useLastCallback((position: number) => {
    setIsSeeking(false);
    onSeek(position);
    onSeekingChange(false);
  });

  const handleSeekStart = useLastCallback(() => {
    setIsSeeking(true);
    onSeekingChange(true);
  });

  const volumeIcon: IconName = useMemo(() => {
    if (volume === 0 || isMuted) return 'muted';
    if (volume < 0.3) return 'volume-1';
    if (volume < 0.6) return 'volume-2';
    return 'speaker';
  }, [volume, isMuted]);

  return (
    <div
      ref={rootRef}
      className={buildClassName('VideoPlayerControls', isForceMobileVersion && 'mobile', isVisible && 'active')}
      onClick={stopEvent}
    >
      <SeekLine
        storyboardInfo={storyboardInfo}
        duration={duration}
        isReady={isReady}
        isPlaying={isPlaying}
        bufferedRanges={bufferedRanges}
        playbackRate={playbackRate}
        onSeek={handleSeek}
        onSeekStart={handleSeekStart}
        isActive={isVisible}
      />
      <div className="buttons">
        <Button
          ariaLabel={playLabel}
          size="tiny"
          ripple={!isMobile}
          color="translucent-white"
          className="play"
          round
          onClick={onPlayPause}
          iconName={isPlaying ? 'pause' : 'play'}
        />
        <Button
          ariaLabel={lang('PlayerVolume')}
          size="tiny"
          color="translucent-white"
          className="volume"
          round
          onClick={onVolumeClick}
          iconName={volumeIcon}
        />
        {!IS_IOS && (
          <RangeSlider bold className="volume-slider" value={isMuted ? 0 : volume * 100} onChange={onVolumeChange} />
        )}
        {renderTime(currentTime, duration)}
        {!isBuffered && (
          <div className="player-file-size">
            <AnimatedFileSize size={fileSize} progress={bufferedProgress} />
          </div>
        )}
        <div className="spacer" />
        <Button
          ariaLabel={lang('PlayerPlaybackRate')}
          size="tiny"
          color="translucent-white"
          className="playback-rate"
          round
          onClick={openPlaybackMenu}
        >
          {`${playbackRate}x`}
        </Button>
        {isPictureInPictureSupported && (
          <Button
            ariaLabel={lang('VideoPlayerPictureInPicture')}
            size="tiny"
            color="translucent-white"
            className="fullscreen"
            round
            onClick={onPictureInPictureChange}
            iconName="pip"
          />
        )}
        {isFullscreenSupported && (
          <Button
            ariaLabel={lang('VideoPlayerFullscreen')}
            size="tiny"
            color="translucent-white"
            className="fullscreen"
            round
            onClick={onChangeFullscreen}
            iconName={isFullscreen ? 'smallscreen' : 'fullscreen'}
          />
        )}
      </div>
      <Menu
        isOpen={isPlaybackMenuOpen}
        className={buildClassName(
          'playback-rate-menu',
          !isFullscreenSupported && 'no-fullscreen',
          !isPictureInPictureSupported && 'no-pip',
        )}
        positionX="right"
        positionY="bottom"
        autoClose
        onClose={closePlaybackMenu}
      >
        {PLAYBACK_RATES.map((rate) => (

          <MenuItem disabled={playbackRate === rate} onClick={() => onPlaybackRateChange(rate)}>
            {`${rate}x`}
          </MenuItem>
        ))}
      </Menu>
    </div>
  );
};

function renderTime(currentTime: number, duration: number) {
  return (
    <div className="player-time">
      {`${formatMediaDuration(currentTime)} / ${formatMediaDuration(duration)}`}
    </div>
  );
}

export default memo(VideoPlayerControls);
