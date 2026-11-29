import {
  memo, useEffect, useLayoutEffect, useMemo, useRef,
} from '@teact';
import { getActions, withGlobal } from '../../global';

import type {
  ApiAvailableReaction,
  ApiEmojiGroup,
  ApiEmojiStatusType,
  ApiReaction, ApiReactionWithPaid, ApiSticker, ApiStickerSet,
} from '../../api/types';
import type { StickerSetOrReactionsSetOrRecent } from '../../types';

import {
  BASE_EMOJI_KEYWORD_LANG,
  COLLECTIBLE_STATUS_SET_ID,
  FAVORITE_SYMBOL_SET_ID,
  POPULAR_SYMBOL_SET_ID,
  RECENT_SYMBOL_SET_ID,
  SLIDE_TRANSITION_DURATION,
  TOP_SYMBOL_SET_ID,
} from '../../config';
import { isSameReaction } from '../../global/helpers';
import {
  selectCanPlayAnimatedEmojis,
  selectChatFullInfo,
  selectIsChatWithSelf,
  selectIsCurrentUserPremium,
} from '../../global/selectors';
import { selectLanguageCode } from '../../global/selectors/settings';
import animateHorizontalScroll from '../../util/animateHorizontalScroll';
import { IS_TOUCH_ENV } from '../../util/browser/windowEnvironment';
import buildClassName from '../../util/buildClassName';
import { pickTruthy, unique, uniqueByField } from '../../util/iteratees';
import { MEMO_EMPTY_ARRAY } from '../../util/memo';
import resetScroll from '../../util/resetScroll';
import { REM } from './helpers/mediaDimensions';

import { useTransitionActiveKey } from '../../hooks/animations/useTransitionActiveKey';
import useAppLayout from '../../hooks/useAppLayout';
import useFlag from '../../hooks/useFlag';
import useHorizontalScroll from '../../hooks/useHorizontalScroll';
import { useIntersectionObserver } from '../../hooks/useIntersectionObserver';
import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';
import usePrevDuringAnimation from '../../hooks/usePrevDuringAnimation';
import useScrolledState from '../../hooks/useScrolledState';
import useEmojiSearch from '../middle/composer/hooks/useEmojiSearch';
import useAsyncRendering from '../right/hooks/useAsyncRendering';
import { useStickerPickerObservers } from './hooks/useStickerPickerObservers';

import EmojiSearch from '../middle/composer/EmojiSearch';
import StickerSetCover from '../middle/composer/StickerSetCover';
import Button from '../ui/Button';
import Loading from '../ui/Loading';
import Transition from '../ui/Transition';
import EmojiSearchResults from './EmojiSearchResults';
import Icon from './icons/Icon';
import StickerButton from './StickerButton';
import StickerSet from './StickerSet';

import pickerStyles from '../middle/composer/StickerPicker.module.scss';
import styles from './CustomEmojiPicker.module.scss';

type OwnProps = {
  chatId?: string;
  className?: string;
  pickerListClassName?: string;
  pickerListStyle?: string;
  isHidden?: boolean;
  loadAndPlay: boolean;
  idPrefix?: string;
  withDefaultTopicIcons?: boolean;
  selectedReactionIds?: string[];
  withSelectionOrder?: boolean;
  isStatusPicker?: boolean;
  isReactionPicker?: boolean;
  isTuckEnabled?: boolean;
  isTranslucent?: boolean;
  noAddButton?: boolean;
  // Free custom emoji shown in place of the top reactions
  topCustomEmojis?: ApiSticker[];
  onCustomEmojiSelect: (sticker: ApiSticker) => void;
  onReactionSelect?: (reaction: ApiReactionWithPaid) => void;
  onReactionContext?: (reaction: ApiReactionWithPaid) => void;
  onDismiss?: NoneToVoidFunction;
};

type StateProps = {
  customEmojisById?: Record<string, ApiSticker>;
  recentCustomEmojiIds?: string[];
  recentStatusEmojis?: ApiSticker[];
  collectibleStatuses?: ApiEmojiStatusType[];
  chatEmojiSetId?: string;
  topReactions?: ApiReaction[];
  recentReactions?: ApiReaction[];
  defaultTagReactions?: ApiReaction[];
  stickerSetsById: Record<string, ApiStickerSet>;
  availableReactions?: ApiAvailableReaction[];
  addedCustomEmojiIds?: string[];
  defaultTopicIconsId?: string;
  defaultStatusIconsId?: string;
  customEmojiFeaturedIds?: string[];
  canAnimate?: boolean;
  isSavedMessages?: boolean;
  isCurrentUserPremium?: boolean;
  isWithPaidReaction?: boolean;
  baseEmojiKeywords?: Record<string, string[]>;
  emojiKeywords?: Record<string, string[]>;
  emojiGroups?: ApiEmojiGroup[];
};

