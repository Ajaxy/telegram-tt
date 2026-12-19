import { memo, useEffect, useRef, useState } from '../../lib/teact/teact';
import { getActions, getGlobal, getPromiseActions, withGlobal } from '../../global';

import type { ApiBotProfileWidget } from '../../api/types';
import type { GlobalState } from '../../global/types';
import type {
  SafeAreaInset, WalletCall, WidgetAction, WidgetHost, WidgetRequest, WidgetRequestAnswer, WidgetTheme,
} from '../../lib/widget-sandbox';
import type { IThemeSettings, ThemeKey } from '../../types';

import { forceMutation, requestForcedReflow, requestMeasure, requestMutation } from '../../lib/fasterdom/fasterdom';
import { forceUpdateCache } from '../../global/cache';
import {
  selectBotProfileWidget, selectCanAnimateInterface, selectChat, selectIsWalletAvailable, selectTabState, selectTheme,
  selectUser, selectUserFullInfo,
} from '../../global/selectors';
import { selectSharedSettings } from '../../global/selectors/sharedState';
import buildClassName from '../../util/buildClassName';
import { copyTextToClipboard } from '../../util/clipboard';
import loadWidgetSandbox from '../../util/loadWidgetSandbox';
import { getOpenModalCount } from '../../util/openModals';
import trimText from '../../util/text/trimText';
import { markWidgetRunning } from '../../util/widgetRunMarkers';
import { bindWidgetStorage, widgetSessionStorages } from '../../util/widgetStorage';
import { registerWidgetWalletCall } from '../../util/widgetWalletCalls';
import { callApi } from '../../api/gramjs';
import { REM } from '../common/helpers/mediaDimensions';

import useAppLayout from '../../hooks/useAppLayout';
import useCurrentOrPrev from '../../hooks/useCurrentOrPrev';
import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';
import {
  DEFAULT_PERIOD, MAX_PERIOD, MIN_PERIOD,
} from '../middle/message/hooks/useWidgetPublicDataPolling';
import useWidgetStartGate from '../middle/message/hooks/useWidgetStartGate';

import {
  buildWidgetTheme, buildWidgetViewer, FEATURES, LOCAL_COMMIT_DELAY,
} from '../middle/message/Widget';
import Button from '../ui/Button';

import styles from './BotProfileWidget.module.scss';

type OwnProps = {
  botId: string;
  isActive?: boolean;
};

type StateProps = {
  widget?: ApiBotProfileWidget;
  accountId?: string;
  theme: ThemeKey;
  themeSettings?: IThemeSettings;
  isLocked?: boolean;
  isWalletAvailable?: boolean;
  shouldRequireWidgetClick?: boolean;
};

const MAX_COPIED_TEXT_LENGTH = 100;
const MS_IN_SECOND = 1000;

