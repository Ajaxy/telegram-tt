import type { Api } from '../../../lib/gramjs';
import type { TypedBroadcastChannel } from '../../../util/browser/multitab';
import type { ApiError, ApiInitialArgs, ApiOnProgress, ApiUpdate, OnApiUpdate } from '../../types';
import type { LocalDb } from '../localDb';
import type { MethodArgs, MethodResponse, Methods } from '../methods/types';
import type { OriginPayload, ThenArg, WorkerMessageEvent } from './types';

import { DEBUG, IGNORE_UNHANDLED_ERRORS } from '../../../config';
import { IS_TAURI } from '../../../util/browser/globalEnvironment';
import { IS_MAC_OS, IS_SAFARI } from '../../../util/browser/windowEnvironment';
import { logDebugMessage } from '../../../util/debugConsole';
import Deferred from '../../../util/Deferred';
import { getCurrentTabId, subscribeToMasterChange } from '../../../util/establishMultitabRole';
import generateUniqueId from '../../../util/generateUniqueId';
import {
  addLoadListener, Bundles, getModuleFromMemory, loadBundle,
} from '../../../util/moduleLoader';
import { ACCOUNT_SLOT, DATA_BROADCAST_CHANNEL_NAME } from '../../../util/multiaccount';
import { pause, throttleWithTickEnd } from '../../../util/schedulers';

type RequestState = {
  messageId: string;
  resolve: AnyToVoidFunction;
  reject: AnyToVoidFunction;
  callback?: AnyToVoidFunction;
  DEBUG_payload?: any;
};

type EnsurePromise<T> = Promise<Awaited<T>>;

const HEALTH_CHECK_TIMEOUT = 150;
const HEALTH_CHECK_MIN_DELAY = 5 * 1000; // 5 sec
const API_DESTROY_TIMEOUT_MS = 3000; // 3 sec
const NO_QUEUE_BEFORE_INIT = new Set(['destroy']);
const AUTH_UPDATES = new Set<ApiUpdate['@type']>([
  'updateAuthorizationState', 'updateSession', 'updateCurrentUser', 'updateAuthorizationError',
  'updatePasskeyOption', 'updateUserAlreadyAuthorized', 'updateWebAuthTokenFailed',
]);

let worker: Worker | undefined;

const requestStates = new Map<string, RequestState>();
const requestStatesByCallback = new Map<AnyToVoidFunction, RequestState>();

let pendingPayloads: OriginPayload[] = [];

let savedLocalDb = createSavedLocalDb();

let isMasterTab = true;
subscribeToMasterChange((isMasterTabNew) => {
  isMasterTab = isMasterTabNew;
  if (isMasterTab) return;

  pendingUpdates = undefined;
  updateCallback = undefined;
  if (!isInited && worker) destroyApi();
});

const channel = new BroadcastChannel(DATA_BROADCAST_CHANNEL_NAME) as TypedBroadcastChannel;

const postMessagesOnTickEnd = throttleWithTickEnd(() => {
  const payloads = pendingPayloads;
  pendingPayloads = [];
  worker?.postMessage({ payloads });
});

function postMessageOnTickEnd(payload: OriginPayload) {
  pendingPayloads.push(payload);
  postMessagesOnTickEnd();
}

export function initApiOnMasterTab(initialArgs: ApiInitialArgs) {
  channel.postMessage({
    type: 'initApi',
    token: getCurrentTabId(),
    initialArgs,
  });
}

let updateCallback: OnApiUpdate | undefined;
let pendingUpdates: ApiUpdate[] | undefined;

let localApiRequestsQueue: { fnName: any; args: any; deferred: Deferred<any> }[] = [];
let apiRequestsQueue: { fnName: any; args: any; deferred: Deferred<any> }[] = [];
let isInited = false;

export function prepareApiWorker() {
  // A demoted worker can finish teardown but must never deliver updates to the next session
  if (isInited && !updateCallback) destroyApi();
  if (worker) return;

  if (DEBUG) {
    // eslint-disable-next-line no-console
    console.log('>>> START LOAD WORKER');
  }

  const params = new URLSearchParams();
  if (ACCOUNT_SLOT) {
    params.set('account', String(ACCOUNT_SLOT));
  }

  worker = new Worker(new URL('./worker.ts', import.meta.url), {
    name: params.toString(),
    type: 'module',
  });
  subscribeToWorker(worker);

  if (IS_SAFARI || (IS_MAC_OS && IS_TAURI)) {
    window.addEventListener('focus', handleWorkerFocus);
  }
}