const HEADER_BUTTON_WIDTH = 2.5 * REM; // px (including margin)
const VARIATION_SELECTOR = '\uFE0F';
const COVER_SIZE = 1.75 * REM;
const RESULTS_INTERSECTION_THROTTLE = 200;

const DEFAULT_ID_PREFIX = 'custom-emoji-set';
const TOP_REACTIONS_COUNT = 16;
const RECENT_REACTIONS_COUNT = 32;
const RECENT_DEFAULT_STATUS_COUNT = 7;
const FADED_BUTTON_SET_IDS = new Set([RECENT_SYMBOL_SET_ID, FAVORITE_SYMBOL_SET_ID, POPULAR_SYMBOL_SET_ID]);
const STICKER_SET_IDS_WITH_COVER = new Set([
  RECENT_SYMBOL_SET_ID,
  FAVORITE_SYMBOL_SET_ID,
  POPULAR_SYMBOL_SET_ID,
]);

const CustomEmojiPicker = ({
  className,
  pickerListClassName,
  pickerListStyle,
  isHidden,
  loadAndPlay,
  addedCustomEmojiIds,
  customEmojisById,
  recentCustomEmojiIds,
  selectedReactionIds,
  withSelectionOrder,
  recentStatusEmojis,
  collectibleStatuses,
  stickerSetsById,
  chatEmojiSetId,
  topReactions,
  recentReactions,
  availableReactions,
  idPrefix = DEFAULT_ID_PREFIX,
  customEmojiFeaturedIds,
  canAnimate,
  isReactionPicker,
  isStatusPicker,
  isTuckEnabled,
  isTranslucent,
  noAddButton,
  topCustomEmojis,
  isSavedMessages,
  isCurrentUserPremium,
  withDefaultTopicIcons,
  defaultTopicIconsId,
  defaultStatusIconsId,
  defaultTagReactions,
  isWithPaidReaction,
  baseEmojiKeywords,
  emojiKeywords,
  emojiGroups,
  onCustomEmojiSelect,
  onReactionSelect,
  onReactionContext,
  onDismiss,
}: OwnProps & StateProps) => {
  const containerRef = useRef<HTMLDivElement>();
  const headerRef = useRef<HTMLDivElement>();

  const { isMobile } = useAppLayout();
  const {
    handleScroll: handleContentScroll,
    isAtBeginning: shouldHideTopBorder,
  } = useScrolledState();

  const recentCustomEmojis = useMemo(() => {
    return isStatusPicker
      ? recentStatusEmojis
      : Object.values(pickTruthy(customEmojisById!, recentCustomEmojiIds!));
  }, [customEmojisById, isStatusPicker, recentCustomEmojiIds, recentStatusEmojis]);

  const collectibleStatusEmojis = useMemo(() => {
    const collectibleStatusEmojiIds = collectibleStatuses?.map((status) => status.documentId);
    return customEmojisById && collectibleStatusEmojiIds?.map((id) => customEmojisById[id]).filter(Boolean);
  }, [customEmojisById, collectibleStatuses]);

  const prefix = `${idPrefix}-custom-emoji`;
  const {
    activeSetIndex,
    observeIntersectionForSet,
    observeIntersectionForPlayingItems,
    observeIntersectionForShowingItems,
    observeIntersectionForCovers,
    selectStickerSet,
  } = useStickerPickerObservers(containerRef, headerRef, prefix, isHidden);

  const canLoadAndPlay = usePrevDuringAnimation(loadAndPlay || undefined, SLIDE_TRANSITION_DURATION);

  const lang = useLang();

  const areAddedLoaded = Boolean(addedCustomEmojiIds);

  const allSets = useMemo(() => {
    const defaultSets: StickerSetOrReactionsSetOrRecent[] = [];

    if (isReactionPicker && isSavedMessages) {
      if (defaultTagReactions?.length) {
        defaultSets.push({
          id: TOP_SYMBOL_SET_ID,
          accessHash: '',
          title: lang('PremiumPreviewTags'),
          reactions: defaultTagReactions,
          count: defaultTagReactions.length,
          isEmoji: true,
        });
      }
    }

    if (isReactionPicker && !isSavedMessages) {
      const topReactionsSlice: ApiReactionWithPaid[] = topCustomEmojis
        ? []
        : topReactions?.slice(0, TOP_REACTIONS_COUNT) || [];
      if (isWithPaidReaction) {
        topReactionsSlice.unshift({ type: 'paid' });
      }
      if (topCustomEmojis?.length) {
        defaultSets.push({
          id: TOP_SYMBOL_SET_ID,
          accessHash: '',
          title: lang('Reactions'),
          stickers: topCustomEmojis,
          count: topCustomEmojis.length,
          isEmoji: true,
        });
      } else if (topReactionsSlice?.length) {
        defaultSets.push({
          id: TOP_SYMBOL_SET_ID,
          accessHash: '',
          title: lang('Reactions'),
          reactions: topReactionsSlice,
          count: topReactionsSlice.length,
          isEmoji: true,
        });
      }

      const cleanRecentReactions = (recentReactions || [])
        .filter((reaction) => !topReactionsSlice.some((topReaction) => isSameReaction(topReaction, reaction)))
        .slice(0, RECENT_REACTIONS_COUNT);
      const cleanAvailableReactions = (availableReactions || [])
        .filter(({ isInactive }) => !isInactive)
        .map(({ reaction }) => reaction)
        .filter((reaction) => {
          return !topReactionsSlice.some((topReaction) => isSameReaction(topReaction, reaction))
            && !cleanRecentReactions.some((topReaction) => isSameReaction(topReaction, reaction));
        });
      if (cleanAvailableReactions?.length || cleanRecentReactions?.length) {
        const isPopular = !cleanRecentReactions?.length;
        const allRecentReactions = cleanRecentReactions.concat(cleanAvailableReactions);
        defaultSets.push({
          id: isPopular ? POPULAR_SYMBOL_SET_ID : RECENT_SYMBOL_SET_ID,
          accessHash: '',
          title: lang(isPopular ? 'PopularReactions' : 'RecentStickers'),
          reactions: allRecentReactions,
          count: allRecentReactions.length,
          isEmoji: true,
        });
      }
    } else if (isStatusPicker) {
      const defaultStatusIconsPack = stickerSetsById[defaultStatusIconsId!];
      if (defaultStatusIconsPack?.stickers?.length) {
        const stickers = uniqueByField(defaultStatusIconsPack.stickers
          .slice(0, RECENT_DEFAULT_STATUS_COUNT)
          .concat(recentCustomEmojis || []), 'id');
        defaultSets.push({
          ...defaultStatusIconsPack,
          stickers,
          count: stickers.length,
          id: RECENT_SYMBOL_SET_ID,
          title: lang('RecentStickers'),
          isEmoji: true,
        });
      }
      if (collectibleStatusEmojis?.length) {
        defaultSets.push({
          id: COLLECTIBLE_STATUS_SET_ID,
          accessHash: '',
          count: collectibleStatusEmojis.length,
          stickers: collectibleStatusEmojis,
          title: lang('CollectibleStatusesCategory'),
          isEmoji: true,
        });
      }
    } else if (withDefaultTopicIcons) {
      const defaultTopicIconsPack = stickerSetsById[defaultTopicIconsId!];
      if (defaultTopicIconsPack.stickers?.length) {
        defaultSets.push({
          ...defaultTopicIconsPack,
          id: RECENT_SYMBOL_SET_ID,
          title: lang('RecentStickers'),
        });
      }
    } else if (recentCustomEmojis?.length) {
      defaultSets.push({
        id: RECENT_SYMBOL_SET_ID,
        accessHash: '0',
        title: lang('RecentStickers'),
        stickers: recentCustomEmojis,
        count: recentCustomEmojis.length,
        isEmoji: true,
      });
    }

    const userSetIds = [...(addedCustomEmojiIds || [])];
    if (chatEmojiSetId) {
      userSetIds.unshift(chatEmojiSetId);
    }

    const setIdsToDisplay = unique(userSetIds.concat(customEmojiFeaturedIds || []));

    const setsToDisplay = Object.values(pickTruthy(stickerSetsById, setIdsToDisplay));

    return [
      ...defaultSets,
      ...setsToDisplay,
    ];
  }, [
    addedCustomEmojiIds, isReactionPicker, isStatusPicker, withDefaultTopicIcons, recentCustomEmojis,
    customEmojiFeaturedIds, stickerSetsById, topReactions, availableReactions, lang, recentReactions,
    defaultStatusIconsId, defaultTopicIconsId, isSavedMessages, defaultTagReactions, chatEmojiSetId,
    isWithPaidReaction, collectibleStatusEmojis, topCustomEmojis,
  ]);

  const noPopulatedSets = useMemo(() => (
    areAddedLoaded
    && allSets.filter((set) => set.stickers?.length).length === 0
  ), [allSets, areAddedLoaded]);

  const [hasSearchBeenUsed, markSearchUsed] = useFlag();

  const searchableStickers = useMemo(() => {
    if (!hasSearchBeenUsed) {
      return MEMO_EMPTY_ARRAY;
    }

    const stickers = allSets.flatMap((set) => set.stickers || []);
    if (!isReactionPicker) {
      return stickers;
    }

    const reactionStickers = allSets
      .flatMap((set) => ('reactions' in set && set.reactions) || [])
      .map((reaction) => (reaction.type === 'custom' ? customEmojisById?.[reaction.documentId] : undefined))
      .filter(Boolean);

    return uniqueByField([...stickers, ...reactionStickers], 'id');
  }, [allSets, customEmojisById, isReactionPicker, hasSearchBeenUsed]);

  const {
    query,
    activeGroup,
    displayGroup,
    isSearchActive,
    isShowingResults,
    nativeResults,
    customResults,
    setQuery,
    selectGroup,
    markSearchFocused,
    unmarkSearchFocused,
  } = useEmojiSearch({
    baseEmojiKeywords,
    emojiKeywords,
    localStickers: searchableStickers,
    isLocalOnly: true,
    noNativeResults: !isReactionPicker,
  });

  const handleSearchFocus = useLastCallback(() => {
    markSearchUsed();
    markSearchFocused();
  });

  const reactionEmoticonsByNative = useMemo(() => {
    if (!isReactionPicker) {
      return undefined;
    }

    return new Map(
      (availableReactions || [])
        .filter(({ isInactive }) => !isInactive)
        .map(({ reaction }) => [reaction.emoticon.replace(VARIATION_SELECTOR, ''), reaction.emoticon]),
    );
  }, [availableReactions, isReactionPicker]);

  const nativeReactionResults = useMemo(() => {
    if (!isReactionPicker || !nativeResults?.length) {
      return undefined;
    }

    return nativeResults.filter(({ native }) => (
      reactionEmoticonsByNative!.has(native.replace(VARIATION_SELECTOR, ''))
    ));
  }, [isReactionPicker, nativeResults, reactionEmoticonsByNative]);

  const handleNativeReactionSelect = useLastCallback((emoji: string) => {
    const emoticon = reactionEmoticonsByNative?.get(emoji.replace(VARIATION_SELECTOR, ''));
    if (!emoticon) return;

    onReactionSelect?.({ type: 'emoji', emoticon });
  });

  const contentActiveKey = useTransitionActiveKey([isShowingResults, displayGroup?.title]);

  const { observe: observeIntersectionForResults } = useIntersectionObserver({
    rootRef: containerRef,
    throttleMs: RESULTS_INTERSECTION_THROTTLE,
  });

  useEffect(() => {
    getActions().loadEmojiSearchGroups();
  }, []);

  useLayoutEffect(() => {
    if (containerRef.current) {
      resetScroll(containerRef.current, 0);
    }
  }, [isShowingResults, displayGroup]);

  const canRenderContent = useAsyncRendering([], SLIDE_TRANSITION_DURATION);
  const shouldRenderContent = areAddedLoaded && canRenderContent && !noPopulatedSets;

  useHorizontalScroll(headerRef, isMobile || !shouldRenderContent);

  // Scroll container and header when active set changes
  useEffect(() => {
    if (!areAddedLoaded) {
      return;
    }

    const header = headerRef.current;
    if (!header) {
      return;
    }

    const newLeft = activeSetIndex * HEADER_BUTTON_WIDTH - (header.offsetWidth / 2 - HEADER_BUTTON_WIDTH / 2);

    animateHorizontalScroll(header, newLeft);
  }, [areAddedLoaded, activeSetIndex]);

  const handleEmojiSelect = useLastCallback((emoji: ApiSticker) => {
    onCustomEmojiSelect(emoji);
  });

  function renderCover(stickerSet: StickerSetOrReactionsSetOrRecent, index: number) {
    const firstSticker = stickerSet.stickers?.[0];
    const buttonClassName = buildClassName(
      pickerStyles.stickerCover,
      index === activeSetIndex && styles.activated,
    );

    if (stickerSet.id === TOP_SYMBOL_SET_ID) {
      return undefined;
    }

    const withCover = STICKER_SET_IDS_WITH_COVER.has(stickerSet.id) || stickerSet.hasThumbnail || !firstSticker;
    const isRecent = stickerSet.id === RECENT_SYMBOL_SET_ID || stickerSet.id === POPULAR_SYMBOL_SET_ID;
    const isFaded = FADED_BUTTON_SET_IDS.has(stickerSet.id);

    return (
      <Button
        key={stickerSet.id}
        className={buttonClassName}
        ariaLabel={stickerSet.title}
        round
        faded={isFaded}
        color="translucent"

        onClick={() => selectStickerSet(isRecent ? 0 : index)}
      >
        {withCover && isRecent ? (
          <Icon name="clock" />
        ) : withCover ? (
          <StickerSetCover
            stickerSet={stickerSet as ApiStickerSet}
            size={COVER_SIZE}
            noPlay={!canAnimate || !canLoadAndPlay}
            forcePlayback
            observeIntersection={observeIntersectionForCovers}
          />
        ) : (
          <StickerButton
            sticker={firstSticker}
            size={COVER_SIZE}
            title={stickerSet.title}
            className={styles.coverIcon}
            noPlay={!canAnimate || !canLoadAndPlay}
            observeIntersection={observeIntersectionForCovers}
            noContextMenu
            isCurrentUserPremium
            withTranslucentThumb={isTranslucent}
            clickArg={index}
            forcePlayback
          />
        )}
      </Button>
    );
  }

  const fullClassName = buildClassName('StickerPicker', styles.root, className);
  const headerClassName = buildClassName(
    pickerStyles.header,
    styles.pickerHeader,
    'no-scrollbar',
    !shouldHideTopBorder && pickerStyles.headerWithBorder,
  );
  const listClassName = buildClassName(
    pickerStyles.main,
    pickerStyles.main_customEmoji,
    IS_TOUCH_ENV ? 'no-scrollbar' : 'custom-scroll',
    pickerListClassName,
    styles.listWithSearch,
  );

  const isLoading = !shouldRenderContent && !noPopulatedSets;

  return (
    <Transition className={fullClassName} name="fade" activeKey={isLoading ? 0 : 1} shouldCleanup>
      {!shouldRenderContent && !noPopulatedSets ? (
        <Loading />
      ) : !shouldRenderContent && noPopulatedSets ? (
        <div className={pickerStyles.pickerDisabled}>{lang('NoStickers')}</div>
      ) : (
        <div
          className={buildClassName(
            styles.inner,
            isStatusPicker && styles.statusPickerInner,
            isTuckEnabled && styles.tuckPickerInner,
            isSearchActive && styles.searchActive,
          )}
        >
          <div
            ref={headerRef}
            className={headerClassName}
          >
            <div className={styles.headerItems}>
              {allSets.map(renderCover)}
            </div>
          </div>
          <div
            ref={containerRef}
            onScroll={handleContentScroll}
            className={listClassName}
            style={pickerListStyle}
          >
            <EmojiSearch
              value={query}
              className={styles.search}
              groups={emojiGroups}
              activeGroup={activeGroup}
              onChange={setQuery}
              onGroupSelect={selectGroup}
              onFocus={handleSearchFocus}
              onBlur={unmarkSearchFocused}
            />
            <Transition
              name="zoomFade"
              activeKey={contentActiveKey}
              className={styles.contentTransition}
            >
              {isShowingResults ? (
                <div>
                  <EmojiSearchResults
                    nativeResults={nativeReactionResults}
                    customResults={customResults}
                    isCurrentUserPremium={isCurrentUserPremium}
                    observeIntersection={observeIntersectionForResults}
                    onEmojiSelect={isReactionPicker ? handleNativeReactionSelect : undefined}
                    onCustomEmojiSelect={handleEmojiSelect}
                  />
                </div>
              ) : (
                <div>
                  {allSets.map((stickerSet, i) => {
                    const shouldHideHeader = stickerSet.id === TOP_SYMBOL_SET_ID
                      || (stickerSet.id === RECENT_SYMBOL_SET_ID && (withDefaultTopicIcons || isStatusPicker));
                    // Free top emoji are shown in full and unlocked, like the chat's own set
                    const isChatEmojiSet = stickerSet.id === chatEmojiSetId
                      || (stickerSet.id === TOP_SYMBOL_SET_ID && Boolean(topCustomEmojis));

                    return (
                      <StickerSet
                        key={stickerSet.id}
                        stickerSet={stickerSet}
                        loadAndPlay={Boolean(canAnimate && canLoadAndPlay)}
                        index={i}
                        idPrefix={prefix}
                        observeIntersection={observeIntersectionForSet}
                        observeIntersectionForPlayingItems={observeIntersectionForPlayingItems}
                        observeIntersectionForShowingItems={observeIntersectionForShowingItems}
                        isNearActive={activeSetIndex >= i - 1 && activeSetIndex <= i + 1}
                        isSavedMessages={isSavedMessages}
                        isStatusPicker={isStatusPicker}
                        isReactionPicker={isReactionPicker}
                        noAddButton={noAddButton}
                        shouldHideHeader={shouldHideHeader}
                        withDefaultTopicIcon={withDefaultTopicIcons && stickerSet.id === RECENT_SYMBOL_SET_ID}
                        withDefaultStatusIcon={isStatusPicker && stickerSet.id === RECENT_SYMBOL_SET_ID}
                        isChatEmojiSet={isChatEmojiSet}
                        isCurrentUserPremium={isCurrentUserPremium}
                        selectedReactionIds={selectedReactionIds}
                        withSelectionOrder={withSelectionOrder}
                        availableReactions={availableReactions}
                        collectibleStatuses={collectibleStatuses}
                        isTranslucent={isTranslucent}
                        onReactionSelect={onReactionSelect}
                        onReactionContext={onReactionContext}
                        onStickerSelect={handleEmojiSelect}
                        onDismiss={onDismiss}
                        forcePlayback
                      />
                    );
                  })}
                </div>
              )}
            </Transition>
          </div>
        </div>
      )}
    </Transition>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { chatId, isStatusPicker, isReactionPicker }): Complete<StateProps> => {
    const {
      stickers: {
        setsById: stickerSetsById,
      },
      customEmojis: {
        byId: customEmojisById,
        featuredIds: customEmojiFeaturedIds,
        statusRecent: {
          emojis: recentStatusEmojis,
        },
      },
      recentCustomEmojis: recentCustomEmojiIds,
      reactions: {
        availableReactions,
        recentReactions,
        topReactions,
        defaultTags,
      },
    } = global;

    const isSavedMessages = Boolean(chatId && selectIsChatWithSelf(global, chatId));
    const chatFullInfo = chatId ? selectChatFullInfo(global, chatId) : undefined;
    const collectibleStatuses = global.collectibleEmojiStatuses?.statuses;
    const language = selectLanguageCode(global);
    const baseEmojiKeywords = global.emojiKeywords[BASE_EMOJI_KEYWORD_LANG];
    const emojiKeywords = language !== BASE_EMOJI_KEYWORD_LANG ? global.emojiKeywords[language] : undefined;

    return {
      customEmojisById,
      recentCustomEmojiIds: !isStatusPicker ? recentCustomEmojiIds : undefined,
      recentStatusEmojis: isStatusPicker ? recentStatusEmojis : undefined,
      collectibleStatuses,
      stickerSetsById,
      addedCustomEmojiIds: global.customEmojis.added.setIds,
      canAnimate: selectCanPlayAnimatedEmojis(global),
      isSavedMessages,
      isCurrentUserPremium: selectIsCurrentUserPremium(global),
      customEmojiFeaturedIds,
      defaultTopicIconsId: global.defaultTopicIconsId,
      defaultStatusIconsId: global.defaultStatusIconsId,
      topReactions: isReactionPicker ? topReactions : undefined,
      recentReactions: isReactionPicker ? recentReactions : undefined,
      chatEmojiSetId: chatFullInfo?.emojiSet?.id,
      isWithPaidReaction: isReactionPicker && chatFullInfo?.isPaidReactionAvailable,
      availableReactions: isReactionPicker ? availableReactions : undefined,
      defaultTagReactions: isReactionPicker ? defaultTags : undefined,
      baseEmojiKeywords: baseEmojiKeywords?.keywords,
      emojiKeywords: emojiKeywords?.keywords,
      emojiGroups: global.emojiGroups.groups,
    };
  },
)(CustomEmojiPicker));
