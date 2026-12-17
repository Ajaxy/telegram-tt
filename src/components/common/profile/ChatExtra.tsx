import {
  memo, useMemo, useRef,
} from '../../../lib/teact/teact';
import { getActions, getGlobal, withGlobal } from '../../../global';

import type {
  ApiBotVerification,
  ApiChat,
  ApiCountryCode,
  ApiUser,
  ApiUserFullInfo,
  ApiUsername,
} from '../../../api/types';
import type { RegularLangKey } from '../../../types/language';
import { MAIN_THREAD_ID } from '../../../api/types';
import { type BotAppPermissions, ManagementScreens } from '../../../types';

import {
  FRAGMENT_PHONE_CODE, FRAGMENT_PHONE_LENGTH, MUTE_INDEFINITE_TIMESTAMP, UNMUTE_TIMESTAMP,
} from '../../../config';
import {
  getChatLink,
  getHasAdminRight,
  getMainUsername,
  getUserFullName,
  isChatAdmin,
  isChatChannel,
  isUserBot,
  isUserRightBanned,
} from '../../../global/helpers';
import { getIsChatMuted } from '../../../global/helpers/notifications';
import { getPeerTitle } from '../../../global/helpers/peers';
import {
  selectBotAppPermissions,
  selectBotInviteOwner,
  selectBotInviter,
  selectChat,
  selectChatFullInfo,
  selectCurrentMessageList,
  selectIsChatRestricted,
  selectNotifyDefaults,
  selectNotifyException,
  selectTopicLink,
  selectUser,
  selectUserFullInfo,
} from '../../../global/selectors';
import { VTT_PROFILE_NOTE_COLLAPSE, VTT_PROFILE_NOTE_EXPAND } from '../../../util/animations/viewTransitionTypes';
import buildClassName from '../../../util/buildClassName';
import { copyTextToClipboard } from '../../../util/clipboard';
import { formatPhoneNumberWithCode, formatSettingsPhoneNumber } from '../../../util/phoneNumber';
import stopEvent from '../../../util/stopEvent';
import { extractCurrentThemeParams } from '../../../util/themeStyle';
import { ChatAnimationTypes } from '../../left/main/hooks';
import formatUsername from '../helpers/formatUsername';
import renderText from '../helpers/renderText';
import { renderTextWithEntities } from '../helpers/renderTextWithEntities';

import { useViewTransition } from '../../../hooks/animations/useViewTransition';
import { useVtn } from '../../../hooks/animations/useVtn';
import useCollapsibleLines from '../../../hooks/element/useCollapsibleLines';
import useEffectWithPrevDeps from '../../../hooks/useEffectWithPrevDeps';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Island, { IslandDescription } from '../../gili/layout/Island';
import Switch from '../../gili/primitives/Switch';
import Chat from '../../left/main/Chat';
import Button from '../../ui/Button';
import Link from '../../ui/Link';
import ListItem from '../../ui/ListItem';
import CompactMapPreview from '../CompactMapPreview';
import CustomEmoji from '../CustomEmoji';
import Icon from '../icons/Icon';
import QrIcon from '../icons/QrIcon';
import SafeLink from '../SafeLink';
import BusinessHours from './BusinessHours';
import UserBirthday from './UserBirthday';

import styles from './ChatExtra.module.scss';

type OwnProps = {
  chatOrUserId: string;
  isOwnProfile?: boolean;
  isSavedDialog?: boolean;
  isInSettings?: boolean;
  className?: string;
  style?: string;
};

type StateProps = {
  user?: ApiUser;
  chat?: ApiChat;
  userFullInfo?: ApiUserFullInfo;
  canInviteUsers?: boolean;
  isMuted?: boolean;
  phoneCodeList: ApiCountryCode[];
  topicId?: number;
  description?: string;
  chatInviteLink?: string;
  topicLink?: string;
  hasSavedMessages?: boolean;
  personalChannel?: ApiChat;
  hasMainMiniApp?: boolean;
  isBotCanManageEmojiStatus?: boolean;
  botAppPermissions?: BotAppPermissions;
  botVerification?: ApiBotVerification;
  botManager?: ApiUser;
  botInviter?: ApiUser;
  botInviteOwner?: ApiUser;
  canInviteToBot?: boolean;
  canViewSubscribers?: boolean;
};