// The bot's widget in place of its profile, under the column's own header (widget-sandbox sdk-v1 §2.19, §5.15)
function BotProfileWidget({
  botId, widget, isActive, accountId, theme, themeSettings, isLocked, isWalletAvailable, shouldRequireWidgetClick,
}: OwnProps & StateProps) {
  const {
    toggleSafeLinkModal, openTelegramLink, openWidgetWalletCall, showNotification, setBotProfileWidgetPublicData,
  } = getActions();
  const lang = useLang();
  const { isMobile } = useAppLayout();
  // The screen leaves with its last page when the bot's widget goes away
  const { html, chatData, publicData, canQuery: canQueryFlag, canBackgroundQuery: canBackgroundQueryFlag } = (
    useCurrentOrPrev(widget) || {}
  );
  const canQuery = Boolean(canQueryFlag);
  const canBackgroundQuery = Boolean(canBackgroundQueryFlag);
  // Session storage lives in memory across accounts: the key is (account, bot), as for the local area
  const storageKey = `profile:${accountId}:${botId}`;
  const {
    isAwaitingStart, wasRunningOnHang, isStarting, start,
  } = useWidgetStartGate(storageKey, shouldRequireWidgetClick);
  const rootRef = useRef<HTMLDivElement>();
  const mountRef = useRef<HTMLDivElement>();
  const probeRef = useRef<HTMLDivElement>();
  const hostRef = useRef<WidgetHost>();
  const viewportHeightRef = useRef<number>();
  const pendingLocalStorageRef = useRef<Record<string, string>>();
  const localCommitTimeoutRef = useRef<number>();
  // A cleared storage starts the run again, and what the old one commits after that is dropped
  const [storageEpoch, setStorageEpoch] = useState(0);
  const storageEpochRef = useRef(0);
  const [isDocumentVisible, setIsDocumentVisible] = useState(!document.hidden);
  const [hasRuntime, setHasRuntime] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const [isWatchingPublicData, setIsWatchingPublicData] = useState(false);
  const isVisible = isDocumentVisible && isActive !== false && !isLocked;

  const commitLocalStorage = useLastCallback(() => {
    clearTimeout(localCommitTimeoutRef.current);
    localCommitTimeoutRef.current = undefined;
    const values = pendingLocalStorageRef.current;
    if (!values) return undefined;

    pendingLocalStorageRef.current = undefined;
    return getPromiseActions().setBotProfileWidgetStorage({ accountId: accountId!, botId, values });
  });

  const flushStorage = useLastCallback(() => {
    void commitLocalStorage()?.then(forceUpdateCache);
  });

  const resetStorage = useLastCallback(() => {
    clearTimeout(localCommitTimeoutRef.current);
    localCommitTimeoutRef.current = undefined;
    pendingLocalStorageRef.current = undefined;
    setStorageEpoch(++storageEpochRef.current);
  });

  useEffect(() => bindWidgetStorage({ flush: flushStorage, reset: resetStorage }), [flushStorage, resetStorage]);

  // The passcode lock purges what the widget keeps in memory
  useEffect(() => {
    if (isLocked) widgetSessionStorages.delete(storageKey);
  }, [isLocked, storageKey]);

  // Only the browser's own edges reach the page: it sits below the column's header, with nothing drawn over it
  const measureSafeArea = useLastCallback((): Partial<SafeAreaInset> => {
    if (!isMobile) return {};
    const style = getComputedStyle(probeRef.current!);
    return {
      right: parseFloat(style.paddingRight),
      bottom: parseFloat(style.paddingBottom),
      left: parseFloat(style.paddingLeft),
    };
  });

  const handleAction = useLastCallback((action: WidgetAction) => {
    const global = getGlobal();
    if (!isVisible || global.currentUserId !== accountId || global.passcode.isScreenLocked) return;
    // One dialog at a time: a link that arrives while one is shown is dropped. Web ignores haptics.
    if (document.querySelector('.Modal')) return;
    if (action.kind === 'openLink') {
      toggleSafeLinkModal({ url: action.url, isWidget: true });
    } else if (action.kind === 'openTelegramLink') {
      openTelegramLink({ url: action.url });
    }
  });

  const handleRequest = useLastCallback(async ({ data, wallet }: WidgetRequest): Promise<WidgetRequestAnswer> => {
    const global = getGlobal();
    const chat = selectChat(global, botId);
    if (!chat || global.currentUserId !== accountId || global.passcode.isScreenLocked) return Promise.reject();

    const answer = await callApi('fetchBotWidgetQueryAnswer', { chat, data, withWallet: wallet });
    if (!answer || answer.error) return Promise.reject(answer?.error);
    return { result: answer.result };
  });

  const handleWallet = useLastCallback((call: WalletCall): Promise<WidgetRequestAnswer> => {
    const global = getGlobal();
    // A follow-up call may come while the previous call's wallet window is still closing, as in a message's widget
    const { walletModal, walletTonConnect } = selectTabState(global);
    const isWalletWindowClosing = !walletModal && walletTonConnect?.widget && walletTonConnect.status === 'done';
    if (!isVisible || global.currentUserId !== accountId || global.passcode.isScreenLocked
      // The wallet window does not open on top of another dialog
      || getOpenModalCount() > (isWalletWindowClosing ? 1 : 0)) {
      return Promise.reject();
    }

    return new Promise((resolve, reject) => {
      const callId = registerWidgetWalletCall((outcome) => {
        if (outcome.error) reject(outcome.error);
        else resolve({ result: outcome.result });
      });
      openWidgetWalletCall({
        callId,
        botId,
        chatId: botId,
        call: {
          method: call.method,
          params: call.method === 'signData' ? call.payload : call.transaction,
          data: call.data,
        },
      });
    });
  });

  const handleCopyText = useLastCallback((text: string) => {
    if (getGlobal().currentUserId !== accountId || !copyTextToClipboard(text)) return;
    showNotification({
      message: lang('ExactTextCopied', { text: trimText(text, MAX_COPIED_TEXT_LENGTH) }), messageEntities: [],
    });
  });

  const handleResize = useLastCallback((height: number) => {
    requestMutation(() => {
      rootRef.current?.style.setProperty('--widget-height', `${height / REM}rem`);
    });
  });

  const updateLayout = useLastCallback(() => {
    requestMeasure(() => {
      const root = rootRef.current;
      const host = hostRef.current;
      if (!root || !host) return;
      const viewportHeight = root.parentElement!.clientHeight;
      const { right = 0, bottom = 0, left = 0 } = measureSafeArea();
      const current = host.safeArea;
      const isSafeAreaChanged = current.right !== right || current.bottom !== bottom || current.left !== left;
      const isViewportChanged = viewportHeight !== viewportHeightRef.current;
      if (!isSafeAreaChanged && !isViewportChanged) return;
      viewportHeightRef.current = viewportHeight;

      // The renderer writes its root variables at once
      requestMutation(() => {
        if (hostRef.current !== host) return;
        if (isSafeAreaChanged) host.setSafeArea({ right, bottom, left });
        if (isViewportChanged) host.setViewportHeight(viewportHeight);
      });
    });
  });

  const createHost = useLastCallback((
    Runtime: typeof WidgetHost, content: string, getIsCancelled: () => boolean, onDead: NoneToVoidFunction,
  ) => {
    const root = rootRef.current!;
    const mount = mountRef.current!;
    const global = getGlobal();
    const epoch = storageEpochRef.current;
    viewportHeightRef.current = root.parentElement!.clientHeight;
    // The renderer measures its still empty document until the sandbox has booted
    let isLoaded = false;
    let pendingHeight: number | undefined;
    let host: WidgetHost;
    forceMutation(() => {
      host = new Runtime(mount, content, {
        theme: buildProfileWidgetTheme(root, theme),
        locale: lang.code,
        storage: {
          local: global.botProfileWidgetStorage[botId] ?? {},
          session: widgetSessionStorages.get(storageKey) ?? {},
        },
        safeArea: measureSafeArea(),
        viewportHeight: viewportHeightRef.current,
        features: FEATURES,
        data: { chatData: chatData || undefined, publicData: publicData || undefined },
        context: {
          surface: 'profile',
          canQuery,
          backgroundQuery: canBackgroundQuery,
          viewer: canQuery ? buildWidgetViewer(selectUser(global, global.currentUserId!)) : undefined,
          wallet: isWalletAvailable,
        },
        visible: isVisible,
        reducedMotion: !selectCanAnimateInterface(global),
        stoppedLabel: lang('WidgetStopped'),
        onResize: (height) => {
          if (getIsCancelled()) return;
          if (isLoaded) handleResize(height);
          else pendingHeight = height;
        },
        onLoaded: () => {
          isLoaded = true;
          if (!getIsCancelled() && pendingHeight) handleResize(pendingHeight);
        },
        onStorageCommit: (area, values) => {
          if (getIsCancelled() || epoch !== storageEpochRef.current) return;
          if (area === 'session') {
            widgetSessionStorages.set(storageKey, values);
            return;
          }

          // A widget can commit after every task, so only the latest area is kept until it settles
          // Hidden too: the hide itself and the run's end write to disk, and a commit per task rewrote the whole cache
          pendingLocalStorageRef.current = values;
          if (!localCommitTimeoutRef.current) {
            localCommitTimeoutRef.current = window.setTimeout(commitLocalStorage, LOCAL_COMMIT_DELAY);
          }
        },
        onAction: (action) => {
          if (!getIsCancelled()) handleAction(action);
        },
        onRequest: (request) => handleRequest(request),
        onWallet: (call) => (getIsCancelled() ? Promise.reject() : handleWallet(call)),
        onCopyText: (text) => {
          if (!getIsCancelled()) handleCopyText(text);
        },
        onWatchPublicData: (isWatching) => {
          if (!getIsCancelled()) setIsWatchingPublicData(isWatching);
        },
        onDead,
      });
      host.element.setAttribute('role', 'group');
      host.element.setAttribute('aria-label', lang('Widget'));
    }, mount);
    return host!;
  });

  useEffect(() => {
    function handleVisibilityChange() {
      setIsDocumentVisible(!document.hidden);
      if (document.hidden) flushStorage();
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [flushStorage]);

  // The host is created again whenever the payload or the server's flags change, Start included; the storage stays
  useEffect(() => {
    if (!html || !accountId || isLocked || isAwaitingStart) return undefined;
    let isCancelled = false;
    let host: WidgetHost | undefined;
    let releaseRunMarker: NoneToVoidFunction | undefined;

    function handleDead() {
      if (isCancelled) return;
      // A dead host keeps its last render and handles no input
      hostRef.current = undefined;
      releaseRunMarker?.();
      setHasFailed(true);
      flushStorage();
    }

    loadWidgetSandbox().then(({ WidgetHost: Runtime }) => {
      requestForcedReflow(() => {
        if (isCancelled) return;
        releaseRunMarker = markWidgetRunning(storageKey);
        try {
          host = createHost(Runtime, html, () => isCancelled, handleDead);
          hostRef.current = host;
          setHasRuntime(true);
          setHasFailed(false);
        } catch {
          handleDead();
          requestMutation(() => {
            if (!isCancelled) mountRef.current?.replaceChildren();
          });
        }
      });
    }, () => {
      if (!isCancelled) setHasFailed(true);
    });

    return () => {
      isCancelled = true;
      flushStorage();
      hostRef.current = undefined;
      setHasRuntime(false);
      setIsWatchingPublicData(false);
      if (!host) {
        releaseRunMarker?.();
        return;
      }
      const lastHost = host;
      // The marker stays until the worker stops: a message it sends before then can still hold the page
      requestMutation(() => {
        lastHost.destroy();
        releaseRunMarker?.();
      });
    };
  }, [
    html, accountId, isLocked, isAwaitingStart, botId, storageKey, canQuery, canBackgroundQuery, isWalletAvailable,
    storageEpoch, createHost, flushStorage,
  ]);

  useEffect(() => {
    hostRef.current?.setVisible(isVisible);
    if (!isVisible) flushStorage();
  }, [isVisible, hasRuntime, flushStorage]);

  useEffect(() => {
    hostRef.current?.setData({ chatData: chatData || undefined, publicData: publicData || undefined });
  }, [chatData, publicData]);

  useEffect(() => {
    if (!hasRuntime) return undefined;
    updateLayout();
    const observer = new ResizeObserver(updateLayout);
    observer.observe(rootRef.current!.parentElement!);
    return () => observer.disconnect();
  }, [hasRuntime, isMobile, updateLayout]);

  useEffect(() => {
    requestMeasure(() => {
      const root = rootRef.current;
      const host = hostRef.current;
      if (!root || !host) return;
      host.setTheme(buildProfileWidgetTheme(root, theme));
    });
  }, [theme, themeSettings, hasRuntime]);

  // The shared state, polled at the server's cadence while the widget watches it; `userFull` brought the first one
  useEffect(() => {
    if (!isVisible || !isWatchingPublicData) return undefined;
    let isCancelled = false;
    let timeout: number | undefined;

    async function poll() {
      const global = getGlobal();
      const bot = selectUser(global, botId);
      const hash = selectBotProfileWidgetHash(global, botId);
      const result = bot && await callApi('fetchBotProfileWidgetPublicData', { bot, hash });
      if (isCancelled) return;
      // An update that changed the shared state during the request keeps that newer state
      if (result?.data !== undefined && selectBotProfileWidgetHash(getGlobal(), botId) === hash) {
        setBotProfileWidgetPublicData({ botId, publicData: result.data, publicDataHash: result.hash! });
      }
      const period = result ? Math.min(MAX_PERIOD, Math.max(MIN_PERIOD, result.period)) : DEFAULT_PERIOD;
      timeout = window.setTimeout(poll, period * MS_IN_SECOND);
    }

    timeout = window.setTimeout(poll, DEFAULT_PERIOD * MS_IN_SECOND);
    return () => {
      isCancelled = true;
      clearTimeout(timeout);
    };
  }, [botId, isVisible, isWatchingPublicData]);

  return (
    <div className={buildClassName(styles.scroller, 'custom-scroll')}>
      <div ref={rootRef} className={styles.root} dir={lang.isRtl ? 'rtl' : 'ltr'}>
        <div ref={probeRef} className={styles.safeAreaProbe} />
        <div ref={mountRef} className={styles.mount} data-stricterdom-ignore />
        {!hasRuntime && (
          <div className={styles.placeholder}>
            {lang((isAwaitingStart || isStarting) && wasRunningOnHang && !hasFailed ? 'WidgetPageStopped'
              : hasFailed ? 'WidgetStopped' : 'Widget')}
            {Boolean(html) && (isAwaitingStart || (isStarting && !hasFailed)) && (
              <Button size="tiny" pill fluid isLoading={isStarting} onClick={start}>{lang('WidgetStart')}</Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function selectBotProfileWidgetHash(global: GlobalState, botId: string) {
  return selectUserFullInfo(global, botId)?.botProfileWidget?.publicDataHash;
}

// The page has no message padding around its text: the renderer's own margins apply
function buildProfileWidgetTheme(root: HTMLElement, theme: ThemeKey): WidgetTheme {
  const widgetTheme = buildWidgetTheme(root, theme);
  return { ...widgetTheme, text: { ...widgetTheme.text, padding: undefined } };
}

export default memo(withGlobal<OwnProps>((global, { botId }): Complete<StateProps> => {
  const theme = selectTheme(global);

  return {
    widget: selectBotProfileWidget(global, botId),
    accountId: global.currentUserId,
    theme,
    themeSettings: selectSharedSettings(global).themes[theme],
    isLocked: global.passcode.isScreenLocked || global.auth.isLoggingOut,
    isWalletAvailable: selectIsWalletAvailable(global),
    shouldRequireWidgetClick: selectSharedSettings(global).shouldRequireWidgetClick,
  };
})(BotProfileWidget));
