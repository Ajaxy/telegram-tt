import { memo, useLayoutEffect, useRef } from '@teact';

import type { EditorLayer } from '../../../../types/mediaEditor';
import type { Size } from '../render/transform';

import buildStyle from '../../../../util/buildStyle';
import { drawWidget, layoutWidget } from '../render/layers';

import useDevicePixelRatio from '../../../../hooks/window/useDevicePixelRatio';

import styles from '../MediaEditor.module.scss';

type OwnProps = {
  layer: EditorLayer;
  displaySize: Size;
};

function WidgetLayer({ layer, displaySize }: OwnProps) {
  const ref = useRef<HTMLCanvasElement>();
  const dpr = useDevicePixelRatio();
  const layout = layoutWidget(layer, displaySize);
  const { width, height } = layout;

  useLayoutEffect(() => {
    const canvas = ref.current!;
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    const ctx = canvas.getContext('2d')!;
    ctx.scale(canvas.width / width, canvas.height / height);
    drawWidget(ctx, layoutWidget(layer, displaySize));
  }, [layer, displaySize, width, height, dpr]);

  return (
    <canvas
      ref={ref}
      className={styles.widgetLayer}
      style={buildStyle(
        `left: ${layer.x * displaySize.width}px`,
        `top: ${layer.y * displaySize.height}px`,
        `width: ${width}px`,
        `height: ${height}px`,
        `transform: translate(-50%, -50%) rotate(${layer.rotation}deg)`,
      )}
    />
  );
}

export default memo(WidgetLayer);
