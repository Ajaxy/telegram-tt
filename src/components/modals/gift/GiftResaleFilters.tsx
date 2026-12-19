import { type MouseEvent as ReactMouseEvent } from 'react';
import type { ElementRef } from '../../../lib/teact/teact';
import {
  memo,
  useMemo,
  useRef,
  useState } from '../../../lib/teact/teact';
import { setExtraStyles } from '../../../lib/teact/teact-dom';
import { getActions, getGlobal, withGlobal } from '../../../global';

import type {
  ApiAppConfig,
  ApiStarGiftAttribute,
  ApiStarGiftAttributeBackdrop,
  ApiStarGiftAttributeCounter,
  ApiStarGiftAttributeModel,
  ApiStarGiftAttributePattern,
  ApiStarGiftRegular,
} from '../../../api/types';
import type { ResaleGiftsFilterOptions, ResaleGiftsSortType } from '../../../types';
import type { IconName } from '../../../types/icons';

import { requestMeasure, requestMutation } from '../../../lib/fasterdom/fasterdom';
import {
  getDefaultResaleGiftsSources, getMergedResaleCollectionsLimit, getStarsInTon,
} from '../../../global/helpers/stars';
import {
  selectCanIncludeFragmentInResaleRequest, selectCanIncludeFragmentResaleGifts, selectResaleGiftsRequestFilter,
  selectTabState,
} from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import { formatTonAsIcon } from '../../../util/localization/format';
import { clamp } from '../../../util/math';
import { REM } from '../../common/helpers/mediaDimensions';

import useContextMenuHandlers from '../../../hooks/useContextMenuHandlers';
import { useIntersectionObserver } from '../../../hooks/useIntersectionObserver';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useResizeObserver from '../../../hooks/useResizeObserver';

import Icon from '../../common/icons/Icon';
import NewBadge from '../../common/NewBadge';
import RadialPatternBackground from '../../common/profile/RadialPatternBackground';
import Checkbox from '../../gili/primitives/Checkbox';
import Radio from '../../gili/primitives/Radio';
import Menu from '../../ui/Menu';
import MenuItem from '../../ui/MenuItem';
import MenuSeparator from '../../ui/MenuSeparator';
import SearchInput from '../../ui/SearchInput';
import GiftResaleChipLabel from './GiftResaleChipLabel';
import ResaleGiftMenuAttributeSticker from './ResaleGiftMenuAttributeSticker';

import styles from './GiftResaleFilters.module.scss';

type FilterType = 'resale' | 'craft';

type OwnProps = {
  dialogRef: ElementRef<HTMLDivElement>;
  className?: string;
  filterType?: FilterType;
};
type StateProps = {
  filter: ResaleGiftsFilterOptions;
  attributes?: ApiStarGiftAttribute[];
  counters?: ApiStarGiftAttributeCounter[];
  starGiftsById?: Record<string, ApiStarGiftRegular>;
  appConfig: ApiAppConfig;
  collectionsLimit: number;
  shouldShowStarsSource?: boolean;
  shouldShowTonSource?: boolean;
  shouldShowFragmentSource?: boolean;
};

type SortMenuItem = { type: ResaleGiftsSortType; langKey: 'GiftMarketSortNewest' | 'GiftMarketSortPriceAsc'
  | 'GiftMarketSortPriceDesc' | 'GiftMarketSortNumber'; };

const DEFAULT_CRAFT_FILTER: ResaleGiftsFilterOptions = { sortType: 'byPrice' };
type MenuAttribute = ApiStarGiftAttributeModel | ApiStarGiftAttributePattern | ApiStarGiftAttributeBackdrop;
type CountersMap = {
  model: Map<string, number>;
  pattern: Map<string, number>;
  backdrop: Map<number, number>;
};

const EDGE_FADE_SIZE = 1.5;
const MENU_TOP_OFFSET = 2.25 * REM;
const MENU_BOTTOM_MARGIN = 0.5 * REM;
const PRICE_WHOLE_FROM = 100;

const SORT_MENU_ITEMS: SortMenuItem[] = [
  { type: 'byDate', langKey: 'GiftMarketSortNewest' },
  { type: 'byPrice', langKey: 'GiftMarketSortPriceAsc' },
  { type: 'byPriceDesc', langKey: 'GiftMarketSortPriceDesc' },
  { type: 'byNumber', langKey: 'GiftMarketSortNumber' },
];

