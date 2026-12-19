import { addCallback } from '../../../lib/teact/teactn';

import type { ApiNotification, ApiPhoneCall } from '../../../api/types';
import type { ActionReturnType, GlobalState } from '../../types';

import { requestMutation } from '../../../lib/fasterdom/fasterdom';
import { IS_ELECTRON, IS_MULTIACCOUNT_SUPPORTED, IS_TAURI } from '../../../util/browser/globalEnvironment';
import {
  IS_ANDROID, IS_IOS, IS_LINUX,
  IS_MAC_OS, IS_SAFARI, IS_TOUCH_ENV, IS_WINDOWS, setScrollbarWidthProperty,
} from '../../../util/browser/windowEnvironment';
import { getCurrentTabId } from '../../../util/establishMultitabRole';
import generateUniqueId from '../../../util/generateUniqueId';
import { setTimeFormat } from '../../../util/localization';
import { subscribe } from '../../../util/notifications';
import { applyPerformanceSettings } from '../../../util/perfomanceSettings';
import { markPhoneCallEnded } from '../../../util/phoneCallEnded';
import { getServerTime } from '../../../util/serverTime';
import { hasStoredSession } from '../../../util/sessions';
import switchTheme from '../../../util/switchTheme';
import { getSystemTheme, setSystemThemeChangeCallback } from '../../../util/systemTheme';
import { buildThemeColorOverrides } from '../../../util/theme';
import { startWebsync, stopWebsync } from '../../../util/websync';
import { callApi } from '../../../api/gramjs';
import { clearCaching, setupCaching } from '../../cache';
import { getPhoneCallOutcome } from '../../helpers/calls';
import {
  addActionHandler, getActions, getGlobal, setGlobal,
} from '../../index';
import { updateSharedSettings } from '../../reducers';
import { updateAuth } from '../../reducers/auth';
import { updateTabState } from '../../reducers/tabs';
import {
  selectCanAnimateInterface,
  selectPerformanceSettings,
  selectSettingsKeys,
  selectTabState,
  selectTheme,
} from '../../selectors';
import { selectActivePhoneCall } from '../../selectors/calls';
import { selectSharedSettings } from '../../selectors/sharedState';
import { destroySharedStatePort, initSharedState } from '../../shared/sharedStateConnector';

const HISTORY_ANIMATION_DURATION = 450;

let isApiPending = false;
let lastSeenOrphanedPhoneCall: GlobalState['orphanedPhoneCall'];
const discardedOrphanedCallIds = new Set<string>();

setSystemThemeChangeCallback((theme) => {
  let global = getGlobal();

  if (!global.isInited || !selectSharedSettings(global).shouldUseSystemTheme) return;

  global = updateSharedSettings(global, { theme });
  setGlobal(global);
});

// Registered with the initial actions: a tab can become the master one before it has loaded the calls bundle
addActionHandler('takeOverPhoneCall', (global, actions, payload): ActionReturnType => {
  const { hasLostMasterRole, tabId = getCurrentTabId() } = payload || {};
  const phoneCall = selectActivePhoneCall(global);
  if (!phoneCall || phoneCall.ownerTabId === undefined) return;
  // The call of this tab goes on, unless the tab has been without the master role: it released the call then
  if (phoneCall.ownerTabId === tabId && !hasLostMasterRole) return;
  if (!selectTabState(global, tabId).isMasterTab) return;

  global = orphanPhoneCall(global, phoneCall);
  setGlobal(global);
  if ('toggleGroupCallPanel' in actions) actions.toggleGroupCallPanel({ force: undefined, tabId });
});

// The request waits in the shared state: a tab that has been the master one before talks to its destroyed client
// until the API is initialized again, and a tab that loses the role by then leaves the request to its successor
addActionHandler('discardOrphanedPhoneCall', (global, actions, payload): ActionReturnType => {
  const { isApiReady, tabId = getCurrentTabId() } = payload || {};
  if (isApiReady) isApiPending = false;

  const { orphanedPhoneCall } = global;
  if (!orphanedPhoneCall || isApiPending || !selectTabState(global, tabId).isMasterTab) return undefined;

  // Another tab can write a request that is already sent back into the shared state
  if (!discardedOrphanedCallIds.has(orphanedPhoneCall.call.id)) {
    discardedOrphanedCallIds.add(orphanedPhoneCall.call.id);
    callApi('discardCall', orphanedPhoneCall);
  }
  return { ...global, orphanedPhoneCall: undefined };
});

