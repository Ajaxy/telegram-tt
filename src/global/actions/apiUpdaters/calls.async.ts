import { addCallback } from '../../../lib/teact/teactn';

import type {
  ApiPhoneCall, ApiPhoneCallConfig, ApiPhoneCallCustomParameters,
} from '../../../api/types';
import type { ApiCallProtocol } from '../../../lib/vibecalls';
import type { RequiredGlobalActions } from '../../index';
import type { ActionReturnType, GlobalState } from '../../types';

import { CALL_PROTOCOL_LIBRARY_VERSIONS, DEBUG_CALLS } from '../../../config';
import {
  handleUpdateGroupCallConnection,
  handleUpdateGroupCallParticipants,
} from '../../../lib/vibecalls';
import { ARE_CALLS_SUPPORTED } from '../../../util/browser/windowEnvironment';
import { logDebugMessage } from '../../../util/debugConsole';
import { getCurrentTabId } from '../../../util/establishMultitabRole';
import { omit } from '../../../util/iteratees';
import { reportActivity } from '../../../util/passcode/autolock';
import { EMOJI_DATA, EMOJI_OFFSETS } from '../../../util/phoneCallEmojiConstants';
import { getIsPhoneCallEnded, takeHungUpPhoneCall } from '../../../util/phoneCallEnded';
import {
  createPhoneCallEngine, getPhoneCallEngineCallId, receivePhoneCallMessage, startPhoneCallEngine,
  stopPhoneCallEngine,
} from '../../../util/phoneCallEngine';
import { getServerTime } from '../../../util/serverTime';
import { callApi, callApiLocal } from '../../../api/gramjs';
import { runForAllTabs } from '../../helpers';
import { addActionHandler, getGlobal, setGlobal } from '../../index';
import { updateGroupCall, updateGroupCallParticipant } from '../../reducers/calls';
import { updateTabState } from '../../reducers/tabs';
import { selectTabState } from '../../selectors';
import {
  selectActiveGroupCall, selectActivePhoneCall, selectGroupCallParticipant, selectIsActivePhoneCall,
  selectIsInOtherPhoneCall, selectIsInPhoneCall, selectPhoneCallUser,
} from '../../selectors/calls';
import { deferPhoneCallUpdate } from '../api/calls.async';
import { getPhoneCallAudioElement, stopPhoneCallRinging } from '../ui/calls';

let phoneCallSignalingDataPromise = Promise.resolve();
let groupCallNegotiationPromise = Promise.resolve();
let confirmedPhoneCallId: string | undefined;
let startedPhoneCallId: string | undefined;

const DEFAULT_PHONE_CALL_CONFIG: ApiPhoneCallConfig = {
  shouldUseSctp: true,
};

function enqueueGroupCallNegotiation(callback: () => Promise<void>) {
  groupCallNegotiationPromise = groupCallNegotiationPromise
    .catch(() => undefined)
    .then(callback)
    .catch((err) => {
      logPhoneCallDebug('Failed to process group call negotiation update', {
        error: err instanceof Error ? err.message : String(err),
      });
    });
}

// Another tab can remove the call from the shared state, and it cannot reach what this tab runs for that call
export function releaseOrphanedPhoneCall(global: GlobalState) {
  if (!selectIsInPhoneCall(global)) stopPhoneCallRinging();

  const callId = getPhoneCallEngineCallId();
  if (callId === undefined || selectIsActivePhoneCall(global, callId)) return;

  stopPhoneCallEngine(callId);
  callApiLocal('destroyPhoneCallState', { callId });
}

addCallback(releaseOrphanedPhoneCall);

