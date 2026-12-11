import type { ElementRef } from '../../../lib/teact/teact';
import { memo, useMemo, useRef, useState } from '../../../lib/teact/teact';

import type StandaloneDiamond from '../../../lib/diamond/standalone';

import { TURN_DURATION } from '../../../lib/diamond/model';
import buildClassName from '../../../util/buildClassName';
import useDiamondLens from './useDiamondLens';
import useDiamondThrow from './useDiamondThrow';

import WalletDiamond from './WalletDiamond';
import WalletStandaloneDiamond from './WalletStandaloneDiamond';

import styles from './WalletThrowableDiamond.module.scss';

type OwnProps = {
  // The screen, whose edges the grown diamond moves away from
  blockRef: ElementRef<HTMLDivElement>;
  className?: string;
};

const DIAMOND_SIZE = 120;
// Room for the held diamond to grow and swing past its size
const DIAMOND_CANVAS_SIZE = 260;
const DIAMOND_GROWTH = 1;
const DIAMOND_SPIN = (2 * Math.PI) / TURN_DURATION;

// The diamond at the top of a screen, which the user can hold and throw
const WalletThrowableDiamond = ({ blockRef, className }: OwnProps) => {
  const slotRef = useRef<HTMLDivElement>();
  const faceRef = useRef<HTMLDivElement>();
  const diamondRef = useRef<StandaloneDiamond>();

  const [isReady, setIsReady] = useState(false);

  // The grown diamond does not reach the content under it, so there is nothing to see through it
  const hold = useDiamondLens(
    diamondRef,
    {
      blockRef,
      slotRef,
      gemFaceRef: faceRef,
      size: DIAMOND_SIZE,
      growth: DIAMOND_GROWTH,
    },
    isReady,
  );
  const diamondThrow = useDiamondThrow(diamondRef, hold);

  const fallback = useMemo(() => <WalletDiamond size={DIAMOND_SIZE} />, []);

  // The diamond stays invisible until it loads, so the wrapper reserves its space and the content does not jump
  return (
    <div ref={slotRef} className={buildClassName(styles.root, className)}>
      <div ref={faceRef}>
        <WalletStandaloneDiamond
          diamondRef={diamondRef}
          size={DIAMOND_SIZE}
          canvasSize={DIAMOND_CANVAS_SIZE}
          speed={DIAMOND_SPIN}
          palette="regular"
          fallback={fallback}
          onReadyChange={setIsReady}
        />
      </div>
      {isReady && (
        <div
          className={styles.handle}
          onPointerDown={diamondThrow.handlePointerDown}
          onPointerMove={diamondThrow.handlePointerMove}
          onPointerUp={diamondThrow.handlePointerUp}
          onPointerCancel={diamondThrow.handlePointerUp}
        />
      )}
    </div>
  );
};

export default memo(WalletThrowableDiamond);
