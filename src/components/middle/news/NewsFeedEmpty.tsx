import { memo, useMemo, useRef } from '../../../lib/teact/teact';
import { withGlobal } from '../../../global';

import type { ApiStickerSetInfo } from '../../../api/types';
import type { GlobalState } from '../../../global/types';
import type { ObserveFn } from '../../../hooks/useIntersectionObserver';

import buildClassName from '../../../util/buildClassName';

import useClickable from '../../../hooks/useClickable';
import useFlag from '../../../hooks/useFlag';
import useLang from '../../../hooks/useLang';

import StickerView from '../../common/StickerView';
import Button from '../../ui/Button';

import styles from './NewsFeed.module.scss';

type OwnProps = {
  variant: number;
  isFullHeight?: boolean;
  isError?: boolean;
  observeIntersection?: ObserveFn;
  onClick?: NoneToVoidFunction;
};

type StateProps = {
  stickerSetsById: GlobalState['stickers']['setsById'];
};

export const NEWS_EMPTY_STICKER_SET_INFO = { shortName: 'UtyaDuck' } satisfies ApiStickerSetInfo;
const STICKER_EMOJI = '😎';
const STICKER_SIZE = 130;
const VARIANTS = [
  ['NewsCaughtUpTitle', 'NewsCaughtUpSubtitle'],
  ['NewsCaughtUpTitleScroll', 'NewsCaughtUpSubtitleScroll'],
  ['NewsCaughtUpTitleHeadlines', 'NewsCaughtUpSubtitleHeadlines'],
] as const;
const ERROR_TEXT_KEYS = ['NewsLoadErrorTitle', 'NewsLoadErrorSubtitle'] as const;

const NewsFeedEmpty = ({
  variant, isFullHeight, isError, stickerSetsById, observeIntersection, onClick,
}: OwnProps & StateProps) => {
  const lang = useLang();
  const stickerRef = useRef<HTMLDivElement>();
  const blockClickHandler = isError ? undefined : onClick;
  const clickableProps = useClickable<HTMLDivElement>(blockClickHandler);
  const [isStickerReady, markStickerReady] = useFlag();

  const sticker = useMemo(() => (
    Object.values(stickerSetsById)
      .find(({ shortName }) => shortName === NEWS_EMPTY_STICKER_SET_INFO.shortName)
      ?.stickers?.find(({ emoji }) => emoji === STICKER_EMOJI)
  ), [stickerSetsById]);

  const [titleKey, subtitleKey] = isError ? ERROR_TEXT_KEYS : VARIANTS[variant % VARIANTS.length];

  return (
    <div
      className={buildClassName(
        styles.empty, isFullHeight && styles.emptyFull, blockClickHandler && styles.emptyClickable,
      )}
      {...clickableProps}
    >
      <div ref={stickerRef} className={buildClassName(styles.emptySticker, isStickerReady && styles.emptyStickerReady)}>
        {sticker && (
          <StickerView
            containerRef={stickerRef}
            sticker={sticker}
            size={STICKER_SIZE}
            shouldLoop
            skipPreview
            observeIntersectionForPlaying={observeIntersection}
            onAnimatedStickerLoad={markStickerReady}
          />
        )}
      </div>
      <h3 className={styles.emptyTitle}>{lang(titleKey)}</h3>
      <p className={styles.emptySubtitle}>{lang(subtitleKey)}</p>
      {isError && onClick && (
        <Button className={styles.emptyRetry} size="smaller" color="translucent" noFastClick onClick={onClick}>
          {lang('Retry')}
        </Button>
      )}
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => ({
    stickerSetsById: global.stickers.setsById,
  }),
)(NewsFeedEmpty));
