import { addCallback, removeCallback } from '../../lib/teact/teactn';

import type { SharedState } from '../types';

import { deepDiff } from '../../util/deepDiff';
import { deepMerge } from '../../util/deepMerge';
import { throttleWithTickEnd } from '../../util/schedulers';
import { migrateSharedCache } from '../cache';
import { INITIAL_SHARED_STATE } from '../initialState';
import { getGlobal, setGlobal } from '..';
import {
  type ClientBoundMessageEvent,
  createSharedWorker,
  type WorkerBoundMessageEvent,
} from './sharedWorker';

let sharedWorker: SharedWorker | undefined;

// Tracks if the client has been synced with the shared state.
let synced = false;
let lastSharedState: SharedState = INITIAL_SHARED_STATE;

export function initSharedState(localState: SharedState) {
  sharedWorker = createSharedWorker();

  sharedWorker.port.addEventListener('message', onMessage);
  sharedWorker.port.start();

  sendToWorker({ type: 'reqGetFullState', localState });

  addCallback(onGlobalChange);
}

function onGlobalChange() {
  const global = getGlobal();
  if (global.sharedState === lastSharedState) return;
  if (global.sharedState.isInitial) return;

  updateSharedState(global.sharedState);
}

function onMessage(event: MessageEvent<ClientBoundMessageEvent>) {
  const data = event.data;
  switch (data.type) {
    case 'stateUpdate': {
      const state = deepMerge(lastSharedState, data.update);
      updateGlobal(state);
      break;
    }
    case 'fullState': {
      synced = true;
      // A worker kept alive from an older version holds its state from before the newer migrations
      const state = migrateSharedCache(data.state, undefined, INITIAL_SHARED_STATE);
      updateGlobal({
        ...state,
        // An initial tab sends no changes, and the worker outlives a reload, so its defaults would replace the saved ones
        isInitial: undefined,
        settings: { ...INITIAL_SHARED_STATE.settings, ...state.settings },
      });

      // Later updates are diffs against the migrated state, so the worker and the other tabs take it too
      const migrationDiff = deepDiff(data.state, state);
      if (typeof migrationDiff !== 'symbol') {
        sendToWorker({ type: 'reqUpdateState', update: migrationDiff });
      }
      break;
    }
  }
}

export function destroySharedStatePort() {
  if (!sharedWorker) return;
  sharedWorker.port.removeEventListener('message', onMessage);
  sharedWorker.port.close();
  sharedWorker = undefined;
  synced = false;
  scheduledEvents.clear();
  removeCallback(onGlobalChange);
}

export function resetSharedStatePort() {
  sharedWorker?.port.postMessage({ type: 'resetSharedState' } satisfies WorkerBoundMessageEvent);
  destroySharedStatePort();
}

function updateSharedState(update: SharedState) {
  if (!synced) return;
  const diff = deepDiff(lastSharedState, update);
  lastSharedState = update;
  if (typeof diff === 'symbol') return;

  sendToWorker({ type: 'reqUpdateState', update: diff });
}

const scheduledEvents = new Set<WorkerBoundMessageEvent>();

const sendOnTickEnd = throttleWithTickEnd(() => {
  if (!sharedWorker) {
    throw new Error('Shared worker not initialized');
  }

  for (const event of scheduledEvents) {
    sharedWorker.port.postMessage(event);
  }
  scheduledEvents.clear();
});

function sendToWorker(event: WorkerBoundMessageEvent) {
  if (!sharedWorker) {
    throw new Error('Shared worker not initialized');
  }

  scheduledEvents.add(event);
  sendOnTickEnd();
}

function updateGlobal(update: Partial<SharedState>) {
  let global = getGlobal();
  lastSharedState = {
    ...global.sharedState,
    ...update,
  };

  global = {
    ...global,
    sharedState: lastSharedState,
  };
  setGlobal(global);
}
