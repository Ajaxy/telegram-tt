import { getIsHeavyAnimating, onFullyIdle } from '../lib/teact/teact';
import { addCallback, removeCallback } from '../lib/teact/teactn';

import type {
  ApiAvailableReaction,
  ApiDocument,
  ApiKeyboardButton,
  ApiMessage,
  ApiPhoto,
  ApiSticker,
  ApiTonAmount,
  ApiTypeCurrencyAmount,
  ApiVideo,
} from '../api/types';
import type { ApiMessageAction } from '../api/types/messageActions';
import type {
  IThemeSettings, MessageList, PerformanceType, ThemeKey, ThreadId, TopicsInfo,
} from '../types';
import type { ActionReturnType, GlobalState, SharedState } from './types';
import { ApiMessageEntityTypes, MAIN_THREAD_ID } from '../api/types';

import {
  ALL_FOLDER_ID,
  ARCHIVED_FOLDER_ID,
  DEBUG,
  EPHEMERAL_MESSAGE_TTL_SECONDS,
  FOLDERS_POSITION_DEFAULT,
  GLOBAL_STATE_CACHE_ARCHIVED_CHAT_LIST_LIMIT,
  GLOBAL_STATE_CACHE_CHAT_LIST_LIMIT,
  GLOBAL_STATE_CACHE_CUSTOM_EMOJI_LIMIT,
  GLOBAL_STATE_CACHE_DISABLED,
  GLOBAL_STATE_CACHE_PREFIX,
  GLOBAL_STATE_CACHE_USER_LIST_LIMIT,
  INSTANT_VIEW_FONT_SIZE_ADJUST_DEFAULT,
  IS_SCREEN_LOCKED_CACHE_KEY,
  SAVED_FOLDER_ID,
  SHARED_STATE_CACHE_KEY,
  TON_CURRENCY_CODE,
} from '../config';
import { buildColor, serializeColor } from '../lib/color';
import { toRawAddress } from '../lib/ton/address';
import { areDeepEqual } from '../util/areDeepEqual';
import { MAIN_IDB_STORE } from '../util/browser/idb';
import { isUserId } from '../util/entities/ids';
import { getOrderedIds } from '../util/folderManager';
import { compact, omit, omitUndefined, pick, pickTruthy, unique } from '../util/iteratees';
import { isLocalMessageId } from '../util/keys/messageKey';
import { ACCOUNT_SLOT, getGlobalStateCacheKey, GLOBAL_STATE_CACHE_KEY } from '../util/multiaccount';
import { parseJsonWithBigInt, stringifyJsonWithBigInt } from '../util/numbers';
import { getDek, writeGlobalsVaultForSlot } from '../util/passcode';
import { onBeforeUnload, throttle } from '../util/schedulers';
import { getServerTime } from '../util/serverTime';
import { hasStoredSession } from '../util/sessions';
import { getSystemTheme } from '../util/systemTheme';
import { getDefaultPatternColor, getThemeWallpaper } from '../util/wallpaper';
import { migrateLegacyWallpaperBlobs, prefetchWallpaperUrl } from '../util/wallpaper/storage';
import { buildPageAudioById } from './helpers/buildPageAudioById';
import { selectSharedSettings } from './selectors/sharedState';
import { selectThreadInfo } from './selectors/threads';
import { addActionHandler, getGlobal } from './index';
import {
  INITIAL_GLOBAL_STATE,
  INITIAL_PERFORMANCE_STATE_MAX,
  INITIAL_PERFORMANCE_STATE_MED,
  SHARED_STATE_CACHE_VERSION,
} from './initialState';
import { clearGlobalForLockScreen, updatePasscodeSettings } from './reducers';
import {
  selectChatLastMessageId,
  selectChatMessages,
  selectCurrentMessageList,
  selectFullWebPageFromMessage,
  selectMessageAlbum,
  selectTopics,
  selectViewportIds,
  selectVisibleUsers,
  selectWalletTransactions,
} from './selectors';

import { getIsMobile } from '../hooks/useAppLayout';

const UPDATE_THROTTLE = 5000;
// The cached history is only a head start; the first page from the server replaces it
const WALLET_TRANSACTIONS_CACHE_LIMIT = 20;
const APP_CONFIG_NANOTON_KEYS = [
  'tonSuggestedPostAmountMax', 'tonSuggestedPostAmountMin', 'tonStargiftResaleAmountMax', 'tonStargiftResaleAmountMin',
  'walletTransferMinNanos',
] as const;

// `patternColor` values the cache migration recognizes as defaults and replaces with the
// wallpaper-derived ones
const LEGACY_DEFAULT_PATTERN_COLOR = '#4A8E3A8C';
const LEGACY_DARK_THEME_PATTERN_COLOR = '#48576166';

// Bump `SHARED_STATE_CACHE_VERSION` in `initialState.ts` alongside the newest step here
const SHARED_STATE_PATTERN_COLORS_CACHE_VERSION = 3;
const SHARED_STATE_V1_LIGHT_PATTERN_COLOR = '#77854b66';
const SHARED_STATE_V1_DARK_PATTERN_COLOR = '#27308a66';
const SHARED_STATE_HEX_PATTERN_COLORS_CACHE_VERSION = 5;
const SHARED_STATE_MED_GLASS_EFFECT_CACHE_VERSION = 7;
const updateCacheThrottled = throttle(() => onFullyIdle(() => updateCache()), UPDATE_THROTTLE, false);
const updateCacheForced = () => updateCache(true);

let isCaching = false;
let isRemovingCache = false;
let cacheUpdateSuspensionTimestamp = 0;
let unsubscribeFromBeforeUnload: NoneToVoidFunction | undefined;

export function cacheGlobal(global: GlobalState) {
  return cacheGlobalForSlot(ACCOUNT_SLOT, global);
}

export function cacheGlobalForSlot(slot: number | undefined, global: GlobalState) {
  return MAIN_IDB_STORE.set(getGlobalStateCacheKey(slot), reduceGlobal(global));
}

export function cacheSharedState(state: SharedState) {
  return MAIN_IDB_STORE.set(SHARED_STATE_CACHE_KEY, state);
}

export function loadCachedGlobal() {
  return loadCachedGlobalForSlot(ACCOUNT_SLOT);
}

export function loadCachedGlobalForSlot(slot: number | undefined) {
  return readCachedState<GlobalState>(getGlobalStateCacheKey(slot));
}

export function loadCachedSharedState() {
  return readCachedState<SharedState>(SHARED_STATE_CACHE_KEY);
}

