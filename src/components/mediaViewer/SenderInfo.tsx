import { memo, useMemo } from '../../lib/teact/teact';
import { getActions, withGlobal } from '../../global';

import type { ApiChat, ApiPeer } from '../../api/types';
import type { MediaViewerItem } from './helpers/getViewableMedia';

import {
  isChatChannel, isChatGroup,
} from '../../global/helpers';
import { getPeerTitle } from '../../global/helpers/peers';
import {
  selectSender,
} from '../../global/selectors';
import { isUserId } from '../../util/entities/ids';
import { formatCalendarDate, secondsToDate } from '../../util/localization/dateFormat';
import renderText from '../common/helpers/renderText';

import useAppLayout from '../../hooks/useAppLayout';
import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';

import Avatar from '../common/Avatar';

import './SenderInfo.scss';

type OwnProps = {
  item?: MediaViewerItem;
  isNewsFeedPost?: boolean;
};

type StateProps = {
  owner?: ApiPeer;
};

const BULLET = '\u2022';
const ANIMATION_DURATION = 350;

const SenderInfo = ({
  owner,
  item,
  isNewsFeedPost,
}: OwnProps & StateProps) => {
  const {
    closeMediaViewer,
    focusMessage,
    toggleChatInfo,
    setNewsFeedChatPending,
  } = getActions();

  const lang = useLang();
  const { isMobile } = useAppLayout();

  const handleFocusMessage = useLastCallback(() => {
    closeMediaViewer();

    if (item?.type !== 'message') return;

    const message = item.message;
    const openMessage = () => {
      if (isNewsFeedPost) setNewsFeedChatPending({ isPending: true });
      focusMessage({ chatId: message.chatId, messageId: message.id });
    };

    if (isMobile) {
      setTimeout(() => {
        toggleChatInfo({ force: false }, { forceSyncOnIOs: true });
        openMessage();
      }, ANIMATION_DURATION);
    } else {
      openMessage();
    }
  });

  const subtitle = useMemo(() => {
    if (!item || item.type === 'standalone') return undefined;

    const avatarOwner = item.type === 'avatar' ? item.avatarOwner : undefined;
    const profilePhotos = item.type === 'avatar' ? item.profilePhotos : undefined;
    const avatar = profilePhotos?.photos[item.mediaIndex!];
    const isFallbackAvatar = avatar?.id === profilePhotos?.fallbackPhoto?.id;
    const isPersonalAvatar = avatar?.id === profilePhotos?.personalPhoto?.id;
    const date = item.type === 'message' ? item.message.date : avatar?.date;
    if (!date) return undefined;

    const formattedDate = formatCalendarDate(lang, secondsToDate(date), { isShort: true, withTime: true });
    const count = profilePhotos?.count
      && (profilePhotos.count + (profilePhotos?.fallbackPhoto ? 1 : 0));
    const currentIndex = item.mediaIndex! + 1 + (profilePhotos?.personalPhoto ? -1 : 0);
    const countText = count && lang('MediaCounter', { current: currentIndex, total: count });

    const parts: string[] = [];
    if (avatar) {
      const chat = !isUserId(avatarOwner!.id) ? avatarOwner as ApiChat : undefined;
      const isChannel = chat && isChatChannel(chat);
      const isGroup = chat && isChatGroup(chat);
      parts.push(lang(
        isPersonalAvatar ? 'MediaviewProfilePhotoByYou'
          : isFallbackAvatar ? 'MediaviewProfilePublicPhoto'
            : isChannel ? 'MediaviewChannelPhoto'
              : isGroup ? 'MediaviewGroupPhoto' : 'MediaviewProfilePhoto',
      ));
    }

    if (countText && !isPersonalAvatar && !isFallbackAvatar) {
      parts.push(countText);
    }

    parts.push(formattedDate);

    return parts.join(` ${BULLET} `);
  }, [item, lang]);

  if (!owner) {
    return undefined;
  }

  const senderTitle = getPeerTitle(lang, owner);

  return (
    <div className="SenderInfo" onClick={handleFocusMessage}>
      <Avatar key={owner.id} size="medium" peer={owner} />
      <div className="meta">
        <div className="title" dir="auto">
          {senderTitle && renderText(senderTitle)}
        </div>
        <div className="date" dir="auto">
          {subtitle}
        </div>
      </div>
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { item }): Complete<StateProps> => {
    const message = item?.type === 'message' ? item.message : undefined;
    const messageSender = message && selectSender(global, message);

    const owner = item?.type === 'avatar' ? item.avatarOwner : messageSender;

    return {
      owner,
    };
  },
)(SenderInfo));
