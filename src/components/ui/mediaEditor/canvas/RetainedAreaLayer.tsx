import { memo } from '@teact';

import type { ApiMediaArea, ApiMediaAreaTransform } from '../../../../api/types';
import type { Size } from '../render/transform';

import buildStyle from '../../../../util/buildStyle';
import { getIsMediaAreaVisible, transformMediaAreaCoordinates } from '../../../../util/storyMediaAreas';
import { MAX_STICKER_SIDE } from '../render/layerFrames';

import useDevicePixelRatio from '../../../../hooks/window/useDevicePixelRatio';

import MediaAreaWeather from '../../../story/mediaArea/MediaAreaWeather';
import ReactionBubble from '../story/ReactionBubble';

import styles from '../MediaEditor.module.scss';

type OwnProps = {
  id: string;
  area: ApiMediaArea;
  transform: ApiMediaAreaTransform;
  displaySize: Size;
};

const PERCENT = 100;

// An area kept from the story keeps the colors and the size the viewer draws it with
function RetainedAreaLayer({
  id, area, transform, displaySize,
}: OwnProps) {
  const dpr = useDevicePixelRatio();

  const coordinates = transformMediaAreaCoordinates(area.coordinates, transform);
  if (!getIsMediaAreaVisible(coordinates)) return undefined;

  const width = (coordinates.width / PERCENT) * displaySize.width;
  const height = (coordinates.height / PERCENT) * displaySize.height;
  const style = buildStyle(
    `left: ${(coordinates.x / PERCENT) * displaySize.width}px`,
    `top: ${(coordinates.y / PERCENT) * displaySize.height}px`,
    `width: ${width}px`,
    `height: ${height}px`,
    `transform: translate(-50%, -50%) rotate(${coordinates.rotation}deg)`,
    coordinates.radius !== undefined && `border-radius: ${(width * coordinates.radius) / PERCENT}px`,
  );

  if (area.type === 'weather') {
    return <MediaAreaWeather mediaArea={area} className={styles.retainedArea} style={style} isPreview />;
  }

  if (area.type !== 'suggestedReaction') return undefined;

  return (
    <div className={styles.retainedArea} style={style}>
      <ReactionBubble
        reaction={area.reaction}
        containerId={`story-retained-area-${id}`}
        size={width}
        height={height}
        renderSize={MAX_STICKER_SIDE / dpr}
        isDark={area.isDark}
        isFlipped={area.isFlipped}
      />
    </div>
  );
}

export default memo(RetainedAreaLayer);