async function readCachedState<T>(key: string): Promise<T | undefined> {
  try {
    return await MAIN_IDB_STORE.get<T>(key);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'NotReadableError') {
      // A missing backing file invalidates only this disposable cache record.
      // Cleanup failure must not prevent startup from using fresh state.
      await MAIN_IDB_STORE.del(key).catch(() => undefined);
      return undefined;
    }

    throw err;
  }
}

export function removeGlobalFromCache() {
  return MAIN_IDB_STORE.del(GLOBAL_STATE_CACHE_KEY);
}

export async function removeAllGlobalCaches() {
  Object.keys(localStorage).filter(isGlobalStateCacheKey).forEach((cacheKey) => localStorage.removeItem(cacheKey));
  const cacheKeys = (await MAIN_IDB_STORE.keys()).filter(
    (cacheKey): cacheKey is string => typeof cacheKey === 'string' && isGlobalStateCacheKey(cacheKey),
  );
  await MAIN_IDB_STORE.delMany(cacheKeys);
}

function isGlobalStateCacheKey(cacheKey: string) {
  return cacheKey === GLOBAL_STATE_CACHE_PREFIX || cacheKey.startsWith(`${GLOBAL_STATE_CACHE_PREFIX}_`);
}

export function removeSharedStateFromCache() {
  return MAIN_IDB_STORE.del(SHARED_STATE_CACHE_KEY);
}

export function initCache() {
  if (GLOBAL_STATE_CACHE_DISABLED) {
    return;
  }

  const resetCache = () => {
    isRemovingCache = true;
    removeGlobalFromCache().finally(() => {
      isRemovingCache = false;
      if (!isCaching) {
        return;
      }

      clearCaching();
    });
  };

  addActionHandler('saveSession', (): ActionReturnType => {
    if (isCaching) {
      return;
    }

    setupCaching();
    updateCacheForced();
  });

  addActionHandler('reset', resetCache);
}

export async function loadCache(initialState: GlobalState): Promise<GlobalState | undefined> {
  if (GLOBAL_STATE_CACHE_DISABLED) {
    return undefined;
  }

  const cache = await readCache(initialState);

  if (cache.passcode.hasPasscode || hasStoredSession()) {
    // Start resolving the wallpaper early without delaying the initial render
    void prefetchCurrentWallpaperUrl(cache);

    return cache;
  } else {
    clearCaching();

    return undefined;
  }
}

export function setupCaching() {
  if (isCaching) return;

  isCaching = true;
  // Actions dispatched by the callbacks before it start in a microtask
  unsubscribeFromBeforeUnload = onBeforeUnload(() => queueMicrotask(updateCacheForced), true);
  window.addEventListener('blur', updateCacheForced);
  addCallback(updateCacheThrottled);
}

export function clearCaching() {
  isCaching = false;
  removeCallback(updateCacheThrottled);
  window.removeEventListener('blur', updateCacheForced);
  if (unsubscribeFromBeforeUnload) {
    unsubscribeFromBeforeUnload();
  }
}

async function readCache(initialState: GlobalState): Promise<GlobalState> {
  if (DEBUG) {
    // eslint-disable-next-line no-console
    console.time('global-state-cache-read');
  }

  const json = localStorage.getItem(GLOBAL_STATE_CACHE_KEY);
  let cachedFromLocalStorage: GlobalState | undefined;
  if (json !== null) {
    try {
      cachedFromLocalStorage = parseJsonWithBigInt<GlobalState>(json);
    } catch (err) {
      if (!(err instanceof SyntaxError)) throw err;
    }
    // An invalid legacy record should not block fallback to IndexedDB on startup.
    localStorage.removeItem(GLOBAL_STATE_CACHE_KEY);
  }

  const [cachedGlobal, cachedSharedState] = await Promise.all([
    cachedFromLocalStorage || loadCachedGlobal(),
    loadCachedSharedState(),
  ]);
  let cached = cachedGlobal;
  const cachedAccountThemes = (cached as any)?.settings?.themes as (
    Partial<Record<ThemeKey, IThemeSettings>> | undefined
  );
  const cachedSharedThemes = cachedSharedState?.settings?.themes;
  const shouldMigrateAccountThemes = Boolean(cachedAccountThemes && !cachedSharedThemes);

  if (DEBUG) {
    // eslint-disable-next-line no-console
    console.timeEnd('global-state-cache-read');
  }

  if (cached) {
    migrateCache(cached, initialState);
  }

  const sharedState = migrateSharedCache(
    cachedSharedState,
    cached?.sharedState.settings.themes,
    initialState.sharedState,
  );

  if (cached) {
    cached = {
      ...cached,
      sharedState,
    };
  }

  if (shouldMigrateAccountThemes) {
    await migrateLegacyWallpaperBlobs(cachedAccountThemes!);
  }

  const newState: GlobalState = {
    ...initialState,
    ...cached,
    sharedState: {
      ...initialState.sharedState,
      ...sharedState,
      ...cached?.sharedState, // Allow migration to override shared state
      settings: {
        ...initialState.sharedState.settings,
        ...sharedState.settings,
        ...cached?.sharedState.settings,
      },
    },
  };

  return newState;
}

