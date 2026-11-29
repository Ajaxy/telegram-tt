import {
  memo, useEffect, useRef, useSignal, useState,
} from '@teact';

import type { MediaTrim } from '../../../../types/mediaEditor';
import type { Signal } from '../../../../util/signals';

import { requestMeasure } from '../../../../lib/fasterdom/fasterdom';
import { animate } from '../../../../util/animation';
import buildClassName from '../../../../util/buildClassName';
import isTextInputTarget from '../../../../util/events/isTextInputTarget';
import { fetchBlob } from '../../../../util/files';
import { clamp } from '../../../../util/math';

import useDerivedSignal from '../../../../hooks/useDerivedSignal';
import useFlag from '../../../../hooks/useFlag';
import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';
import useWindow from '../../../../hooks/useWindow';
import { SPACE_CONTROL_SELECTOR } from '../hooks/useVideoPlayback';

import Button from '../../Button';
import Skeleton from '../../placeholder/Skeleton';
import TrimTimeline, { createTimelineView } from '../video/TrimTimeline';

import styles from '../MediaEditor.module.scss';

type OwnProps = {
  blobUrl?: string;
  duration: number;
  trim: MediaTrim;
  maxDuration: number;
  isHidden?: boolean;
  isInactive?: boolean;
  // With a video the music follows its playback instead of playing on its own
  getVideoTime?: Signal<number>;
  videoStart?: number;
  isVideoPlaying?: boolean;
  volume: number;
  onTrimChange: (trim: MediaTrim) => void;
  onContextMenu: (e: React.MouseEvent) => void;
};

const PEAKS_PER_SECOND = 20;
const DECODE_SAMPLE_RATE = 8000; // Hz
const SYNC_THRESHOLD = 0.25; // s

