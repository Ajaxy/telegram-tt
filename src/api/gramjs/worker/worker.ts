/* eslint-disable no-console */

import type { DebugLevel } from '../../../util/debugConsole';
import type { ApiOnProgress, ApiUpdate } from '../../types';
import type { OriginMessageEvent, WorkerPayload } from './types';

import { DEBUG } from '../../../config';
import { DEBUG_LEVELS } from '../../../util/debugConsole';
import { throttleWithTickEnd } from '../../../util/schedulers';
import { buildApiError, log } from '../helpers/misc';
import { callApi, cancelApiProgress, initApi } from '../methods/init';

declare const self: WorkerGlobalScope;

const ORIGINAL_FUNCTIONS = DEBUG_LEVELS.reduce((acc, level) => {
  acc[level] = console[level];
  return acc;
}, {} as Record<DebugLevel, (...args: any[]) => void>);

function enableDebugLog() {
  DEBUG_LEVELS.forEach((level) => {
    console[level] = (...args: any[]) => {
      sendToOrigin({
        type: 'debugLog',
        level,
        args: JSON.parse(JSON.stringify(args, (key, value) => (typeof value === 'bigint'
          ? value.toString()
          : value))),
      });
    };
  });
}

function disableDebugLog() {
  DEBUG_LEVELS.forEach((level) => {
    console[level] = ORIGINAL_FUNCTIONS[level];
  });
}

handleErrors();

let pendingPayloads: WorkerPayload[] = [];
let pendingTransferables: Transferable[] = [];
let pendingUpdates: ApiUpdate[] = [];

const callbackState = new Map<string, ApiOnProgress>();

if (DEBUG) {
  console.log('>>> FINISH LOAD WORKER');
}

onmessage = ({ data }: OriginMessageEvent) => {
  data.payloads.forEach(async (payload) => {
    switch (payload.type) {
      case 'initApi': {
        const { messageId, args } = payload;
        initApi(onUpdate, args[0], args[1]).then(() => {
          if (messageId) {
            sendToOrigin({
              type: 'methodResponse',
              messageId,
              response: true,
            });
          }
        });
        break;
      }
      case 'callMethod': {
        const {
          messageId, name, args, withCallback,
        } = payload;
        try {
          if (messageId && withCallback) {
            const callback: ApiOnProgress = (...callbackArgs: any[]) => {
              const lastArg = callbackArgs[callbackArgs.length - 1];

              sendToOrigin({
                type: 'methodCallback',
                messageId,
                callbackArgs,
              }, lastArg instanceof ArrayBuffer ? lastArg : undefined);
            };
            callback.abortController = new AbortController();

            callbackState.set(messageId, callback);

            args.push(callback as never);
          }

          const response: unknown = await callApi(name, ...args);
          const responseFields = typeof response === 'object' && response ? response : {};

          if (DEBUG && 'CONSTRUCTOR_ID' in responseFields && 'className' in responseFields) {
            log('UNEXPECTED RESPONSE', `${name}:`, responseFields.className);
          }

          const arrayBuffer = 'arrayBuffer' in responseFields && responseFields.arrayBuffer instanceof ArrayBuffer
            ? responseFields.arrayBuffer
            : undefined;

          if (messageId) {
            sendToOrigin({
              type: 'methodResponse',
              messageId,
              response,
            }, arrayBuffer);
          }
        } catch (error: any) {
          if (DEBUG) {
            console.error(error);
          }

          if (messageId) {
            sendToOrigin({
              type: 'methodResponse',
              messageId,
              error: buildApiError(error),
            });
          }
        }

        if (messageId) {
          callbackState.delete(messageId);
        }

        break;
      }
      case 'cancelProgress': {
        const callback = callbackState.get(payload.messageId);
        if (callback) {
          cancelApiProgress(callback);
        }

        break;
      }
      case 'ping': {
        sendToOrigin({
          type: 'methodResponse',
          messageId: payload.messageId!,
        });

        break;
      }
      case 'toggleDebugMode': {
        if (payload.isEnabled) {
          enableDebugLog();
        } else {
          disableDebugLog();
        }
      }
    }
  });
};

function handleErrors() {
  self.onerror = (e) => {
    console.error(e);
    sendToOrigin({ type: 'unhandledError', error: { message: e.error.message || 'Uncaught exception in worker' } });
  };

  self.addEventListener('unhandledrejection', (e) => {
    console.error(e);
    sendToOrigin({ type: 'unhandledError', error: { message: e.reason.message || 'Uncaught rejection in worker' } });
  });
}

const sendToOriginOnTickEnd = throttleWithTickEnd(() => {
  if (pendingUpdates.length) {
    pendingPayloads.unshift({
      type: 'updates',
      updates: pendingUpdates,
    });
  }

  const data = { payloads: pendingPayloads };
  const transferables = pendingTransferables;

  pendingUpdates = [];
  pendingPayloads = [];
  pendingTransferables = [];

  if (transferables.length) {
    postMessage(data, transferables);
  } else {
    postMessage(data);
  }
});

function sendToOrigin(payload: WorkerPayload, transferable?: Transferable) {
  pendingPayloads.push(payload);

  if (transferable) {
    pendingTransferables.push(transferable);
  }

  sendToOriginOnTickEnd();
}

function onUpdate(update: ApiUpdate) {
  if (DEBUG && update['@type'] !== 'updateUserStatus' && update['@type'] !== 'updateServerTimeOffset') {
    log('UPDATE', update['@type'], update);
  }

  pendingUpdates.push(update);
  sendToOriginOnTickEnd();
}