export function migrateSharedCache(
  cached: SharedState | undefined,
  fallbackThemes: Partial<Record<ThemeKey, IThemeSettings>> | undefined,
  initialState: SharedState,
): SharedState {
  const cacheVersion = cached?.cacheVersion ?? 0;
  const cachedSettings = cached?.settings;
  const settings = cachedSettings || initialState.settings;
  let migrated = cached || initialState;

  if (cacheVersion < SHARED_STATE_CACHE_VERSION) {
    // `liquidGlass` is the former key of `glassEffect` saved by early builds of the glass design
    const { messageBlur, snapEffect, liquidGlass, ...performance } = settings.performance as PerformanceType & {
      messageBlur?: boolean;
      snapEffect?: boolean;
      liquidGlass?: boolean;
    };

    migrated = {
      ...migrated,
      cacheVersion: SHARED_STATE_CACHE_VERSION,
      settings: {
        ...settings,
        performance,
        themes: cachedSettings?.themes
          || (fallbackThemes ? cloneThemeSettings(fallbackThemes) : initialState.settings.themes),
      },
    };
  }

  if (cacheVersion < SHARED_STATE_PATTERN_COLORS_CACHE_VERSION) {
    const themes = cloneThemeSettings(migrated.settings.themes);
    if (themes.light?.patternColor === SHARED_STATE_V1_LIGHT_PATTERN_COLOR) {
      themes.light.patternColor = getDefaultPatternColor('light');
    }

    if (themes.dark?.patternColor === SHARED_STATE_V1_DARK_PATTERN_COLOR) {
      themes.dark.patternColor = getDefaultPatternColor('dark');
    }

    migrated = {
      ...migrated,
      settings: {
        ...migrated.settings,
        themes,
      },
    };
  }

  if (cacheVersion < SHARED_STATE_HEX_PATTERN_COLORS_CACHE_VERSION) {
    // Older versions saved `patternColor` as `hsla(...)`, while the wallpaper helpers expect hex
    const themes = cloneThemeSettings(migrated.settings.themes);
    (['light', 'dark'] as const).forEach((theme) => {
      const patternColor = themes[theme]?.patternColor;
      if (!patternColor || patternColor.startsWith('#')) return;

      try {
        themes[theme]!.patternColor = serializeColor(
          buildColor(patternColor), { format: 'hex', collapse: false, alpha: true },
        );
      } catch {
        themes[theme]!.patternColor = getDefaultPatternColor(theme);
      }
    });

    migrated = {
      ...migrated,
      settings: {
        ...migrated.settings,
        themes,
      },
    };
  }

  if (cacheVersion < SHARED_STATE_MED_GLASS_EFFECT_CACHE_VERSION
    && areDeepEqual(migrated.settings.performance, { ...INITIAL_PERFORMANCE_STATE_MED, glassEffect: false })) {
    // The medium animation level used to come without the glass effect
    migrated = {
      ...migrated,
      settings: {
        ...migrated.settings,
        performance: INITIAL_PERFORMANCE_STATE_MED,
      },
    };
  }

  const migratedSettings = migrated.settings;
  if (migratedSettings.performance.glassEffect === undefined) {
    // Users who never picked an animation level get the default level and its options
    const { animationLevel, performance } = migratedSettings.wasAnimationLevelSetManually
      ? migratedSettings
      : initialState.settings;
    migrated = {
      ...migrated,
      settings: {
        ...migratedSettings,
        animationLevel,
        performance: {
          ...performance,
          // Only the presets that include the glass effect get it, so every level keeps matching its preset
          glassEffect: [INITIAL_PERFORMANCE_STATE_MAX, INITIAL_PERFORMANCE_STATE_MED]
            .some((preset) => areDeepEqual({ ...performance, glassEffect: true }, preset)),
        },
      },
    };
  }

  return migrated;
}

function prefetchCurrentWallpaperUrl(global: GlobalState) {
  const { theme, themes, shouldUseSystemTheme } = selectSharedSettings(global);
  const currentTheme = shouldUseSystemTheme ? getSystemTheme() : theme;
  const settings = themes[currentTheme];
  const wallpaper = getThemeWallpaper(settings);
  return prefetchWallpaperUrl(settings?.background ?? (wallpaper?.document ? wallpaper.slug : undefined));
}

export function migrateCache(cached: GlobalState, initialState: GlobalState) {
  try {
    unsafeMigrateCache(cached, initialState);
    pruneExpiredEphemeralMessages(cached);
    clearCachedDraftLocalFlags(cached);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(err);
  }
}

function pruneExpiredEphemeralMessages(cached: GlobalState) {
  const serverTime = getServerTime();
  Object.values(cached.messages.byChatId).forEach(({ ephemeralById }) => {
    Object.values(ephemeralById).forEach((message) => {
      if (message.anchorMsgId || message.date + EPHEMERAL_MESSAGE_TTL_SECONDS <= serverTime) {
        delete ephemeralById[message.id];
      }
    });
  });
}

