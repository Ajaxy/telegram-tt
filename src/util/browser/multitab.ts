import { onFullyIdle } from '../../lib/teact/teact';
import { addCallback } from '../../lib/teact/teactn';
import { getActions, getGlobal, setGlobal } from '../../global';

import type { LocalDb } from '../../api/gramjs/localDb';
import type { MethodArgs, Methods } from '../../api/gramjs/methods/types';
import type { ApiError, ApiInitialArgs } from '../../api/types';
import type { GlobalState } from '../../global/types';

import { createMessageStore } from '../../global/reducers/messages';
import { selectTabState } from '../../global/selectors';
import {
  callApiLocal,
  cancelApiProgressMaster,
  handleMethodCallback,
  handleMethodResponse,
  initApi,
  updateFullLocalDb,
  updateLocalDb,
} from '../../api/gramjs';
import { deepDiff } from '../deepDiff';
import { deepMerge } from '../deepMerge';
import {
  getCurrentTabId, initialEstablishmentPromise, isCurrentTabMaster, requestMasterLock, subscribeToMasterChange,
  subscribeToTokenDied,
} from '../establishMultitabRole';
import { omit } from '../iteratees';
import { DATA_BROADCAST_CHANNEL_NAME, LOCAL_DB_BROADCAST_CHANNEL_NAME } from '../multiaccount';
import { pause } from '../schedulers';

import Deferred from '../Deferred';

type BroadcastChannelRefreshLangpack = {
  type: 'langpackRefresh';
  langCode: string;
};

type BroadcastChannelRequestGlobal = {
  type: 'requestGlobal';
  token?: number;
  appVersion: string;
};

type BroadcastChannelGlobalUpdate = {
  type: 'globalUpdate';
  global: GlobalState;
};

type BroadcastChannelCancelApiProgress = {
  type: 'cancelApiProgress';
  token: number;
  messageId: string;
};

type BroadcastChannelCallApi = {
  type: 'callApi';
  token: number;
  messageId: string;
  name: keyof Methods;
  args: MethodArgs<keyof Methods>;
  withCallback?: boolean;
};

type BroadcastChannelMessageResponse = {
  type: 'messageResponse';
  token: number;
} & Parameters<typeof handleMethodResponse>[0];

type BroadcastChannelLocalDbUpdate = {
  type: 'localDbUpdate';
  batchedUpdates: {
    name: keyof LocalDb;
    prop: string;
    value: any;
  }[];
};

type BroadcastChannelLocalDbUpdateFull = {
  type: 'localDbUpdateFull';
  localDb: any;
};

type BroadcastChannelMessageCallback = {
  type: 'messageCallback';
  token: number;
} & Parameters<typeof handleMethodCallback>[0];

type BroadcastChannelGlobalDiff = {
  type: 'globalDiffUpdate';
  diff: any;
};

type BroadcastChannelInitApi = {
  type: 'initApi';
  token: number;
  initialArgs: ApiInitialArgs;
};

type BroadcastChannelMasterChange = {
  type: 'masterChange';
};

const MULTITAB_ESTABLISH_TIMEOUT = 800;
const BROADCAST_DIFF_FALLBACK_TIMEOUT = 500;

export type TypedBroadcastChannel = {
  postMessage: (message: BroadcastChannelMessage) => void;
  addEventListener: (type: 'message', listener: (event: { data: BroadcastChannelMessage }) => void) => void;
  removeEventListener: (type: 'message', listener: (event: { data: BroadcastChannelMessage }) => void) => void;
};

type BroadcastChannelMessage = (
  BroadcastChannelRequestGlobal | BroadcastChannelGlobalUpdate | BroadcastChannelCallApi |
  BroadcastChannelMessageResponse | BroadcastChannelRefreshLangpack |
  BroadcastChannelMessageCallback | BroadcastChannelCancelApiProgress |
  BroadcastChannelGlobalDiff | BroadcastChannelInitApi | BroadcastChannelMasterChange
);

type LocalDbBroadcastChannelMessage = BroadcastChannelLocalDbUpdate | BroadcastChannelLocalDbUpdateFull;

const firstTab = new Deferred<boolean>();
let isFirstGlobalResolved = false;
let hasReceivedGlobal = false;
let isRefreshingGlobal = false;
let currentGlobal: GlobalState | undefined;
let isDisabled = false;

