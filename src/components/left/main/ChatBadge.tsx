import { memo, useMemo } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type { ApiChat, ApiTopic } from '../../../api/types';
import type { ThreadReadState, TopicsInfo } from '../../../types';
import type { Signal } from '../../../util/signals';

import buildClassName from '../../../util/buildClassName';
import { getServerTime } from '../../../util/serverTime';
import { isSignal } from '../../../util/signals';
import { formatIntegerCompact } from '../../../util/text/textFormat';
import { extractCurrentThemeParams } from '../../../util/themeStyle';

import useDerivedState from '../../../hooks/useDerivedState';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useShowTransitionSwap from '../../../hooks/useShowTransitionSwap';

import AnimatedCounter from '../../common/AnimatedCounter';
import Icon from '../../common/icons/Icon';
import Button from '../../ui/Button';
import ShowTransition from '../../ui/ShowTransition';

import styles from './ChatBadge.module.scss';

type OwnProps = {
  chat: ApiChat;
  topic?: ApiTopic;
  // Read state of the topic, or of the main thread without a topic
  readState?: ThreadReadState;
  topicsInfo?: TopicsInfo;
  topicsReadStates?: Record<number, ThreadReadState | undefined>;
  wasTopicOpened?: boolean;
  isPinned?: boolean;
  isMuted?: boolean;
  isSavedDialog?: boolean;
  shouldShowOnlyMostImportant?: boolean;
  hasMiniApp?: boolean;
  forceHidden?: boolean | Signal<boolean>;
  // Overrides the chat's own read state, e.g. with a community's aggregated count
  forceUnreadCount?: number;
  isSelected?: boolean;
  isOnAvatar?: boolean;
  transitionClassName?: string;
  badgeClassName?: string;
};

const NO_TOPICS_READ_STATES: Record<number, ThreadReadState | undefined> = {};

