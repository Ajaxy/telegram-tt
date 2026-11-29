import { memo } from '../../../../lib/teact/teact';
import { getActions } from '../../../../global';

import buildClassName from '../../../../util/buildClassName';

import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';
import useHeaderPane, { type PaneState } from '../../../middle/hooks/useHeaderPane';

import Icon from '../../../common/icons/Icon';

import paneStyles from './ChatPane.module.scss';
import styles from './UnreadOnlyPane.module.scss';

type OwnProps = {
  folderId?: number;
  canShow?: boolean;
  onPaneStateChange: (state: PaneState) => void;
};

const UnreadOnlyPane = ({ folderId, canShow, onPaneStateChange }: OwnProps) => {
  const { toggleChatFolderUnreadOnly } = getActions();
  const lang = useLang();

  const { ref, shouldRender } = useHeaderPane<HTMLButtonElement>({
    isOpen: canShow && folderId !== undefined,
    onStateChange: onPaneStateChange,
    withResizeObserver: true,
  });

  const handleClick = useLastCallback(() => {
    // The pane stays clickable while it closes
    if (folderId === undefined) return;

    toggleChatFolderUnreadOnly({ folderId });
  });

  if (!shouldRender) return undefined;

  return (
    <button
      ref={ref}
      type="button"
      className={buildClassName(paneStyles.pane, styles.root)}
      onClick={handleClick}
    >
      <Icon name="unread" className={styles.icon} />
      <span className={buildClassName(paneStyles.title, styles.title)}>{lang('FilterShowAllChats')}</span>
      <span className={buildClassName(paneStyles.subtitle, styles.subtitle)}>{lang('FilterUnreadChatsShown')}</span>
    </button>
  );
};

export default memo(UnreadOnlyPane);
