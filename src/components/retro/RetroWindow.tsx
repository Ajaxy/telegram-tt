import type { TeactNode } from '../../lib/teact/teact';
import { memo } from '../../lib/teact/teact';
import { withGlobal } from '../../global';

import { getMainUsername } from '../../global/helpers';
import { selectUser } from '../../global/selectors';

import RetroMenuBar from './RetroMenuBar';
import RetroTitleBar from './RetroTitleBar';

import styles from './RetroWindow.module.scss';

type OwnProps = {
  isAuth?: boolean;
  children: TeactNode;
};

type StateProps = {
  username?: string;
};

const RetroWindow = ({ isAuth, username, children }: OwnProps & StateProps) => {
  const title = isAuth ? 'Telegram — Sign in' : username ? `@${username} — Telegram` : 'Telegram';

  return (
    <div className={styles.window}>
      <RetroTitleBar title={title} />
      <RetroMenuBar isAuth={isAuth} />
      <div className={styles.body}>{children}</div>
      {/* An empty status bar keeps the window's bottom edge */}
      <footer className={styles.statusBar} />
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const user = global.currentUserId ? selectUser(global, global.currentUserId) : undefined;

    return {
      username: user ? getMainUsername(user) : undefined,
    };
  },
)(RetroWindow));
