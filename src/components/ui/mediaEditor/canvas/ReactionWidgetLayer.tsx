import { memo } from '@teact';

import type { EditorLayer, StoryWidget } from '../../../../types/mediaEditor';
import type { Size } from '../render/transform';

import buildStyle from '../../../../util/buildStyle';
import { MAX_STICKER_SIDE } from '../render/layerFrames';
import { getReactionWidgetSide } from '../render/layers';

import useDevicePixelRatio from '../../../../hooks/window/useDevicePixelRatio';

import ReactionBubble from '../story/ReactionBubble';

import styles from '../MediaEditor.module.scss';

type OwnProps = {
  layer: EditorLayer;
  displaySize: Size;
};

function ReactionWidgetLayer({ layer, displaySize }: OwnProps) {
  const dpr = useDevicePixelRatio();
  const { reaction, isDark, isFlipped } = layer.widget as Extract<StoryWidget, { type: 'reaction' }>;

  return (
    <div
      className={styles.widgetLayer}
      style={buildStyle(
        `left: ${layer.x * displaySize.width}px`,
        `top: ${layer.y * displaySize.height}px`,
        `transform: translate(-50%, -50%) rotate(${layer.rotation}deg)`,
      )}
    >
      <ReactionBubble
        reaction={reaction}
        containerId={`story-widget-${layer.id}`}
        size={getReactionWidgetSide(layer, displaySize)}
        renderSize={MAX_STICKER_SIDE / dpr}
        isDark={isDark}
        isFlipped={isFlipped}
      />
    </div>
  );
}

export default memo(ReactionWidgetLayer);
