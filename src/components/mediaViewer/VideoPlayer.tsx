import {
  memo, useEffect, useRef, useSignal, useState,
} from '../../lib/teact/teact';
import { getActions } from '../../global';

import type { ApiDimensions, StoryboardInfo } from '../../api/types';

import { IS_IOS, IS_TOUCH_ENV, IS_YA_BROWSER } from '../../util/browser/windowEnvironment';
import getPointerPosition from '../../util/events/getPointerPosition';
import { getIsKeyboardShortcut } from '../../util/keyboardShortcuts';
import { clamp } from '../../util/math';
import safePlay from '../../util/safePlay';
import stopEvent from '../../util/stopEvent';

import useUnsupportedMedia from '../../hooks/media/useUnsupportedMedia';
import useAppLayout from '../../hooks/useAppLayout';
import useBuffering from '../../hooks/useBuffering';
import useCurrentTimeSignal from '../../hooks/useCurrentTimeSignal';
import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';
import usePictureInPicture from '../../hooks/usePictureInPicture';
import useShowTransitionDeprecated from '../../hooks/useShowTransitionDeprecated';
import useVideoCleanup from '../../hooks/useVideoCleanup';
import useFullscreen from '../../hooks/window/useFullscreen';
import useControlsSignal, { isMouseInsideControls, registerPlayerElement } from './hooks/useControlsSignal';
import useVideoWaitingSignal from './hooks/useVideoWaitingSignal';

import Button from '../ui/Button';
import ProgressSpinner from '../ui/ProgressSpinner';
import VideoPlayerControls from './VideoPlayerControls';

import './VideoPlayer.scss';

type OwnProps = {
  url?: string;
  storyboardInfo?: StoryboardInfo;
  isGif?: boolean;
  posterData?: string;
  posterSize?: ApiDimensions;
  loadProgress?: number;
  fileSize: number;
  isMediaViewerOpen?: boolean;
  noPlay?: boolean;
  volume: number;
  isMuted: boolean;
  isHidden?: boolean;
  playbackRate: number;
  isProtected?: boolean;
  shouldCloseOnClick?: boolean;
  isForceMobileVersion?: boolean;
  isClickDisabled?: boolean;
  isSponsoredMessage?: boolean;
  timestamp?: number;
  handleSponsoredClick?: (isFromMedia?: boolean) => void;
  onClose: (e: React.MouseEvent<HTMLElement, MouseEvent>) => void;
  onVideoSizeLoad?: (size: ApiDimensions) => void;
};

const MAX_LOOP_DURATION = 30; // Seconds
const MIN_READY_STATE = 4;
const REWIND_STEP = 5; // Seconds

