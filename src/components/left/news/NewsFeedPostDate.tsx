import { memo } from '../../../lib/teact/teact';

import { DAY, MINUTE } from '../../../util/dates/units';
import { formatShortRelativeDate, secondsToDate } from '../../../util/localization/dateFormat';
import { getServerTime } from '../../../util/serverTime';

import useIntervalForceUpdate from '../../../hooks/schedulers/useIntervalForceUpdate';
import useLang from '../../../hooks/useLang';

import styles from './NewsFeedPost.module.scss';

type OwnProps = {
  date: number;
};

const UPDATE_INTERVAL = MINUTE * 1000;
const UPDATE_WINDOW = 2 * DAY;

const NewsFeedPostDate = ({ date }: OwnProps) => {
  const lang = useLang();
  const isRecent = getServerTime() - date < UPDATE_WINDOW;

  useIntervalForceUpdate(isRecent ? UPDATE_INTERVAL : undefined);

  return <span className={styles.date}>{formatShortRelativeDate(lang, secondsToDate(date))}</span>;
};

export default memo(NewsFeedPostDate);
