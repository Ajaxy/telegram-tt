import { memo } from '../../../lib/teact/teact';
import { withGlobal } from '../../../global';

import type { ApiChat, ApiPeer, ApiUser } from '../../../api/types';
import type { LangFn } from '../../../util/localization';

import { isChatChannel } from '../../../global/helpers';
import { isApiPeerUser } from '../../../global/helpers/peers';

import useLang from '../../../hooks/useLang';

import Avatar from '../../common/Avatar';
import FullNameTitle from '../../common/FullNameTitle';
import Icon from '../../common/icons/Icon';
import ListItem from '../../ui/ListItem';

import styles from './StoryPostAsList.module.scss';

type OwnProps = {
  peerIds: string[];
  selectedId: string;
  onSelect: (peerId: string) => void;
};

type StateProps = {
  usersById: Record<string, ApiUser>;
  chatsById: Record<string, ApiChat>;
};

const StoryPostAsList = ({
  peerIds,
  selectedId,
  usersById,
  chatsById,
  onSelect,
}: OwnProps & StateProps) => {
  const lang = useLang();

  return (
    <>
      {peerIds.map((id) => {
        const peer = usersById[id] || chatsById[id];
        if (!peer) return undefined;

        return (
          <ListItem
            key={id}
            className={styles.item}
            rightElement={id === selectedId ? <Icon name="check" className={styles.check} /> : undefined}
            onClick={() => onSelect(id)}
          >
            <Avatar peer={peer} size="small" className={styles.avatar} />
            <div className={styles.info}>
              <FullNameTitle peer={peer} noFake />
              <span className={styles.subtitle}>{getPeerSubtitle(lang, peer)}</span>
            </div>
          </ListItem>
        );
      })}
    </>
  );
};

export default memo(withGlobal<OwnProps>((global): Complete<StateProps> => ({
  usersById: global.users.byId,
  chatsById: global.chats.byId,
}))(StoryPostAsList));

export function getPeerSubtitle(lang: LangFn, peer: ApiPeer) {
  if (isApiPeerUser(peer)) return lang('PeerPersonalAccount');

  const count = peer.membersCount || 0;
  return isChatChannel(peer)
    ? lang('Subscribers', { count: lang.number(count) }, { pluralValue: count })
    : lang('NMembers', { count: lang.number(count) }, { pluralValue: count });
}
