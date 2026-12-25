import { onFullyIdle } from '../../../lib/teact/heavyAnimation';
import { memo, useEffect, useState } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import { ApiMediaFormat, type ApiStickerSet } from '../../../api/types';

import { getStickerMediaHash } from '../../../global/helpers';
import { selectCanAnimateInterface, selectIsSynced, selectTabState } from '../../../global/selectors';
import { selectSharedSettings } from '../../../global/selectors/sharedState';
import { getIsHolidaySeason, getIsNewYearDay, getNearestNewYear } from '../../../util/dates/holidaySeason';
import * as mediaLoader from '../../../util/mediaLoader';
import getNumberStickers from '../../common/helpers/getNumberStickers';

import useFlag from '../../../hooks/useFlag';
import useServerDateCheck from './hooks/useServerDateCheck';

import NewYearCelebration from './NewYearCelebration';

type StateProps = {
  canCelebrate: boolean;
  isSynced?: boolean;
  celebrationYear?: number;
  lastCelebratedYear?: number;
  birthdayNumbers?: ApiStickerSet;
};

const NewYearEffects = ({
  canCelebrate, isSynced, celebrationYear, lastCelebratedYear, birthdayNumbers,
}: StateProps) => {
  const { requestNewYear, setSharedSettingOption } = getActions();

  const [upcomingYear, setUpcomingYear] = useState<number | undefined>();
  const [areBalloonsReady, markBalloonsReady] = useFlag();

  const checkDate = useServerDateCheck((now) => {
    setUpcomingYear(getIsHolidaySeason(now) ? getNearestNewYear(now) : undefined);

    const year = now.getFullYear();
    if (!canCelebrate || !areBalloonsReady || document.hidden) return;
    if (!getIsNewYearDay(now) || lastCelebratedYear === year) return;

    setSharedSettingOption({ lastCelebratedYear: year });
    requestNewYear({ year });
  });

  useEffect(() => {
    if (!isSynced || !upcomingYear || !canCelebrate || lastCelebratedYear === upcomingYear) return;

    const stickers = getNumberStickers(birthdayNumbers, upcomingYear);
    if (!stickers) return;

    onFullyIdle(() => {
      Promise.all(stickers.map((sticker) => (
        mediaLoader.fetch(getStickerMediaHash(sticker, 'inline'), ApiMediaFormat.BlobUrl)
      ))).then((results) => {
        // Failed downloads resolve with `undefined`; the next sync retries them
        if (results.every(Boolean)) markBalloonsReady();
      });
    });
  }, [birthdayNumbers, canCelebrate, isSynced, lastCelebratedYear, markBalloonsReady, upcomingYear]);

  useEffect(() => {
    if (areBalloonsReady) checkDate();
  }, [areBalloonsReady, checkDate]);

  return <NewYearCelebration year={celebrationYear} />;
};

export default memo(withGlobal((global): Complete<StateProps> => {
  const { areHolidayEffectsDisabled, lastCelebratedYear } = selectSharedSettings(global);

  return {
    canCelebrate: selectCanAnimateInterface(global) && !areHolidayEffectsDisabled,
    isSynced: selectIsSynced(global),
    celebrationYear: selectTabState(global).newYearCelebration?.year,
    lastCelebratedYear,
    birthdayNumbers: global.birthdayNumbers,
  };
})(NewYearEffects));