function orphanPhoneCall<T extends GlobalState>(global: T, phoneCall: ApiPhoneCall): T {
  if (!phoneCall.accessHash) return { ...global, phoneCall: undefined };

  markPhoneCallEnded(phoneCall.id);
  return {
    ...global,
    phoneCall: undefined,
    orphanedPhoneCall: {
      call: phoneCall,
      ...getPhoneCallOutcome(phoneCall, phoneCall.adminId === global.currentUserId, getServerTime()),
    },
  };
}

// The owner tab can close or lose the master role before or after this tab gets it, and a request to end
// a call can arrive after the API of this tab got ready, so both are checked on every change of the shared state
export function checkOrphanedPhoneCalls(global: GlobalState) {
  const tabId = getCurrentTabId();
  if (!selectTabState(global, tabId)?.isMasterTab) return;

  const { phoneCall, orphanedPhoneCall } = global;
  const ownerTabId = phoneCall?.ownerTabId;
  if (ownerTabId !== undefined && ownerTabId !== tabId && !global.byTabId[ownerTabId]?.isMasterTab) {
    getActions().takeOverPhoneCall({ tabId });
  }

  if (orphanedPhoneCall && orphanedPhoneCall !== lastSeenOrphanedPhoneCall) {
    getActions().discardOrphanedPhoneCall({ tabId });
  }
  lastSeenOrphanedPhoneCall = orphanedPhoneCall;
}

addCallback(checkOrphanedPhoneCalls);

addActionHandler('switchMultitabRole', (global, actions, payload): ActionReturnType => {
  const { isMasterTab, isProvisional, tabId = getCurrentTabId() } = payload;

  if (isMasterTab === selectTabState(global, tabId).isMasterTab) {
    callApi('broadcastLocalDbUpdateFull');
    return;
  }

  global = updateTabState(global, {
    isMasterTab,
  }, tabId);
  setGlobal(global, { forceSyncOnIOs: true });

  if (!isMasterTab) {
    // The call lives in the tab that started it, and this tab can no longer reach the API
    if ('releasePhoneCall' in actions) actions.releasePhoneCall();
    actions.destroyConnection();
    stopWebsync();
    destroySharedStatePort();
    clearCaching();
    actions.onSomeTabSwitchedMultitabRole();
  } else {
    isApiPending = true;
    if (hasStoredSession()) {
      setupCaching();
    }

    global = getGlobal();
    if (!global.passcode.hasPasscode || !global.passcode.isScreenLocked) {
      if (global.connectionState === 'connectionStateReady') {
        global = {
          ...global,
          connectionState: 'connectionStateConnecting',
        };
        setGlobal(global);
      }
      actions.initApi();
    }

    // A tab that has only claimed the role by timeout may still hear from a slower master tab that runs the call
    if (!isProvisional) actions.takeOverPhoneCall({ hasLostMasterRole: true, tabId });

    startWebsync();
    if (IS_MULTIACCOUNT_SUPPORTED) {
      initSharedState(global.sharedState);
    }
  }
});

addActionHandler('onSomeTabSwitchedMultitabRole', (): ActionReturnType => {
  callApi('broadcastLocalDbUpdateFull');
});

addActionHandler('initShared', (): ActionReturnType => {
  startWebsync();
});

addActionHandler('initMain', (global, actions): ActionReturnType => {
  actions.cleanupExpiredTtlMessages();

  const { hasWebNotifications } = selectSettingsKeys(global);
  if (hasWebNotifications) {
    // Most of the browsers only show the notifications permission prompt after the first user gesture.
    const events = ['click', 'keypress'];
    const subscribeAfterUserGesture = () => {
      void subscribe();
      events.forEach((event) => {
        document.removeEventListener(event, subscribeAfterUserGesture);
      });
    };
    events.forEach((event) => {
      document.addEventListener(event, subscribeAfterUserGesture, { once: true });
    });
  }
});

