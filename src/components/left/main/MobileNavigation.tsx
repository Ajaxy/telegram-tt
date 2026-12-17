import { memo } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { IconName } from '../../../types/icons';
import { LeftColumnContent, SettingsScreens } from '../../../types';

import { ALL_FOLDER_ID } from '../../../config';
import { selectIsNewsFeedAvailable } from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import { formatIntegerCompact } from '../../../util/text/textFormat';

import { useFolderManagerForUnreadCounters } from '../../../hooks/useFolderManager';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';

import './MobileNavigation.scss';

type OwnProps = {
  content: LeftColumnContent;
  onReselectNews: NoneToVoidFunction;
  onReselectChats: NoneToVoidFunction;
};

type StateProps = {
  isNewsAvailable: boolean;
};

const TABS: {
  content: LeftColumnContent;
  icon: IconName;
  title: 'Chats' | 'NewsTitle' | 'Settings';
}[] = [
  { content: LeftColumnContent.News, icon: 'news', title: 'NewsTitle' },
  { content: LeftColumnContent.ChatList, icon: 'chats-badge', title: 'Chats' },
  { content: LeftColumnContent.Settings, icon: 'settings-filled', title: 'Settings' },
];

const MobileNavigation = ({
  content, isNewsAvailable, onReselectNews, onReselectChats,
}: OwnProps & StateProps) => {
  const { openLeftColumnContent, openSettingsScreen } = getActions();
  const lang = useLang();
  const unreadCount = useFolderManagerForUnreadCounters()[ALL_FOLDER_ID]?.notificationsCount || 0;

  const handleSelect = useLastCallback((nextContent: LeftColumnContent) => {
    if (nextContent === content) {
      if (nextContent === LeftColumnContent.News) onReselectNews();
      if (nextContent === LeftColumnContent.ChatList) onReselectChats();
      return;
    }

    if (nextContent === LeftColumnContent.Settings) {
      openSettingsScreen({ screen: SettingsScreens.Main });
    } else {
      openLeftColumnContent({ contentKey: nextContent });
    }
  });

  return (
    <nav className="MobileNavigation">
      {TABS.filter(({ content: tabContent }) => tabContent !== LeftColumnContent.News || isNewsAvailable)
        .map(({ content: tabContent, icon, title }) => (
          <button
            key={tabContent}
            type="button"
            className={buildClassName('MobileNavigation-tab', content === tabContent && 'active')}
            aria-current={content === tabContent ? 'page' : undefined}
            onClick={() => handleSelect(tabContent)}
          >
            <span className="MobileNavigation-icon">
              <Icon name={icon} />
              {tabContent === LeftColumnContent.ChatList && Boolean(unreadCount) && (
                <span className="MobileNavigation-badge">{formatIntegerCompact(lang, unreadCount)}</span>
              )}
            </span>
            <span>{lang(title)}</span>
          </button>
        ))}
    </nav>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => ({ isNewsAvailable: selectIsNewsFeedAvailable(global) }),
)(MobileNavigation));