export function initApi(onUpdate: OnApiUpdate, initialArgs: ApiInitialArgs) {
  if (!isMasterTab) {
    initApiOnMasterTab(initialArgs);
    return Promise.resolve();
  }

  prepareApiWorker();
  updateCallback = onUpdate;
  if (initialArgs.sessionData) waitForMainUpdaters();
  const currentWorker = worker;
  return makeRequest({
    type: 'initApi',
    args: [initialArgs, savedLocalDb],
  }).then(() => {
    if (worker !== currentWorker) return;

    isInited = true;

    apiRequestsQueue.forEach((request) => {
      callApi(request.fnName, ...request.args)
        .then(request.deferred.resolve)
        .catch(request.deferred.reject);
    });
    apiRequestsQueue = [];

    localApiRequestsQueue.forEach((request) => {
      callApiLocal(request.fnName, ...request.args)
        .then(request.deferred.resolve)
        .catch(request.deferred.reject);
    });
    localApiRequestsQueue = [];
  });
}

function destroyApi() {
  worker?.terminate();
  worker = undefined;
  resetApi();
}

function resetApi() {
  isInited = false;
  updateCallback = undefined;
  pendingUpdates = undefined;
  pendingPayloads = [];

  requestStates.forEach(({ resolve }) => resolve(undefined));
  requestStates.clear();
  requestStatesByCallback.clear();

  [...localApiRequestsQueue, ...apiRequestsQueue]
    .forEach(({ deferred }) => deferred.resolve(undefined));
  localApiRequestsQueue = [];
  apiRequestsQueue = [];
}

export async function closeApi(shouldClearLocalDb: boolean) {
  const currentWorker = worker;
  if (isInited) {
    const isDestroyed = await Promise.race([
      callApiLocal('destroy', true, !shouldClearLocalDb).then(() => true).catch(() => false),
      pause(API_DESTROY_TIMEOUT_MS).then(() => false),
    ]);
    if (worker !== currentWorker) return false;

    if (isDestroyed) {
      resetApi();
    } else {
      destroyApi();
    }
  } else {
    destroyApi();
  }
  if (shouldClearLocalDb) savedLocalDb = createSavedLocalDb();

  return true;
}

export async function reconnectApi() {
  const onUpdate = updateCallback;
  if (!await closeApi(false) || !isMasterTab) return;

  onUpdate?.({ '@type': 'requestReconnectApi' });
}

export function updateLocalDb(name: keyof LocalDb, prop: string, value: any) {
  savedLocalDb[name][prop] = value;
}

export function updateFullLocalDb(initial: LocalDb) {
  Object.assign(savedLocalDb, initial);
}

function createSavedLocalDb(): LocalDb {
  return {
    chats: {},
    users: {},
    documents: {},
    stickerSets: {},
    photos: {},
    webDocuments: {},
    commonBoxState: {},
    channelPtsById: {},
  };
}

export function callApiOnMasterTab(payload: any) {
  channel.postMessage({
    type: 'callApi',
    token: getCurrentTabId(),
    ...payload,
  });
}

export function setShouldEnableDebugLog(value: boolean) {
  return makeRequest({
    type: 'toggleDebugMode',
    isEnabled: value,
  });
}

/*
 * Call a worker method on this tab's worker, without transferring to master tab
 * Mostly needed to disconnect worker when re-electing master
 */
export function callApiLocal<T extends keyof Methods>(
  fnName: T, ...args: MethodArgs<T>
): EnsurePromise<MethodResponse<T>> {
  if (!isInited) {
    if (NO_QUEUE_BEFORE_INIT.has(fnName)) {
      return Promise.resolve(undefined) as EnsurePromise<MethodResponse<T>>;
    }

    const deferred = new Deferred();
    localApiRequestsQueue.push({ fnName, args, deferred });

    return deferred.promise as EnsurePromise<MethodResponse<T>>;
  }

  const promise = makeRequest({
    type: 'callMethod',
    name: fnName,
    args,
  });

  // Some TypeScript magic to make sure `VirtualClass` is never returned from any method
  if (DEBUG) {
    (async () => {
      try {
        type ForbiddenTypes =
          Api.VirtualClass<any>
          | (Api.VirtualClass<any> | undefined)[];
        type ForbiddenResponses =
          ForbiddenTypes
          | (AnyLiteral & Record<string, ForbiddenTypes>);

        // Unwrap all chained promises
        const response = await promise;
        // Make sure responses do not include `VirtualClass` instances
        const allowedResponse: Exclude<typeof response, ForbiddenResponses> = response;
        // Suppress "unused variable" constraint
        void allowedResponse;
      } catch (err) {
        // Do noting
      }
    })();
  }

  return promise as EnsurePromise<MethodResponse<T>>;
}