function unsafeMigrateCache(cached: GlobalState, initialState: GlobalState) {
  const untypedCached = cached as any;
  // Push registrations are reconciled against the shared subscription registry
  delete untypedCached.push;

  cached.messageWidgetStorage ||= {};
  // Saved before local ids were left out of the cache
  Object.values(cached.messageWidgetStorage).forEach((byId) => {
    Object.keys(byId).forEach((messageId) => {
      if (isLocalMessageId(Number(messageId))) delete byId[Number(messageId)];
    });
  });
  cached.botProfileWidgetStorage ||= {};
  cached.aiChatStyleByChatId ||= {};
  Object.values(cached.chats.fullInfoById).forEach((fullInfo) => {
    fullInfo.isCache = true;
  });

  Object.values(cached.messages.byChatId).forEach((messageStore) => {
    messageStore.ephemeralById ||= {};
    messageStore.anchoredById = {};
  });

  Object.values(cached.messages.webPageById).forEach((webPage) => {
    if (webPage.webpageType === 'full' && webPage.cachedPage && !webPage.cachedPageAudioById) {
      webPage.cachedPageAudioById = buildPageAudioById(webPage.cachedPage);
    }
  });

  // Pre-fill settings with defaults
  cached.settings.byKey = {
    ...initialState.settings.byKey,
    ...cached.settings.byKey,
  };

  if (!cached.emojiGroups) {
    cached.emojiGroups = initialState.emojiGroups;
  }

  if (!cached.topPeerCategories) {
    cached.topPeerCategories = initialState.topPeerCategories;
  }

  if (!cached.users.savedMusicByPeerId) {
    cached.users.savedMusicByPeerId = initialState.users.savedMusicByPeerId;
  }

  if (!cached.musicSearch) {
    cached.musicSearch = initialState.musicSearch;
  }

  const cachedSharedSettings = cached.sharedState.settings;
  if (cachedSharedSettings.instantViewFontSizeAdjust === undefined) {
    cachedSharedSettings.instantViewFontSizeAdjust = INSTANT_VIEW_FONT_SIZE_ADJUST_DEFAULT;
  }

  if (cachedSharedSettings.performance.textStreaming === undefined) {
    cachedSharedSettings.performance.textStreaming = true;
  }

  if (!cachedSharedSettings.foldersPosition) {
    cachedSharedSettings.foldersPosition = FOLDERS_POSITION_DEFAULT;
  }

  if (cachedSharedSettings.shouldReplaceTextShortcuts === undefined) {
    cachedSharedSettings.shouldReplaceTextShortcuts = true;
  }

  if (!cachedSharedSettings.keyboardShortcuts) {
    cachedSharedSettings.keyboardShortcuts = {};
  }

  if (cached.appConfig.webAppAllowedProtocols === undefined) {
    cached.appConfig.webAppAllowedProtocols = initialState.appConfig.webAppAllowedProtocols;
  }

  if (cached.appConfig.isMessagePrimaryEditedDateEnabled === undefined) {
    cached.appConfig.isMessagePrimaryEditedDateEnabled = initialState.appConfig.isMessagePrimaryEditedDateEnabled;
  }

  if (cached.appConfig.storiesPosting === undefined) {
    cached.appConfig.storiesPosting = initialState.appConfig.storiesPosting;
    cached.appConfig.storiesEntities = initialState.appConfig.storiesEntities;
    cached.appConfig.storyLinksLimit = initialState.appConfig.storyLinksLimit;
    cached.appConfig.weatherSearchUsername = initialState.appConfig.weatherSearchUsername;
  }

  if (cached.appConfig.richMessageLengthLimit === undefined) {
    cached.appConfig.richMessageLengthLimit = initialState.appConfig.richMessageLengthLimit;
    cached.appConfig.richMessageMaxBlocks = initialState.appConfig.richMessageMaxBlocks;
    cached.appConfig.richMessageMaxDepth = initialState.appConfig.richMessageMaxDepth;
    cached.appConfig.richMessageMaxMedia = initialState.appConfig.richMessageMaxMedia;
    cached.appConfig.richMessageMaxTableColumns = initialState.appConfig.richMessageMaxTableColumns;
  }

  if (cached.cacheVersion < 3) {
    cached.cacheVersion = 3;
    cached.messages = initialState.messages;
    cached.chats.listIds = initialState.chats.listIds;
  }

  if (cached.cacheVersion < 4) {
    // The default `patternColor` is now derived from the default wallpapers (`getDefaultPatternColor`).
    // Replace the old constant defaults so chips and wallpaper-aware surfaces agree, but keep any
    // wallpaper-derived color the user's own selection produced.
    if (untypedCached.settings.themes?.light?.patternColor === LEGACY_DEFAULT_PATTERN_COLOR) {
      untypedCached.settings.themes.light.patternColor = getDefaultPatternColor('light');
    }

    if (untypedCached.settings.themes?.dark?.patternColor === LEGACY_DARK_THEME_PATTERN_COLOR) {
      untypedCached.settings.themes.dark.patternColor = getDefaultPatternColor('dark');
    }

    cached.cacheVersion = 4;
  }

  if (cached.cacheVersion < 5) {
    // The account cache contains the authoritative themes until this migration moves them to shared state
    cachedSharedSettings.themes = untypedCached.settings.themes
      || cachedSharedSettings.themes
      || initialState.sharedState.settings.themes;
    delete untypedCached.settings.themes;
    cached.cacheVersion = 5;
  }

  if (cached.cacheVersion < 6) {
    Object.values(untypedCached.chats.byId).forEach((chat: any) => {
      if ('isCreator' in chat) {
        chat.isOwner = chat.isCreator;
        delete chat.isCreator;
      }
    });
    cached.cacheVersion = 6;
  }

  if (cached.cacheVersion < 7) {
    migrateButtonActions(cached);
    cached.cacheVersion = 7;
  }

  if (cached.cacheVersion < 8) {
    migrateNanotonsToBigInt(cached);
    cached.cacheVersion = 8;
  }

  if (cached.cacheVersion < 9) {
    migrateWalletNftAddresses(cached);
    cached.cacheVersion = 9;
  }

  if (cached.cacheVersion < 10) {
    cached.appConfig = { ...initialState.appConfig, ...cached.appConfig };
    if (cached.peerColors) {
      // The server answers a matching hash with `NotModified`, which would leave the options without their levels
      cached.peerColors.generalHash = undefined;
      cached.peerColors.profileHash = undefined;
    }
    cached.cacheVersion = 10;
  }

  if (!cached.auth) {
    cached.auth = initialState.auth;
    cached.auth.rememberMe = untypedCached.authRememberMe;
  }

  if (cached.auth.rememberMe === undefined) {
    cached.auth.rememberMe = initialState.auth.rememberMe;
  }

  if (cached.audioPlayer.volume === undefined) {
    cached.audioPlayer.volume = initialState.audioPlayer.volume;
  }

  if (cached.audioPlayer.repeatMode === undefined) {
    cached.audioPlayer.repeatMode = initialState.audioPlayer.repeatMode;
  }

  if (cached.audioPlayer.orderMode === undefined) {
    cached.audioPlayer.orderMode = initialState.audioPlayer.orderMode;
  }
}

function cloneThemeSettings(themes: Partial<Record<ThemeKey, IThemeSettings>>) {
  return {
    light: themes.light ? { ...themes.light } : undefined,
    dark: themes.dark ? { ...themes.dark } : undefined,
  };
}

function clearCachedDraftLocalFlags(cached: GlobalState) {
  Object.values(cached.messages.byChatId).forEach(({ threadsById }) => {
    Object.values(threadsById).forEach(({ localState }) => {
      const { draft } = localState;
      // Drafts of ephemeral replies exist only here, and losing one could make its text public
      if (!draft || draft.replyInfo?.type === 'ephemeral') return;

      draft.isLocal = undefined;
    });
  });
}

function updateCache(force?: boolean) {
  const global = getGlobal();
  if (isRemovingCache || !isCaching || global.auth.isLoggingOut || (!force && getIsHeavyAnimating())) {
    return;
  }

  forceUpdateCache();
}

export function temporarilySuspendCacheUpdate() {
  cacheUpdateSuspensionTimestamp = Date.now() + UPDATE_THROTTLE;
}

export function forceUpdateCache() {
  if (Date.now() < cacheUpdateSuspensionTimestamp) {
    return;
  }

  const global = getGlobal();
  const passcodeState = localStorage.getItem(IS_SCREEN_LOCKED_CACHE_KEY);
  if (passcodeState === 'enabling' || passcodeState === 'disabling') return;
  const hasPasscode = passcodeState === 'true' || passcodeState === 'false';
  if (!hasPasscode && global.passcode.hasPasscode) return;

  // With passcode enabled, content is never persisted in plaintext.
  // Full snapshots are written into the encrypted vault instead.
  if (hasPasscode) {
    const passcodeGlobal = global.passcode.hasPasscode ? global : updatePasscodeSettings(global, {
      hasPasscode: true,
    });
    cacheGlobal(clearGlobalForLockScreen(passcodeGlobal, false));
    cacheSharedState(reduceSharedState(global.sharedState));

    // Keep the vault snapshot fresh so content survives a boot-lock
    // (e.g. all tabs reloading at once), when there is no explicit lock to write it
    if (getDek() && !global.passcode.isScreenLocked) {
      void writeGlobalsVaultForSlot(ACCOUNT_SLOT, serializeGlobal(global));
    }
    return;
  }

  cacheGlobal(global);
  cacheSharedState(reduceSharedState(global.sharedState));
}

