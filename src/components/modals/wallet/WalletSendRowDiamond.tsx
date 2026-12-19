import {
  memo, useEffect, useLayoutEffect, useMemo, useRef,
} from '../../../lib/teact/teact';

import type StandaloneDiamond from '../../../lib/diamond/standalone';
import type { SendFlightRow } from './helpers/sendFlight';

import { requestMutation } from '../../../lib/fasterdom/fasterdom';
import buildClassName from '../../../util/buildClassName';
import { pulse, sampleFrames } from './helpers/motion';
import {
  claimSendFlightRow, getSendFlight, LAND_SWELL_DURATION, releaseSendFlightRow, SEND_DIAMOND_CANVAS_SIZE,
  SEND_DIAMOND_SPIN, SEND_DIAMOND_SWAY,
} from './helpers/sendFlight';

import useDerivedState from '../../../hooks/useDerivedState';
import useLayoutEffectWithPrevDeps from '../../../hooks/useLayoutEffectWithPrevDeps';
import { useStateRef } from '../../../hooks/useStateRef';

import WalletSpinningDiamond from './WalletSpinningDiamond';
import WalletStandaloneDiamond from './WalletStandaloneDiamond';

import styles from './WalletSendRowDiamond.module.scss';

type OwnProps = {
  size: number;
  isQueued?: boolean;
  isAwaitingLanding?: boolean;
  isDone?: boolean;
  isFailed?: boolean;
  onClaim: NoneToVoidFunction;
  onFlightStart: NoneToVoidFunction;
  onLand: NoneToVoidFunction;
};

const BURST_SIZE = 0.7;
const LAND_KICK = 7;
const LAND_VIBRATION = 12;
const LAND_SWELL = 0.26;
const DONE_KICK = 12;
const DONE_VIBRATION = 20;
const LAND_FRAMES = sampleFrames(LAND_SWELL_DURATION, (_, progress) => ({
  scale: String(1 + LAND_SWELL * pulse(progress)),
}));

// The diamond of the row of a pending transfer, which takes the flying diamond over when it lands
const WalletSendRowDiamond = ({
  size, isQueued, isAwaitingLanding, isDone, isFailed, onClaim, onFlightStart, onLand,
}: OwnProps) => {
  const ref = useRef<HTMLSpanElement>();
  const diamondRef = useRef<StandaloneDiamond>();
  // Only the record of a transfer that has just been queued takes the flying diamond, never another pending one
  const canClaimRef = useRef(isQueued);
  const flight = useDerivedState(getSendFlight);
  const canLandRef = useStateRef(isAwaitingLanding && !isFailed);

  // A history that mounts under a flight already in the air starts the entrance in the frame it appears in
  useLayoutEffect(() => {
    const row: SendFlightRow = {
      element: ref.current!,
      land(flying) {
        // A failed row fades out, and a row past the landing timeout keeps its own diamond. The flying one vanishes.
        if (!canLandRef.current) return;

        const diamond = diamondRef.current;
        if (diamond) {
          diamond.adopt(flying);
          diamond.speed = SEND_DIAMOND_SPIN;
          diamond.kick(LAND_KICK);
        }

        navigator.vibrate?.(LAND_VIBRATION);
        requestMutation(() => {
          ref.current?.animate(LAND_FRAMES, LAND_SWELL_DURATION);
        });
        onLand();
      },
    };

    if (canClaimRef.current && claimSendFlightRow(row)) {
      onClaim();
      if (getSendFlight()) onFlightStart();
    }

    return () => releaseSendFlightRow(row);
  }, [onClaim, onFlightStart, onLand, canLandRef]);

  // The row may be claimed while the history is still hidden behind the send screens
  useLayoutEffectWithPrevDeps(([prevFlight]) => {
    if (isAwaitingLanding && flight && !prevFlight) onFlightStart();
  }, [flight, isAwaitingLanding, onFlightStart]);

  useEffect(() => {
    if (!isDone) return;

    diamondRef.current?.kick(DONE_KICK);
    navigator.vibrate?.(DONE_VIBRATION);
  }, [isDone]);

  const fallback = useMemo(() => <WalletSpinningDiamond size={size} />, [size]);

  return (
    <span ref={ref} className={buildClassName(styles.root, isAwaitingLanding && styles.waiting)}>
      <WalletStandaloneDiamond
        diamondRef={diamondRef}
        size={size}
        canvasSize={SEND_DIAMOND_CANVAS_SIZE}
        speed={SEND_DIAMOND_SPIN}
        sway={SEND_DIAMOND_SWAY}
        burstSize={BURST_SIZE}
        fallback={fallback}
      />
    </span>
  );
};

export default memo(WalletSendRowDiamond);