const GiftResaleFilters = ({
  attributes,
  counters,
  filter,
  starGiftsById,
  appConfig,
  collectionsLimit,
  dialogRef,
  className,
  filterType = 'resale',
  shouldShowStarsSource,
  shouldShowTonSource,
  shouldShowFragmentSource,
}: OwnProps & StateProps) => {
  const {
    updateResaleGiftsFilter,
    updateCraftGiftsFilter,
    showNotification,
    addRecentResaleGiftSearch,
  } = getActions();
  const lang = useLang();

  const [searchCollectionQuery, setSearchCollectionQuery] = useState('');
  const [searchModelQuery, setSearchModelQuery] = useState('');
  const [searchBackdropQuery, setSearchBackdropQuery] = useState('');
  const [searchPatternQuery, setSearchPatternQuery] = useState('');
  const [collectionsOrderIds, setCollectionsOrderIds] = useState<string[] | undefined>();
  const [menuOrderKeys, setMenuOrderKeys] = useState<string[] | undefined>();
  const [menuAvailableHeight, setMenuAvailableHeight] = useState<number | undefined>();
  const [isFragmentSourceShownInMenu, setIsFragmentSourceShownInMenu] = useState(shouldShowFragmentSource);

  const buttonsContainerRef = useRef<HTMLDivElement>();

  const handleSearchCollectionInputReset = useLastCallback(() => setSearchCollectionQuery(''));
  const handleSearchModelInputReset = useLastCallback(() => setSearchModelQuery(''));
  const handleSearchBackdropInputReset = useLastCallback(() => setSearchBackdropQuery(''));
  const handleSearchPatternInputReset = useLastCallback(() => setSearchPatternQuery(''));

  // The edges fade in as far as chips are hidden behind them, so the fade grows with the scroll instead of switching
  const updateEdgeFades = useLastCallback(() => {
    const element = buttonsContainerRef.current;
    if (!element) return;

    requestMeasure(() => {
      const maxScroll = element.scrollWidth - element.clientWidth;
      const isRtl = getComputedStyle(element).direction === 'rtl';
      const hiddenLeft = isRtl ? maxScroll + element.scrollLeft : element.scrollLeft;
      const fadeSize = EDGE_FADE_SIZE * REM;

      requestMutation(() => {
        setExtraStyles(element, {
          '--_fade-left': String(clamp(hiddenLeft / fadeSize, 0, 1)),
          '--_fade-right': String(clamp((maxScroll - hiddenLeft) / fadeSize, 0, 1)),
        });
      });
    });
  });

  useResizeObserver(buttonsContainerRef, updateEdgeFades);

  const isCraft = filterType === 'craft';

  const selectedGiftIds = filter.giftIds ?? [];

  const isModelShown = isCraft || selectedGiftIds.length === 1;
  const hasSourceItems = shouldShowStarsSource || shouldShowTonSource || isFragmentSourceShownInMenu;

  // Quick clicks can come before a deferred render, so each toggle starts from the current filter
  const getCurrentFilter = () => {
    const tabState = selectTabState(getGlobal());
    return isCraft ? tabState.giftCraftModal?.marketFilter || DEFAULT_CRAFT_FILTER : tabState.resaleGifts.filter;
  };

  const getKeptFragmentChoice = () => {
    const global = getGlobal();
    return getCurrentFilter().fragmentOnly
      ?? getDefaultResaleGiftsSources(global.appConfig, selectCanIncludeFragmentResaleGifts(global)).fragmentOnly;
  };

  const handleFilterUpdate = useLastCallback((update: Partial<ResaleGiftsFilterOptions>) => {
    if (isCraft) {
      updateCraftGiftsFilter({ filter: { ...getCurrentFilter(), ...update } });
    } else {
      updateResaleGiftsFilter({ filter: update });
    }
  });

  // Unchecking the last source selects the other ones, so the market never asks for no source
  const handleSourceChange = useLastCallback((source: 'starsOnly' | 'tonOnly' | 'fragmentOnly') => {
    const visibleSources = {
      starsOnly: Boolean(shouldShowStarsSource),
      tonOnly: Boolean(shouldShowTonSource),
      fragmentOnly: Boolean(isFragmentSourceShownInMenu),
    };
    const selectedSources = {
      starsOnly: visibleSources.starsOnly && Boolean(filter.starsOnly),
      tonOnly: visibleSources.tonOnly && Boolean(filter.tonOnly),
      fragmentOnly: visibleSources.fragmentOnly && Boolean(filter.fragmentOnly),
      [source]: !filter[source],
    };
    const sources = selectedSources.starsOnly || selectedSources.tonOnly || selectedSources.fragmentOnly
      ? selectedSources
      : { ...visibleSources, [source]: false };
    if (!sources.starsOnly && !sources.tonOnly && !sources.fragmentOnly) return;

    // Fragment unavailable for this request keeps its choice, the default one included, for when it is available again
    const isFragmentKept = !isCraft && !shouldShowFragmentSource && source !== 'fragmentOnly';
    handleFilterUpdate({
      ...sources,
      fragmentOnly: isFragmentKept ? getKeptFragmentChoice() : sources.fragmentOnly,
    });
  });

  const countersMap = useMemo(() => {
    const map: CountersMap = {
      model: new Map(),
      pattern: new Map(),
      backdrop: new Map(),
    };

    for (const counter of counters ?? []) {
      const { attribute, count } = counter;
      if (attribute.type === 'model') {
        map.model.set(attribute.documentId, count);
      } else if (attribute.type === 'pattern') {
        map.pattern.set(attribute.documentId, count);
      } else if (attribute.type === 'backdrop') {
        map.backdrop.set(attribute.backdropId, count);
      }
    }

    return map;
  }, [counters]);

  // As in Telegram for Android, the rows go by their number of lots as the menu opens and keep that order while
  // it stays open, so a picked row does not jump when the counters change
  const filteredAttributes = useMemo(() => {
    const getRank = (attribute: MenuAttribute) => {
      const index = menuOrderKeys?.indexOf(getAttributeKey(attribute)) ?? -1;
      return index === -1 ? Infinity : index;
    };
    const sorted = (attributes ?? [])
      .filter((attribute): attribute is MenuAttribute => (
        attribute.type === 'model' || attribute.type === 'pattern' || attribute.type === 'backdrop'
      ))
      .filter((attribute) => getAttributeCount(countersMap, attribute) || getRank(attribute) !== Infinity)
      .sort((a, b) => (getRank(a) - getRank(b))
        || (getAttributeCount(countersMap, b) - getAttributeCount(countersMap, a)));

    return {
      model: sorted.filter((attribute): attribute is ApiStarGiftAttributeModel => attribute.type === 'model'),
      pattern: sorted.filter((attribute): attribute is ApiStarGiftAttributePattern => attribute.type === 'pattern'),
      backdrop: sorted.filter((attribute): attribute is ApiStarGiftAttributeBackdrop => attribute.type === 'backdrop'),
    };
  }, [attributes, countersMap, menuOrderKeys]);

  const filteredAndSearchedAttributes = useMemo(() => {
    return {
      model: filterByName(filteredAttributes.model, searchModelQuery),
      pattern: filterByName(filteredAttributes.pattern, searchPatternQuery),
      backdrop: filterByName(filteredAttributes.backdrop, searchBackdropQuery),
    };
  }, [filteredAttributes, searchModelQuery, searchBackdropQuery, searchPatternQuery]);

  const collections = useMemo(() => {
    if (isCraft || !starGiftsById) return [];

    // As in Telegram for Android: new collections first, then the latest released
    const onSale = Object.values(starGiftsById)
      .filter((gift) => gift.availabilityResale)
      .sort((a, b) => Number(Boolean(b.isNew)) - Number(Boolean(a.isNew)) || compareIdsDesc(a.id, b.id));
    const orderIds = collectionsOrderIds ?? [];
    const sorted = orderIds.length
      ? [
        ...onSale.filter((gift) => orderIds.includes(gift.id)),
        ...onSale.filter((gift) => !orderIds.includes(gift.id)),
      ]
      : onSale;

    return filterByName(sorted, searchCollectionQuery, (gift) => gift.title);
  }, [isCraft, starGiftsById, collectionsOrderIds, searchCollectionQuery]);

  // Sort Menu
  const sortMenuRef = useRef<HTMLDivElement>();
  const {
    isContextMenuOpen: isSortContextMenuOpen,
    contextMenuAnchor: sortContextMenuAnchor,
    handleContextMenu: handleSortContextMenu,
    handleContextMenuClose: handleSortContextMenuClose,
    handleContextMenuHide: handleSortContextMenuHide,
  } = useContextMenuHandlers(dialogRef, undefined, undefined, true);
  const getSortMenuElement = useLastCallback(() => sortMenuRef.current!);

  // Collection Menu
  const collectionMenuRef = useRef<HTMLDivElement>();
  const {
    isContextMenuOpen: isCollectionContextMenuOpen,
    contextMenuAnchor: collectionContextMenuAnchor,
    handleContextMenu: handleCollectionContextMenu,
    handleContextMenuClose: handleCollectionContextMenuClose,
    handleContextMenuHide: handleCollectionContextMenuHide,
  } = useContextMenuHandlers(dialogRef, undefined, undefined, true);
  const getCollectionMenuElement = useLastCallback(() => collectionMenuRef.current!);

  // Model Menu
  const modelMenuRef = useRef<HTMLDivElement>();
  const {
    isContextMenuOpen: isModelContextMenuOpen,
    contextMenuAnchor: modelContextMenuAnchor,
    handleContextMenu: handleModelContextMenu,
    handleContextMenuClose: handleModelContextMenuClose,
    handleContextMenuHide: handleModelContextMenuHide,
  } = useContextMenuHandlers(dialogRef, undefined, undefined, true);
  const getModelMenuElement = useLastCallback(
    () => modelMenuRef.current!,
  );

  // Backdrop Menu
  const backdropMenuRef = useRef<HTMLDivElement>();
  const {
    isContextMenuOpen: isBackdropContextMenuOpen,
    contextMenuAnchor: backdropContextMenuAnchor,
    handleContextMenu: handleBackdropContextMenu,
    handleContextMenuClose: handleBackdropContextMenuClose,
    handleContextMenuHide: handleBackdropContextMenuHide,
  } = useContextMenuHandlers(dialogRef, undefined, undefined, true);
  const getBackdropMenuElement = useLastCallback(() => backdropMenuRef.current!);

  // Pattern Menu
  const patternMenuRef = useRef<HTMLDivElement>();
  const {
    isContextMenuOpen: isPatternContextMenuOpen,
    contextMenuAnchor: patternContextMenuAnchor,
    handleContextMenu: handlePatternContextMenu,
    handleContextMenuClose: handlePatternContextMenuClose,
    handleContextMenuHide: handlePatternContextMenuHide,
  } = useContextMenuHandlers(dialogRef, undefined, undefined, true);
  const getPatternMenuElement = useLastCallback(() => patternMenuRef.current!);

  // Fragment depends on the sort type, so its row stays while the menu closes after a sort is picked
  const handleSortMenuOpen = useLastCallback((e: ReactMouseEvent<HTMLDivElement, MouseEvent>) => {
    setIsFragmentSourceShownInMenu(shouldShowFragmentSource);
    handleSortContextMenu(e);
  });

  // On short screens the list ends at the bottom of the dialog, which clips everything below it
  const measureMenuAvailableHeight = () => {
    const dialogBottom = dialogRef.current!.getBoundingClientRect().bottom;
    const rowTop = buttonsContainerRef.current!.getBoundingClientRect().top;
    setMenuAvailableHeight(dialogBottom - rowTop - MENU_TOP_OFFSET - MENU_BOTTOM_MARGIN);
  };

  const handleCollectionMenuOpen = useLastCallback((e: ReactMouseEvent<HTMLDivElement, MouseEvent>) => {
    measureMenuAvailableHeight();
    setCollectionsOrderIds(selectedGiftIds);
    handleCollectionContextMenu(e);
  });

  const freezeMenuOrder = (type: MenuAttribute['type']) => {
    setMenuOrderKeys((attributes ?? [])
      .filter((attribute): attribute is MenuAttribute => attribute.type === type)
      .filter((attribute) => getAttributeCount(countersMap, attribute))
      .sort((a, b) => getAttributeCount(countersMap, b) - getAttributeCount(countersMap, a))
      .map(getAttributeKey));
  };

  const handleModelMenuOpen = useLastCallback((e: ReactMouseEvent<HTMLDivElement, MouseEvent>) => {
    measureMenuAvailableHeight();
    freezeMenuOrder('model');
    handleModelContextMenu(e);
  });

  const handleBackdropMenuOpen = useLastCallback((e: ReactMouseEvent<HTMLDivElement, MouseEvent>) => {
    measureMenuAvailableHeight();
    freezeMenuOrder('backdrop');
    handleBackdropContextMenu(e);
  });

  const handlePatternMenuOpen = useLastCallback((e: ReactMouseEvent<HTMLDivElement, MouseEvent>) => {
    measureMenuAvailableHeight();
    freezeMenuOrder('pattern');
    handlePatternContextMenu(e);
  });

  const menuListStyle = menuAvailableHeight !== undefined
    ? `--_menu-available-height: ${menuAvailableHeight}px`
    : undefined;

  const sortIconName = filter.sortType === 'byDate' ? 'sort-by-date'
    : filter.sortType === 'byNumber' ? 'sort-by-number'
      : 'sort-by-price';
  const sortLabel = filter.sortType === 'byDate' ? lang('ValueGiftSortByDate')
    : filter.sortType === 'byNumber' ? lang('ValueGiftSortByNumber')
      : lang('ValueGiftSortByPrice');

  const collectionsCount = selectedGiftIds.length;
  const collectionLabel = collectionsCount > 1
    ? lang('GiftMarketCollections', { count: collectionsCount }, { pluralValue: collectionsCount })
    : (collectionsCount === 1 && starGiftsById?.[selectedGiftIds[0]]?.title) || lang('GiftMarketCollection');

  const modelsCount = filter.modelAttributes?.length || 0;
  const modelLabel = modelsCount
    ? lang('GiftAttributeModelPlural', { count: modelsCount }, { pluralValue: modelsCount })
    : lang('GiftAttributeModel');
  const backdropsCount = filter.backdropAttributes?.length || 0;
  const backdropLabel = backdropsCount
    ? lang('GiftAttributeBackdropPlural', { count: backdropsCount }, { pluralValue: backdropsCount })
    : lang('GiftAttributeBackdrop');
  const patternsCount = filter.patternAttributes?.length || 0;
  const patternLabel = patternsCount
    ? lang('GiftAttributeSymbolPlural', { count: patternsCount }, { pluralValue: patternsCount })
    : lang('GiftAttributeSymbol');

  const handleSortMenuItemClick = useLastCallback((type: ResaleGiftsSortType) => {
    handleFilterUpdate({ sortType: type });
  });

  // With nothing picked separately everything is already selected, so Select All keeps the market as it is
  const handleSelectedAllCollectionsClick = useLastCallback(() => {
    if (getCurrentFilter().giftIds?.length) handleFilterUpdate({ giftIds: [] });
  });
  const handleSelectedAllModelsClick = useLastCallback(() => {
    if (getCurrentFilter().modelAttributes?.length) handleFilterUpdate({ modelAttributes: [] });
  });
  const handleSelectedAllPatternsClick = useLastCallback(() => {
    if (getCurrentFilter().patternAttributes?.length) handleFilterUpdate({ patternAttributes: [] });
  });
  const handleSelectedAllBackdropsClick = useLastCallback(() => {
    if (getCurrentFilter().backdropAttributes?.length) handleFilterUpdate({ backdropAttributes: [] });
  });

  const handleCollectionMenuItemClick = useLastCallback((giftId: string) => {
    const currentGiftIds = getCurrentFilter().giftIds ?? [];
    if (currentGiftIds.includes(giftId)) {
      handleFilterUpdate({ giftIds: currentGiftIds.filter((id) => id !== giftId) });
      return;
    }

    if (currentGiftIds.length >= collectionsLimit) {
      showNotification({
        message: {
          key: 'GiftMarketCollectionsLimit',
          variables: { count: collectionsLimit },
          options: { pluralValue: collectionsLimit },
        },
      });
      return;
    }

    handleFilterUpdate({ giftIds: [...currentGiftIds, giftId] });
    addRecentResaleGiftSearch({ search: { type: 'collection', giftId } });
  });

  const handleModelMenuItemClick = useLastCallback((attribute: ApiStarGiftAttributeModel) => {
    const modelAttributes = getCurrentFilter().modelAttributes || [];
    const documentId = attribute.sticker.id;
    const isActive = modelAttributes.some((item) => item.documentId === documentId);
    handleFilterUpdate({
      modelAttributes: isActive
        ? modelAttributes.filter((item) => item.documentId !== documentId)
        : [...modelAttributes, { type: 'model', documentId }],
    });
  });

  const handlePatternMenuItemClick = useLastCallback((attribute: ApiStarGiftAttributePattern) => {
    const patternAttributes = getCurrentFilter().patternAttributes || [];
    const documentId = attribute.sticker.id;
    const isActive = patternAttributes.some((item) => item.documentId === documentId);
    handleFilterUpdate({
      patternAttributes: isActive
        ? patternAttributes.filter((item) => item.documentId !== documentId)
        : [...patternAttributes, { type: 'pattern', documentId }],
    });
  });

  const handleBackdropMenuItemClick = useLastCallback((attribute: ApiStarGiftAttributeBackdrop) => {
    const backdropAttributes = getCurrentFilter().backdropAttributes || [];
    const { backdropId } = attribute;
    const isActive = backdropAttributes.some((item) => item.backdropId === backdropId);
    handleFilterUpdate({
      backdropAttributes: isActive
        ? backdropAttributes.filter((item) => item.backdropId !== backdropId)
        : [...backdropAttributes, { type: 'backdrop', backdropId }],
    });
  });

  function renderDropdownArrows(isOpen?: boolean) {
    return (
      <div className={styles.dropdownArrows}>
        <div className={buildClassName(styles.arrowLine, styles.topLeft, isOpen && styles.open)} />
        <div className={buildClassName(styles.arrowLine, styles.topRight, isOpen && styles.open)} />
        <div className={buildClassName(styles.arrowLine, styles.bottomLeft, isOpen && styles.open)} />
        <div className={buildClassName(styles.arrowLine, styles.bottomRight, isOpen && styles.open)} />
      </div>
    );
  }

  function renderChip(
    key: string,
    label: string,
    onTrigger: (e: ReactMouseEvent<HTMLDivElement, MouseEvent>) => void,
    isOpen?: boolean,
    iconName?: IconName,
  ) {
    return (
      <div key={key} className={styles.item} onClick={onTrigger}>
        {iconName && <Icon name={iconName} className={styles.itemIcon} />}
        <GiftResaleChipLabel text={label} />
        {isOpen !== undefined && renderDropdownArrows(isOpen)}
      </div>
    );
  }

  function renderCheckbox(isChecked: boolean) {
    return <Checkbox className={styles.menuItemCheckbox} checked={isChecked} nonInteractive />;
  }

  function renderSelectAllMenuItem(isSelectedAll: boolean, onClick: NoneToVoidFunction) {
    return (
      <MenuItem onClick={onClick}>
        {renderCheckbox(isSelectedAll)}
        <div className={styles.menuItemText}>
          {lang('ContextMenuItemSelectAll')}
        </div>
      </MenuItem>
    );
  }

  function renderSortMenuItems() {
    return (
      <>
        {SORT_MENU_ITEMS.map(({ type, langKey }) => {
          if (isCraft && type === 'byPriceDesc') return undefined;

          return (
            <MenuItem key={type} onClick={() => { handleSortMenuItemClick(type); }}>
              <Radio
                className={styles.menuItemCheckbox}
                value={type}
                checked={filter.sortType === type}
                nonInteractive
              />
              <div className={styles.menuItemText}>
                {lang(langKey)}
              </div>
            </MenuItem>
          );
        })}
        {hasSourceItems && (
          <>
            <MenuSeparator />
            {shouldShowStarsSource && (
              <MenuItem onClick={() => handleSourceChange('starsOnly')}>
                {renderCheckbox(Boolean(filter.starsOnly))}
                <div className={styles.menuItemText}>{lang('GiftResaleFilterForStars')}</div>
              </MenuItem>
            )}
            {shouldShowTonSource && (
              <MenuItem onClick={() => handleSourceChange('tonOnly')}>
                {renderCheckbox(Boolean(filter.tonOnly))}
                <div className={styles.menuItemText}>{lang('GiftResaleFilterForTon')}</div>
              </MenuItem>
            )}
            {isFragmentSourceShownInMenu && (
              <MenuItem onClick={() => handleSourceChange('fragmentOnly')}>
                {renderCheckbox(Boolean(filter.fragmentOnly))}
                <div className={styles.menuItemText}>{lang('GiftResaleFilterFromFragment')}</div>
              </MenuItem>
            )}
          </>
        )}
      </>
    );
  }

  function renderSortMenu() {
    return (
      <Menu
        isOpen={isSortContextMenuOpen}
        anchor={sortContextMenuAnchor}
        ref={sortMenuRef}
        className={buildClassName(
          styles.menu,
          styles.left,
          'with-menu-transitions',
        )}
        getMenuElement={getSortMenuElement}
        autoClose
        onClose={handleSortContextMenuClose}
        onCloseAnimationEnd={handleSortContextMenuHide}
        positionX="left"
      >
        {renderSortMenuItems()}
      </Menu>
    );
  }

  const handleSearchInputClick = useLastCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
  });

  const collectionMenuItemsContainerRef = useRef<HTMLDivElement>();
  const { observe: observeCollection } = useIntersectionObserver({
    rootRef: collectionMenuItemsContainerRef,
    isDisabled: !collectionContextMenuAnchor,
  });

  function renderCollectionMenuItems() {
    const isSelectedAll = selectedGiftIds.length === 0;
    return (
      <div
        className={buildClassName(styles.menuContentContainer, 'no-scrollbar')}
        style={menuListStyle}
        ref={collectionMenuItemsContainerRef}
      >
        <SearchInput
          onClick={handleSearchInputClick}
          className={styles.search}
          value={searchCollectionQuery}
          onChange={setSearchCollectionQuery}
          onReset={handleSearchCollectionInputReset}
          placeholder={lang('Search')}
        />
        {renderSelectAllMenuItem(isSelectedAll, handleSelectedAllCollectionsClick)}
        {collections.map((gift) => (
          <MenuItem
            key={gift.id}
            onClick={() => {
              handleCollectionMenuItemClick(gift.id);
            }}
          >
            {renderCheckbox(isSelectedAll || selectedGiftIds.includes(gift.id))}
            <ResaleGiftMenuAttributeSticker
              className={styles.sticker}
              sticker={gift.sticker}
              type="model"
              observeIntersectionForLoading={observeCollection}
              observeIntersectionForPlaying={observeCollection}
            />
            <div className={styles.menuItemStickerText}>
              {gift.title}
              {gift.isNew && <NewBadge className={styles.newBadge} />}
            </div>
            {renderCollectionPrice(gift)}
          </MenuItem>
        ))}
        {!collections.length && (
          <div className={styles.menuEmpty}>{lang('GiftMarketNoCollections')}</div>
        )}
      </div>
    );
  }

  function renderCollectionPrice(gift: ApiStarGiftRegular) {
    const price = gift.resellMinStars ? getStarsInTon(gift.resellMinStars, appConfig) : undefined;
    if (!price) return undefined;

    // As in Telegram for Android: whole Grams from 100, one decimal below
    const roundedPrice = price >= PRICE_WHOLE_FROM ? Math.round(price) : Math.round(price * 10) / 10;
    return formatTonAsIcon(lang, lang.number(roundedPrice), { containerClassName: styles.menuItemPrice });
  }

  function renderCollectionMenu() {
    return (
      <Menu
        isOpen={isCollectionContextMenuOpen}
        anchor={collectionContextMenuAnchor}
        ref={collectionMenuRef}
        bubbleClassName={styles.listBubble}
        className={buildClassName(
          styles.menu,
          styles.left,
          'with-menu-transitions',
        )}
        getMenuElement={getCollectionMenuElement}
        onClose={handleCollectionContextMenuClose}
        onCloseAnimationEnd={handleCollectionContextMenuHide}
        positionX="left"
      >
        {renderCollectionMenuItems()}
      </Menu>
    );
  }

  const modelMenuItemsContainerRef = useRef<HTMLDivElement>();
  const { observe } = useIntersectionObserver({
    rootRef: modelMenuItemsContainerRef,
    isDisabled: !modelContextMenuAnchor,
  });

  function renderModelMenuItems() {
    const models = filteredAndSearchedAttributes.model;
    const selectedAttributes = filter.modelAttributes ?? [];
    const isSelectedAll = selectedAttributes.length === 0;
    return (
      <div
        className={buildClassName(styles.menuContentContainer, 'no-scrollbar')}
        style={menuListStyle}
        ref={modelMenuItemsContainerRef}
      >
        <SearchInput
          onClick={handleSearchInputClick}
          className={styles.search}
          value={searchModelQuery}
          onChange={setSearchModelQuery}
          onReset={handleSearchModelInputReset}
          placeholder={lang('Search')}
        />
        {renderSelectAllMenuItem(isSelectedAll, handleSelectedAllModelsClick)}
        {models.map((model) => {
          const isSelected = isSelectedAll
            || selectedAttributes.some((attr) => attr.documentId === model.sticker.id);
          return (
            <MenuItem
              key={model.sticker.id}
              onClick={() => {
                handleModelMenuItemClick(model);
              }}
            >
              {renderCheckbox(isSelected)}
              <ResaleGiftMenuAttributeSticker
                className={styles.sticker}
                sticker={model.sticker}
                type="model"
                observeIntersectionForLoading={observe}
                observeIntersectionForPlaying={observe}
              />
              <div className={styles.menuItemStickerText}>
                {model.name}
                <span className={styles.menuItemCount}>
                  {lang.number(countersMap.model.get(model.sticker.id) || 0)}
                </span>
              </div>
            </MenuItem>
          );
        })}
      </div>
    );
  }

  function renderModelMenu() {
    return (
      <Menu
        isOpen={isModelContextMenuOpen}
        anchor={modelContextMenuAnchor}
        ref={modelMenuRef}
        bubbleClassName={styles.listBubble}
        className={buildClassName(
          styles.menu,
          styles.left,
          'with-menu-transitions',
        )}
        getMenuElement={getModelMenuElement}
        onClose={handleModelContextMenuClose}
        onCloseAnimationEnd={handleModelContextMenuHide}
      >
        {renderModelMenuItems()}
      </Menu>
    );
  }

  function renderBackdropMenuItems() {
    const backdrops = filteredAndSearchedAttributes.backdrop;
    const selectedAttributes = filter.backdropAttributes ?? [];
    const isSelectedAll = selectedAttributes.length === 0;

    return (
      <div
        className={buildClassName(styles.menuContentContainer, 'no-scrollbar')}
        style={menuListStyle}
      >
        <SearchInput
          onClick={handleSearchInputClick}
          className={styles.search}
          value={searchBackdropQuery}
          onChange={setSearchBackdropQuery}
          onReset={handleSearchBackdropInputReset}
          placeholder={lang('Search')}
        />
        {renderSelectAllMenuItem(isSelectedAll, handleSelectedAllBackdropsClick)}
        {backdrops.map((backdrop) => {
          const isSelected = isSelectedAll
            || selectedAttributes.some((attr) => attr.backdropId === backdrop.backdropId);

          return (
            <MenuItem
              key={backdrop.backdropId}
              onClick={() => {
                handleBackdropMenuItemClick(backdrop);
              }}
            >
              {renderCheckbox(isSelected)}
              <RadialPatternBackground
                className={styles.backdrop}
                backgroundColors={[backdrop.centerColor, backdrop.edgeColor]}
              />
              <div className={styles.menuItemStickerText}>
                {backdrop.name}
                <span className={styles.menuItemCount}>
                  {lang.number(countersMap.backdrop.get(backdrop.backdropId) || 0)}
                </span>
              </div>
            </MenuItem>
          );
        })}
      </div>
    );
  }

  function renderBackdropMenu() {
    return (
      <Menu
        isOpen={isBackdropContextMenuOpen}
        anchor={backdropContextMenuAnchor}
        ref={backdropMenuRef}
        bubbleClassName={styles.listBubble}
        className={buildClassName(styles.menu, styles.right, 'with-menu-transitions')}
        getMenuElement={getBackdropMenuElement}
        onClose={handleBackdropContextMenuClose}
        onCloseAnimationEnd={handleBackdropContextMenuHide}
        positionX="right"
      >
        {renderBackdropMenuItems()}
      </Menu>
    );
  }

  function renderPatternMenuItems() {
    const patterns = filteredAndSearchedAttributes.pattern;
    const selectedAttributes = filter.patternAttributes ?? [];
    const isSelectedAll = selectedAttributes.length === 0;

    return (
      <div
        className={buildClassName(styles.menuContentContainer, 'no-scrollbar')}
        style={menuListStyle}
      >
        <SearchInput
          onClick={handleSearchInputClick}
          className={styles.search}
          value={searchPatternQuery}
          onChange={setSearchPatternQuery}
          onReset={handleSearchPatternInputReset}
          placeholder={lang('Search')}
        />
        {renderSelectAllMenuItem(isSelectedAll, handleSelectedAllPatternsClick)}
        {patterns.map((pattern) => {
          const isSelected = isSelectedAll
            || selectedAttributes.some((attr) => attr.documentId === pattern.sticker.id);

          return (
            <MenuItem
              key={pattern.sticker.id}
              onClick={() => {
                handlePatternMenuItemClick(pattern);
              }}
            >

              {renderCheckbox(isSelected)}
              <ResaleGiftMenuAttributeSticker
                className={styles.sticker}
                sticker={pattern.sticker}
                type="pattern"
              />

              <div className={styles.menuItemStickerText}>
                {pattern.name}
                <span className={styles.menuItemCount}>
                  {lang.number(countersMap.pattern.get(pattern.sticker.id) || 0)}
                </span>
              </div>
            </MenuItem>
          );
        })}
      </div>
    );
  }

  function renderPatternMenu() {
    return (
      <Menu
        isOpen={isPatternContextMenuOpen}
        anchor={patternContextMenuAnchor}
        ref={patternMenuRef}
        bubbleClassName={styles.listBubble}
        className={buildClassName(styles.menu, styles.right, 'with-menu-transitions')}
        getMenuElement={getPatternMenuElement}
        onClose={handlePatternContextMenuClose}
        onCloseAnimationEnd={handlePatternContextMenuHide}
      >
        {renderPatternMenuItems()}
      </Menu>
    );
  }

  return (
    <div className={buildClassName(styles.root, className)}>
      {Boolean(sortContextMenuAnchor) && renderSortMenu()}
      {Boolean(collectionContextMenuAnchor) && renderCollectionMenu()}
      {Boolean(modelContextMenuAnchor) && renderModelMenu()}
      {Boolean(backdropContextMenuAnchor) && renderBackdropMenu()}
      {Boolean(patternContextMenuAnchor) && renderPatternMenu()}
      <div
        ref={buttonsContainerRef}
        className={styles.buttonsContainer}
        onScroll={updateEdgeFades}
        onTransitionEnd={updateEdgeFades}
      >
        {renderChip('sort', sortLabel, handleSortMenuOpen, undefined, sortIconName)}
        {!isCraft && renderChip(
          'collection', collectionLabel, handleCollectionMenuOpen, isCollectionContextMenuOpen,
        )}
        <div
          className={buildClassName(styles.collapsible, isModelShown && styles.collapsibleShown)}
          aria-hidden={!isModelShown || undefined}
        >
          <div className={styles.collapsibleContent}>
            {renderChip('model', modelLabel, handleModelMenuOpen, isModelContextMenuOpen)}
          </div>
        </div>
        {renderChip('backdrop', backdropLabel, handleBackdropMenuOpen, isBackdropContextMenuOpen)}
        {renderChip('symbol', patternLabel, handlePatternMenuOpen, isPatternContextMenuOpen)}
      </div>
    </div>
  );
};