function reduceGlobal<T extends GlobalState>(global: T) {
  const reducedGlobal: GlobalState = {
    ...INITIAL_GLOBAL_STATE,
    ...pick(global, [
      'cacheVersion',
      'appConfig',
      'config',
      'auth',
      'attachMenu',
      'currentUserId',
      'contactList',
      'topPeerCategories',
      'recentEmojis',
      'recentCustomEmojis',
      'emojiGroups',
      'serviceNotifications',
      'attachmentSettings',
      'mediaEditorSettings',
      'leftColumnWidth',
      'archiveSettings',
      'mediaViewer',
      'audioPlayer',
      'shouldShowContextMenuHint',
      'trustedBotIds',
      'recentlyFoundChatIds',
      'recentlyFoundSettingIds',
      'recentResaleGiftSearches',
      'peerColors',
      'savedReactionTags',
      'timezones',
      'shareThemeBackdrops',
      'availableEffectById',
      'aiChatStyleByChatId',
      'walletCurrency',
      'currencyRates',
    ]),
    lastIsChatInfoShown: !getIsMobile() ? global.lastIsChatInfoShown : undefined,
    stickers: reduceStickers(global),
    customEmojis: reduceCustomEmojis(global),
    users: reduceUsers(global),
    chats: reduceChats(global),
    messages: reduceMessages(global),
    messageWidgetStorage: reduceMessageWidgetStorage(global),
    botProfileWidgetStorage: reduceBotProfileWidgetStorage(global),
    settings: reduceSettings(global),
    chatFolders: reduceChatFolders(global),
    groupCalls: reduceGroupCalls(global),
    wallet: reduceWallet(global),
    reactions: {
      ...pick(global.reactions, [
        'defaultTags',
        'recentReactions',
        'topReactions',
        'effectReactions',
        'hash',
      ]),
      availableReactions: reduceAvailableReactions(global.reactions.availableReactions),
    },
    passcode: pick(global.passcode, [
      'isScreenLocked',
      'hasPasscode',
      'hasPasskey',
      'autolockDuration',
      'invalidAttemptsCount',
      'timeoutUntil',
    ]),
  };

  return reducedGlobal;
}

function reduceSharedState(sharedState: SharedState): SharedState {
  return {
    ...sharedState,
    settings: {
      ...sharedState.settings,
      languages: undefined,
    },
    isInitial: undefined,
  };
}

// A cleared local area leaves its bot's key behind
function reduceBotProfileWidgetStorage(global: GlobalState): GlobalState['botProfileWidgetStorage'] {
  return Object.fromEntries(
    Object.entries(global.botProfileWidgetStorage).filter(([, local]) => Object.keys(local).length),
  );
}

function reduceMessageWidgetStorage(global: GlobalState): GlobalState['messageWidgetStorage'] {
  const result: GlobalState['messageWidgetStorage'] = {};
  Object.entries(global.messageWidgetStorage).forEach(([chatId, byId]) => {
    Object.entries(byId).forEach(([messageId, {
      senderId, threadId, storage: { local }, lastSeenAt, height, resizeAnchor,
    }]) => {
      // Local ids start again after a reload: another widget's message would read this one's record
      if (isLocalMessageId(Number(messageId))) return;
      const hasLocal = Boolean(local && Object.keys(local).length);
      const isLoaded = Boolean(global.messages.byChatId[chatId]?.byId[Number(messageId)]);
      if (!hasLocal && (!height || !isLoaded)) return;
      result[chatId] ||= {};
      result[chatId][Number(messageId)] = {
        senderId, threadId, storage: hasLocal ? { local } : {}, lastSeenAt: hasLocal ? lastSeenAt : undefined,
        height, resizeAnchor,
      };
    });
  });
  return result;
}

export function serializeGlobal<T extends GlobalState>(global: T) {
  return stringifyJsonWithBigInt(reduceGlobal(global));
}

function reduceStickers<T extends GlobalState>(global: T): GlobalState['stickers'] {
  const { diceSetIdByEmoji, setsById, featured } = global.stickers;
  return {
    ...INITIAL_GLOBAL_STATE.stickers,
    diceSetIdByEmoji,
    setsById: pickTruthy(setsById, Object.values(diceSetIdByEmoji || {})),
    featured: {
      hiddenSetId: featured.hiddenSetId,
    },
  };
}

function reduceCustomEmojis<T extends GlobalState>(global: T): GlobalState['customEmojis'] {
  const { lastRendered, byId } = global.customEmojis;
  const folderEmojiIds = Object.values(global.chatFolders.byId)
    .flatMap((folder) => (
      folder.title.entities
        ?.filter((entity) => entity.type === ApiMessageEntityTypes.CustomEmoji)
        ?.map((entity) => entity.documentId) || []
    ));
  const idsToSave = unique([...folderEmojiIds, ...lastRendered]).slice(0, GLOBAL_STATE_CACHE_CUSTOM_EMOJI_LIMIT);
  const byIdToSave = pick(byId, idsToSave);

  return {
    byId: byIdToSave,
    lastRendered: idsToSave,
    forEmoji: {},
    added: {},
    statusRecent: {},
  };
}

function reduceUsers<T extends GlobalState>(global: T): GlobalState['users'] {
  const {
    users: {
      byId, statusesById, fullInfoById, botAppPermissionsById,
    }, currentUserId,
  } = global;
  const currentChatIds = compact(
    Object.values(global.byTabId)
      .map(({ id: tabId }) => selectCurrentMessageList(global, tabId)),
  ).map(({ chatId }) => chatId).filter((chatId) => isUserId(chatId));

  const visibleUserIds = unique(compact(Object.values(global.byTabId)
    .flatMap(({ id: tabId }) => selectVisibleUsers(global, tabId)?.map((u) => u.id) || [])));

  const chatStoriesUserIds = currentChatIds
    .flatMap((chatId) => Object.values(selectChatMessages(global, chatId) || {}))
    .map((message) => {
      const webPage = selectFullWebPageFromMessage(global, message);
      return message.content.storyData?.peerId || webPage?.story?.peerId;
    })
    .filter((id): id is string => Boolean(id) && isUserId(id));

  const attachBotIds = Object.keys(global.attachMenu?.bots || {});
  const topPeerIds = getTopPeerIds(global);
  // A remembered exclusion that loses its user would silently show the next story to that person
  const { excludedEveryoneIds = [], excludedContactIds = [], selectedIds = [] } = (
    global.settings.storyPostSettings?.privacy || {}
  );

  const idsToSave = unique([
    ...currentUserId ? [currentUserId] : [],
    ...currentChatIds,
    ...excludedEveryoneIds,
    ...excludedContactIds,
    ...selectedIds,
    ...chatStoriesUserIds,
    ...visibleUserIds || [],
    ...attachBotIds,
    ...topPeerIds.filter(isUserId),
    ...global.recentlyFoundChatIds?.filter(isUserId) || [],
    ...getOrderedIds(ARCHIVED_FOLDER_ID)?.slice(0, GLOBAL_STATE_CACHE_ARCHIVED_CHAT_LIST_LIMIT).filter(isUserId) || [],
    ...getOrderedIds(ALL_FOLDER_ID)?.filter(isUserId) || [],
    ...global.contactList?.userIds || [],
    // The cached wallet history shows its peers by name
    ...selectWalletTransactions(global)?.slice(0, WALLET_TRANSACTIONS_CACHE_LIMIT)
      .flatMap(({ peer }) => (peer.type === 'user' ? [peer.userId] : [])) || [],
    ...Object.keys(byId),
  ]).slice(0, GLOBAL_STATE_CACHE_USER_LIST_LIMIT);

  return {
    ...INITIAL_GLOBAL_STATE.users,
    byId: pickTruthy(byId, idsToSave),
    statusesById: pickTruthy(statusesById, idsToSave),
    fullInfoById: pickTruthy(fullInfoById, idsToSave),
    botAppPermissionsById,
  };
}

