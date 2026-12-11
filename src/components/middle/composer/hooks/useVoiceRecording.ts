import { useEffect, useRef, useState } from '../../../../lib/teact/teact';
import { getActions } from '../../../../global';

import { IS_SAFARI, IS_VOICE_RECORDING_SUPPORTED } from '../../../../util/browser/windowEnvironment';
import { createCallbackManager } from '../../../../util/callbacks';
import captureEscKeyListener from '../../../../util/captureEscKeyListener';
import * as voiceRecording from '../../../../util/voiceRecording';

import useLastCallback from '../../../../hooks/useLastCallback';

type PeakListener = (peak: number) => void;

const useVoiceRecording = () => {
  const recordButtonRef = useRef<HTMLButtonElement>();
  const [activeVoiceRecording, setActiveVoiceRecording] = useState<voiceRecording.ActiveRecording | undefined>();
  // Cleared at once when the recording stops, before the render, so a send or discard in progress takes it only once
  const liveRecordingRef = useRef<voiceRecording.ActiveRecording>();
  const [isRecordingPaused, setIsRecordingPaused] = useState(false);
  const [isViewOnceEnabled, setIsViewOnceEnabled] = useState(false);
  const peakCallbacks = useRef(createCallbackManager<PeakListener>()).current;

  useEffect(() => {
    if (IS_SAFARI && IS_VOICE_RECORDING_SUPPORTED) {
      void voiceRecording.init();
    }
  }, []);

  const startRecordingVoice = useLastCallback(async () => {
    try {
      const recording = await voiceRecording.start(peakCallbacks.runCallbacks);

      liveRecordingRef.current = recording;
      setIsRecordingPaused(false);
      setActiveVoiceRecording(recording);
    } catch (err) {
      if (err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'NotFoundError')) {
        getActions().showNotification({ message: { key: 'VoiceRecordMicError' } });
        return;
      }
      // eslint-disable-next-line no-console
      console.error(err);
    }
  });

  const pauseRecordingVoice = useLastCallback(async () => {
    const recording = liveRecordingRef.current;
    if (!recording) return;

    try {
      await recording.pause();
      // A transcript sent at once stops the recording before the pause ends
      if (liveRecordingRef.current === recording) setIsRecordingPaused(true);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error(err);
    }
  });

  const resumeRecordingVoice = useLastCallback(async () => {
    if (!activeVoiceRecording) return;

    try {
      await activeVoiceRecording.resume();
      setIsRecordingPaused(false);
    } catch (err) {
      if (err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'NotFoundError')) {
        getActions().showNotification({ message: { key: 'VoiceRecordMicError' } });
        return;
      }
      // eslint-disable-next-line no-console
      console.error(err);
    }
  });

  const stopRecordingVoice = useLastCallback((shouldSkipMinTime?: boolean) => {
    const recording = liveRecordingRef.current;
    if (!recording) {
      return undefined;
    }

    liveRecordingRef.current = undefined;
    setActiveVoiceRecording(undefined);
    setIsRecordingPaused(false);

    try {
      return recording.stop(shouldSkipMinTime).catch((err): undefined => {
        // eslint-disable-next-line no-console
        console.error(err);
        return undefined;
      });
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error(err);
      return undefined;
    }
  });

  const cancelRecordingVoice = useLastCallback(() => {
    void stopRecordingVoice(true);
  });

  const getLiveVoiceRecording = useLastCallback(() => liveRecordingRef.current);

  const toggleViewOnceEnabled = useLastCallback(() => {
    setIsViewOnceEnabled(!isViewOnceEnabled);
  });

  const subscribeToRecordingPeaks = useLastCallback((listener: PeakListener) => {
    return peakCallbacks.addCallback(listener);
  });

  useEffect(() => {
    return activeVoiceRecording ? captureEscKeyListener(cancelRecordingVoice) : undefined;
  }, [activeVoiceRecording, cancelRecordingVoice]);

  return {
    startRecordingVoice,
    pauseRecordingVoice,
    resumeRecordingVoice,
    stopRecordingVoice,
    cancelRecordingVoice,
    getLiveVoiceRecording,
    toggleViewOnceEnabled,
    subscribeToRecordingPeaks,
    activeVoiceRecording,
    isRecordingPaused,
    recordButtonRef,
    isViewOnceEnabled,
    setIsViewOnceEnabled,
  };
};

export default useVoiceRecording;