const ChatBadge = ({
  topic,
  chat,
  readState,
  topicsInfo,
  topicsReadStates = NO_TOPICS_READ_STATES,
  isPinned,
  isMuted,
  shouldShowOnlyMostImportant,
  wasTopicOpened,
  forceHidden,
  forceUnreadCount,
  isSavedDialog,
  hasMiniApp,
  isSelected,
  isOnAvatar,
  transitionClassName,
  badgeClassName,
}: OwnProps) => {
  const { requestMainWebView } = getActions();

  const lang = useLang();

  const {
    unreadMentionsCount: stateUnreadMentionsCount = 0,
    unreadPollVotesCount: stateUnreadPollVotesCount = 0,
    unreadReactionsCount: stateUnreadReactionsCount = 0,
    unreadCount: stateUnreadCount = 0,
    hasUnreadMark,
  } = readState || {};

  const { listedTopicIds, topicsById } = topicsInfo || {};

  const isTopicUnopened = !isPinned && topic && !wasTopicOpened;
  const isForum = chat.isForum && !topic;
  const topicsWithUnreadIds = useMemo(() => (
    isForum && listedTopicIds ? listedTopicIds.filter((tId) => topicsReadStates[tId]?.unreadCount) : undefined
  ), [listedTopicIds, isForum, topicsReadStates]);
  const topicsWithUnreadMentionsIds = useMemo(() => (
    isForum && listedTopicIds ? listedTopicIds.filter((tId) => topicsReadStates[tId]?.unreadMentionsCount) : undefined
  ), [listedTopicIds, isForum, topicsReadStates]);
  const topicsWithUnreadPollVotesIds = useMemo(() => (
    isForum && listedTopicIds ? listedTopicIds.filter((tId) => topicsReadStates[tId]?.unreadPollVotesCount) : undefined
  ), [listedTopicIds, isForum, topicsReadStates]);
  const topicsWithUnreadReactionsIds = useMemo(() => (
    isForum && listedTopicIds ? listedTopicIds.filter((tId) => topicsReadStates[tId]?.unreadReactionsCount) : undefined
  ), [listedTopicIds, isForum, topicsReadStates]);
  const topicsWithStatefulUnreadIds = useMemo(() => {
    if (!isForum) {
      return undefined;
    }

    const allTopicIds = [
      ...(topicsWithUnreadIds || []),
      ...(topicsWithUnreadPollVotesIds || []),
      ...(topicsWithUnreadReactionsIds || []),
    ];

    return allTopicIds.length ? [...new Set(allTopicIds)] : [];
  }, [isForum, topicsWithUnreadIds, topicsWithUnreadPollVotesIds, topicsWithUnreadReactionsIds]);

  const unreadCount = forceUnreadCount ?? (isForum ? topicsWithUnreadIds?.length : stateUnreadCount);
  const unreadMentionsCount = isForum ? topicsWithUnreadMentionsIds?.length : stateUnreadMentionsCount;
  const unreadPollVotesCount = isForum ? topicsWithUnreadPollVotesIds?.length : stateUnreadPollVotesCount;
  const unreadReactionsCount = isForum ? topicsWithUnreadReactionsIds?.length : stateUnreadReactionsCount;

  const shouldBeUnMuted = useMemo(() => {
    if (!isForum) {
      return !isMuted || topic?.notifySettings.mutedUntil === 0;
    }

    if (!topicsWithStatefulUnreadIds?.length) {
      return !isMuted;
    }

    if (isMuted) {
      return topicsWithStatefulUnreadIds.some((tId) => topicsById?.[tId]?.notifySettings.mutedUntil === 0);
    }

    const isEveryUnreadMuted = topicsWithStatefulUnreadIds.every((tId) => {
      const mutedUntil = topicsById?.[tId]?.notifySettings.mutedUntil;
      return mutedUntil && mutedUntil > getServerTime();
    });

    return !isEveryUnreadMuted;
  }, [isForum, isMuted, topicsById, topic?.notifySettings.mutedUntil, topicsWithStatefulUnreadIds]);

  const isUnread = Boolean((unreadCount || hasUnreadMark) && !isSavedDialog);

  const resolvedForceHidden = useDerivedState(
    () => (isSignal(forceHidden) ? forceHidden() : forceHidden),
    [forceHidden],
  );
  const isShown = !resolvedForceHidden && Boolean(
    unreadCount || unreadMentionsCount || unreadPollVotesCount || hasUnreadMark || isPinned || unreadReactionsCount
    || isTopicUnopened || hasMiniApp,
  );

  const contentCategory = (isUnread || unreadMentionsCount || unreadReactionsCount
    || unreadPollVotesCount || isTopicUnopened)
    ? 'active'
    : (hasMiniApp ? 'miniapp' : (isPinned ? 'pinned' : 'none'));
  const effectiveIsOpen = useShowTransitionSwap(isShown, contentCategory);

  const handleOpenApp = useLastCallback((e: React.MouseEvent<HTMLButtonElement, MouseEvent>) => {
    e.stopPropagation();

    const theme = extractCurrentThemeParams();
    requestMainWebView({
      botId: chat.id,
      peerId: chat.id,
      theme,
    });
  });

  function renderContent() {
    const baseClassName = buildClassName(styles.badge, badgeClassName);
    const statefulClassName = buildClassName(baseClassName, !shouldBeUnMuted && styles.muted);

    const unreadReactionsElement = unreadReactionsCount && (
      <div className={buildClassName(statefulClassName, styles.reaction, styles.round)}>
        <Icon name="heart" />
      </div>
    );

    const unreadPollVotesElement = unreadPollVotesCount && (
      <div className={buildClassName(statefulClassName, styles.poll, styles.round)}>
        <Icon name="poll-badge" />
      </div>
    );

    const unreadMentionsElement = unreadMentionsCount && (
      <div className={buildClassName(baseClassName, styles.mention, styles.round)} data-testid="chat-mention">
        <Icon name="mention" />
      </div>
    );

    const unopenedTopicElement = isTopicUnopened && (
      <div className={buildClassName(statefulClassName, styles.unopened)} />
    );

    const unreadCountElement = isUnread ? (
      <div className={buildClassName(statefulClassName, styles.unread)} data-testid="chat-unread">
        {!hasUnreadMark && <AnimatedCounter text={formatIntegerCompact(lang, unreadCount!)} />}
      </div>
    ) : undefined;

    const pinnedElement = isPinned && (
      <div className={buildClassName(baseClassName, styles.pinned)}>
        <Icon name="pin-filled" />
      </div>
    );

    const miniAppButton = hasMiniApp && (
      <Button
        color={isSelected ? 'secondary' : 'primary'}
        className={buildClassName(baseClassName, styles.miniapp)}
        pill
        size="tiny"
        isNestedControl
        onClick={handleOpenApp}
      >
        {lang('BotChatMiniAppOpen')}
      </Button>
    );

    const visiblePinnedElement = !unreadCountElement && !unreadMentionsElement && !unreadReactionsElement
      && !unreadPollVotesElement
      && pinnedElement;

    const elements = [
      unopenedTopicElement,
      unreadPollVotesElement,
      unreadReactionsElement,
      unreadMentionsElement,
      unreadCountElement,
      visiblePinnedElement,
    ].filter(Boolean);

    if (isSavedDialog) return pinnedElement;

    // Show only if empty or have pinned icon
    if (hasMiniApp && (elements.length === 0 || visiblePinnedElement)) return miniAppButton;

    if (elements.length === 0) return undefined;

    if (elements.length === 1) return elements[0];

    if (shouldShowOnlyMostImportant) {
      const importanceOrderedElements = [
        unreadPollVotesElement,
        unreadReactionsElement,
        unreadMentionsElement,
        unreadCountElement,
        pinnedElement,
      ].filter(Boolean);
      return importanceOrderedElements[0];
    }

    return (
      <div className={styles.wrapper}>
        {elements}
      </div>
    );
  }

  return (
    <ShowTransition
      isCustom
      className={buildClassName(
        styles.transition,
        isSelected && styles.selected,
        isOnAvatar && styles.onAvatar,
        transitionClassName,
      )}
      isOpen={effectiveIsOpen}
    >
      {renderContent()}
    </ShowTransition>
  );
};

export default memo(ChatBadge);