function reduceChats<T extends GlobalState>(global: T): GlobalState['chats'] {
  const { chats: { byId }, currentUserId } = global;
  const currentChatIds = compact(
    Object.values(global.byTabId)
      .map(({ id: tabId }): MessageList | undefined => {
        return selectCurrentMessageList(global, tabId);
      }),
  ).map(({ chatId }) => chatId);

  const messagesChatIds = compact(Object.values(global.byTabId).flatMap(({ id: tabId }) => {
    const messageList = selectCurrentMessageList(global, tabId);
    if (!messageList) return undefined;

    const messages = selectChatMessages(global, messageList.chatId);
    const viewportIds = selectViewportIds(global, messageList.chatId, messageList.threadId, tabId);
    return viewportIds?.map((id) => {
      const message = messages[id];
      if (!message) return undefined;
      const content = message.content;
      const webPage = selectFullWebPageFromMessage(global, message);
      const replyPeer = message.replyInfo?.type === 'message' && message.replyInfo.replyToPeerId;
      return content.storyData?.peerId || webPage?.story?.peerId || replyPeer;
    });
  }));
  const topPeerIds = getTopPeerIds(global);

  const unlinkedIdsToSave = [
    ...currentUserId ? [currentUserId] : [],
    ...currentChatIds,
    ...messagesChatIds,
    ...topPeerIds,
    // The cached wallet history shows its channels by name. They go before the folders, whose long lists are cut by
    // the chat limit.
    ...selectWalletTransactions(global)?.slice(0, WALLET_TRANSACTIONS_CACHE_LIMIT)
      .flatMap(({ peer }) => (peer.type === 'channel' ? [peer.channelId] : [])) || [],
    ...global.recentlyFoundChatIds || [],
    ...getOrderedIds(ARCHIVED_FOLDER_ID)?.slice(0, GLOBAL_STATE_CACHE_ARCHIVED_CHAT_LIST_LIMIT) || [],
    ...getOrderedIds(ALL_FOLDER_ID) || [],
    ...getOrderedIds(SAVED_FOLDER_ID) || [],
    ...Object.keys(byId),
  ];

  let idsToSave: string[] = [];

  for (const id of unlinkedIdsToSave) {
    const chat = byId[id];
    if (!chat) continue;

    idsToSave.push(id);

    if (chat.linkedMonoforumId) {
      idsToSave.push(chat.linkedMonoforumId);
    }
  }

  idsToSave = unique(idsToSave).slice(0, GLOBAL_STATE_CACHE_CHAT_LIST_LIMIT);

  return {
    ...global.chats,
    similarChannelsById: {},
    similarBotsById: {},
    isFullyLoaded: {},
    notifyExceptionById: pickTruthy(global.chats.notifyExceptionById, idsToSave),
    loadingParameters: INITIAL_GLOBAL_STATE.chats.loadingParameters,
    byId: pickTruthy(global.chats.byId, idsToSave),
    fullInfoById: pickTruthy(global.chats.fullInfoById, idsToSave),
    lastMessageIds: {
      all: pickTruthy(global.chats.lastMessageIds.all || {}, idsToSave),
      saved: global.chats.lastMessageIds.saved,
    },
    topicsInfoById: reduceTopicsInfo(global.chats.topicsInfoById, idsToSave),
  };
}

function reduceTopicsInfo(
  topicsInfoById: Record<string, TopicsInfo>, chatIds: string[],
): GlobalState['chats']['topicsInfoById'] {
  const topicsInfoToSave = pickTruthy(topicsInfoById, chatIds);

  return Object.entries(topicsInfoToSave).reduce((acc, [chatId, topicsInfo]) => {
    acc[chatId] = {
      ...topicsInfo,
      isCache: true,
    };

    return acc;
  }, {} as GlobalState['chats']['topicsInfoById']);
}

function getTopPeerIds<T extends GlobalState>(global: T) {
  return unique(Object.values(global.topPeerCategories).flatMap((category) => category?.peerIds || []));
}

