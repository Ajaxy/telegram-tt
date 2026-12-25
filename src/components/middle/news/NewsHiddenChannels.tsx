import { memo, useEffect } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiChat } from '../../../api/types';

import { selectIsLoadingNewsHiddenChannels } from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import { MEMO_EMPTY_ARRAY } from '../../../util/memo';

import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Avatar from '../../common/Avatar';
import FullNameTitle from '../../common/FullNameTitle';
import Island, { IslandDescription } from '../../gili/layout/Island';
import Button from '../../ui/Button';
import InfiniteScroll from '../../ui/InfiniteScroll';
import ListItem from '../../ui/ListItem';
import Loading from '../../ui/Loading';

import styles from './NewsSettings.module.scss';

type StateProps = {
  chatIds: string[];
  chatsById: Record<string, ApiChat>;
  isLoading?: boolean;
  hasError?: boolean;
};

const NewsHiddenChannels = ({
  chatIds, chatsById, isLoading, hasError,
}: StateProps) => {
  const { loadNewsHiddenChannels, toggleNewsChannelHidden } = getActions();
  const lang = useLang();

  useEffect(() => {
    loadNewsHiddenChannels({ isRefresh: true });
  }, []);

  // Stable, so that only new rows ask for more, not a failed load re-rendering the list
  const handleLoadMore = useLastCallback(() => {
    loadNewsHiddenChannels({});
  });

  return (
    <InfiniteScroll
      className={buildClassName(styles.content, 'custom-scroll')}
      items={chatIds}
      onLoadMore={handleLoadMore}
    >
      <IslandDescription>{lang('NewsHiddenChannelsAbout')}</IslandDescription>
      {Boolean(chatIds.length) && (
        <Island>
          {chatIds.map((chatId) => {
            const chat = chatsById[chatId];
            if (!chat) return undefined;

            return (
              <ListItem
                key={chatId}
                className={styles.hiddenChannel}
                inactive
                rightElement={(
                  <Button
                    className={styles.unhideButton}
                    size="tiny"
                    pill
                    fluid
                    onClick={() => toggleNewsChannelHidden({ chatId, isHidden: false })}
                  >
                    {lang('NewsHiddenChannelsUnhide')}
                  </Button>
                )}
              >
                <Avatar size="medium" peer={chat} />
                <div className={styles.channelInfo} dir="auto">
                  <FullNameTitle peer={chat} />
                </div>
              </ListItem>
            );
          })}
        </Island>
      )}
      {isLoading && <Loading />}
      {hasError && !isLoading && (
        <div className={styles.retry}>
          <Button size="smaller" color="translucent" onClick={handleLoadMore}>{lang('Retry')}</Button>
        </div>
      )}
    </InfiniteScroll>
  );
};

export default memo(withGlobal(
  (global): Complete<StateProps> => {
    const { chatIds = MEMO_EMPTY_ARRAY, hasError } = global.newsFeed?.hiddenChannels || {};

    return {
      chatIds,
      chatsById: global.chats.byId,
      isLoading: selectIsLoadingNewsHiddenChannels(global),
      hasError,
    };
  },
)(NewsHiddenChannels));