addActionHandler('apiUpdate', (global, actions, update): ActionReturnType => {
  const { activeGroupCallId } = global.groupCalls;

  switch (update['@type']) {
    case 'updateGroupCallLeavePresentation': {
      actions.toggleGroupCallPresentation({ value: false });
      break;
    }
    case 'updateGroupCallStreams': {
      if (!update.userId || !activeGroupCallId) break;
      if (!selectGroupCallParticipant(global, activeGroupCallId, update.userId)) break;

      return updateGroupCallParticipant(global, activeGroupCallId, update.userId, omit(update, ['@type', 'userId']));
    }
    case 'updateGroupCallConnectionState': {
      if (!activeGroupCallId) break;

      if (update.connectionState === 'disconnected') {
        if ('leaveGroupCall' in actions) actions.leaveGroupCall({ isFromLibrary: true, tabId: getCurrentTabId() });
        break;
      }

      return updateGroupCall(global, activeGroupCallId, {
        connectionState: update.connectionState,
        isSpeakerDisabled: update.isSpeakerDisabled,
      });
    }
    case 'updateGroupCallParticipants': {
      const { groupCallId, participants } = update;
      if (activeGroupCallId === groupCallId) {
        enqueueGroupCallNegotiation(() => handleUpdateGroupCallParticipants(participants));
      }
      break;
    }
    case 'updateGroupCallConnection': {
      if (update.data.stream) {
        actions.showNotification({ message: { key: 'LiveStreamUnsupported' }, tabId: getCurrentTabId() });
        if ('leaveGroupCall' in actions) actions.leaveGroupCall({ tabId: getCurrentTabId() });
        break;
      }
      enqueueGroupCallNegotiation(async () => {
        await handleUpdateGroupCallConnection(update.data, update.presentation);

        global = getGlobal();
        const groupCall = selectActiveGroupCall(global);
        if (groupCall?.participants && Object.keys(groupCall.participants).length > 0) {
          await handleUpdateGroupCallParticipants(Object.values(groupCall.participants));
        }
      });
      break;
    }
    case 'updatePhoneCallMediaState':
      if (!global.phoneCall) return undefined;

      return {
        ...global,
        phoneCall: {
          ...global.phoneCall,
          ...omit(update, ['@type']),
        },
      };
    case 'updatePhoneCallLocalMedia':
      if (!global.phoneCall) return undefined;

      return {
        ...global,
        phoneCall: {
          ...global.phoneCall,
          localMedia: update.localMedia,
        },
      };
    case 'updatePhoneCall': {
      if (!ARE_CALLS_SUPPORTED) return undefined;
      const { currentUserId } = global;

      if (update.call.state === 'discarded') {
        const tabId = getCurrentTabId();
        if (global.phoneCall?.id !== update.call.id) {
          const hungUpCall = takeHungUpPhoneCall(update.call.id);
          return hungUpCall && update.call.needRating
            ? updateTabState(global, { ratingPhoneCall: hungUpCall }, tabId) : undefined;
        }

        actions.releasePhoneCall();
        return updateTabState(global, {
          ratingPhoneCall: update.call.needRating ? global.phoneCall : selectTabState(global, tabId).ratingPhoneCall,
          isCallPanelVisible: undefined,
        }, tabId);
      }

      if (getIsPhoneCallEnded(update.call.id)) return undefined;

      const phoneCall = selectActivePhoneCall(global);

      // A tab that has claimed the master role by timeout also gets the updates of a call that another tab runs
      if (phoneCall?.ownerTabId !== undefined && phoneCall.ownerTabId !== getCurrentTabId()) return undefined;

      // Another call (P2P or group) is already active - ignore here so we don't show the popup;
      // the non-async handler discards the new call as busy.
      const isInOtherPhoneCall = selectIsInOtherPhoneCall(global, update.call);
      const isInGroupCall = Boolean(global.groupCalls.activeGroupCallId) && !phoneCall;
      if (isInOtherPhoneCall || isInGroupCall) {
        return undefined;
      }

      if (phoneCall && !phoneCall.id) {
        deferPhoneCallUpdate(update.call);
        return undefined;
      }

      // An own call that is not in the state may have been placed on another device
      if (update.call.adminId === currentUserId && !phoneCall) return undefined;

      if (update.call.id === startedPhoneCallId) {
        return undefined;
      }

      const isCallSetupUpdate = update.call.state === 'accepted' || update.call.state === 'active';
      if (isCallSetupUpdate && phoneCall?.ownerTabId === undefined) {
        if (!phoneCall) return undefined;

        global = {
          ...global,
          phoneCall: undefined,
        };
        setGlobal(global);
        runForAllTabs(global, (tabId) => {
          actions.toggleGroupCallPanel({ force: undefined, tabId });
        });
        actions.afterHangUp();
        return undefined;
      }

      const call: ApiPhoneCall = {
        ...phoneCall,
        ...update.call,
      };

      const isOutgoing = phoneCall?.adminId === currentUserId;
      const isKeyExchangeOwner = phoneCall?.ownerTabId !== undefined;

      global = {
        ...global,
        phoneCall: call,
      };
      setGlobal(global);
      global = getGlobal();
      actions.checkPhoneCallTimeout();

      const {
        accessHash, state, connections, gB,
      } = call;

      if (state === 'active' || state === 'accepted') {
        if (!verifyPhoneCallProtocol(call.protocol)) {
          const user = selectPhoneCallUser(global);
          if ('hangUp' in actions) actions.hangUp({ callId: call.id, tabId: getCurrentTabId() });
          actions.showNotification({
            message: {
              key: 'VoipPeerIncompatible',
              variables: {
                user: user?.firstName,
              },
              options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
            },
            tabId: getCurrentTabId(),
          });
          return undefined;
        }
      }

      // The answer of the peer comes without any input from the user, and the engine reports only once it runs
      if (isKeyExchangeOwner && (state === 'accepted' || state === 'active')) reportActivity();

      if (
        state === 'accepted' && isOutgoing && isKeyExchangeOwner && accessHash && gB && confirmedPhoneCallId !== call.id
      ) {
        confirmedPhoneCallId = call.id;
        const activeCallId = call.id;
        (async () => {
          try {
            const result = await callApi('confirmPhoneCall', {
              callId: activeCallId,
              gAOrB: gB,
              emojiData: EMOJI_DATA,
              emojiOffsets: EMOJI_OFFSETS,
            });
            if (!result) {
              throw new Error('Missing phone call confirmation result');
            }
            const { gA, keyFingerprint, emojis } = result;

            global = getGlobal();
            if (!selectIsActivePhoneCall(global, activeCallId)) {
              return;
            }

            const isConfirmed = await callApi('confirmCall', {
              call, gA, keyFingerprint,
            });
            if (!isConfirmed) {
              throw new Error('Server rejected phone call confirmation');
            }

            global = getGlobal();
            if (!selectIsActivePhoneCall(global, activeCallId)) {
              return;
            }

            const newCall = {
              ...global.phoneCall!,
              emojis,
            };

            global = {
              ...global,
              phoneCall: newCall,
            };
            setGlobal(global);
          } catch (err) {
            hangUpFailedPhoneCall(actions, activeCallId, 'Failed to confirm accepted phone call', err);
          }
        })();
      } else if (state === 'active' && connections && isKeyExchangeOwner) {
        startedPhoneCallId = call.id;
        const activeCallId = call.id;
        (async () => {
          try {
            let callConfig = DEFAULT_PHONE_CALL_CONFIG;
            try {
              callConfig = await callApi('fetchCallConfig') || DEFAULT_PHONE_CALL_CONFIG;
            } catch (err) {
              logPhoneCallDebug('Failed to fetch phone call config', {
                error: err instanceof Error ? err.message : String(err),
              });
            }

            const customParameters: ApiPhoneCallCustomParameters = {
              shouldUseSctp: call.customParameters?.shouldUseSctp ?? callConfig.shouldUseSctp,
              sctpInitTimeoutMs: call.customParameters?.sctpInitTimeoutMs ?? callConfig.sctpInitTimeoutMs,
              sctpCookieTimeoutMs: call.customParameters?.sctpCookieTimeoutMs ?? callConfig.sctpCookieTimeoutMs,
              sctpMaxBackoffMs: call.customParameters?.sctpMaxBackoffMs ?? callConfig.sctpMaxBackoffMs,
            };
            call.customParameters = customParameters;
            global = getGlobal();
            if (!selectIsActivePhoneCall(global, activeCallId)) {
              return;
            }

            global = {
              ...global,
              phoneCall: {
                ...global.phoneCall!,
                customParameters,
              },
            };
            setGlobal(global);

            if (isOutgoing) {
              if (!call.keyFingerprint) {
                throw new Error('Missing phone call key fingerprint');
              }

              await callApi('verifyPhoneCallKeyFingerprint', {
                expectedKeyFingerprint: call.keyFingerprint,
              });
            }

            if (!isOutgoing) {
              if (!call.keyFingerprint) {
                throw new Error('Missing phone call key fingerprint');
              }

              const result = await callApi(
                'confirmPhoneCall',
                {
                  callId: activeCallId,
                  gAOrB: call.gAOrB!,
                  emojiData: EMOJI_DATA,
                  emojiOffsets: EMOJI_OFFSETS,
                  expectedKeyFingerprint: call.keyFingerprint,
                },
              );
              if (!result) {
                throw new Error('Missing phone call confirmation result');
              }
              const { emojis } = result;

              global = getGlobal();
              if (!selectIsActivePhoneCall(global, activeCallId)) {
                return;
              }

              const newCall = {
                ...global.phoneCall!,
                emojis,
              };

              global = {
                ...global,
                phoneCall: newCall,
              };
              setGlobal(global);
            }

            global = getGlobal();
            if (!selectIsActivePhoneCall(global, activeCallId)) {
              return;
            }

            // Activation hands over the packets that were waiting, so their receiver has to exist by then
            createPhoneCallEngine({
              callId: activeCallId,
              isOutgoing,
              isVideo: isOutgoing && call.isVideo,
              isP2pAllowed: call.isP2pAllowed,
              connections,
              audio: getPhoneCallAudioElement(),
              onMessage: actions.sendSignalingData,
              onUpdate: actions.apiUpdate,
            });
            await callApi('activatePhoneCall', { call, customParameters });

            global = getGlobal();
            if (!selectIsActivePhoneCall(global, activeCallId)) {
              stopPhoneCallEngine(activeCallId);
              return;
            }

            await startPhoneCallEngine(activeCallId);
          } catch (err) {
            hangUpFailedPhoneCall(actions, activeCallId, 'Failed to start phone call', err);
          }
        })();
      }

      return global;
    }
    case 'updatePhoneCallConnectionState': {
      const { connectionState } = update;

      if (!global.phoneCall) return global;

      if (connectionState === 'failed') {
        if ('hangUp' in actions) {
          actions.hangUp({ reason: 'disconnect', callId: global.phoneCall.id, tabId: getCurrentTabId() });
        }
        return undefined;
      }

      const isConnected = connectionState === 'connected';
      return {
        ...global,
        phoneCall: {
          ...global.phoneCall,
          isConnected,
          isReconnecting: connectionState === 'reconnecting',
          connectedDate: global.phoneCall.connectedDate ?? (isConnected ? getServerTime() : undefined),
        },
      };
    }
    case 'updatePhoneCallSignalingData': {
      const { callId, data } = update;
      if (global.phoneCall?.id !== callId) {
        break;
      }

      phoneCallSignalingDataPromise = phoneCallSignalingDataPromise
        .then(() => processPhoneCallSignalingData(callId, data))
        .catch((err) => {
          logPhoneCallDebug('Failed to process phone call signaling data', {
            error: err instanceof Error ? err.message : String(err),
            length: data.length,
          });
        });
      break;
    }
  }

  return undefined;
});

function verifyPhoneCallProtocol(protocol?: ApiCallProtocol) {
  return Boolean(
    protocol
    && CALL_PROTOCOL_LIBRARY_VERSIONS.some((version) => protocol.libraryVersions.includes(version)),
  );
}

function hangUpFailedPhoneCall(actions: RequiredGlobalActions, callId: string, message: string, err: unknown) {
  logPhoneCallDebug(message, {
    callId,
    error: err instanceof Error ? err.message : String(err),
  });

  if ('hangUp' in actions) actions.hangUp({ callId, tabId: getCurrentTabId() });
}

async function processPhoneCallSignalingData(callId: string, data: number[]) {
  const messages = await callApi('decodePhoneCallData', { callId, data });
  if (!messages) return;

  for (const message of messages) {
    receivePhoneCallMessage(callId, message);
  }
}

function logPhoneCallDebug<Data extends object>(message: string, data: Data) {
  if (!DEBUG_CALLS) return;

  logDebugMessage('warn', `[PhoneCall] ${message}`, data);
}
