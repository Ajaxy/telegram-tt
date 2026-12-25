import { IS_TAURI } from './browser/globalEnvironment';
import { createCallbackManager } from './callbacks';
import { DATA_BROADCAST_CHANNEL_NAME, ESTABLISH_BROADCAST_CHANNEL_NAME } from './multiaccount';

import Deferred from './Deferred';

const { addCallback, runCallbacks } = createCallbackManager<(isMasterTab: boolean) => void>();
const {
  addCallback: addCallbackTokenDied, runCallbacks: runCallbacksTokenDied,
} = createCallbackManager<(token: number) => void>();
const token = Number(Math.random().toString().substring(2));
const collectedTokens = new Set([token]);
const channel = new BroadcastChannel(ESTABLISH_BROADCAST_CHANNEL_NAME);
const initialEstablishment = new Deferred();
const firstLockGrant = new Deferred();
const tabClosed = new Deferred();

let isEstablished = false;
let isMaster = false;
let hasLock = false;
let queuedLockRequest: AbortController | undefined;
let lockRequestId = 0;
let isChannelClosed = false;

type EstablishMessage = {
  collectedTokens?: Set<number>;
  tokenDied?: number;
};

const handleMessage = ({ data }: { data: EstablishMessage }) => {
  if (data?.tokenDied) {
    runCallbacksTokenDied(data.tokenDied);
    collectedTokens.delete(data.tokenDied);
  }

  if (data?.collectedTokens) {
    const isSenderMissingTokens = Array.from(collectedTokens).some((t) => !data.collectedTokens!.has(t));
    data.collectedTokens.forEach((t) => collectedTokens.add(t));
    if (isSenderMissingTokens) channel.postMessage({ collectedTokens });
  }
};

function updateRole() {
  if (!isEstablished || isMaster === hasLock) return;
  isMaster = hasLock;
  runCallbacks(isMaster);
}

// The holder of the account lock is the master tab. A closed tab passes the lock to the next one in the queue.
function requestLock(shouldSteal = false) {
  queuedLockRequest?.abort();
  // Answers to older requests of this tab can come after those to the newest one
  const requestId = ++lockRequestId;
  const controller = shouldSteal ? undefined : new AbortController();
  queuedLockRequest = controller;

  const options: LockOptions = controller ? { signal: controller.signal } : { steal: true };
  navigator.locks.request(DATA_BROADCAST_CHANNEL_NAME, options, () => {
    if (requestId !== lockRequestId) return undefined;
    hasLock = true;
    queuedLockRequest = undefined;
    firstLockGrant.resolve();
    updateRole();
    return tabClosed.promise;
  }).catch((err: unknown) => {
    // This tab has replaced the request itself, to steal the lock or to close
    if (requestId !== lockRequestId || isChannelClosed) return;
    // Other errors, such as `SecurityError`, would come back on every new request
    if ((err as Error)?.name !== 'AbortError') return;

    // Another tab has stolen the lock
    hasLock = false;
    updateRole();
    if (!isChannelClosed) requestLock();
  });
}

export function requestMasterLock() {
  requestLock();
  window.addEventListener('pagehide', () => tabClosed.resolve());
  // The page has released its role on `pagehide`, so one restored from the bfcache starts anew
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) window.location.reload();
  });
  return firstLockGrant.promise;
}

export function establishMultitabRole(shouldReestablishMasterToSelf?: boolean) {
  if (isChannelClosed) return;
  channel.onmessage = handleMessage;
  channel.postMessage({ collectedTokens });

  if (shouldReestablishMasterToSelf) reestablishMasterToSelf();
  isEstablished = true;
  isMaster = hasLock;
  runCallbacks(isMaster);
  initialEstablishment.resolve();

  // A page that stays after `beforeunload`, as the user can choose to, would keep the master role without the lock
  window.addEventListener('pagehide', signalTokenDead);
  if (IS_TAURI) window.addEventListener('unload', signalTokenDead);
}

export function signalTokenDead() {
  if (isChannelClosed) return;
  runCallbacksTokenDied(token);
  channel.postMessage({ tokenDied: token });
  channel.close();
  isChannelClosed = true;
  queuedLockRequest?.abort();
  tabClosed.resolve();
}

export function getCurrentTabId() {
  return token;
}

export function getAllMultitabTokens() {
  return Array.from(collectedTokens);
}

export function reestablishMasterToSelf() {
  if (hasLock || isChannelClosed) return;
  requestLock(true);
}

export const subscribeToTokenDied = addCallbackTokenDied;
export const subscribeToMasterChange = addCallback;

export const initialEstablishmentPromise = initialEstablishment.promise;

export function isCurrentTabMaster() {
  return isMaster;
}