const DEFAULT_MAP_CONFIG = {
  width: 64,
  height: 64,
  zoom: 15,
};

const BOT_VERIFICATION_ICON_SIZE = 16;
const NOTE_MAX_LINES = 3;

const ChatExtra = ({
  chatOrUserId,
  user,
  chat,
  userFullInfo,
  isOwnProfile,
  canInviteUsers,
  isMuted,
  phoneCodeList,
  topicId,
  description,
  chatInviteLink,
  topicLink,
  hasSavedMessages,
  personalChannel,
  hasMainMiniApp,
  isBotCanManageEmojiStatus,
  botAppPermissions,
  botVerification,
  botManager,
  botInviter,
  botInviteOwner,
  canInviteToBot,
  className,
  style,
  isInSettings,
  canViewSubscribers,
}: OwnProps & StateProps) => {
  const {
    showNotification,
    updateChatMutedState,
    updateTopicMutedState,
    loadPeerStories,
    openSavedDialog,
    openMapModal,
    requestCollectibleInfo,
    requestMainWebView,
    toggleUserEmojiStatusPermission,
    toggleUserLocationPermission,
    toggleUserMediaPermission,
    requestNextManagementScreen,
    openQrCodeModal,
    openChatWithInfo,
    openBotInviteModal,
  } = getActions();

  const {
    id: userId,
    usernames,
    phoneNumber,
    isSelf,
  } = user || {};
  const { id: chatId, usernames: chatUsernames } = chat || {};
  const peerId = userId || chatId;
  const {
    businessLocation,
    businessWorkHours,
    personalChannelMessageId,
    birthday,
    note,
  } = userFullInfo || {};

  const lang = useLang();

  const { startViewTransition } = useViewTransition();
  const { createVtnStyle } = useVtn();

  const noteTextRef = useRef<HTMLDivElement>();

  const shouldRenderNote = Boolean(note);

  const {
    isCollapsed: isNoteCollapsed,
    isCollapsible: isNoteCollapsible,
    setIsCollapsed: setIsNoteCollapsed,
  } = useCollapsibleLines(
    noteTextRef,
    NOTE_MAX_LINES,
    { isDisabled: !shouldRenderNote },
  );

  useEffectWithPrevDeps(([prevPeerId]) => {
    if (!peerId || prevPeerId === peerId) return;
    if (user || (chat && isChatChannel(chat))) {
      loadPeerStories({ peerId });
    }
  }, [peerId, chat, user]);

  const { width, height, zoom } = DEFAULT_MAP_CONFIG;
  const locationRightComponent = useMemo(() => {
    if (!businessLocation?.geo) return undefined;
    return (
      <CompactMapPreview
        className={styles.businessLocation}
        geo={businessLocation.geo}
        width={width}
        height={height}
        zoom={zoom}
        shouldShowPin
      />
    );
  }, [businessLocation, width, height, zoom]);

  const isTopicInfo = Boolean(topicId && topicId !== MAIN_THREAD_ID);
  const shouldRenderAllLinks = (chat && isChatChannel(chat)) || user?.isPremium;

  const activeUsernames = useMemo(() => {
    const result = usernames?.filter((u) => u.isActive);

    return result?.length ? result : undefined;
  }, [usernames]);

  const activeChatUsernames = useMemo(() => {
    const result = !user ? chatUsernames?.filter((u) => u.isActive) : undefined;

    return result?.length ? result : undefined;
  }, [chatUsernames, user]);

  const link = useMemo(() => {
    if (!chat) {
      return undefined;
    }

    return isTopicInfo ? topicLink! : getChatLink(chat) || chatInviteLink;
  }, [chat, isTopicInfo, topicLink, chatInviteLink]);

  const handleClickLocation = useLastCallback(() => {
    const { address, geo } = businessLocation!;
    if (!geo) {
      copyTextToClipboard(address);
      showNotification({ message: lang('BusinessLocationCopied') });
      return;
    }

    openMapModal({ geoPoint: geo, zoom });
  });

  const handleToggleNotifications = useLastCallback(() => {
    const mutedUntil = isMuted ? UNMUTE_TIMESTAMP : MUTE_INDEFINITE_TIMESTAMP;
    if (isTopicInfo) {
      updateTopicMutedState({
        chatId: chatId!,
        topicId: topicId!,
        mutedUntil,
      });
    } else {
      updateChatMutedState({ chatId: chatId!, mutedUntil });
    }
  });

  const manageEmojiStatusChange = useLastCallback(() => {
    if (!user) return;
    toggleUserEmojiStatusPermission({ botId: user.id, isEnabled: !isBotCanManageEmojiStatus });
  });

  const handleLocationPermissionChange = useLastCallback(() => {
    if (!user) return;
    toggleUserLocationPermission({ botId: user.id, isAccessGranted: !botAppPermissions?.geolocation });
  });

  const handleCameraPermissionChange = useLastCallback(() => {
    if (!user) return;
    toggleUserMediaPermission({ botId: user.id, kind: 'camera', isAccessGranted: !botAppPermissions?.camera });
  });

  const handleMicrophonePermissionChange = useLastCallback(() => {
    if (!user) return;
    toggleUserMediaPermission({ botId: user.id, kind: 'microphone', isAccessGranted: !botAppPermissions?.microphone });
  });

  const handleOpenSavedDialog = useLastCallback(() => {
    openSavedDialog({ chatId: chatOrUserId });
  });

  const canExpandNote = isNoteCollapsible && isNoteCollapsed;

  const handleExpandNote = useLastCallback(() => {
    startViewTransition(VTT_PROFILE_NOTE_EXPAND, () => {
      setIsNoteCollapsed(false);
    });
  });

  const handleToggleNote = useLastCallback(() => {
    const isCollapsed = isNoteCollapsed;
    startViewTransition(isCollapsed ? VTT_PROFILE_NOTE_EXPAND : VTT_PROFILE_NOTE_COLLAPSE, () => {
      setIsNoteCollapsed(() => !isCollapsed);
    });
  });

  function copy(text: string, key: RegularLangKey) {
    copyTextToClipboard(text);
    showNotification({ message: { key } });
  }

  const formattedNumber = phoneNumber && (isInSettings
    ? formatSettingsPhoneNumber(phoneCodeList, phoneNumber) : formatPhoneNumberWithCode(phoneCodeList, phoneNumber));

  const handlePhoneClick = useLastCallback(() => {
    if (phoneNumber?.length === FRAGMENT_PHONE_LENGTH && phoneNumber.startsWith(FRAGMENT_PHONE_CODE)) {
      requestCollectibleInfo({ collectible: phoneNumber, peerId: peerId!, type: 'phone' });
      return;
    }
    copy(formattedNumber!, 'PhoneCopied');
  });

  const handleUsernameClick = useLastCallback((username: ApiUsername, isChat?: boolean) => {
    if (!username.isEditable) {
      requestCollectibleInfo({ collectible: username.username, peerId: peerId!, type: 'username' });
      return;
    }
    copy(formatUsername(username.username, isChat), isChat ? 'LinkCopied' : 'UsernameCopied');
  });

  const handleOpenSubscribers = useLastCallback(() => {
    requestNextManagementScreen({ screen: ManagementScreens.ChannelSubscribers });
  });

  const handleOpenQrCode = useLastCallback((e: React.MouseEvent) => {
    stopEvent(e);
    if (!peerId) return;
    openQrCodeModal({ peerId });
  });

  const handleBotManagerClick = useLastCallback(() => {
    openChatWithInfo({ id: botManager!.id });
  });

  const handleBotInviterClick = useLastCallback(() => {
    openChatWithInfo({ id: botInviter!.id });
  });

  const handleBotInviteOwnerClick = useLastCallback(() => {
    openChatWithInfo({ id: botInviteOwner!.id });
  });

  const handleInviteToBot = useLastCallback(() => {
    openBotInviteModal({ botId: user!.id });
  });

  const handleOpenApp = useLastCallback(() => {
    const botId = user?.id;
    if (!botId) {
      return;
    }
    const theme = extractCurrentThemeParams();
    requestMainWebView({
      botId,
      peerId: botId,
      theme,
      shouldMarkBotTrusted: true,
    });
  });

  const appTermsInfo = lang('ProfileOpenAppAbout', {
    terms: (
      <SafeLink
        text={lang('ProfileOpenAppTerms')}
        url={lang('ProfileBotOpenAppInfoLink')}
      />
    ),
  }, { withNodes: true });

  const isRestricted = chatId ? selectIsChatRestricted(getGlobal(), chatId) : false;
  if (isRestricted || (isSelf && !isOwnProfile && !isInSettings)) {
    return undefined;
  }

  function renderUsernames(usernameList: ApiUsername[], isChat?: boolean) {
    const [mainUsername, ...otherUsernames] = usernameList;

    const usernameLinks = otherUsernames.length ? lang('UsernameAlso', {
      usernames: otherUsernames.map((username, index) => (
        <>
          {index > 0 ? ', ' : ''}
          <a
            key={username.username}
            href={formatUsername(username.username, true)}
            onMouseDown={stopEvent}
            onClick={(e) => {
              stopEvent(e);
              handleUsernameClick(username, isChat);
            }}
            className="text-entity-link username-link"
          >
            {formatUsername(username.username)}
          </a>
        </>
      )),
    }, { withNodes: true }) : undefined;

    return (
      <ListItem
        icon={isChat ? 'link' : 'mention-filled'}
        iconBg={isChat ? 'orange' : 'blue'}
        multiline
        narrow
        ripple
        rightElement={(
          <Button
            round
            size="smaller"
            color="translucent"
            ariaLabel={lang('QrCodeTitle')}
            onClick={handleOpenQrCode}
          >
            <QrIcon />
          </Button>
        )}
        onClick={() => {
          handleUsernameClick(mainUsername, isChat);
        }}
      >
        <span className="title" dir={lang.isRtl ? 'rtl' : undefined}>
          {formatUsername(mainUsername.username, isChat)}
        </span>
        <span className="subtitle">
          {Boolean(otherUsernames.length) && <span className="other-usernames">{usernameLinks}</span>}
          {lang(isChat ? 'SetUrlPlaceholder' : 'Username')}
        </span>
      </ListItem>
    );
  }

  return (
    <div className={buildClassName('ChatExtra', className)} style={style || createVtnStyle('chatExtra')}>
      {user && userFullInfo?.isUnofficialSecurityRisk && (
        <Island className={styles.securityRiskIsland}>
          <div className={styles.unofficialSecurityRisk}>
            <Icon className={buildClassName(styles.riskIcon, 'in-text-icon')} name="info-filled" />
            {lang('UnofficialSecurityRisk', { peer: getPeerTitle(lang, user) })}
          </div>
        </Island>
      )}
      {personalChannel && (
        <div className={styles.personalChannel} style={createVtnStyle('personalChannel')}>
          <h3 className={styles.personalChannelTitle}>{lang('ProfileChannel')}</h3>
          <span className={styles.personalChannelSubscribers}>
            {personalChannel.membersCount !== undefined && lang('Subscribers', {
              count: lang.number(personalChannel.membersCount),
            }, { pluralValue: personalChannel.membersCount })}
          </span>
          <Island className={styles.personalChannelItem}>
            <Chat
              chatId={personalChannel.id}
              orderDiff={0}
              shiftDiff={0}
              animationType={ChatAnimationTypes.None}
              isPreview
              previewMessageId={personalChannelMessageId}
            />
          </Island>
        </div>
      )}
      <Island>
        {Boolean(formattedNumber?.length) && (
          <ListItem
            icon="phone-filled"
            iconBg="green"
            className={styles.phone}
            multiline
            narrow
            ripple
            onClick={handlePhoneClick}
            style={createVtnStyle('phone')}
          >
            <span className="title" dir={lang.isRtl ? 'rtl' : undefined}>{formattedNumber}</span>
            <span className="subtitle">{lang('Phone')}</span>
          </ListItem>
        )}
        {activeUsernames && renderUsernames(activeUsernames)}
        {description && Boolean(description.length) && (
          <ListItem
            icon="info-filled"
            iconBg="gray"
            className={styles.description}
            multiline
            narrow
            isStatic
            allowSelection
            style={createVtnStyle('description')}
          >
            <span className="title word-break allow-selection" dir={lang.isRtl ? 'rtl' : undefined}>
              {
                renderText(description, [
                  'br',
                  shouldRenderAllLinks ? 'links' : 'tg_links',
                  'emoji',
                ])
              }
            </span>
            <span className="subtitle">{lang(userId ? 'UserBio' : 'Info')}</span>
          </ListItem>
        )}
        {activeChatUsernames && !isTopicInfo && renderUsernames(activeChatUsernames, true)}
        {((!activeChatUsernames && canInviteUsers) || isTopicInfo) && link && (
          <ListItem
            icon="link"
            iconBg="orange"
            multiline
            className={styles.link}
            narrow
            ripple
            onClick={() => copy(link, 'LinkCopied')}
            style={createVtnStyle('link')}
          >
            <div className="title">{link}</div>
            <span className="subtitle">{lang('SetUrlPlaceholder')}</span>
          </ListItem>
        )}
        {birthday && (
          <UserBirthday key={peerId} birthday={birthday} user={user!} isInSettings={isInSettings} />
        )}
        {hasMainMiniApp && (
          <ListItem
            multiline
            className={styles.miniapp}
            isStatic
            narrow
            style={createVtnStyle('miniapp')}
          >
            <Button
              className={styles.openAppButton}
              onClick={handleOpenApp}
            >
              {lang('OpenApp')}
            </Button>
            <div className={styles.sectionInfo}>
              {appTermsInfo}
            </div>
          </ListItem>
        )}
        {!isOwnProfile && !isInSettings && (
          <ListItem
            icon="notifications-filled"
            iconBg="red"
            className={styles.notifications}
            narrow
            ripple
            onClick={handleToggleNotifications}
            style={createVtnStyle('notifications')}
          >
            <span>{lang('Notifications')}</span>
            <Switch
              id="group-notifications"
              checked={!isMuted}
              className={styles.switch}
            />
          </ListItem>
        )}
        {businessWorkHours && (
          <BusinessHours businessHours={businessWorkHours} />
        )}
        {businessLocation && (
          <ListItem
            icon="location-filled"
            iconBg="green"
            ripple
            multiline
            narrow
            className={styles.location}
            style={createVtnStyle('location')}
            rightElement={locationRightComponent}
            onClick={handleClickLocation}
          >
            <div className="title">{businessLocation.address}</div>
            <span className="subtitle">{lang('BusinessProfileLocation')}</span>
          </ListItem>
        )}
        {shouldRenderNote && (
          <ListItem
            icon="note-filled"
            iconBg="green"
            multiline
            narrow
            isStatic
            allowSelection
            className={styles.note}
            style={createVtnStyle('note')}
          >
            <div
              ref={noteTextRef}
              className={buildClassName(
                'title',
                'word-break',
                'allow-selection',
                styles.noteText,
                isNoteCollapsed && styles.noteTextCollapsed,
              )}
              style={createVtnStyle('noteText', true)}
              dir={lang.isRtl ? 'rtl' : undefined}
              onClick={canExpandNote ? handleExpandNote : undefined}
            >
              {renderTextWithEntities({
                text: note.text,
                entities: note.entities,
              })}
            </div>
            <div className={buildClassName('subtitle', styles.noteSubtitle)} style={createVtnStyle('noteSubtitle')}>
              <span>{lang('UserNoteTitle')}</span>

              <span className={styles.noteHint}>{lang('UserNoteHint')}</span>
              {isNoteCollapsible && (
                <Icon
                  className={buildClassName(
                    styles.noteExpandIcon,
                    styles.clickable,
                  )}
                  style={createVtnStyle('noteExpandIcon', true)}
                  onClick={handleToggleNote}
                  name={isNoteCollapsed ? 'down' : 'up'}
                />
              )}
            </div>
          </ListItem>
        )}
        {hasSavedMessages && !isOwnProfile && !isInSettings && (
          <ListItem
            icon="saved-messages-filled"
            iconBg="blue"
            className={styles.savedMessages}
            narrow
            ripple
            onClick={handleOpenSavedDialog}
            style={createVtnStyle('savedMessages')}
          >
            <span>{lang('MenuSavedMessages')}</span>
          </ListItem>
        )}
        {userFullInfo && 'isBotAccessEmojiGranted' in userFullInfo && (
          <ListItem
            icon="user-filled"
            iconBg="blue"
            className={styles.botEmojiStatus}
            narrow
            ripple
            onClick={manageEmojiStatusChange}
            style={createVtnStyle('botEmojiStatus')}
          >
            <span>{lang('BotProfilePermissionEmojiStatus')}</span>
            <Switch
              checked={Boolean(isBotCanManageEmojiStatus)}
              className={styles.switch}
            />
          </ListItem>
        )}
        {botAppPermissions?.geolocation !== undefined && (
          <ListItem
            icon="location-filled"
            iconBg="green"
            className={styles.botLocation}
            narrow
            ripple
            onClick={handleLocationPermissionChange}
            style={createVtnStyle('botLocation')}
          >
            <span>{lang('BotProfilePermissionLocation')}</span>
            <Switch
              checked={Boolean(botAppPermissions?.geolocation)}
              className={styles.switch}
            />
          </ListItem>
        )}
        {botAppPermissions?.camera !== undefined && (
          <ListItem
            icon="camera"
            iconBg="blue"
            className={styles.botCamera}
            narrow
            ripple
            onClick={handleCameraPermissionChange}
            style={createVtnStyle('botCamera')}
          >
            <span>{lang('BotProfilePermissionCamera')}</span>
            <Switch
              checked={Boolean(botAppPermissions?.camera)}
              className={styles.switch}
            />
          </ListItem>
        )}
        {botAppPermissions?.microphone !== undefined && (
          <ListItem
            icon="microphone"
            iconBg="red"
            className={styles.botMicrophone}
            narrow
            ripple
            onClick={handleMicrophonePermissionChange}
            style={createVtnStyle('botMicrophone')}
          >
            <span>{lang('BotProfilePermissionMicrophone')}</span>
            <Switch
              checked={Boolean(botAppPermissions?.microphone)}
              className={styles.switch}
            />
          </ListItem>
        )}
        {canViewSubscribers && (
          <ListItem
            icon="group-filled"
            iconBg="green"
            narrow
            multiline
            ripple
            className={styles.subscribers}
            onClick={handleOpenSubscribers}
            style={createVtnStyle('subscribers')}
          >
            <div className="title">{lang('ProfileItemSubscribers')}</div>
            <span className="subtitle">{lang.number(chat?.membersCount || 0)}</span>
          </ListItem>
        )}
        {canInviteToBot && !isTopicInfo && (
          <ListItem
            icon="add-user-filled"
            iconBg="orange"
            className={styles.botInvite}
            narrow
            ripple
            onClick={handleInviteToBot}
            style={createVtnStyle('botInvite')}
          >
            <span>{lang('BotInviteToBot')}</span>
          </ListItem>
        )}
        {botVerification && (
          <div className={styles.botVerificationSection} style={createVtnStyle('botVerification')}>
            <CustomEmoji
              className={styles.botVerificationIcon}
              documentId={botVerification.iconId}
              size={BOT_VERIFICATION_ICON_SIZE}
            />
            {renderText(botVerification.description, ['links', 'emoji'])}
          </div>
        )}
      </Island>
      {botManager && renderBotManager(botManager)}
      {(botInviter || botInviteOwner) && !isTopicInfo && (
        <IslandDescription
          className={styles.botInviteInfo}
          style={createVtnStyle('botInviteInfo')}
          dir={lang.isRtl ? 'rtl' : undefined}
        >
          {botInviter && (
            <div>
              {lang('ProfileBotInvitedBy', {
                user: (
                  <Link isPrimary onClick={handleBotInviterClick}>
                    {getUserFullName(lang, botInviter)}
                  </Link>
                ),
              }, { withNodes: true })}
            </div>
          )}
          {botInviteOwner && (
            <div>
              {lang('ProfileBotCurrentOwner', {
                owner: (
                  <Link isPrimary onClick={handleBotInviteOwnerClick}>
                    {getUserFullName(lang, botInviteOwner)}
                  </Link>
                ),
              }, { withNodes: true })}
            </div>
          )}
        </IslandDescription>
      )}
    </div>
  );

  function renderBotManager(manager: ApiUser) {
    const username = getMainUsername(manager);

    return (
      <IslandDescription
        className={styles.botManager}
        style={createVtnStyle('botManager')}
        dir={lang.isRtl ? 'rtl' : undefined}
      >
        <Icon name="code" className={styles.botManagerIcon} />
        {lang('ProfileBotManagedBy', {
          bot: (
            <Link isPrimary onClick={handleBotManagerClick}>
              {username ? formatUsername(username) : getPeerTitle(lang, manager)}
            </Link>
          ),
        }, { withNodes: true })}
      </IslandDescription>
    );
  }
};

