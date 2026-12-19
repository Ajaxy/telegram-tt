import { beginHeavyAnimation } from '../../../lib/teact/heavyAnimation';
import type { ElementRef } from '../../../lib/teact/teact';
import { memo, useEffect, useRef } from '../../../lib/teact/teact';
import { getActions, getGlobal, withGlobal } from '../../../global';

import type { IconName } from '../../../types/icons';
import type { RegularLangKeyWithVariables } from '../../../types/language';
import { MAIN_THREAD_ID } from '../../../api/types';

import { MUTE_INDEFINITE_TIMESTAMP, UNMUTE_TIMESTAMP } from '../../../config';
import { getChatTitle, isChatArchived } from '../../../global/helpers';
import {
  selectChat,
  selectIsChannelActionPending,
  selectIsCurrentUserFrozen,
  selectIsNewsFeedAvailable,
} from '../../../global/selectors';
import { IS_TOUCH_ENV, MouseButton } from '../../../util/browser/windowEnvironment';
import buildClassName from '../../../util/buildClassName';

import { useTransitionActiveKey } from '../../../hooks/animations/useTransitionActiveKey';
import useEffectWithPrevDeps from '../../../hooks/useEffectWithPrevDeps';
import useFlag from '../../../hooks/useFlag';
import useForceUpdate from '../../../hooks/useForceUpdate';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import usePreviousDeprecated from '../../../hooks/usePreviousDeprecated';
import useShowTransition from '../../../hooks/useShowTransition';

import Icon from '../../common/icons/Icon';
import Button from '../../ui/Button';
import Menu from '../../ui/Menu';
import MenuItem from '../../ui/MenuItem';
import RippleEffect from '../../ui/RippleEffect';
import Spinner from '../../ui/Spinner';
import Transition from '../../ui/Transition';

import styles from './FooterActionBar.module.scss';

type OwnProps = {
  chatId: string;
  isChannel?: boolean;
  canSubscribe?: boolean;
  shouldJoinToSend?: boolean;
  shouldSendJoinRequest?: boolean;
  canStartBot?: boolean;
  botStartParam?: string;
  canRestartBot?: boolean;
  canUnblock?: boolean;
  isChannelMuteBar?: boolean;
  isMuted?: boolean;
  linkedMonoforumId?: string;
  areGiftsAvailable?: boolean;
  canUnpinAll?: boolean;
  pinnedMessagesCount?: number;
  canOpenSavedChat?: boolean;
  savedChatId?: string;
  onUnpinAll?: NoneToVoidFunction;
};

type StateProps = {
  isInNews?: boolean;
  isNewsFeedAvailable?: boolean;
  isArchived?: boolean;
  isChannelActionPending?: boolean;
};

type MainButton = {
  key: string;
  label: string;
  iconName?: IconName;
  iconClassName?: string;
  withMenuArrow?: boolean;
  isPrimary: boolean;
  onClick: NoneToVoidFunction;
};

const MENU_BUBBLE_STYLE = '--offset-x: 50%';
const SIDE_SLOT_TRANSITION_DURATION = 200;
const CHATS_OFFER_DURATION = 3000;

type ChannelNotificationKey = Extract<RegularLangKeyWithVariables,
  'ChannelNotifyBulletin' | 'ChannelDoNotNotifyBulletin' | 'ChannelArchivedBulletin' | 'ChannelUnarchivedBulletin'>;

