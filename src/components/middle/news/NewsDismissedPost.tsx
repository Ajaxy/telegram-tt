import { memo } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiChat } from '../../../api/types';
import type { NewsFeedDismissal } from '../../../global/types';
import type { SearchResultKey } from '../../../util/keys/searchResultKey';

import { getChatTitle } from '../../../global/helpers';
import { selectChat } from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import buildStyle from '../../../util/buildStyle';
import renderText from '../../common/helpers/renderText';

import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Avatar from '../../common/Avatar';
import Icon from '../../common/icons/Icon';
import { buildVtnNames } from './NewsFeedPost';

import styles from './NewsFeedPost.module.scss';

type OwnProps = {
  messageKey: SearchResultKey;
  dismissal: NewsFeedDismissal;
  isExpanded?: boolean;
};

type StateProps = {
  chat?: ApiChat;
};

const AVATAR_SIZE = 16;
const EXPANDED_AVATAR_SIZE = 24;

const NewsDismissedPost = ({
  messageKey, dismissal, isExpanded, chat,
}: OwnProps & StateProps) => {
  const { undoNewsFeedDismissal, chooseNewsFeedDismissalReason } = getActions();
  const lang = useLang();
  const { reason } = dismissal;

  const handleUndo = useLastCallback(() => {
    undoNewsFeedDismissal({ key: messageKey });
  });

  const handleHideChannel = useLastCallback(() => {
    chooseNewsFeedDismissalReason({ key: messageKey, reason: 'channel' });
  });

  const handleHideSimilar = useLastCallback(() => {
    chooseNewsFeedDismissalReason({ key: messageKey, reason: 'similar' });
  });

  const channelTitle = chat ? renderText(getChatTitle(lang, chat)) : undefined;

  function renderTitle() {
    switch (reason) {
      case 'channel':
        return lang('NewsHiddenChannelDone', { title: channelTitle }, { withNodes: true });
      case 'similar':
        return lang('NewsFeedbackLess');
      default:
        return lang('NewsHiddenTitle');
    }
  }

  return (
    <div
      className={buildClassName(styles.dismissed, !isExpanded && styles.dismissedCompact)}
      style={buildStyle(buildVtnNames(messageKey))}
      data-news-key={messageKey}
      data-news-dismissed
    >
      <div className={styles.dismissedHeader}>
        <Icon name={reason ? 'check' : 'eye-crossed'} className={styles.dismissedIcon} />
        <span className={styles.dismissedTitle} role="status">{renderTitle()}</span>
        {!reason && (
          <button type="button" className={styles.dismissedUndo} onClick={handleUndo}>
            {lang('Undo')}
          </button>
        )}
      </div>
      {!reason && (
        <div className={styles.dismissedOptions}>
          <button type="button" className={styles.dismissedOption} onClick={handleHideChannel}>
            {chat && (
              <Avatar
                className={styles.dismissedAvatar}
                peer={chat}
                size={isExpanded ? EXPANDED_AVATAR_SIZE : AVATAR_SIZE}
              />
            )}
            <span className={styles.dismissedOptionText}>
              {lang('NewsHiddenNotFromChannel', { title: channelTitle }, { withNodes: true })}
            </span>
          </button>
          <button type="button" className={styles.dismissedOption} onClick={handleHideSimilar}>
            <Icon name="thumb-down" className={styles.dismissedIcon} />
            <span className={styles.dismissedOptionText}>{lang('NewsHiddenNotLikeThis')}</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { dismissal }): Complete<StateProps> => ({
    chat: selectChat(global, dismissal.chatId),
  }),
)(NewsDismissedPost));