export default memo(withGlobal<OwnProps>(
  (global, { chatOrUserId, isSavedDialog }): Complete<StateProps> => {
    const { countryList: { phoneCodes: phoneCodeList } } = global;

    const chat = chatOrUserId ? selectChat(global, chatOrUserId) : undefined;
    const user = chatOrUserId ? selectUser(global, chatOrUserId) : undefined;
    const botAppPermissions = chatOrUserId ? selectBotAppPermissions(global, chatOrUserId) : undefined;
    const isForum = chat?.isForum;
    const isMuted = chat && getIsChatMuted(chat, selectNotifyDefaults(global), selectNotifyException(global, chat.id));
    const { threadId } = selectCurrentMessageList(global) || {};
    const topicId = isForum && threadId ? Number(threadId) : undefined;

    const chatFullInfo = chat && selectChatFullInfo(global, chat.id);
    const userFullInfo = user && selectUserFullInfo(global, user.id);

    const botVerification = userFullInfo?.botVerification || chatFullInfo?.botVerification;
    const botManager = userFullInfo?.botManagerId ? selectUser(global, userFullInfo.botManagerId) : undefined;
    const botInviter = user && !isSavedDialog ? selectBotInviter(global, user.id) : undefined;
    const botInviteOwner = user && !isSavedDialog ? selectBotInviteOwner(global, user.id) : undefined;
    const canInviteToBot = Boolean(user && isUserBot(user) && user.canEditBot && !isSavedDialog);

    const chatInviteLink = chatFullInfo?.inviteLink;
    const description = userFullInfo?.bio || chatFullInfo?.about;

    const canViewSubscribers = chat && isChatChannel(chat) && isChatAdmin(chat);
    const canInviteUsers = chat && !user && (
      (!isChatChannel(chat) && !isUserRightBanned(chat, 'inviteUsers'))
      || getHasAdminRight(chat, 'inviteUsers')
    );

    const topicLink = topicId ? selectTopicLink(global, chatOrUserId, topicId) : undefined;

    const hasSavedMessages = !isSavedDialog && global.chats.listIds.saved?.includes(chatOrUserId);

    const personalChannel = userFullInfo?.personalChannelId
      ? selectChat(global, userFullInfo.personalChannelId)
      : undefined;

    const hasMainMiniApp = user?.hasMainMiniApp;

    return {
      phoneCodeList,
      chat,
      user,
      userFullInfo,
      canInviteUsers,
      botAppPermissions,
      isMuted,
      topicId,
      chatInviteLink,
      description,
      topicLink,
      hasSavedMessages,
      personalChannel,
      hasMainMiniApp,
      isBotCanManageEmojiStatus: userFullInfo?.isBotCanManageEmojiStatus,
      botVerification,
      botManager,
      botInviter,
      botInviteOwner,
      canInviteToBot,
      canViewSubscribers,
    };
  },
)(ChatExtra));