addCallback((global: GlobalState) => {
  const tabState = selectTabState(global, getCurrentTabId());
  if (!tabState?.shouldInit) return;

  global = getGlobal();

  global = updateTabState(global, {
    shouldInit: false,
  }, tabState.id);

  const {
    messageTextSize, shouldUseSystemTheme, timeFormat, themes,
  } = selectSharedSettings(global);

  const globalTheme = selectTheme(global);
  const systemTheme = getSystemTheme();
  const theme = shouldUseSystemTheme ? systemTheme : globalTheme;

  const performanceType = selectPerformanceSettings(global);

  setTimeFormat(timeFormat);

  requestMutation(() => {
    document.documentElement.style.setProperty(
      '--composer-text-size', `${Math.max(messageTextSize, IS_IOS ? 16 : 15)}px`,
    );
    document.documentElement.style.setProperty('--message-meta-height', `${Math.floor(messageTextSize * 1.25)}px`);
    document.documentElement.style.setProperty('--message-text-size', `${messageTextSize}px`);
    document.documentElement.setAttribute('data-message-text-size', messageTextSize.toString());
    document.body.classList.add('initial');
    document.body.classList.add(IS_TOUCH_ENV ? 'is-touch-env' : 'is-pointer-env');
    applyPerformanceSettings(performanceType);

    if (IS_IOS) {
      document.body.classList.add('is-ios');
    } else if (IS_ANDROID) {
      document.body.classList.add('is-android');
    } else if (IS_MAC_OS) {
      document.body.classList.add('is-macos');
    } else if (IS_WINDOWS) {
      document.body.classList.add('is-windows');
    } else if (IS_LINUX) {
      document.body.classList.add('is-linux');
    }
    if (IS_SAFARI) {
      document.body.classList.add('is-safari');
    }
    if (IS_TAURI) {
      document.body.classList.add('is-tauri');
    }
    if (IS_ELECTRON) { // Legacy, pretend to be Tauri
      document.body.classList.add('is-tauri');
    }
  });

  const canAnimate = selectCanAnimateInterface(global);

  switchTheme(theme, canAnimate, buildThemeColorOverrides(themes[theme], theme));
  setScrollbarWidthProperty();

  // Make sure global has the latest theme. Will cause `switchTheme` on change
  global = updateSharedSettings(global, { theme });

  startWebsync();

  setGlobal(global);
});

addActionHandler('setInstallPrompt', (global, actions, payload): ActionReturnType => {
  const { canInstall, tabId = getCurrentTabId() } = payload;
  return updateTabState(global, {
    canInstall,
  }, tabId);
});

addActionHandler('setIsUiReady', (global, actions, payload): ActionReturnType => {
  const { uiReadyState, tabId = getCurrentTabId() } = payload;

  if (uiReadyState === 2) {
    requestMutation(() => {
      document.body.classList.remove('initial');
    });
  }

  return updateTabState(global, {
    uiReadyState,
  }, tabId);
});

addActionHandler('setAuthPhoneNumber', (global, actions, payload): ActionReturnType => {
  const { phoneNumber } = payload;

  return updateAuth(global, {
    phoneNumber,
  });
});

addActionHandler('setAuthRememberMe', (global, actions, payload): ActionReturnType => {
  return updateAuth(global, {
    rememberMe: Boolean(payload.value),
  });
});

addActionHandler('clearAuthErrorKey', (global): ActionReturnType => {
  return updateAuth(global, {
    errorKey: undefined,
  });
});

addActionHandler('disableHistoryAnimations', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};

  setTimeout(() => {
    global = getGlobal();
    global = updateTabState(global, {
      shouldSkipHistoryAnimations: false,
    }, tabId);
    setGlobal(global);

    requestMutation(() => {
      document.body.classList.remove('no-animate');
    });
  }, HISTORY_ANIMATION_DURATION);

  global = updateTabState(global, {
    shouldSkipHistoryAnimations: true,
  }, tabId);
  setGlobal(global, { forceSyncOnIOs: true });
});

addActionHandler('showNotification', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId(), ...notification } = payload;
  const hasLocalId = notification.localId;
  notification.localId ||= generateUniqueId();

  const newNotifications = [...selectTabState(global, tabId).notifications];
  const existingNotificationIndex = newNotifications.findIndex((n) => (
    hasLocalId ? n.localId === notification.localId : n.message === notification.message
  ));
  if (existingNotificationIndex !== -1) {
    newNotifications.splice(existingNotificationIndex, 1);
  }

  newNotifications.push(notification as ApiNotification);

  return updateTabState(global, {
    notifications: newNotifications,
  }, tabId);
});

addActionHandler('dismissNotification', (global, actions, payload): ActionReturnType => {
  const { localId, tabId = getCurrentTabId() } = payload;
  const { notifications } = selectTabState(global, tabId);
  if (!notifications.some((n) => n.localId === localId)) {
    return undefined;
  }

  return updateTabState(global, {
    notifications: notifications.filter((n) => n.localId !== localId),
  }, tabId);
});
