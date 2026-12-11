import type { RetroIconName } from './retroIcons';

import buildClassName from '../../util/buildClassName';
import RETRO_ICONS from './retroIcons';

import styles from './RetroIcon.module.scss';

type OwnProps = {
  name: RetroIconName;
  size?: number;
  strokeWidth?: number;
  className?: string;
};

const DEFAULT_SIZE = 16;
const DEFAULT_STROKE_WIDTH = 2;

const RetroIcon = ({
  name, size = DEFAULT_SIZE, strokeWidth = DEFAULT_STROKE_WIDTH, className,
}: OwnProps) => {
  return (
    <svg
      className={buildClassName(styles.root, className)}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width={strokeWidth}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden
      dangerouslySetInnerHTML={{ __html: RETRO_ICONS[name] }}
    />
  );
};

export default RetroIcon;