const FooterActionBar = ({
  chatId,
  isChannel,
  canSubscribe,
  shouldJoinToSend,
  shouldSendJoinRequest,
  canStartBot,
  botStartParam,
  canRestartBot,
  canUnblock,
  isChannelMuteBar,
  isMuted,
  linkedMonoforumId,
  areGiftsAvailable,
  canUnpinAll,
  pinnedMessagesCount,
  canOpenSavedChat,
  savedChatId,
  onUnpinAll,
  isInNews,
  isNewsFeedAvailable,
  isArchived,
  isChannelActionPending,
}: OwnProps & StateProps) => {
  const {
    joinChannel,
    sendBotCommand,
    startBot,
    restartBot,
    unblockUser,
    updateChatMutedState,
    openChat,
    openGiftModal,
    toggleChannelNews,
    leaveChannel,
    toggleChatArchived,
    showNotification,
  } = getActions();

  const lang = useLang();

  const [isChannelMenuOpen, openChannelMenu, closeChannelMenu] = useFlag();
  const forceUpdate = useForceUpdate();

  const isJoinForNews = Boolean(isChannel && isNewsFeedAvailable);

  // A channel just added to News offers to move it to Chats for a while, as on desktop. The offer is decided while
  // rendering, so the bar goes from the spinner straight to it instead of passing through "Added to News"
  const chatsOfferRef = useRef<{ chatId: string; isAdding?: boolean; isOffered?: boolean }>();
  if (chatsOfferRef.current?.chatId !== chatId) {
    chatsOfferRef.current = { chatId };
  }
  const chatsOffer = chatsOfferRef.current;
  const prevIsChannelActionPending = usePreviousDeprecated(isChannelActionPending);
  if (chatsOffer.isAdding && isInNews) {
    chatsOffer.isAdding = false;
    chatsOffer.isOffered = true;
  } else if (chatsOffer.isAdding && prevIsChannelActionPending && !isChannelActionPending) {
    chatsOffer.isAdding = false;
  }
  if (!isInNews) {
    chatsOffer.isOffered = false;
  }
  const isChatsOffered = Boolean(chatsOffer.isOffered);

  // The countdown waits for a request started from the offer, so its result is shown before the bar moves on
  useEffect(() => {
    if (!isChatsOffered || isChannelActionPending) return undefined;

    const timeout = window.setTimeout(() => {
      chatsOffer.isOffered = false;
      forceUpdate();
    }, CHATS_OFFER_DURATION);
    return () => window.clearTimeout(timeout);
  }, [chatsOffer, isChatsOffered, isChannelActionPending]);

  const handleSubscribeClick = useLastCallback(() => {
    chatsOffer.isAdding = isJoinForNews;
    joinChannel({ chatId, isForNews: isJoinForNews || undefined });
  });

  const showChannelNotification = useLastCallback((key: ChannelNotificationKey, iconName: IconName) => {
    const global = getGlobal();
    const chat = selectChat(global, chatId);
    if (!chat || selectIsCurrentUserFrozen(global)) return;

    showNotification({
      message: {
        key,
        variables: { title: getChatTitle(lang, chat) },
        options: { withNodes: true, withMarkdown: true },
      },
      icon: iconName,
    });
  });

  const handleAddToChats = useLastCallback(() => {
    toggleChannelNews({ chatId, isInNews: false });
  });

  const handleRemoveFromNews = useLastCallback(() => {
    leaveChannel({ chatId, isFromNews: true });
  });

  const handleRemoveFromChats = useLastCallback(() => {
    toggleChannelNews({ chatId, isInNews: true });
  });

  const handleToggleNotifications = useLastCallback(() => {
    updateChatMutedState({ chatId, mutedUntil: isMuted ? UNMUTE_TIMESTAMP : MUTE_INDEFINITE_TIMESTAMP });
    showChannelNotification(
      isMuted ? 'ChannelNotifyBulletin' : 'ChannelDoNotNotifyBulletin', isMuted ? 'unmute' : 'mute',
    );
  });

  const handleToggleArchived = useLastCallback(() => {
    toggleChatArchived({ id: chatId });
    showChannelNotification(
      isArchived ? 'ChannelUnarchivedBulletin' : 'ChannelArchivedBulletin', isArchived ? 'unarchive' : 'archive',
    );
  });

  const handleStartBot = useLastCallback(() => {
    if (botStartParam) {
      startBot({ botId: chatId, param: botStartParam });
      return;
    }
    sendBotCommand({ command: '/start', chatId, threadId: MAIN_THREAD_ID });
  });

  const handleRestartBot = useLastCallback(() => {
    restartBot({ chatId });
  });

  const handleUnblock = useLastCallback(() => {
    unblockUser({ userId: chatId });
  });

  const handleOpenDirect = useLastCallback(() => {
    openChat({ id: linkedMonoforumId });
  });

  const handleOpenGift = useLastCallback(() => {
    openGiftModal({ forUserId: chatId });
  });

  const handleOpenSavedChat = useLastCallback(() => {
    openChat({ id: savedChatId! });
  });

  const notificationsIconName: IconName = isMuted ? 'news-muted' : 'news-unmuted';

  const mainButton: MainButton | undefined = (() => {
    if (canUnpinAll) {
      return {
        key: 'unpinAll',
        label: lang('ChatPinnedUnpinAll', { count: pinnedMessagesCount! }, {
          pluralValue: pinnedMessagesCount!,
        }),
        iconName: 'unpin',
        isPrimary: false,
        onClick: onUnpinAll!,
      };
    }
    if (canOpenSavedChat) {
      return {
        key: 'openSavedChat',
        label: lang('SavedOpenChat'),
        isPrimary: true,
        onClick: handleOpenSavedChat,
      };
    }
    if (shouldSendJoinRequest) {
      return {
        key: 'ChannelJoinRequest',
        label: lang('ChannelJoinRequest'),
        isPrimary: true,
        onClick: handleSubscribeClick,
      };
    }
    if (canSubscribe && isJoinForNews) {
      return {
        key: 'ChannelAddToNews',
        label: lang('ChannelAddToNews'),
        iconName: 'news-plus',
        iconClassName: styles.plusIcon,
        isPrimary: true,
        onClick: handleSubscribeClick,
      };
    }
    if (canSubscribe || shouldJoinToSend) {
      return {
        key: isChannel ? 'ProfileJoinChannel' : 'ProfileJoinGroup',
        label: lang(isChannel ? 'ProfileJoinChannel' : 'ProfileJoinGroup'),
        isPrimary: true,
        onClick: handleSubscribeClick,
      };
    }
    if (canStartBot) {
      return { key: 'BotStart', label: lang('BotStart'), isPrimary: true, onClick: handleStartBot };
    }
    if (canRestartBot) {
      return { key: 'BotRestart', label: lang('BotRestart'), isPrimary: true, onClick: handleRestartBot };
    }
    if (canUnblock) {
      return { key: 'Unblock', label: lang('Unblock'), isPrimary: true, onClick: handleUnblock };
    }
    if (isChannelMuteBar && isInNews && isChatsOffered) {
      return {
        key: 'ChannelAddToChats',
        label: lang('ChannelAddToChats'),
        iconName: 'chats-add',
        iconClassName: styles.bellIcon,
        isPrimary: true,
        onClick: handleAddToChats,
      };
    }
    // Without News a joined channel only mutes, while one already in News keeps its menu to move back to chats
    if (isChannelMuteBar && !isNewsFeedAvailable && !isInNews) {
      return {
        key: isMuted ? 'ChatsUnmute' : 'ChatsMute',
        label: lang(isMuted ? 'ChatsUnmute' : 'ChatsMute'),
        isPrimary: false,
        onClick: handleToggleNotifications,
      };
    }
    if (isChannelMuteBar) {
      return {
        key: isInNews ? 'ChannelAddedToNews' : 'ChannelAddedToChats',
        label: lang(isInNews ? 'ChannelAddedToNews' : 'ChannelAddedToChats'),
        iconName: isInNews ? undefined : notificationsIconName,
        iconClassName: styles.bellIcon,
        withMenuArrow: true,
        isPrimary: false,
        onClick: openChannelMenu,
      };
    }

    return undefined;
  })();

  const withChannelSideActions = !canUnpinAll && !canOpenSavedChat;
  const withDirect = Boolean(withChannelSideActions && isChannel && linkedMonoforumId);
  const withGift = Boolean(withChannelSideActions && isChannel && areGiftsAvailable);

  useEffectWithPrevDeps(([prevWithDirect, prevWithGift]) => {
    if (prevWithDirect === undefined || prevWithGift === undefined) return;

    beginHeavyAnimation(SIDE_SLOT_TRANSITION_DURATION);
  }, [withDirect, withGift]);

  const { ref: directSlotRef, shouldRender: shouldRenderDirect } = useShowTransition({
    isOpen: withDirect,
    withShouldRender: true,
    noMountTransition: true,
    closeDuration: SIDE_SLOT_TRANSITION_DURATION,
    className: false,
  });
  const { ref: giftSlotRef, shouldRender: shouldRenderGift } = useShowTransition({
    isOpen: withGift,
    withShouldRender: true,
    noMountTransition: true,
    closeDuration: SIDE_SLOT_TRANSITION_DURATION,
    className: false,
  });

  const runMainAction = useLastCallback(() => {
    if (isChannelActionPending) return;
    mainButton?.onClick();
  });

  const handleCenterMouseDown = useLastCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    if (IS_TOUCH_ENV || e.button !== MouseButton.Main) return;

    e.preventDefault();
    runMainAction();
  });

  const handleCenterClick = useLastCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    if (!IS_TOUCH_ENV && e.detail) return;

    runMainAction();
  });

  // The spinner stays put while the request settles, as the label behind it can change more than once meanwhile
  const contentKey = useTransitionActiveKey(
    isChannelActionPending ? [true, undefined, undefined] : [false, mainButton?.key, mainButton?.iconName],
  );

  if (!mainButton) {
    return undefined;
  }

  function renderSideSlot(
    ref: ElementRef<HTMLDivElement>,
    className: string,
    iconName: IconName,
    ariaLabel: string,
    onClick: NoneToVoidFunction,
  ) {
    return (
      <div ref={ref} className={buildClassName(styles.sideSlot, className)}>
        <Button
          round
          color="translucent"
          className={styles.sideButton}
          ariaLabel={ariaLabel}
          iconName={iconName}
          onClick={onClick}
        />
      </div>
    );
  }

  return (
    <div className={styles.root} data-footer-action-bar dir={lang.isRtl ? 'rtl' : undefined}>
      <div className={styles.plate}>
        {shouldRenderDirect && renderSideSlot(
          directSlotRef, styles.sideSlotStart, 'direct', lang('ChannelSendMessage'), handleOpenDirect,
        )}
        <div className={styles.centerSlot}>
          <button
            type="button"
            className={buildClassName(
              styles.centerButton,
              mainButton.isPrimary ? styles.primary : styles.secondary,
              isChannelMenuOpen && styles.active,
            )}
            aria-label={mainButton.label}
            aria-haspopup={mainButton.withMenuArrow ? 'menu' : undefined}
            aria-expanded={mainButton.withMenuArrow ? isChannelMenuOpen : undefined}
            aria-busy={isChannelActionPending || undefined}
            aria-disabled={isChannelActionPending || undefined}
            data-testid="footer-action"
            onMouseDown={handleCenterMouseDown}
            onClick={handleCenterClick}
          >
            <Transition
              name="slideVerticalFade"
              activeKey={contentKey}
              shouldCleanup
              slideClassName={styles.centerContent}
            >
              {isChannelActionPending ? (
                <Spinner className={styles.spinner} color={mainButton.isPrimary ? 'white' : 'blue'} />
              ) : (
                <>
                  {mainButton.iconName && (
                    <Icon
                      name={mainButton.iconName}
                      className={buildClassName(styles.icon, mainButton.iconClassName)}
                    />
                  )}
                  <span className={styles.label}>{mainButton.label}</span>
                  {mainButton.withMenuArrow && <Icon name="news-menu-arrow" className={styles.menuArrow} />}
                </>
              )}
            </Transition>
            <RippleEffect />
          </button>
          {isChannelMuteBar && (
            <Menu
              isOpen={isChannelMenuOpen}
              ariaLabel={mainButton.label}
              bubbleClassName={styles.menuBubble}
              autoClose
              positionX="left"
              positionY="bottom"
              bubbleStyle={MENU_BUBBLE_STYLE}
              onClose={closeChannelMenu}
            >
              {isInNews ? (
                <>
                  <MenuItem icon="chats-add" onClick={handleAddToChats}>
                    {lang('ChannelAddToChats')}
                  </MenuItem>
                  <MenuItem icon="logout" destructive onClick={handleRemoveFromNews}>
                    {lang('ChannelRemoveFromNews')}
                  </MenuItem>
                </>
              ) : (
                <>
                  <MenuItem icon={isMuted ? 'unmute' : 'mute'} onClick={handleToggleNotifications}>
                    {lang(isMuted ? 'ChannelNotify' : 'ChannelDoNotNotify')}
                  </MenuItem>
                  <MenuItem icon={isArchived ? 'unarchive' : 'archive'} onClick={handleToggleArchived}>
                    {lang(isArchived ? 'Unarchive' : 'Archive')}
                  </MenuItem>
                  <MenuItem icon="chats-remove" destructive onClick={handleRemoveFromChats}>
                    {lang('ChannelRemoveFromChats')}
                  </MenuItem>
                </>
              )}
            </Menu>
          )}
        </div>
        {shouldRenderGift && renderSideSlot(
          giftSlotRef, styles.sideSlotEnd, 'gift', lang('ProfileSendAGift'), handleOpenGift,
        )}
      </div>
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { chatId }): Complete<StateProps> => {
    const chat = selectChat(global, chatId);

    return {
      isInNews: chat?.isInNews,
      isNewsFeedAvailable: selectIsNewsFeedAvailable(global),
      isArchived: Boolean(chat && isChatArchived(chat)),
      isChannelActionPending: selectIsChannelActionPending(global, chatId),
    };
  },
)(FooterActionBar));