function reduceMessages<T extends GlobalState>(global: T): GlobalState['messages'] {
  const { currentUserId } = global;
  const byChatId: GlobalState['messages']['byChatId'] = {};
  const serverTime = getServerTime();
  const currentChatIds = compact(
    Object.values(global.byTabId)
      .map(({ id: tabId }) => selectCurrentMessageList(global, tabId)),
  ).map(({ chatId }) => chatId);
  const forumPanelChatIds = compact(
    Object.values(global.byTabId)
      .map(({ forumPanelChatId }) => forumPanelChatId),
  );
  const chatIdsToSave = unique([
    ...currentChatIds,
    ...currentUserId ? [currentUserId] : [],
    ...forumPanelChatIds,
    ...getOrderedIds(ALL_FOLDER_ID) || [],
    ...getOrderedIds(ARCHIVED_FOLDER_ID)?.slice(0, GLOBAL_STATE_CACHE_ARCHIVED_CHAT_LIST_LIMIT) || [],
    ...Object.keys(global.chats.topicsInfoById), // Unread counters of topics are stored in their threads
    ...Object.entries(global.messages.byChatId)
      .filter(([, { ephemeralById }]) => Object.keys(ephemeralById).length)
      .map(([chatId]) => chatId),
  ]);

  const openedChatThreadIds = Object.values(global.byTabId).reduce((acc, { id: tabId }) => {
    const { chatId: tabChatId, threadId } = selectCurrentMessageList(global, tabId) || {};
    if (!tabChatId || !threadId || threadId === MAIN_THREAD_ID) {
      return acc;
    }
    const current = acc[tabChatId] || new Set();
    current.add(threadId);
    acc[tabChatId] = current;

    return acc;
  }, {} as Record<string, Set<ThreadId>>);

  const pollIdsToSave: string[] = [];
  const webPageIdsToSave: string[] = [];

  chatIdsToSave.forEach((chatId) => {
    const current = global.messages.byChatId[chatId];
    if (!current) {
      return;
    }

    const chatLastMessageId = selectChatLastMessageId(global, chatId);

    const topics = selectTopics(global, chatId);
    const topicIds = Object.values(topics || {}).map(({ id }) => id);
    const openedThreadIds = Array.from(openedChatThreadIds[chatId] || []);
    const commentThreadIds = Object.values(global.messages.byChatId[chatId].threadsById || {})
      .map(({ threadInfo }) => (threadInfo?.isCommentsInfo ? threadInfo?.originMessageId : undefined))
      .filter(Boolean);
    const threadIds = unique(openedThreadIds.concat(commentThreadIds, topicIds));

    const threadsToSave = pickTruthy(current.threadsById, [MAIN_THREAD_ID, ...threadIds]);

    const viewportIdsToSave = unique(Object.values(threadsToSave)
      .flatMap((thread) => thread.localState?.lastViewportIds || []));
    const topicLastMessageIds = topics && forumPanelChatIds.includes(chatId)
      ? Object.values(topics).map(({ id }) => selectThreadInfo(global, chatId, id)?.lastMessageId).filter(Boolean) : [];
    const savedLastMessageIds = chatId === currentUserId && global.chats.lastMessageIds.saved
      ? Object.values(global.chats.lastMessageIds.saved) : [];
    const lastMessageIds = [chatLastMessageId].concat(topicLastMessageIds, savedLastMessageIds).filter(Boolean);
    // Chat list previews show the whole album of a last message
    const lastAlbumIds = lastMessageIds.flatMap((id) => {
      const message = current.byId[id];
      return message ? selectMessageAlbum(global, message)?.map((item) => item.id) || [] : [];
    });
    const lastMessageIdsToSave = lastMessageIds.concat(lastAlbumIds);
    const byId = pick(current.byId, viewportIdsToSave.concat(lastMessageIdsToSave));
    const threadsById = Object.keys(threadsToSave).reduce((acc, key) => {
      const thread = threadsToSave[Number(key)];
      acc[Number(key)] = {
        ...thread,
        localState: {
          ...thread.localState,
          listedIds: thread.localState?.lastViewportIds,
          draft: thread.localState?.draft,
          webPagePreviewId: undefined,
          typingStatusByPeerId: undefined,
        },
      };
      return acc;
    }, {} as GlobalState['messages']['byChatId'][string]['threadsById']);

    const cleanedById = Object.values(byId).reduce((acc, message) => {
      if (!message || message.isTypingDraft) return acc;

      // Only the request that sends a transfer replaces its pending message, and a reload drops that request.
      // If the transfer went out, the server's message comes with the history.
      if (message.content.action?.type === 'gramTransfer' && message.sendingState === 'messageSendingStatePending') {
        return acc;
      }

      let cleanedMessage = omitLocalMedia(message);
      cleanedMessage = omitLocalPaidReactions(cleanedMessage);
      acc[message.id] = cleanedMessage;

      if (message.content.pollId) {
        pollIdsToSave.push(message.content.pollId);
      }

      if (message.content.webPage) {
        webPageIdsToSave.push(message.content.webPage.id);
      }

      return acc;
    }, {} as Record<number, ApiMessage>);
    const ephemeralById = Object.values(current.ephemeralById).reduce((acc, message) => {
      if (
        message.sendingState
        || message.anchorMsgId
        || message.date + EPHEMERAL_MESSAGE_TTL_SECONDS <= serverTime
      ) {
        return acc;
      }

      acc[message.id] = omitLocalMedia(message);

      if (message.content.webPage) {
        webPageIdsToSave.push(message.content.webPage.id);
      }

      return acc;
    }, {} as Record<number, ApiMessage>);

    byChatId[chatId] = {
      byId: cleanedById,
      ephemeralById,
      anchoredById: {},
      threadsById,
      summaryById: {},
    };
  });

  return {
    byChatId,
    pollById: pickTruthy(global.messages.pollById, pollIdsToSave),
    webPageById: pickTruthy(global.messages.webPageById, webPageIdsToSave),
    sponsoredByChatId: {},
    playbackByChatId: {},
  };
}

function omitLocalPaidReactions(message: ApiMessage): ApiMessage {
  if (!message.reactions?.results.length) return message;
  return {
    ...message,
    reactions: {
      ...message.reactions,
      results: message.reactions.results.map((reaction) => {
        if (reaction.localAmount) {
          return {
            ...reaction,
            localAmount: undefined,
          };
        }
        return reaction;
      }),
    },
  };
}

function omitLocalMedia(message: ApiMessage): ApiMessage {
  const {
    photo, video, sticker, document,
  } = message.content;

  return {
    ...message,
    content: omitUndefined({
      ...message.content,
      photo: photo && omitLocalPhoto(photo),
      video: video && omitLocalVideo(video),
      sticker: sticker && omitLocalSticker(sticker),
      document: document && omitLocalDocument(document),
    }),
    previousLocalId: undefined,
  };
}

function omitLocalPhoto(photo: ApiPhoto): ApiPhoto {
  return {
    ...photo,
    blobUrl: undefined,
  };
}

function omitLocalVideo(video: ApiVideo): ApiVideo {
  return {
    ...video,
    blobUrl: undefined,
    previewBlobUrl: undefined,
    editPreview: undefined,
  };
}

function omitLocalSticker(sticker: ApiSticker): ApiSticker {
  return {
    ...sticker,
    blobUrl: undefined,
  };
}

function omitLocalDocument(document: ApiDocument): ApiDocument {
  return {
    ...document,
    previewBlobUrl: undefined,
  };
}

function reduceSettings<T extends GlobalState>(global: T): GlobalState['settings'] {
  const {
    byKey, botVerificationShownPeerIds, notifyDefaults, lastPremiumBandwithNotificationDate, accountDaysTtl, chatThemes,
    storyPostSettings,
  } = global.settings;

  // Cached palettes remain usable offline; the catalog refresh restores wallpaper documents in the worker
  return {
    byKey,
    privacy: {},
    botVerificationShownPeerIds,
    lastPremiumBandwithNotificationDate,
    notifyDefaults,
    accountDaysTtl,
    chatThemes,
    storyPostSettings,
  };
}

