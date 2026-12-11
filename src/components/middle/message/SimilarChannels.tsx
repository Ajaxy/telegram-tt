import {
  memo, useEffect, useMemo, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions, getGlobal, withGlobal } from '../../../global';

import type { ApiChat, ApiChatFullInfo } from '../../../api/types';

import {
  selectChat,
  selectChatFullInfo,
  selectIsCurrentUserPremium,
  selectSimilarChannelIds,
} from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import { getServerTime } from '../../../util/serverTime';
import { formatIntegerCompact } from '../../../util/text/textFormat';

import useTimeout from '../../../hooks/schedulers/useTimeout';
import useAverageColor from '../../../hooks/useAverageColor';
import useFlag from '../../../hooks/useFlag';
import useHorizontalScroll from '../../../hooks/useHorizontalScroll';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Avatar from '../../common/Avatar';
import Icon from '../../common/icons/Icon';
import Button from '../../ui/Button';
import Skeleton from '../../ui/placeholder/Skeleton';

import styles from './SimilarChannels.module.scss';

const DEFAULT_BADGE_COLOR = '#3C3C4399';
const SHOW_CHANNELS_NUMBER = 10;
const ANIMATION_DURATION = 150;
const MIN_SKELETON_DELAY = 300;
const MAX_SKELETON_DELAY = 2000;
const AUTO_EXPAND_TIME = 10; // Seconds from joining

type OwnProps = {
  chatId: string;
};

type StateProps = {
  similarChannelIds?: string[];
  isExpanded?: boolean;
  count?: number;
  isCurrentUserPremium: boolean;
  channelJoinInfo?: ApiChatFullInfo['joinInfo'];
};

