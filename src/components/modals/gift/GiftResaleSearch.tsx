import type { RefObject } from '../../../lib/teact/teact';
import { memo, useEffect, useRef, useState } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiStarGiftRegular } from '../../../api/types';
import type { ResaleGiftsRecentSearch } from '../../../types';

import { requestMutation } from '../../../lib/fasterdom/fasterdom';
import { selectTabState } from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';

import useDebouncedCallback from '../../../hooks/useDebouncedCallback';
import useFlag from '../../../hooks/useFlag';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import SearchInput from '../../ui/SearchInput';
import ShowTransition from '../../ui/ShowTransition';
import ResaleGiftMenuAttributeSticker from './ResaleGiftMenuAttributeSticker';

import styles from './GiftResaleSearch.module.scss';

type OwnProps = {
  generationRef: RefObject<number>;
};

type StateProps = {
  query?: string;
  isFirstPageLoading?: boolean;
  recentSearches?: ResaleGiftsRecentSearch[];
  starGiftsById?: Record<string, ApiStarGiftRegular>;
};

// As in Telegram for Android and macOS
const SEARCH_DEBOUNCE = 350;

const GiftResaleSearch = ({
  generationRef,
  query,
  isFirstPageLoading,
  recentSearches,
  starGiftsById,
}: OwnProps & StateProps) => {
  const { updateResaleGiftsFilter, addRecentResaleGiftSearch } = getActions();
  const lang = useLang();

  const inputRef = useRef<HTMLInputElement>();
  const [value, setValue] = useState(query ?? '');
  const valueRef = useRef(value);
  const appliedQueryRef = useRef(query ?? '');
  const [isFocused, markFocused, unmarkFocused] = useFlag();

  // The query applied from here comes back after the typed text may have changed, so only an outside change is synced
  useEffect(() => {
    if ((query ?? '') === appliedQueryRef.current) return;

    appliedQueryRef.current = query ?? '';
    valueRef.current = query ?? '';
    setValue(query ?? '');
  }, [query]);

  const applyQuery = useLastCallback((newQuery: string) => {
    if (newQuery === appliedQueryRef.current) return;

    appliedQueryRef.current = newQuery;
    updateResaleGiftsFilter({ filter: { query: newQuery || undefined } });
    if (newQuery) addRecentResaleGiftSearch({ search: { type: 'query', query: newQuery } });
  });

  // Clear Filters starts a new generation at once, so the text typed before it stays unapplied
  const generation = useRef(generationRef.current).current;

  const applyTypedQuery = useDebouncedCallback(() => {
    // Teact clears the refs of an unmounted search
    if (generationRef.current === generation && valueRef.current !== undefined) applyQuery(valueRef.current.trim());
  }, [applyQuery, generation, generationRef], SEARCH_DEBOUNCE, true);

  const handleChange = useLastCallback((newValue: string) => {
    valueRef.current = newValue;
    setValue(newValue);

    if (!newValue.trim()) {
      applyQuery('');
      return;
    }

    applyTypedQuery();
  });

  const handleReset = useLastCallback(() => {
    handleChange('');
  });

  const handleRecentClick = useLastCallback((search: ResaleGiftsRecentSearch) => {
    if (search.type === 'collection') {
      updateResaleGiftsFilter({ filter: { giftIds: [search.giftId], query: undefined } });
      addRecentResaleGiftSearch({ search });
      requestMutation(() => inputRef.current?.blur());
      return;
    }

    valueRef.current = search.query;
    setValue(search.query);
    applyQuery(search.query);
  });

  const handleRecentMouseDown = useLastCallback((e: React.MouseEvent) => {
    e.preventDefault();
  });

  const shownRecentSearches = recentSearches?.filter(
    (search) => search.type === 'query' || starGiftsById?.[search.giftId],
  );
  const typedQuery = value.trim();
  const isSearching = Boolean(typedQuery) && (typedQuery !== query || isFirstPageLoading);
  const isRecentShown = isFocused && !value && Boolean(shownRecentSearches?.length);

  return (
    <div className={styles.root}>
      <SearchInput
        ref={inputRef}
        className={styles.input}
        value={value}
        isLoading={isSearching}
        placeholder={lang('GiftMarketSearch')}
        onChange={handleChange}
        onReset={handleReset}
        onFocus={markFocused}
        onBlur={unmarkFocused}
      />
      <ShowTransition className={styles.recent} isOpen={isRecentShown}>
        <div onMouseDown={handleRecentMouseDown}>
          <div className={styles.recentTitle}>{lang('GiftMarketRecent')}</div>
          <div className={styles.recentList}>
            {shownRecentSearches?.map((search) => {
              const gift = search.type === 'collection' ? starGiftsById![search.giftId] : undefined;

              return (
                <button
                  key={gift ? `collection_${gift.id}` : `query_${search.type === 'query' && search.query}`}
                  type="button"
                  className={buildClassName(styles.recentItem, gift && styles.recentCollection)}
                  onClick={() => handleRecentClick(search)}
                >
                  {gift && (
                    <ResaleGiftMenuAttributeSticker
                      className={styles.recentSticker}
                      sticker={gift.sticker}
                      type="model"
                    />
                  )}
                  {gift ? gift.title : search.type === 'query' && search.query}
                </button>
              );
            })}
          </div>
        </div>
      </ShowTransition>
    </div>
  );
};

export default memo(withGlobal<OwnProps>((global): Complete<StateProps> => {
  const { resaleGifts } = selectTabState(global);

  return {
    query: resaleGifts.filter.query,
    isFirstPageLoading: resaleGifts.isLoading && !resaleGifts.nextOffset,
    recentSearches: global.recentResaleGiftSearches,
    starGiftsById: global.starGifts?.byId,
  };
})(GiftResaleSearch));
