import { memo } from '../../../lib/teact/teact';

import type { ApiInterestCategory } from '../../../api/types';
import type { ObserveFn } from '../../../hooks/useIntersectionObserver';

import { requestMutation } from '../../../lib/fasterdom/fasterdom';
import buildClassName from '../../../util/buildClassName';
import renderText from '../../common/helpers/renderText';

import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useEntranceAnimation from './hooks/useEntranceAnimation';

import CustomEmoji from '../../common/CustomEmoji';
import Button from '../../ui/Button';

import styles from './NewsInterests.module.scss';

type OwnProps = {
  categories?: ApiInterestCategory[];
  selectedIds: number[];
  hasError?: boolean;
  noTitle?: boolean;
  appearIndex?: number;
  withFadeIn?: boolean;
  observeIntersection?: ObserveFn;
  onToggle: (id: number) => void;
  onRetry: NoneToVoidFunction;
};

const EMOJI_SIZE = 19;

const NewsInterests = ({
  categories, selectedIds, hasError, noTitle, appearIndex, withFadeIn, observeIntersection, onToggle, onRetry,
}: OwnProps) => {
  const lang = useLang();
  const entrance = useEntranceAnimation({ appearIndex, withFadeIn });

  const handleChipClick = useLastCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    setChipFillOrigin(e);
    onToggle(Number(e.currentTarget.dataset.categoryId));
  });

  if (!categories?.length) {
    return hasError ? (
      <div className={styles.retry}>
        <Button size="smaller" color="translucent" noFastClick onClick={onRetry}>{lang('Retry')}</Button>
      </div>
    ) : undefined;
  }

  return (
    <div
      className={buildClassName(styles.root, entrance.className)}
      style={entrance.style}
      onAnimationEnd={entrance.handleAnimationEnd}
    >
      {!noTitle && <h3 className={styles.title}>{lang('NewsInterests')}</h3>}
      <div className={styles.chips}>
        {categories.map(({ id, title, emoji, emojiDocumentId }) => {
          const isSelected = selectedIds.includes(id);

          return (
            <button
              key={id}
              type="button"
              className={buildClassName(styles.chip, isSelected && styles.selected)}
              role="checkbox"
              aria-checked={isSelected}
              data-category-id={id}
              onClick={handleChipClick}
            >
              {emojiDocumentId ? (
                <CustomEmoji
                  className={styles.emoji}
                  documentId={emojiDocumentId}
                  size={EMOJI_SIZE}
                  observeIntersectionForLoading={observeIntersection}
                  observeIntersectionForPlaying={observeIntersection}
                />
              ) : emoji && (
                <span className={styles.emoji}>{renderText(emoji)}</span>
              )}
              <span className={styles.chipTitle}>{renderText(title)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export function setChipFillOrigin(e: React.MouseEvent<HTMLButtonElement>) {
  const chip = e.currentTarget;
  const rect = chip.getBoundingClientRect();
  const x = e.clientX ? e.clientX - rect.left : rect.width / 2;
  const y = e.clientY ? e.clientY - rect.top : rect.height / 2;

  requestMutation(() => {
    chip.style.setProperty('--fill-origin-x', `${x}px`);
    chip.style.setProperty('--fill-origin-y', `${y}px`);
  });
}

export default memo(NewsInterests);