const StoryMusicTimeline = ({
  blobUrl,
  duration,
  trim,
  maxDuration,
  isHidden,
  isInactive,
  getVideoTime,
  videoStart = 0,
  isVideoPlaying,
  volume,
  onTrimChange,
  onContextMenu,
}: OwnProps) => {
  const lang = useLang();
  const renderingWindow = useWindow();
  const audioRef = useRef<HTMLAudioElement>();
  const [waveform, setWaveform] = useState<Float32Array | undefined>();
  const [view, setView] = useState(() => createTimelineView(trim.start, maxDuration));
  const [draggedTrim, setDraggedTrim] = useState<MediaTrim | undefined>();
  const [getAudioTime, setAudioTime] = useSignal(trim.start);
  const [isScrubbing, markScrubbing, unmarkScrubbing] = useFlag();
  const [isPausedByUser, setIsPausedByUser] = useState(false);
  const isSynced = Boolean(getVideoTime);
  const shownTrim = draggedTrim ?? trim;

  const getCurrentTime = useDerivedSignal(() => (
    getVideoTime
      ? clamp(shownTrim.start + getVideoTime() - videoStart, shownTrim.start, shownTrim.end)
      : getAudioTime()
  ), [getVideoTime, getAudioTime, shownTrim, videoStart]);

  useEffect(() => {
    setWaveform(undefined);
    if (!blobUrl) return undefined;

    let isActive = true;
    void loadPeaks(blobUrl).then((peaks) => {
      if (isActive) setWaveform(peaks);
    });

    return () => {
      isActive = false;
    };
  }, [blobUrl]);

  useEffect(() => {
    audioRef.current!.volume = volume;
  }, [volume]);

  const isPlaying = isSynced ? Boolean(isVideoPlaying) : !isPausedByUser;
  const shouldPlay = Boolean(blobUrl) && !isInactive && isPlaying && !isScrubbing;
  // The video time is read here and not listed as an effect dependency: a signal there restarts the effect on change
  const syncAudio = useLastCallback((audio: HTMLAudioElement) => {
    if (getVideoTime) {
      const time = trim.start + getVideoTime() - videoStart;
      // The video outlasts the fragment and plays on without the music
      if (time >= trim.end) {
        audio.pause();
        return;
      }
      if (Math.abs(audio.currentTime - time) > SYNC_THRESHOLD) audio.currentTime = time;
    } else if (audio.currentTime < trim.start || audio.currentTime >= trim.end) {
      audio.currentTime = trim.start;
    }

    if (audio.paused) void audio.play().catch(() => undefined);
    if (!getVideoTime) setAudioTime(audio.currentTime);
  });

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !shouldPlay) return undefined;

    let isActive = true;
    animate(() => {
      if (!isActive) return false;

      syncAudio(audio);
      return true;
    }, requestMeasure);

    return () => {
      isActive = false;
      audio.pause();
    };
  }, [shouldPlay, syncAudio]);

  const handleTogglePlay = useLastCallback(() => {
    setIsPausedByUser(!isPausedByUser);
  });

  const handleKeyDown = useLastCallback((e: KeyboardEvent) => {
    if (e.key !== ' ' || isTextInputTarget(e.target)) return;
    if (e.target instanceof Element && e.target.closest(SPACE_CONTROL_SELECTOR)) return;

    e.preventDefault();
    handleTogglePlay();
  });

  useEffect(() => {
    if (isSynced || isInactive) return undefined;

    renderingWindow.document.addEventListener('keydown', handleKeyDown);
    return () => renderingWindow.document.removeEventListener('keydown', handleKeyDown);
  }, [isSynced, isInactive, handleKeyDown, renderingWindow]);

  const handleSeek = useLastCallback((time: number) => {
    if (isSynced) return;

    audioRef.current!.currentTime = time;
    setAudioTime(time);
  });

  const handleTrimCommit = useLastCallback((newTrim: MediaTrim) => {
    setDraggedTrim(undefined);
    onTrimChange(newTrim);
  });

  const timeline = (
    <div className={styles.timelineWrapper} onContextMenu={onContextMenu}>
      <audio ref={audioRef} src={blobUrl} />
      {waveform ? (
        <TrimTimeline
          duration={duration}
          trim={shownTrim}
          view={view}
          waveform={waveform}
          getCurrentTime={getCurrentTime}
          canTrim
          maxTrimDuration={maxDuration}
          frameDuration={1}
          onSeek={handleSeek}
          onScrubStart={markScrubbing}
          onScrubEnd={unmarkScrubbing}
          onTrimPreview={setDraggedTrim}
          onTrimCommit={handleTrimCommit}
          onCoverChange={handleSeek}
          onViewChange={setView}
        />
      ) : (
        <Skeleton className={styles.musicSkeleton} animation="wave" />
      )}
    </div>
  );

  if (isSynced) return timeline;

  return (
    <div className={buildClassName(styles.videoControls, isHidden && styles.hidden)} inert={isHidden}>
      <Button
        round
        color="translucent"
        size="smaller"
        className={styles.videoButton}
        iconName={isPlaying ? 'pause' : 'play'}
        ariaLabel={lang(isPlaying ? 'AccActionPause' : 'AccActionPlay')}
        onClick={handleTogglePlay}
      />
      {timeline}
    </div>
  );
};

// A low sample rate keeps a long track small in memory, and the bars don't need more
async function loadPeaks(blobUrl: string) {
  const buffer = await (await fetchBlob(blobUrl)).arrayBuffer();
  const context = new OfflineAudioContext(1, 1, DECODE_SAMPLE_RATE);
  const decoded = await context.decodeAudioData(buffer).catch(() => undefined);
  if (!decoded) return new Float32Array();

  const samples = decoded.getChannelData(0);
  const size = DECODE_SAMPLE_RATE / PEAKS_PER_SECOND;
  const peaks = new Float32Array(Math.ceil(samples.length / size));
  let maxPeak = 0;
  for (let i = 0; i < samples.length; i++) {
    const index = Math.floor(i / size);
    const value = Math.abs(samples[i]);
    if (value > peaks[index]) peaks[index] = value;
    if (value > maxPeak) maxPeak = value;
  }
  if (!maxPeak) return peaks;

  return peaks.map((peak) => peak / maxPeak);
}

export default memo(StoryMusicTimeline);
