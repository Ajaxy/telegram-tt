import { memo } from '@teact';
import { getActions } from '../../global';

import buildClassName from '../../util/buildClassName';

import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';
import { getPeerColorClass } from '../../hooks/usePeerColor';

import BadgeButton from './BadgeButton';

type OwnProps = {
  chatId: string;
  userId: string;
  isAdmin?: boolean;
  isOwner?: boolean;
  className?: string;
  rank?: string;
  isClickable?: boolean;
};

const OWNER_PEER_COLOR = 2;
const ADMIN_PEER_COLOR = 3;

const RankBadge = ({
  chatId, className, userId, isAdmin, isOwner, rank, isClickable,
}: OwnProps) => {
  const { openRankModal } = getActions();
  const lang = useLang();
  const hasCustomColor = isOwner || isAdmin;
  const isPlain = !hasCustomColor;

  const rankText = rank || (isOwner && lang('ChannelCreator')) || (isAdmin && lang('ChannelAdmin'));

  const handleClick = useLastCallback(() => {
    if (!chatId) return;
    openRankModal({ chatId, userId, isAdmin, isOwner, rank });
  });

  if (!rankText) {
    return undefined;
  }

  return (
    <BadgeButton
      className={buildClassName(
        'rank-badge',
        hasCustomColor && getPeerColorClass(isOwner ? OWNER_PEER_COLOR : ADMIN_PEER_COLOR),
        isOwner && 'rank-badge-owner',
        isAdmin && !isOwner && 'rank-badge-admin',
        isPlain && 'admin-title-plain',
        isClickable && 'rank-badge-clickable',
        className,
      )}
      isPlain={isPlain}
      inline
      onClick={isClickable ? handleClick : undefined}
    >
      {rankText}
    </BadgeButton>
  );
};

export default memo(RankBadge);
