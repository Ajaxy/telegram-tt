import { memo, useEffect } from '../../lib/teact/teact';
import { getActions, withGlobal } from '../../global';

import type { ApiChat, ApiCountryCode, ApiUser, ApiUserStatus } from '../../api/types';

import { getGroupStatus, getMainUsername, getPeerColorKey, getUserStatus } from '../../global/helpers';
import { getPeerTitle } from '../../global/helpers/peers';
import {
  selectChat, selectChatFullInfo, selectUser, selectUserFullInfo, selectUserStatus,
} from '../../global/selectors';
import buildClassName from '../../util/buildClassName';
import { formatPhoneNumberWithCode } from '../../util/phoneNumber';
import { closeRetroProfile, getRetroProfilePeerId } from './retroProfile';

import useCurrentOrPrev from '../../hooks/useCurrentOrPrev';
import useDerivedState from '../../hooks/useDerivedState';
import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';
import { getPeerColorClass } from '../../hooks/usePeerColor';

import Avatar from '../common/Avatar';
import Modal from '../ui/Modal';
import RetroButton from './RetroButton';

import styles from './RetroProfileModal.module.scss';

type OwnProps = {
  peerId: string;
  isOpen: boolean;
};

type StateProps = {
  user?: ApiUser;
  chat?: ApiChat;
  userStatus?: ApiUserStatus;
  about?: string;
  isSelf?: boolean;
  phoneCodeList: ApiCountryCode[];
};

const AVATAR_SIZE = 64;

// Opened by the signal in `retroProfile.ts`, keeping the last peer while the dialog closes
const RetroProfileModal = () => {
  const peerId = useDerivedState(getRetroProfilePeerId);
  const renderingPeerId = useCurrentOrPrev(peerId, true);

  if (!renderingPeerId) return undefined;

  return <RetroProfileDialog peerId={renderingPeerId} isOpen={Boolean(peerId)} />;
};

// `.pen` › Telegram Retro — Profile Dialog: a title bar window with the avatar and presence, a property sheet of the
// profile fields, and the keys to the chat and the full profile
const ProfileDialog = ({
  peerId, isOpen, user, chat, userStatus, about, isSelf, phoneCodeList,
}: OwnProps & StateProps) => {
  const {
    loadFullUser, loadFullChat, openChat, openChatWithInfo,
  } = getActions();

  const lang = useLang();
  const peer = user || chat;
  const isUser = Boolean(user);
  const isChat = Boolean(chat);

  useEffect(() => {
    if (!isOpen) return;

    if (isUser) {
      loadFullUser({ userId: peerId });
    } else if (isChat) {
      loadFullChat({ chatId: peerId });
    }
  }, [isOpen, peerId, isUser, isChat, loadFullUser, loadFullChat]);

  const handleSendMessage = useLastCallback(() => {
    closeRetroProfile();
    openChat({ id: peerId });
  });

  const handleViewProfile = useLastCallback(() => {
    closeRetroProfile();
    openChatWithInfo({ id: peerId });
  });

  if (!peer) return undefined;

  const title = getPeerTitle(lang, peer) || '';
  const username = getMainUsername(peer);
  const isOnline = userStatus?.type === 'userStatusOnline';
  const status = user ? getUserStatus(lang, user, userStatus) : getGroupStatus(lang, chat!);
  const phone = user?.phoneNumber ? formatPhoneNumberWithCode(phoneCodeList, user.phoneNumber) : undefined;

  const rows: [string, string, boolean][] = [
    ...(username ? [[lang('Username'), `@${username}`, true]] as const : []),
    ...(phone ? [[lang('Phone'), phone, true]] as const : []),
    ...(about ? [[lang(user ? 'UserBio' : 'DescriptionPlaceholder'), about, false]] as const : []),
    ['ID', peerId, true],
  ];

  return (
    <Modal
      isOpen={isOpen}
      title={`${lang('Profile')} — ${title}`}
      hasCloseButton
      className={styles.root}
      onClose={closeRetroProfile}
    >
      <div className={styles.header}>
        <Avatar peer={peer} size={AVATAR_SIZE} className={styles.avatar} />
        <div className={styles.identity}>
          <span className={styles.name}>{title}</span>
          <span className={styles.presence}>
            {user && <span className={buildClassName(styles.dot, isOnline && styles.dotOnline)} />}
            {status}
          </span>
          {username && (
            <span className={buildClassName(styles.nick, getPeerColorClass(getPeerColorKey(peer) ?? 0))}>
              {`<${username}>`}
            </span>
          )}
        </div>
      </div>
      <div className={styles.body}>
        <span className={styles.caption}>{lang('Info')}</span>
        <dl className={styles.sheet}>
          {rows.map(([key, value, isMono]) => (
            <div key={key} className={styles.row}>
              <dt className={styles.key}>{key}</dt>
              <dd className={buildClassName(styles.value, isMono && styles.valueMono, 'allow-selection')}>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className={styles.footer}>
        <RetroButton icon="user-round" onClick={handleViewProfile}>View profile</RetroButton>
        {!isSelf && (
          <RetroButton variant="primary" icon="message-square" onClick={handleSendMessage}>
            {user ? lang('SendMessage') : 'Open chat'}
          </RetroButton>
        )}
      </div>
    </Modal>
  );
};

const RetroProfileDialog = memo(withGlobal<OwnProps>(
  (global, { peerId }): Complete<StateProps> => {
    const user = selectUser(global, peerId);
    const chat = user ? undefined : selectChat(global, peerId);

    return {
      user,
      chat,
      userStatus: user ? selectUserStatus(global, peerId) : undefined,
      about: user ? selectUserFullInfo(global, peerId)?.bio : chat && selectChatFullInfo(global, peerId)?.about,
      isSelf: peerId === global.currentUserId,
      phoneCodeList: global.countryList.phoneCodes,
    };
  },
)(ProfileDialog));

export default memo(RetroProfileModal);