const channel = new BroadcastChannel(DATA_BROADCAST_CHANNEL_NAME) as TypedBroadcastChannel;
const localDbChannel = new BroadcastChannel(LOCAL_DB_BROADCAST_CHANNEL_NAME);

let isBroadcastDiffScheduled = false;
let lastBroadcastDiffGlobal: GlobalState | undefined;
let broadcastDiffFallbackTimeout: number | undefined;

function flushBroadcastDiff() {
  if (!isBroadcastDiffScheduled) return;

  if (broadcastDiffFallbackTimeout) {
    clearTimeout(broadcastDiffFallbackTimeout);
    broadcastDiffFallbackTimeout = undefined;
  }

  const diff = deepDiff(lastBroadcastDiffGlobal, currentGlobal);

  if (typeof diff !== 'symbol') {
    channel.postMessage({
      type: 'globalDiffUpdate',
      diff,
    });
  }

  isBroadcastDiffScheduled = false;
  lastBroadcastDiffGlobal = undefined;
}

function broadcastDiffOnIdle() {
  if (isBroadcastDiffScheduled) return;

  isBroadcastDiffScheduled = true;
  lastBroadcastDiffGlobal = currentGlobal;

  onFullyIdle(flushBroadcastDiff);
  broadcastDiffFallbackTimeout = window.setTimeout(flushBroadcastDiff, BROADCAST_DIFF_FALLBACK_TIMEOUT);
}

export function unsubcribeFromMultitabBroadcastChannel() {
  channel.removeEventListener('message', handleMessage);
  localDbChannel.removeEventListener('message', handleLocalDbMessage);
  isDisabled = true;
}

export function subscribeToMultitabBroadcastChannel() {
  subscribeToMasterChange((isMasterTab) => {
    isRefreshingGlobal = !isMasterTab && !hasReceivedGlobal;
    if (isRefreshingGlobal) channel.postMessage({ type: 'requestGlobal', appVersion: APP_VERSION });
    // Tabs can still wait for the snapshot they requested from a master tab that failed to answer
    if (isMasterTab) channel.postMessage({ type: 'masterChange' });
  });

  subscribeToTokenDied((token) => {
    if (token === getCurrentTabId()) {
      unsubcribeFromMultitabBroadcastChannel();
      // A targeted deletion preserves tabs that this tab has not received yet
      channel.postMessage({
        type: 'globalDiffUpdate',
        diff: { byTabId: { [token]: { __delete: true } } },
      });
      return;
    }
    let global = getGlobal();
    global = {
      ...global,
      byTabId: omit(global.byTabId, [token]),
    };

    setGlobal(global);
  });

  addCallback((global: GlobalState) => {
    if (!isFirstGlobalResolved || isDisabled || !currentGlobal) {
      currentGlobal = global;
      return;
    }

    if (currentGlobal === global) {
      return;
    }

    broadcastDiffOnIdle();

    currentGlobal = global;
  });

  channel.addEventListener('message', handleMessage);
  localDbChannel.addEventListener('message', handleLocalDbMessage);
}