export function callApi<T extends keyof Methods>(fnName: T, ...args: MethodArgs<T>): EnsurePromise<MethodResponse<T>> {
  if (!isInited && isMasterTab) {
    if (NO_QUEUE_BEFORE_INIT.has(fnName)) {
      return Promise.resolve(undefined) as EnsurePromise<MethodResponse<T>>;
    }

    const deferred = new Deferred();
    apiRequestsQueue.push({ fnName, args, deferred });

    return deferred.promise as EnsurePromise<MethodResponse<T>>;
  }

  const promise = isMasterTab ? makeRequest({
    type: 'callMethod',
    name: fnName,
    args,
  }) : makeRequestToMaster({
    name: fnName,
    args,
  });

  // Some TypeScript magic to make sure `VirtualClass` is never returned from any method
  if (DEBUG) {
    (async () => {
      try {
        type ForbiddenTypes =
          Api.VirtualClass<any>
          | (Api.VirtualClass<any> | undefined)[];
        type ForbiddenResponses =
          ForbiddenTypes
          | (AnyLiteral & Record<string, ForbiddenTypes>);

        // Unwrap all chained promises
        const response = await promise;
        // Make sure responses do not include `VirtualClass` instances
        const allowedResponse: Exclude<typeof response, ForbiddenResponses> = response;
        // Suppress "unused variable" constraint
        void allowedResponse;
      } catch (err) {
        // Do noting
      }
    })();
  }

  return promise as EnsurePromise<MethodResponse<T>>;
}

export function cancelApiProgress(progressCallback: ApiOnProgress) {
  progressCallback.isCanceled = true;

  const { messageId } = requestStatesByCallback.get(progressCallback) || {};
  if (!messageId) {
    return;
  }

  if (isMasterTab) {
    cancelApiProgressMaster(messageId);
  } else {
    channel.postMessage({
      type: 'cancelApiProgress',
      token: getCurrentTabId(),
      messageId,
    });
  }
}

export function cancelApiProgressMaster(messageId: string) {
  postMessageOnTickEnd({
    type: 'cancelProgress',
    messageId,
  });
}

// The UI can retry a failed `Main` import independently of the worker
const stopListeningForMain = addLoadListener(() => {
  if (!getModuleFromMemory(Bundles.Main, 'Main')) return;
  stopListeningForMain();

  const updates = pendingUpdates;
  pendingUpdates = undefined;
  if (updateCallback) updates?.forEach(updateCallback);
});

function waitForMainUpdaters(updates?: ApiUpdate[]) {
  if (getModuleFromMemory(Bundles.Main, 'Main')) return;
  if (updates && !updates.some(requiresMainUpdaters)) return;

  pendingUpdates ??= [];
  void loadBundle(Bundles.Main).catch((err) => {
    // eslint-disable-next-line no-console
    console.error('Failed to load API update handlers', err);
  });
}

function subscribeToWorker(currentWorker: Worker) {
  currentWorker.addEventListener('message', ({ data }: WorkerMessageEvent) => {
    data?.payloads.forEach((payload) => {
      if (payload.type === 'updates') {
        const onUpdate = updateCallback;
        if (worker !== currentWorker || !onUpdate) return;

        let DEBUG_startAt: number | undefined;
        if (DEBUG) {
          DEBUG_startAt = performance.now();
        }

        waitForMainUpdaters(payload.updates);
        for (const update of payload.updates) {
          // Auth registers login and session persistence handlers before Main loads
          if (pendingUpdates && !AUTH_UPDATES.has(update['@type'])) {
            pendingUpdates.push(update);
          } else {
            onUpdate(update);
          }
        }

        if (DEBUG) {
          const duration = performance.now() - DEBUG_startAt!;
          if (duration > 5) {
            // eslint-disable-next-line no-console
            console.warn(`[API] Slow updates processing: ${payload.updates.length} updates in ${duration} ms`);
          }
        }
      } else if (payload.type === 'methodResponse') {
        handleMethodResponse(payload);
      } else if (payload.type === 'methodCallback') {
        handleMethodCallback(payload);
      } else if (payload.type === 'unhandledError') {
        const message = payload.error?.message;
        if (message && IGNORE_UNHANDLED_ERRORS.has(message)) return;
        throw new Error(message);
      } else if (payload.type === 'sendBeacon') {
        navigator.sendBeacon(payload.url, payload.data);
      } else if (payload.type === 'debugLog') {
        logDebugMessage(payload.level, ...payload.args);
      }
    });
  });
}