function getAttributeCount(countersMap: CountersMap, attribute: MenuAttribute) {
  return (attribute.type === 'backdrop'
    ? countersMap.backdrop.get(attribute.backdropId)
    : countersMap[attribute.type].get(attribute.sticker.id)) || 0;
}

function getAttributeKey(attribute: MenuAttribute) {
  return attribute.type === 'backdrop' ? String(attribute.backdropId) : attribute.sticker.id;
}

function compareIdsDesc(first: string, second: string) {
  const firstId = BigInt(first);
  const secondId = BigInt(second);
  return firstId === secondId ? 0 : firstId > secondId ? -1 : 1;
}

function filterByName<T extends { name?: string; title?: string }>(
  items: T[], query: string, getName: (item: T) => string | undefined = (item) => item.name,
): T[] {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return items;

  return items.filter((item) => getName(item)?.toLowerCase().includes(normalizedQuery));
}

export default memo(withGlobal<OwnProps>((global, { filterType }): Complete<StateProps> => {
  const tabState = selectTabState(global);
  const collectionsLimit = getMergedResaleCollectionsLimit(global.appConfig);

  if (filterType === 'craft') {
    const craftModal = tabState.giftCraftModal;
    return {
      filter: craftModal?.marketFilter || DEFAULT_CRAFT_FILTER,
      attributes: craftModal?.marketAttributes,
      counters: craftModal?.marketCounters,
      starGiftsById: undefined,
      appConfig: global.appConfig,
      collectionsLimit,
      shouldShowStarsSource: undefined,
      shouldShowTonSource: undefined,
      shouldShowFragmentSource: undefined,
    };
  }

  const { resaleGifts } = tabState;
  return {
    filter: selectResaleGiftsRequestFilter(global),
    attributes: resaleGifts.attributes,
    counters: resaleGifts.counters,
    starGiftsById: global.starGifts?.byId,
    appConfig: global.appConfig,
    collectionsLimit,
    shouldShowStarsSource: global.appConfig.starGiftStarsResale !== 'hidden',
    shouldShowTonSource: global.appConfig.starGiftTonResale !== 'hidden',
    shouldShowFragmentSource: selectCanIncludeFragmentInResaleRequest(global),
  };
})(GiftResaleFilters));