function reduceChatFolders<T extends GlobalState>(global: T): GlobalState['chatFolders'] {
  return {
    ...global.chatFolders,
  };
}

function reduceGroupCalls<T extends GlobalState>(global: T): GlobalState['groupCalls'] {
  return {
    ...global.groupCalls,
    byId: {},
    activeGroupCallId: undefined,
  };
}

// A wallet still being created is not worth keeping: the next `wallet.getState` says whether it exists
function reduceWallet<T extends GlobalState>(global: T): GlobalState['wallet'] {
  const { wallet } = global;

  if (!wallet?.status || wallet.status === 'provisioning') {
    return undefined;
  }

  return {
    status: wallet.status,
    state: wallet.state,
    // The logout warning counts their last known balances while the network has not answered
    savedWallets: wallet.savedWallets,
    // Kept to be saved after a reload
    cardDraft: wallet.cardDraft,
    staking: wallet.staking,
    // Sent transfers are kept with their hash and seqno, and transfers without an answer with their body hashes. A
    // transfer that did not reach the server is not kept. The history cursor is reset to the stale marker.
    // The chat card of a pending transfer is not cached, and after a reload its local id can go to another message
    transactions: wallet.transactions
      ?.filter((item) => item.msgHash || item.bodyHashes || (!item.isPending && item.id !== item.localId))
      .slice(0, WALLET_TRANSACTIONS_CACHE_LIMIT)
      .map((item) => (item.localMessageId === undefined ? item : omit(item, ['localMessageId']))),
    nextOffset: '',
  };
}

function reduceAvailableReactions(
  availableReactions?: ApiAvailableReaction[],
): ApiAvailableReaction[] | undefined {
  return availableReactions
    ?.map((r) => ({ ...pick(r, ['reaction', 'staticIcon', 'title', 'isInactive']), isLocalCache: true }));
}

function migrateButtonActions(cached: GlobalState) {
  Object.values(cached.messages.byChatId).forEach(({ byId, ephemeralById }) => {
    [...Object.values(byId), ...Object.values(ephemeralById)].forEach((message) => {
      [message.inlineButtons, message.keyboardButtons].forEach((rows) => {
        rows?.forEach((row) => row.forEach((button, index) => {
          if ('action' in button) return;
          const legacyButton = button as { type: string; text?: string; receiptMessageId?: number };
          const { text, type, receiptMessageId, ...fields } = legacyButton;
          if (type === 'receipt' && message.content.invoice) {
            message.content.invoice.receiptMessageId ||= receiptMessageId;
          }
          const { style, ...actionFields } = fields as { style?: ApiKeyboardButton['style'] };
          row[index] = {
            text: text || '',
            style,
            action: { ...actionFields, type: type === 'receipt' ? 'buy' : type } as ApiKeyboardButton['action'],
          };
        }));
      });
    });
  });
}

// A cache saved by an earlier app version holds TON amounts as plain numbers, and the wallet balance is an
// `ApiTonAmount` object
// Collectibles compare by the raw NFT address. A cached card has its stickers without one and comes again with the
// profile.
function migrateWalletNftAddresses(cached: GlobalState) {
  Object.values(cached.users.fullInfoById).forEach((fullInfo) => {
    delete fullInfo.walletCard;
  });

  cached.wallet?.transactions?.forEach(({ collectible }) => {
    if (collectible) collectible.address = toRawAddress(collectible.address) ?? collectible.address;
  });
}

function migrateNanotonsToBigInt(cached: GlobalState) {
  const { wallet, appConfig } = cached;

  if (wallet?.state) {
    const balance = wallet.state.balance as bigint | number | ApiTonAmount;
    wallet.state.balance = BigInt(typeof balance === 'object' ? balance.amount : balance);
  }

  wallet?.transactions?.forEach((transaction) => {
    transaction.amount = BigInt(transaction.amount);
    if (transaction.fee !== undefined) transaction.fee = BigInt(transaction.fee);
  });

  wallet?.savedWallets?.forEach((savedWallet) => {
    if (savedWallet.balance !== undefined) savedWallet.balance = BigInt(savedWallet.balance);
  });

  APP_CONFIG_NANOTON_KEYS.forEach((key) => {
    const value = appConfig?.[key];
    if (value !== undefined) appConfig[key] = BigInt(value);
  });

  Object.values(cached.messages.byChatId).forEach(({ byId, ephemeralById, threadsById }) => {
    [...Object.values(byId), ...Object.values(ephemeralById)].forEach(({ content: { action }, suggestedPostInfo }) => {
      migrateCurrencyAmountToBigInt(suggestedPostInfo?.price);
      if (action) migrateActionNanotonsToBigInt(action);
    });

    Object.values(threadsById).forEach(({ localState }) => {
      migrateCurrencyAmountToBigInt(localState?.draft?.suggestedPostInfo?.price);
    });
  });

  Object.values(cached.messages.webPageById).forEach((webPage) => {
    if (webPage.webpageType === 'full') webPage.gift?.resellPrice?.forEach(migrateCurrencyAmountToBigInt);
  });
}

function migrateActionNanotonsToBigInt(action: ApiMessageAction) {
  switch (action.type) {
    case 'gramTransfer':
      action.amount = BigInt(action.amount);
      break;
    case 'giftPremium':
    case 'giftCode':
    case 'giftStars':
    case 'giftTon':
      if (action.cryptoAmount !== undefined) action.cryptoAmount = BigInt(action.cryptoAmount);
      break;
    case 'starGiftUnique':
      migrateCurrencyAmountToBigInt(action.resaleAmount);
      action.gift.resellPrice?.forEach(migrateCurrencyAmountToBigInt);
      break;
    case 'suggestedPostApproval':
    case 'suggestedPostSuccess':
      migrateCurrencyAmountToBigInt(action.amount);
      break;
    case 'starGiftPurchaseOffer':
    case 'starGiftPurchaseOfferDeclined':
      migrateCurrencyAmountToBigInt(action.price);
      action.gift.resellPrice?.forEach(migrateCurrencyAmountToBigInt);
      break;
  }
}

function migrateCurrencyAmountToBigInt(currencyAmount?: ApiTypeCurrencyAmount) {
  if (currencyAmount?.currency === TON_CURRENCY_CODE) currencyAmount.amount = BigInt(currencyAmount.amount);
}