function requiresMainUpdaters(update: ApiUpdate) {
  return update['@type'] === 'requestSync' || update['@type'] === 'requestChatSync'
    || (update['@type'] === 'updateAuthorizationState' && update.authorizationState === 'authorizationStateReady');
}

export function handleMethodResponse(data: {
  messageId: string;
  response?: ThenArg<MethodResponse<keyof Methods>>;
  error?: Pick<ApiError, 'message' | 'code' | 'hasErrorKey'>;
}) {
  const requestState = requestStates.get(data.messageId);
  if (requestState) {
    if (data.error) {
      requestState.reject(data.error);
    } else {
      requestState.resolve(data.response);
    }
  }
}

export function handleMethodCallback(data: {
  messageId: string;
  callbackArgs: any[];
}) {
  requestStates.get(data.messageId)?.callback?.(...data.callbackArgs);
}

function makeRequestToMaster(message: {
  messageId?: string;
  name: keyof Methods;
  args: MethodArgs<keyof Methods>;
  withCallback?: boolean;
}) {
  const messageId = generateUniqueId();
  const payload = {
    messageId,
    ...message,
  };

  const requestState = { messageId } as RequestState;

  // Re-wrap type because of `postMessage`
  const promise = new Promise<MethodResponse<keyof Methods>>((resolve, reject) => {
    Object.assign(requestState, { resolve, reject });
  });

  if ('args' in payload && 'name' in payload && typeof payload.args[1] === 'function') {
    payload.withCallback = true;

    const callback = payload.args.pop() as AnyToVoidFunction;
    requestState.callback = callback;
    requestStatesByCallback.set(callback, requestState);
  }

  requestStates.set(messageId, requestState);

  promise
    .catch(() => undefined)
    .finally(() => {
      requestStates.delete(messageId);

      if (requestState.callback) {
        requestStatesByCallback.delete(requestState.callback);
      }
    });

  callApiOnMasterTab(payload);

  return promise;
}

function makeRequest(message: OriginPayload) {
  const messageId = generateUniqueId();
  const payload: OriginPayload = {
    messageId,
    ...message,
  };

  const requestState = { messageId } as RequestState;

  // Re-wrap type because of `postMessage`
  const promise = new Promise<MethodResponse<keyof Methods>>((resolve, reject) => {
    Object.assign(requestState, { resolve, reject });
  });

  if ('args' in payload && 'name' in payload && typeof payload.args[1] === 'function') {
    payload.withCallback = true;

    const callback = payload.args.pop() as AnyToVoidFunction;
    requestState.callback = callback;
    requestStatesByCallback.set(callback, requestState);
  }

  requestState.DEBUG_payload = payload;

  requestStates.set(messageId, requestState);

  promise
    .catch(() => undefined)
    .finally(() => {
      requestStates.delete(messageId);

      if (requestState.callback) {
        requestStatesByCallback.delete(requestState.callback);
      }
    });

  postMessageOnTickEnd(payload);

  return promise;
}

const startedAt = Date.now();

// Workaround for iOS sometimes stops interacting with worker
function handleWorkerFocus() {
  void ensureWorkerPing();
  // Sometimes a single check is not enough
  setTimeout(() => ensureWorkerPing(), 1000);
}

async function ensureWorkerPing() {
  const onUpdate = updateCallback;
  if (!onUpdate || !worker) return;
  const currentWorker = worker;
  let isResolved = false;

  try {
    await Promise.race([
      makeRequest({ type: 'ping' }),
      pause(HEALTH_CHECK_TIMEOUT)
        .then(() => (isResolved ? undefined : Promise.reject(new Error('HEALTH_CHECK_TIMEOUT')))),
    ]);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(err);

    if (worker === currentWorker && updateCallback === onUpdate && Date.now() - startedAt >= HEALTH_CHECK_MIN_DELAY) {
      destroyApi();
      onUpdate({ '@type': 'requestReconnectApi' });
    }
  } finally {
    isResolved = true;
  }
}