const VideoPlayer = ({
  url,
  storyboardInfo,
  isGif,
  posterData,
  posterSize,
  loadProgress,
  fileSize,
  isMediaViewerOpen,
  noPlay,
  volume,
  isMuted,
  playbackRate,
  isForceMobileVersion,
  shouldCloseOnClick,
  isProtected,
  isClickDisabled,
  isSponsoredMessage,
  timestamp,
  handleSponsoredClick,
  onClose,
  onVideoSizeLoad,
}: OwnProps) => {
  const {
    setMediaViewerVolume,
    setMediaViewerMuted,
    setMediaViewerPlaybackRate,
    setMediaViewerHidden,
  } = getActions();
  const lang = useLang();

  const rootRef = useRef<HTMLDivElement>();
  const videoRef = useRef<HTMLVideoElement>();
  const [isPlaying, setIsPlaying] = useState(!IS_TOUCH_ENV || !IS_IOS);
  const [isFullscreen, setFullscreen, exitFullscreen] = useFullscreen(videoRef, setIsPlaying);
  const { isMobile } = useAppLayout();
  const duration = videoRef.current?.duration || 0;
  const isLooped = isGif || duration <= MAX_LOOP_DURATION;

  const handleEnterFullscreen = useLastCallback(() => {
    // Yandex browser doesn't support PIP when video is hidden
    if (IS_YA_BROWSER) return;
    setMediaViewerHidden({ isHidden: true });
  });

  const handleLeaveFullscreen = useLastCallback(() => {
    if (IS_YA_BROWSER) return;
    setMediaViewerHidden({ isHidden: false });
  });

  const [
    isPictureInPictureSupported,
    enterPictureInPicture,
    isInPictureInPicture,
  ] = usePictureInPicture(videoRef, handleEnterFullscreen, handleLeaveFullscreen);

  const [, toggleControls, lockControls] = useControlsSignal();
  const [getIsSeeking, setIsSeeking] = useSignal(false);
  const lastMousePositionRef = useRef<{ x: number; y: number }>();

  useEffect(() => {
    const updateMousePosition = (e: MouseEvent | TouchEvent) => {
      lastMousePositionRef.current = getPointerPosition(e);
    };

    const clearMousePosition = () => {
      lastMousePositionRef.current = undefined;
    };

    window.addEventListener('mousemove', updateMousePosition);
    window.addEventListener('touchmove', updateMousePosition);
    document.documentElement.addEventListener('mouseleave', clearMousePosition);

    return () => {
      window.removeEventListener('mousemove', updateMousePosition);
      window.removeEventListener('touchmove', updateMousePosition);
      document.documentElement.removeEventListener('mouseleave', clearMousePosition);
    };
  }, []);

  useEffect(() => {
    registerPlayerElement(videoRef.current, () => lastMousePositionRef.current);
    return () => registerPlayerElement(undefined);
  }, []);

  const checkMousePositionAndToggleControls = useLastCallback((clientX: number, clientY: number) => {
    const bounds = videoRef.current?.getBoundingClientRect();
    if (!bounds) return;
    const isOutsideVideo = clientX <= bounds.left || clientX >= bounds.right
      || clientY <= bounds.top || clientY >= bounds.bottom;
    if (isOutsideVideo && !getIsSeeking() && !isMouseInsideControls()) {
      toggleControls(false);
    }
  });

  const handleVideoMove = useLastCallback(() => {
    toggleControls(true, true);
  });

  const handleVideoLeave = useLastCallback((e) => {
    checkMousePositionAndToggleControls(e.clientX, e.clientY);
  });

  const handleWindowMouseMove = useLastCallback((e: MouseEvent) => {
    if (rootRef.current?.contains(e.target as Node)) return;
    checkMousePositionAndToggleControls(e.clientX, e.clientY);
  });

  const shouldToggleControls = !IS_TOUCH_ENV && !isForceMobileVersion;

  useEffect(() => {
    if (!shouldToggleControls) return undefined;

    window.addEventListener('mousemove', handleWindowMouseMove);
    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
    };
  }, [shouldToggleControls]);

  const handleSeekingChange = useLastCallback((isSeeking: boolean) => {
    setIsSeeking(isSeeking);
    if (!isSeeking && lastMousePositionRef.current) {
      const { x, y } = lastMousePositionRef.current;
      checkMousePositionAndToggleControls(x, y);
    }
  });

  const {
    isReady, isBuffered, bufferedRanges, bufferingHandlers, bufferedProgress,
  } = useBuffering();
  const isUnsupported = useUnsupportedMedia(videoRef, undefined, !url);

  const {
    shouldRender: shouldRenderSpinner,
    transitionClassNames: spinnerClassNames,
  } = useShowTransitionDeprecated(
    !isBuffered && !isUnsupported, undefined, undefined, 'slow',
  );
  const {
    shouldRender: shouldRenderPlayButton,
    transitionClassNames: playButtonClassNames,
  } = useShowTransitionDeprecated(
    IS_IOS && !isPlaying && !shouldRenderSpinner && !isUnsupported, undefined, undefined, 'slow',
  );

  const [, setCurrentTime] = useCurrentTimeSignal();
  const [, setIsVideoWaiting] = useVideoWaitingSignal();

  useEffect(() => {
    lockControls(shouldRenderSpinner);
  }, [lockControls, shouldRenderSpinner]);

  useEffect(() => {
    if (noPlay || !isMediaViewerOpen || isUnsupported) {
      videoRef.current!.pause();
    } else if (url && !IS_TOUCH_ENV) {
      // Chrome does not automatically start playing when `url` becomes available (even with `autoPlay`),
      // so we force it here. Contrary, iOS does not allow to call `play` without mouse event,
      // so we need to use `autoPlay` instead to allow pre-buffering.
      safePlay(videoRef.current!);
    }
  }, [noPlay, isMediaViewerOpen, url, setMediaViewerMuted, isUnsupported]);

  useEffect(() => {
    videoRef.current!.volume = volume;
  }, [volume]);

  useEffect(() => {
    videoRef.current!.playbackRate = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    if (!timestamp) return;
    videoRef.current!.currentTime = timestamp;
    setCurrentTime(timestamp);
  }, [setCurrentTime, timestamp]);

  const togglePlayState = useLastCallback((e: React.MouseEvent<HTMLElement, MouseEvent> | KeyboardEvent) => {
    e.stopPropagation();
    if (isPlaying) {
      videoRef.current!.pause();
      setIsPlaying(false);
    } else {
      safePlay(videoRef.current!);
      setIsPlaying(true);
    }
  });

  const handleClick = useLastCallback((e: React.MouseEvent<HTMLVideoElement, MouseEvent>) => {
    if (isSponsoredMessage) {
      handleSponsoredClick?.(true);
      onClose(e);
    }
    if (isClickDisabled) {
      return;
    }
    if (shouldCloseOnClick) {
      onClose(e);
    } else {
      togglePlayState(e);
    }
  });

  useVideoCleanup(videoRef, bufferingHandlers);

  const handleTimeUpdate = useLastCallback((e: React.SyntheticEvent<HTMLVideoElement>) => {
    const video = e.currentTarget;
    if (video.readyState >= MIN_READY_STATE) {
      setIsVideoWaiting(false);
      setCurrentTime(video.currentTime);
    }
    if (!isLooped && video.currentTime === video.duration) {
      setCurrentTime(0);
      setIsPlaying(false);
    }
  });

  const handleEnded = useLastCallback(() => {
    if (isLooped) return;
    setCurrentTime(0);
    setIsPlaying(false);
    toggleControls(true, true);
  });

  const handleFullscreenChange = useLastCallback(() => {
    if (isFullscreen && exitFullscreen) {
      exitFullscreen();
    } else if (!isFullscreen && setFullscreen) {
      setFullscreen();
    }
  });

  const handleSeek = useLastCallback((position: number) => {
    videoRef.current!.currentTime = position;
  });

  const handleVolumeChange = useLastCallback((newVolume: number) => {
    setMediaViewerVolume({ volume: newVolume / 100 });
  });

  const handleVolumeMuted = useLastCallback(() => {
    // Browser requires explicit user interaction to keep video playing after unmuting
    videoRef.current!.muted = !videoRef.current!.muted;
    setMediaViewerMuted({ isMuted: !isMuted });
  });

  const handlePlaybackRateChange = useLastCallback((newPlaybackRate: number) => {
    setMediaViewerPlaybackRate({ playbackRate: newPlaybackRate });
  });

  useEffect(() => {
    if (!isMediaViewerOpen) return undefined;
    const rewind = (dir: number) => {
      const video = videoRef.current!;
      const newTime = clamp(video.currentTime + dir * REWIND_STEP, 0, video.duration);
      if (Number.isFinite(newTime)) {
        video.currentTime = newTime;
        setCurrentTime(newTime);
        toggleControls(true, true);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isInPictureInPicture) return;

      if (getIsKeyboardShortcut(e, 'toggleVideoPlayback')) {
        e.preventDefault();
        togglePlayState(e);
      } else if (getIsKeyboardShortcut(e, 'seekVideo')) {
        e.preventDefault();
        rewind(e.key === 'ArrowLeft' ? -1 : 1);
      } else if (getIsKeyboardShortcut(e, 'seekFullscreenVideo')) {
        e.preventDefault();
        if (isFullscreen) rewind(e.key === 'ArrowLeft' ? -1 : 1);
      }
    };

    // A fullscreen video has native controls that toggle playback on the same keys,
    // so the event is handled in the capture phase and never reaches them
    document.addEventListener('keydown', handleKeyDown, isFullscreen);

    return () => {
      document.removeEventListener('keydown', handleKeyDown, isFullscreen);
    };
  }, [togglePlayState, isMediaViewerOpen, isFullscreen, isInPictureInPicture, setCurrentTime, toggleControls]);

  const handleLoadedMetadata = useLastCallback(() => {
    const { videoWidth: width, videoHeight: height } = videoRef.current!;
    if (width && height) onVideoSizeLoad?.({ width, height });
  });

  const wrapperStyle = posterSize && `width: ${posterSize.width}px; height: ${posterSize.height}px`;
  const videoStyle = `background-image: url(${posterData})`;

  return (
    <div
      ref={rootRef}
      className="VideoPlayer"
      onMouseMove={shouldToggleControls ? handleVideoMove : undefined}
      onMouseLeave={shouldToggleControls ? handleVideoLeave : undefined}
    >
      <div
        style={wrapperStyle}
      >
        {isProtected && (
          <div
            onContextMenu={stopEvent}
            onDoubleClick={!IS_TOUCH_ENV ? handleFullscreenChange : undefined}
            onClick={!isMobile ? togglePlayState : undefined}
            className="protector"
          />
        )}
        <video
          ref={videoRef}
          autoPlay={IS_TOUCH_ENV}
          controlsList="nodownload"
          playsInline
          loop={isLooped}
          // This is to force autoplaying on mobiles
          muted={isGif || isMuted}
          id="media-viewer-video"
          style={videoStyle}
          onLoadedMetadata={handleLoadedMetadata}
          onWaiting={() => setIsVideoWaiting(true)}
          onPlay={() => setIsPlaying(true)}
          onEnded={handleEnded}
          onClick={!isMobile && !isFullscreen ? handleClick : undefined}
          onDoubleClick={!IS_TOUCH_ENV ? handleFullscreenChange : undefined}

          {...bufferingHandlers}
          onPause={(e) => {
            setIsPlaying(false);
            bufferingHandlers.onPause(e);
          }}
          onTimeUpdate={handleTimeUpdate}
          src={url}
        />
      </div>
      {shouldRenderPlayButton && (
        <Button round className={`play-button ${playButtonClassNames}`} onClick={togglePlayState} iconName="play" />
      )}
      {shouldRenderSpinner && (
        <div className={['spinner-container', spinnerClassNames].join(' ')}>
          {!isBuffered && <div className="buffering">{lang('VideoPlayerBuffering')}</div>}
          <ProgressSpinner
            size="xl"
            progress={isBuffered ? 1 : loadProgress}
            onClick={onClose}
          />
        </div>
      )}
      {!isGif && !isSponsoredMessage && !isUnsupported && (
        <VideoPlayerControls
          storyboardInfo={storyboardInfo}
          isPlaying={isPlaying}
          bufferedRanges={bufferedRanges}
          bufferedProgress={bufferedProgress}
          isBuffered={isBuffered}
          isFullscreenSupported={Boolean(setFullscreen)}
          isPictureInPictureSupported={isPictureInPictureSupported}
          isFullscreen={isFullscreen}
          fileSize={fileSize}
          duration={duration}
          isReady={isReady}
          isForceMobileVersion={isForceMobileVersion}
          onSeek={handleSeek}
          onChangeFullscreen={handleFullscreenChange}
          onPictureInPictureChange={enterPictureInPicture}
          onPlayPause={togglePlayState}
          volume={volume}
          playbackRate={playbackRate}
          isMuted={isMuted}
          onVolumeClick={handleVolumeMuted}
          onVolumeChange={handleVolumeChange}
          onPlaybackRateChange={handlePlaybackRateChange}
          onSeekingChange={handleSeekingChange}
        />
      )}
    </div>
  );
};

export default memo(VideoPlayer);
