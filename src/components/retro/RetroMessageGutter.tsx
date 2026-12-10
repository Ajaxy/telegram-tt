import { memo } from '../../lib/teact/teact';

import type { ApiMessage, ApiPeer } from '../../api/types';

import { getMainUsername, getPeerColorKey } from '../../global/helpers';
import { getPeerTitle, isApiPeerUser } from '../../global/helpers/peers';
import buildClassName from '../../util/buildClassName';
import { formatDateTime, secondsToDate } from '../../util/localization/dateFormat';

import useLang from '../../hooks/useLang';
import { getPeerColorClass } from '../../hooks/usePeerColor';

type OwnProps = {
  message: ApiMessage;
  sender?: ApiPeer;
  isOwn?: boolean;
  isFirstInGroup?: boolean;
};

// The header line of the first message in a sender group: `<nick>  HH:MM`
const RetroMessageGutter = ({
  message, sender, isOwn, isFirstInGroup,
}: OwnProps) => {
  const lang = useLang();

  if (!isFirstInGroup) return undefined;

  const time = formatDateTime(lang, secondsToDate(message.date), { time: 'short' });
  const nick = sender ? getNick() : undefined;

  function getNick() {
    const username = getMainUsername(sender!);
    if (username) return username;

    const title = getPeerTitle(lang, sender!) || '';
    return isApiPeerUser(sender!) ? title.split(' ')[0] : title;
  }


  return (
    <div className="retro-gutter no-selection" aria-hidden>
      {nick && (
        <span
          className={buildClassName(
            'retro-gutter-nick',
            isOwn ? 'retro-gutter-nick-own' : getPeerColorClass(getPeerColorKey(sender) ?? 0),
          )}
          title={nick}
        >
          &lt;{nick}&gt;
        </span>
      )}
      <span className="retro-gutter-time">{time}</span>
    </div>
  );
};

export default memo(RetroMessageGutter);
