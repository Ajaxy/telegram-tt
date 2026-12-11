import { memo, useEffect, useRef } from '../../../lib/teact/teact';

import { requestMutation } from '../../../lib/fasterdom/fasterdom';
import buildClassName from '../../../util/buildClassName';

import styles from './VoiceLevelBars.module.scss';

type OwnProps = {
  isActive: boolean;
  className?: string;
  subscribeToPeaks: (listener: (peak: number) => void) => NoneToVoidFunction;
};

// As on iOS: three bars that follow the microphone level while recording
const VoiceLevelBars = ({ isActive, className, subscribeToPeaks }: OwnProps) => {
  const ref = useRef<HTMLDivElement>();

  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;

    if (!isActive) {
      requestMutation(() => element.style.removeProperty('--voice-level'));
      return undefined;
    }

    // Peaks come for each audio block, many per frame, so the loudest of a frame is shown
    let peak = 0;
    let isScheduled = false;
    return subscribeToPeaks((value) => {
      peak = Math.max(peak, value);
      if (isScheduled) return;

      isScheduled = true;
      requestMutation(() => {
        // The square root lifts quiet speech, which stays well below full amplitude
        element.style.setProperty('--voice-level', String(Math.min(1, Math.sqrt(peak) * 1.3)));
        peak = 0;
        isScheduled = false;
      });
    });
  }, [isActive, subscribeToPeaks]);

  return (
    <div ref={ref} className={buildClassName(styles.root, className)} aria-hidden>
      <span className={styles.bar} />
      <span className={styles.bar} />
      <span className={styles.bar} />
    </div>
  );
};

export default memo(VoiceLevelBars);
