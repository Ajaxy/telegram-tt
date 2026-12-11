import buildClassName from '../../util/buildClassName';
import { RETRO_LOGO_PATH } from './retroLogoPath';

import styles from './RetroLogo.module.scss';

type OwnProps = {
  size?: number;
  className?: string;
};

const DEFAULT_SIZE = 16;

// The app logo: the glyph in the ink color on a paper disc, so it reads on light and dark surfaces alike
const RetroLogo = ({ size = DEFAULT_SIZE, className }: OwnProps) => {
  return (
    <svg
      className={buildClassName(styles.root, className)}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden
    >
      <circle className={styles.paper} cx="50" cy="50" r="49" />
      <path className={styles.ink} fill-rule="evenodd" d={RETRO_LOGO_PATH} />
    </svg>
  );
};

export default RetroLogo;
