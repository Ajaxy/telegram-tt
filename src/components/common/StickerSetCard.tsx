import { memo } from '../../lib/teact/teact';

import type { ApiSticker, ApiStickerSet } from '../../api/types';
import type { ObserveFn } from '../../hooks/useIntersectionObserver';

import { STICKER_SIZE_GENERAL_SETTINGS } from '../../config';
import buildClassName from '../../util/buildClassName';

import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';

import Row, { RowDividerInset, RowIcon } from '../gili/layout/Row';
import StickerSetCover from '../middle/composer/StickerSetCover';
import Button from '../ui/Button';
import StickerButton from './StickerButton';

import './StickerSetCard.scss';

type OwnProps = {
  stickerSet?: ApiStickerSet;
  noPlay?: boolean;
  className?: string;
  observeIntersection: ObserveFn;
  onClick: (value: ApiSticker) => void;
};

const StickerSetCard = ({
  stickerSet,
  noPlay,
  className,
  observeIntersection,
  onClick,
}: OwnProps) => {
  const lang = useLang();

  const firstSticker = stickerSet?.stickers?.[0];

  const handleCardClick = useLastCallback(() => {
    if (firstSticker) onClick(firstSticker);
  });

  if (!stickerSet?.stickers) {
    return undefined;
  }

  function renderPreview() {
    if (!stickerSet) return undefined;
    if (stickerSet.hasThumbnail || !firstSticker) {
      return (
        <Button
          ariaLabel={stickerSet.title}
          color="translucent"
          isRtl={lang.isRtl}
        >
          <StickerSetCover
            stickerSet={stickerSet}
            size={STICKER_SIZE_GENERAL_SETTINGS}
            noPlay={noPlay}
            observeIntersection={observeIntersection}
          />
        </Button>
      );
    } else {
      return (
        <StickerButton
          sticker={firstSticker}
          size={STICKER_SIZE_GENERAL_SETTINGS}
          title={stickerSet.title}
          noPlay={noPlay}
          observeIntersection={observeIntersection}
          noContextMenu
          isCurrentUserPremium
          clickArg={undefined}
        />
      );
    }
  }

  return (
    <Row
      before={<RowIcon>{renderPreview()}</RowIcon>}
      title={stickerSet.title}
      subtitle={lang('StickerPackStickerCount', {
        count: lang.number(stickerSet.count),
      }, { pluralValue: stickerSet.count })}
      dividerInset={RowDividerInset.Preview}
      className={buildClassName('StickerSetCard', className)}
      isInactive={!firstSticker}
      onClick={handleCardClick}
    />
  );
};

export default memo(StickerSetCard);