export function handleMessage({ data }: { data: BroadcastChannelMessage }) {
  if (!data) return;

  switch (data.type) {
    case 'initApi': {
      if (!isCurrentTabMaster()) return;

      const { initialArgs } = data;
      initApi(getActions().apiUpdate, initialArgs);
      break;
    }

    case 'globalDiffUpdate': {
      // Only the primary can use its restored cache as the base for incoming diffs
      if (!hasReceivedGlobal && !isCurrentTabMaster()) return;
      const { diff } = data;
      const oldGlobal = getGlobal();
      if (!oldGlobal.isInited) return;
      const global = mergeGlobalDiff(oldGlobal, diff);

      // @ts-ignore
      global.DEBUG_randomId = oldGlobal.DEBUG_randomId;

      currentGlobal = global;
      setGlobal(global);
      break;
    }

    case 'globalUpdate': {
      if (isFirstGlobalResolved && !isRefreshingGlobal) return;
      const oldGlobal = getGlobal();
      // @ts-ignore
      data.global.DEBUG_randomId = oldGlobal.DEBUG_randomId;
      currentGlobal = data.global;
      let global = data.global;
      if (isRefreshingGlobal) {
        // A tab restored from disk already has its own navigation and UI state
        const tabId = getCurrentTabId();
        global = {
          ...global,
          byTabId: { ...global.byTabId, [tabId]: selectTabState(oldGlobal, tabId) },
        };
        if (isBroadcastDiffScheduled) lastBroadcastDiffGlobal = currentGlobal;
        isRefreshingGlobal = false;
      }
      hasReceivedGlobal = true;
      setGlobal(global);
      firstTab.resolve(false);
      break;
    }

    case 'masterChange': {
      // The request carries the app version, which the new master tab checks before it answers
      if (isRefreshingGlobal) channel.postMessage({ type: 'requestGlobal', appVersion: APP_VERSION });
      break;
    }

    case 'requestGlobal': {
      const { appVersion } = data;
      if (appVersion !== APP_VERSION) {
        // If app version on the other tab was updated, reload the current page immediately and don't respond
        // to the other tab's request because our current global might be incompatible with the new version
        window.location.reload();
        return;
      }

      // A second tab can request the snapshot while the first is still restoring its cache
      void initialEstablishmentPromise.then(() => {
        if (!isCurrentTabMaster()) return;

        channel.postMessage({
          type: 'globalUpdate',
          global: getGlobal(),
        });
      });
      break;
    }

    case 'messageCallback': {
      if (!isFirstGlobalResolved || data.token !== getCurrentTabId()) return;

      handleMethodCallback(data);
      break;
    }

    case 'messageResponse': {
      if (!isFirstGlobalResolved || data.token !== getCurrentTabId()) return;

      handleMethodResponse(data);
      break;
    }

    case 'cancelApiProgress': {
      if (!isCurrentTabMaster()) return;

      const { messageId } = data;

      cancelApiProgressMaster(messageId);
      break;
    }

    case 'callApi': {
      if (!isCurrentTabMaster()) return;

      const {
        name, messageId, token, args, withCallback,
      } = data;

      // Appending to the union of all argument lists of all methods is too complex for incremental type checks
      const argsWithCallback = (withCallback ? [...args as unknown[], (...callbackArgs: any[]) => {
        channel.postMessage({
          type: 'messageCallback',
          token,
          messageId,
          callbackArgs,
        });
      }] : args) as MethodArgs<keyof Methods>;

      const reply = { type: 'messageResponse', token, messageId } as const;
      void callApiLocal(name, ...argsWithCallback).then(
        (response) => channel.postMessage({ ...reply, response }),
        (error: ApiError) => channel.postMessage({ ...reply, error }),
      );

      break;
    }

    case 'langpackRefresh': {
      getActions().refreshLangPackFromCache({ langCode: data.langCode });
      break;
    }
  }
}

function mergeGlobalDiff(global: GlobalState, diff: BroadcastChannelGlobalDiff['diff']) {
  const merged = deepMerge(global, diff);
  const chatDiffs = diff.messages?.byChatId;

  // The disk cache can omit entire chats or individual messages that another tab still has
  for (const chatId in chatDiffs) {
    const store = merged.messages.byChatId[chatId];
    if (!store) continue;

    if (!global.messages.byChatId[chatId]) {
      merged.messages.byChatId[chatId] = { ...createMessageStore(), ...store };
    }

    for (const messageId in chatDiffs[chatId].byId) {
      const id = Number(messageId);
      const message = store.byId[id];
      if (message && (message.id === undefined || !message.content)) delete store.byId[id];
    }
  }

  return merged;
}

function handleLocalDbMessage(e: MessageEvent<LocalDbBroadcastChannelMessage>) {
  // The worker snapshot can arrive before the tab has restored its global state
  if (isCurrentTabMaster()) return;

  const { data } = e;
  switch (data.type) {
    case 'localDbUpdate':
      data.batchedUpdates.forEach(({ name, prop, value }) => {
        updateLocalDb(name, prop, value);
      });
      break;

    case 'localDbUpdateFull':
      updateFullLocalDb(data.localDb);
      break;
  }
}

export async function requestGlobal(appVersion: string) {
  // The master tab holds the account lock. Later tabs wait for the master's snapshot or for their turn.
  void requestMasterLock().then(() => firstTab.resolve(true));

  channel.postMessage({
    type: 'requestGlobal',
    appVersion,
  });

  const isFirstTab = await Promise.race([firstTab.promise, pause(MULTITAB_ESTABLISH_TIMEOUT)]);
  isFirstGlobalResolved = true;
  return Boolean(isFirstTab);
}

export function notifyLangpackUpdate(langCode: string) {
  channel.postMessage({
    type: 'langpackRefresh',
    langCode,
  });
}
