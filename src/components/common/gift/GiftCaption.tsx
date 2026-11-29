import type { TeactNode } from '@teact';

import type { ApiPeer } from '../../../api/types';

import buildClassName from '../../../util/buildClassName';
import { REM } from '../helpers/mediaDimensions';

import Avatar from '../Avatar';

import styles from './GiftCaption.module.scss';

type OwnProps = {
  peer?: ApiPeer;
  bubbleClassName?: string;
  children: TeactNode;
};

const AVATAR_SIZE = 1.5 * REM;

const GiftCaption = ({ peer, bubbleClassName, children }: OwnProps) => {
  return (
    <span className={styles.root}>
      {peer && <Avatar className={styles.avatar} peer={peer} size={AVATAR_SIZE} />}
      <span className={styles.tail} />
      <span className={buildClassName(styles.bubble, bubbleClassName)} dir="auto">{children}</span>
    </span>
  );
};

export default GiftCaption;
