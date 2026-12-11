import type { TeactNode } from '../../../lib/teact/teact';

import buildClassName from '../../../util/buildClassName';

import useShowTransition from '../../../hooks/useShowTransition';

import styles from './WalletReveal.module.scss';

type OwnProps = {
  isOpen: boolean;
  className?: string;
  noAnimation?: boolean;
  children: TeactNode;
};

// The longest `--slide-transition`, the one of iOS, so the block unmounts only once it has folded on every platform
const CLOSE_DURATION = 450;

// A block of the main screen that folds its height as it comes and goes, so the blocks below it do not jump. A block
// that is there when the screen opens shows at once.
const WalletReveal = ({
  isOpen, className, noAnimation, children,
}: OwnProps) => {
  const { ref, shouldRender } = useShowTransition({
    isOpen,
    noMountTransition: true,
    noOpenTransition: noAnimation,
    noCloseTransition: noAnimation,
    closeDuration: CLOSE_DURATION,
    withShouldRender: true,
    className: false,
  });

  if (!shouldRender) return undefined;

  return (
    <div ref={ref} className={buildClassName(styles.root, className)}>
      <div className={styles.clip}>
        <div className={styles.content}>{children}</div>
      </div>
    </div>
  );
};

export default WalletReveal;