const SimilarChannels = ({
  chatId,
  similarChannelIds,
  isExpanded,
  count,
  isCurrentUserPremium,
  channelJoinInfo,
}: StateProps & OwnProps) => {
  const { toggleChannelRecommendations, loadChannelRecommendations } = getActions();

  const lang = useLang();

  const [isShowing, markShowing, markNotShowing] = useFlag(false);
  const [isHiding, markHiding, markNotHiding] = useFlag(false);

  const ref = useRef<HTMLDivElement>();

  const ignoreAutoScrollRef = useRef(false);
  const wasExpandedRef = useRef(false);
  const wasClosedManuallyRef = useRef(false);

  useEffect(() => {
    wasClosedManuallyRef.current = false;
  }, [chatId]);

  const similarChannels = useMemo(() => {
    if (!similarChannelIds) {
      return undefined;
    }

    const global = getGlobal();
    return similarChannelIds.map((id) => selectChat(global, id)).filter(Boolean);
  }, [similarChannelIds]);
  // Show skeleton while loading similar channels
  const [shouldRenderSkeleton, setShouldRenderSkeleton] = useState(false);
  const firstSimilarChannels = useMemo(() => similarChannels?.slice(0, SHOW_CHANNELS_NUMBER), [similarChannels]);
  const areSimilarChannelsPresent = Boolean(firstSimilarChannels?.length);

  const isAnimating = isHiding || isShowing;
  const shouldRenderChannels = Boolean(
    !shouldRenderSkeleton
    && (isExpanded || isAnimating)
    && areSimilarChannelsPresent,
  );

  useHorizontalScroll(ref, !shouldRenderChannels, true);

  useEffect(() => {
    if (!similarChannelIds) {
      loadChannelRecommendations({ chatId });
    }
  }, [chatId, similarChannelIds]);

  useTimeout(() => setShouldRenderSkeleton(false), MAX_SKELETON_DELAY);

  useEffect(() => {
    if (shouldRenderSkeleton && similarChannels && isExpanded) {
      const id = setTimeout(() => {
        setShouldRenderSkeleton(false);
      }, MIN_SKELETON_DELAY);

      return () => clearTimeout(id);
    }

    return undefined;
  }, [similarChannels, isExpanded, shouldRenderSkeleton]);

  useEffect(() => {
    if (isExpanded) {
      wasExpandedRef.current = true;
      markShowing();
      markNotHiding();
      setShouldRenderSkeleton(!similarChannelIds);
      if (!ignoreAutoScrollRef.current) {
        setTimeout(() => {
          ref.current?.scrollIntoView({ behavior: 'smooth' });
        }, ANIMATION_DURATION);
      }
    } else if (wasExpandedRef.current) {
      markNotShowing();
      markHiding();
    }
  }, [isExpanded, similarChannelIds]);

  const handleToggle = useLastCallback(() => {
    if (isExpanded) {
      wasClosedManuallyRef.current = true;
    }
    toggleChannelRecommendations({ chatId });
  });

  useEffect(() => {
    if (!channelJoinInfo?.joinedDate || isExpanded || wasClosedManuallyRef.current) return;
    if (getServerTime() - channelJoinInfo.joinedDate <= AUTO_EXPAND_TIME) {
      handleToggle();
      ignoreAutoScrollRef.current = true;
    }
  }, [channelJoinInfo, isExpanded]);

  if (!shouldRenderChannels && !shouldRenderSkeleton) {
    return undefined;
  }

  return (
    <div className={buildClassName(styles.root)}>
      {shouldRenderSkeleton && <Skeleton className={styles.skeleton} animation="wave" />}
      {shouldRenderChannels && (
        <div
          className={buildClassName(
            styles.channelsWrapper,
            isShowing && styles.isAppearing,
            isHiding && styles.isHiding,
          )}
        >
          <div className={styles.notch}>
            <svg
              width="19"
              height="7"
              viewBox="0 0 19 7"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                className={styles.notchPath}
                fill-rule="evenodd"
                clip-rule="evenodd"
                d="M19 7C16.8992 7 13.59 3.88897 11.5003 1.67424C10.7648 0.894688 10.397 0.50491 10.0434 0.385149C9.70568 0.270811 9.4225 0.270474 9.08456 0.38401C8.73059 0.50293 8.36133 0.892443 7.62279 1.67147C5.52303 3.88637 2.18302 7 0 7L19 7Z"
                fill="white"
              />
            </svg>
          </div>
          <div className={styles.inner}>
            <div className={styles.header}>
              <span className={styles.title}>{lang('SearchResultRecommendedChannels')}</span>
              <Button
                className={styles.close}
                color="translucent"
                onClick={handleToggle}
                iconName="close"
              />
            </div>
            <div ref={ref} className={buildClassName(styles.channelList, 'no-scrollbar')}>
              {firstSimilarChannels?.map((channel, i) => {
                return i === SHOW_CHANNELS_NUMBER - 1 ? (
                  <MoreChannels
                    channel={channel}
                    chatId={chatId}
                    channelsCount={count! - SHOW_CHANNELS_NUMBER + 1}
                    isCurrentUserPremium={isCurrentUserPremium}
                  />
                ) : (
                  <SimilarChannel channel={channel} />
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

function SimilarChannel({ channel }: { channel: ApiChat }) {
  const { openChat, reportFeedChannelRecommendationOpen } = getActions();
  const color = useAverageColor(channel, DEFAULT_BADGE_COLOR);
  const lang = useLang();

  const handleClick = () => {
    reportFeedChannelRecommendationOpen({ chatId: channel.id });
    openChat({ id: channel.id });
  };

  return (
    <div className={styles.item} onClick={handleClick}>
      <Avatar className={styles.avatar} key={channel.id} size="large" peer={channel} />
      <div style={`background: ${color}`} className={styles.badge}>
        <Icon name="user-filled" className={styles.icon} />
        <span className={styles.membersCount}>
          {formatIntegerCompact(lang, channel?.membersCount || 0)}
        </span>
      </div>
      <span className={styles.channelTitle}>{channel.title}</span>
    </div>
  );
}

function MoreChannels({
  channel,
  chatId,
  channelsCount,
  isCurrentUserPremium,
}: {
  channel: ApiChat;
  chatId: string;
  channelsCount: number;
  isCurrentUserPremium: boolean;
}) {
  const { openPremiumModal, openChatWithInfo } = getActions();
  const lang = useLang();

  const handleClickMore = () => {
    if (isCurrentUserPremium) {
      openChatWithInfo({
        id: chatId, shouldReplaceHistory: true, profileTab: 'similarChannels', forceScrollProfileTab: true,
      });
    } else {
      openPremiumModal();
    }
  };

  return (
    <div
      className={buildClassName(styles.item, styles.lastItem)}
      onClick={() => handleClickMore()}
    >
      <Avatar className={styles.avatar} key={channel.id} size="large" peer={channel} />
      <div className={styles.fakeAvatar}>
        <div className={styles.fakeAvatarInner} />
      </div>
      <div className={buildClassName(styles.fakeAvatar, styles.lastFakeAvatar)}>
        <div className={styles.fakeAvatarInner} />
      </div>
      <div className={styles.badge}>
        <span className={styles.membersCount}>{`+${channelsCount}`}</span>
        {!isCurrentUserPremium && <Icon name="lock-filled" className={styles.icon} />}
      </div>
      <span className={styles.channelTitle}>{lang('MoreSimilar')}</span>
    </div>
  );
}

export default memo(
  withGlobal<OwnProps>((global, { chatId }): Complete<StateProps> => {
    const { similarChannelIds, isExpanded, count } = selectSimilarChannelIds(global, chatId) || {};
    const isCurrentUserPremium = selectIsCurrentUserPremium(global);
    const chatFullInfo = selectChatFullInfo(global, chatId);

    return {
      similarChannelIds,
      isExpanded,
      count,
      isCurrentUserPremium,
      channelJoinInfo: chatFullInfo?.joinInfo,
    };
  })(SimilarChannels),
);
