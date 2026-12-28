import type { TeactNode } from '@teact';
import { memo, useRef } from '@teact';

import type { ApiSticker } from '../../../api/types';

import buildClassName from '../../../util/buildClassName';
import { REM } from '../../common/helpers/mediaDimensions';

import useFlag from '../../../hooks/useFlag';
import useLastCallback from '../../../hooks/useLastCallback.ts';

import InteractiveSparkles from '../../common/InteractiveSparkles';
import StickerView from '../../common/StickerView';
import WalletDiamond from '../wallet/WalletDiamond';
import Star3d from './Star3d';
import SwayingStar from './SwayingStar.tsx';

import styles from './ParticlesHeader.module.scss';

import Cocoon from '../../../assets/cocoon.avif';

interface OwnProps {
  model: 'star-3d' | 'diamond-3d' | 'ai-egg' | 'sticker';
  sticker?: ApiSticker;
  color: 'purple' | 'gold' | 'blue';
  title: TeactNode;
  description: TeactNode;
  isDisabled?: boolean;
  className?: string;
  modelClassName?: string;
  titleClassName?: string;
}

const GIFT_STICKER_SIZE = 8 * REM;
const DIAMOND_3D_SIZE = 130;

const PARTICLE_PARAMS = {
  centerShift: [0, -36] as const,
};

function ParticlesHeader({
  model: requestedModel,
  sticker,
  color,
  title,
  description,
  isDisabled,
  className,
  modelClassName,
  titleClassName,
}: OwnProps) {
  const stickerRef = useRef<HTMLDivElement>();
  const triggerSparklesRef = useRef<(() => void) | undefined>();
  const [isStar3dUnavailable, markStar3dUnavailable] = useFlag();

  const model = requestedModel === 'star-3d' && isStar3dUnavailable ? 'swaying-star' : requestedModel;

  const handleMouseMove = useLastCallback(() => {
    triggerSparklesRef.current?.();
  });

  const handleRequestAnimation = useLastCallback((animate: NoneToVoidFunction) => {
    triggerSparklesRef.current = animate;
  });

  return (
    <div className={buildClassName(styles.root, styles[model], className)}>
      {model !== 'star-3d' && (
        <InteractiveSparkles
          color={color}
          centerShift={PARTICLE_PARAMS.centerShift}
          isDisabled={isDisabled}
          className={styles.particles}
          onRequestAnimation={handleRequestAnimation}
        />
      )}

      {model === 'star-3d' ? (
        <Star3d
          color={color as 'purple' | 'gold'}
          className={modelClassName}
          onUnavailable={markStar3dUnavailable}
        />
      ) : model === 'swaying-star' ? (
        <SwayingStar
          className={modelClassName}
          color={color as 'purple' | 'gold'}
          centerShift={PARTICLE_PARAMS.centerShift}
          onMouseMove={handleMouseMove}
        />
      ) : model === 'ai-egg' ? (
        <img
          src={Cocoon}
          alt=""
          role="presentation"
          aria-hidden="true"
          className={buildClassName(styles.cocoon, modelClassName)}
          draggable={false}
          onMouseMove={handleMouseMove}
        />
      ) : model === 'diamond-3d' ? (
        <div className={buildClassName(styles.diamond3d, modelClassName)} onMouseMove={handleMouseMove}>
          <WalletDiamond size={DIAMOND_3D_SIZE} />
        </div>
      ) : model === 'sticker' && sticker && (
        <div
          ref={stickerRef}
          className={buildClassName(styles.stickerWrapper, modelClassName)}
          style={`width: ${GIFT_STICKER_SIZE}px; height: ${GIFT_STICKER_SIZE}px`}
          onMouseMove={handleMouseMove}
        >
          <StickerView
            containerRef={stickerRef}
            sticker={sticker}
            size={GIFT_STICKER_SIZE}
            shouldPreloadPreview
            shouldLoop={true}
          />
        </div>
      )}

      <h2 className={buildClassName(styles.title, titleClassName)}>
        {title}
      </h2>

      <div className={styles.description}>
        {description}
      </div>
    </div>
  );
}

export default memo(ParticlesHeader);
