import { addCallback } from '../../../lib/teact/teactn';

import type { ApiGroupCall, ApiPhoneCall } from '../../../api/types';
import type { ActionReturnType, GlobalState } from '../../types';

import { DEBUG_CALLS, GROUP_CALL_VOLUME_MULTIPLIER } from '../../../config';
import {
  isStreamEnabled,
  joinGroupCall,
  leaveGroupCall,
  setVolume, startSharingScreen,
  toggleStream,
} from '../../../lib/vibecalls';
import { logDebugMessage } from '../../../util/debugConsole';
import { getCurrentTabId } from '../../../util/establishMultitabRole';
import { getIsPhoneCallEnded, markPhoneCallEnded, rememberHungUpPhoneCall } from '../../../util/phoneCallEnded';
import { stopPhoneCallEngine } from '../../../util/phoneCallEngine';
import { getServerTime } from '../../../util/serverTime';
import { startUnloadRequest, stopUnloadRequest, willSendOnUnload } from '../../../util/unloadRequests';
import { callApi, callApiLocal } from '../../../api/gramjs';
import { getPhoneCallOutcome } from '../../helpers/calls';
import { addActionHandler, getGlobal, setGlobal } from '../../index';
import {
  removeGroupCall,
  updateActiveGroupCall,
} from '../../reducers/calls';
import { updateTabState } from '../../reducers/tabs';
import {
  selectChat, selectPeer, selectTabState, selectUser,
} from '../../selectors';
import {
  selectActiveGroupCall, selectActivePhoneCall, selectPhoneCallUser,
} from '../../selectors/calls';
import {
  getGroupCallAudioContext, getGroupCallAudioElement, removeGroupCallAudioElement, stopPhoneCallRinging,
} from '../ui/calls';
import { loadFullChat } from './chats';

// Moves on when a call is hung up or released, so the setup steps still waiting for the API stop
let setupAttemptId = 0;
// An update about the call being placed can come before the answer that brings its id
const earlyUpdatedCalls = new Map<string, ApiPhoneCall>();

export function deferPhoneCallUpdate(call: ApiPhoneCall) {
  earlyUpdatedCalls.set(call.id, call);
}

addActionHandler('leaveGroupCall', async (global, actions, payload): Promise<void> => {
  const {
    isFromLibrary, shouldDiscard, shouldRemove, rejoin,
    isPageUnload, tabId = getCurrentTabId(),
  } = payload || {};

  const groupCall = selectActiveGroupCall(global);
  if (!groupCall) {
    return;
  }
  // Calls run in the master tab, so another tab that closes leaves this one in the call
  if (isPageUnload && !selectTabState(global, tabId).isMasterTab) return;

  const source = getGroupCallLocalSource(global, groupCall);
  global = updateActiveGroupCall(global, { connectionState: 'disconnected' }, groupCall.participantsCount - 1);
  global = {
    ...global,
    groupCalls: {
      ...global.groupCalls,
      activeGroupCallId: undefined,
    },
  };
  setGlobal(global);

  if (!willSendOnUnload(getGroupCallUnloadKey(groupCall.id, source))) {
    await callApi('leaveGroupCall', {
      call: groupCall, isPageUnload, source,
    });
  }
  await callApi('abortRequestGroup', 'call');

  if (shouldDiscard) {
    await callApi('discardGroupCall', {
      call: groupCall,
    });
  }

  global = getGlobal();
  if (shouldRemove) {
    global = removeGroupCall(global, groupCall.id);
  }

  removeGroupCallAudioElement();

  setGlobal(global);

  actions.toggleGroupCallPanel({ force: undefined, tabId });

  if (!isFromLibrary) {
    leaveGroupCall();
  }

  actions.afterHangUp();

  if (rejoin) {
    actions.requestMasterAndJoinGroupCall({
      ...rejoin,
      tabId,
    });
  }
});

addActionHandler('toggleGroupCallVideo', async (global): Promise<void> => {
  const groupCall = selectActiveGroupCall(global);
  const user = selectUser(global, global.currentUserId!);
  if (!user || !groupCall) {
    return;
  }

  await toggleStream('video');

  await callApi('editGroupCallParticipant', {
    call: groupCall,
    videoStopped: !isStreamEnabled('video'),
    participant: user,
  });
});

addActionHandler('requestToSpeak', (global, actions, payload): ActionReturnType => {
  const { value } = payload || { value: true };
  const groupCall = selectActiveGroupCall(global);
  const user = selectUser(global, global.currentUserId!);
  if (!user || !groupCall) {
    return;
  }

  void callApi('editGroupCallParticipant', {
    call: groupCall,
    raiseHand: value,
    participant: user,
  });
});

addActionHandler('setGroupCallParticipantVolume', (global, actions, payload): ActionReturnType => {
  const { participantId, volume } = payload;

  const groupCall = selectActiveGroupCall(global);
  const user = selectUser(global, participantId);
  if (!user || !groupCall) {
    return;
  }

  setVolume(participantId, Math.floor(volume / GROUP_CALL_VOLUME_MULTIPLIER) / 100);

  void callApi('editGroupCallParticipant', {
    call: groupCall,
    volume: Number(volume),
    participant: user,
  });
});

addActionHandler('toggleGroupCallMute', async (global, actions, payload): Promise<void> => {
  const { participantId, value } = payload || {};
  const groupCall = selectActiveGroupCall(global);
  const user = selectUser(global, participantId || global.currentUserId!);
  if (!user || !groupCall) {
    return;
  }

  const muted = value === undefined ? isStreamEnabled('audio', user.id) : value;

  if (!participantId) {
    await toggleStream('audio');
  } else {
    setVolume(participantId, muted ? 0 : 1);
  }

  await callApi('editGroupCallParticipant', {
    call: groupCall,
    muted,
    participant: user,
  });
});

addActionHandler('toggleGroupCallPresentation', async (global, actions, payload): Promise<void> => {
  const groupCall = selectActiveGroupCall(global);
  const user = selectUser(global, global.currentUserId!);
  if (!user || !groupCall) {
    return;
  }

  const value = payload?.value !== undefined ? payload?.value : !isStreamEnabled('presentation');
  if (value) {
    const params = await startSharingScreen();
    if (!params) {
      return;
    }

    await callApi('joinGroupCallPresentation', {
      call: groupCall,
      params,
    });
  } else {
    await toggleStream('presentation', false);
    await callApi('leaveGroupCallPresentation', {
      call: groupCall,
    });
  }

  await callApi('editGroupCallParticipant', {
    call: groupCall,
    presentationPaused: !isStreamEnabled('presentation'),
    participant: user,
  });
});

addActionHandler('connectToActiveGroupCall', async (global, actions, payload): Promise<void> => {
  const { tabId = getCurrentTabId() } = payload || {};
  const groupCall = selectActiveGroupCall(global);
  if (!groupCall) return;

  if (groupCall.connectionState === 'discarded') {
    actions.showNotification({ message: { key: 'VoiceChatInactive' }, tabId });
    return;
  }

  const audioElement = getGroupCallAudioElement();
  const audioContext = getGroupCallAudioContext();

  if (!audioElement || !audioContext) {
    return;
  }

  const { currentUserId } = global;

  if (!currentUserId) return;

  const localParticipantId = groupCall.localJoinAsId ?? currentUserId;
  const joinAs = groupCall.localJoinAsId ? selectPeer(global, groupCall.localJoinAsId) : undefined;
  if (groupCall.localJoinAsId && !joinAs) return;

  const params = await joinGroupCall(localParticipantId, audioContext, audioElement, actions.apiUpdate);
  if (!params) {
    actions.showNotification({
      message: { key: 'VoiceChatJoinFailed' },
      tabId,
    });
    actions.leaveGroupCall({ tabId });
    return;
  }

  const result = await callApi('joinGroupCall', {
    call: groupCall,
    params,
    inviteHash: groupCall.inviteHash,
    joinAs,
  });

  global = getGlobal();

  if (!result) {
    actions.showNotification({
      message: { key: 'VoiceChatJoinFailed' },
      tabId,
    });
    actions.leaveGroupCall({ tabId });
    return;
  }

  if (params.ssrc !== undefined) {
    global = updateActiveGroupCall(global, { localSource: params.ssrc });
    setGlobal(global);
  }

  actions.loadMoreGroupCallParticipants();

  if (groupCall.chatId) {
    const chat = selectChat(global, groupCall.chatId);
    if (!chat) return;
    await loadFullChat(global, actions, chat);
  }
});

addActionHandler('connectToActivePhoneCall', async (global, actions): Promise<void> => {
  const { phoneCall } = global;

  if (phoneCall?.state !== 'requesting' || !selectTabState(global, getCurrentTabId()).isMasterTab) return;

  const user = selectPhoneCallUser(global);

  if (!user) return;

  const attemptId = ++setupAttemptId;
  const dhConfig = await callApi('fetchDhConfig');
  if (attemptId !== setupAttemptId) return;
  if (!dhConfig) {
    actions.hangUp({ callId: phoneCall.id, tabId: getCurrentTabId() });
    return;
  }

  await callApi('createPhoneCallState', { isOutgoing: true });
  if (attemptId !== setupAttemptId) return;

  let gAHash;
  try {
    gAHash = await callApi('requestPhoneCall', dhConfig);
  } catch (err) {
    logPhoneCallDebug('Failed to request phone call', { error: summarizeError(err) });
  }
  if (attemptId !== setupAttemptId) return;
  if (!gAHash) {
    actions.hangUp({ callId: phoneCall.id, tabId: getCurrentTabId() });
    return;
  }

  const call = await callApi('requestCall', { user, gAHash, isVideo: phoneCall.isVideo });
  const earlyUpdatedCall = call && earlyUpdatedCalls.get(call.id);
  if (call) earlyUpdatedCalls.delete(call.id);
  if (attemptId !== setupAttemptId) {
    if (call && !getIsPhoneCallEnded(call.id)) {
      markPhoneCallEnded(call.id);
      callApi('discardCall', { call, reason: 'missed', duration: 0 });
    }
    return;
  }

  if (!call || getIsPhoneCallEnded(call.id)) {
    actions.hangUp({ callId: phoneCall.id, tabId: getCurrentTabId() });
    return;
  }

  global = getGlobal();
  global = {
    ...global,
    phoneCall: {
      ...global.phoneCall,
      ...call,
    },
  };
  setGlobal(global);
  if (earlyUpdatedCall) {
    actions.apiUpdate({ '@type': 'updatePhoneCall', call: earlyUpdatedCall });
  } else {
    actions.checkPhoneCallTimeout();
  }
});

addActionHandler('acceptCall', async (global, actions): Promise<void> => {
  const { phoneCall } = global;

  if (!phoneCall?.gAHash || phoneCall.ownerTabId !== undefined) return;

  // Claimed before the first request, so a tab that becomes the master one meanwhile ends this call
  const attemptId = ++setupAttemptId;
  setOwnerTab(phoneCall.id, getCurrentTabId());

  const dhConfig = await callApi('fetchDhConfig');
  if (attemptId !== setupAttemptId) return;
  if (!dhConfig) {
    setOwnerTab(phoneCall.id, undefined);
    actions.checkPhoneCallTimeout();
    return;
  }

  await callApi('createPhoneCallState', { isOutgoing: false });
  if (attemptId !== setupAttemptId) return;

  let gB;
  try {
    gB = await callApi('acceptPhoneCall', { ...dhConfig, callId: phoneCall.id, gAHash: phoneCall.gAHash });
  } catch (err) {
    logPhoneCallDebug('Failed to accept phone call', {
      callId: phoneCall.id,
      error: summarizeError(err),
    });
  }
  if (attemptId !== setupAttemptId) return;
  if (!gB) {
    actions.hangUp({ callId: phoneCall.id, tabId: getCurrentTabId() });
    return;
  }

  const isAccepted = await callApi('acceptCall', { call: phoneCall, gB });
  if (isAccepted || attemptId !== setupAttemptId) return;

  setOwnerTab(phoneCall.id, undefined);
  actions.checkPhoneCallTimeout();
});

function setOwnerTab(callId: string, ownerTabId: number | undefined) {
  let global = getGlobal();
  if (global.phoneCall?.id !== callId) return;

  global = {
    ...global,
    phoneCall: {
      ...global.phoneCall,
      ownerTabId,
    },
  };
  setGlobal(global);
}

addActionHandler('sendSignalingData', (global, actions, payload): ActionReturnType => {
  const { phoneCall } = global;
  if (!phoneCall) {
    return;
  }

  callApi('sendPhoneCallSignalingMessage', { callId: phoneCall.id, message: payload }).catch((error) => {
    logPhoneCallDebug('Failed to send phone call signaling data', {
      error: summarizeError(error),
    });
  });
});

function logPhoneCallDebug<Data extends object>(message: string, data: Data) {
  if (!DEBUG_CALLS) return;

  logDebugMessage('warn', `[PhoneCall] ${message}`, data);
}

function summarizeError(error: unknown) {
  return error instanceof Error ? {
    name: error.name,
    message: error.message,
  } : String(error);
}

addActionHandler('closeCallRatingModal', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  return updateTabState(global, {
    ratingPhoneCall: undefined,
  }, tabId);
});

addActionHandler('setCallRating', (global, actions, payload): ActionReturnType => {
  const { rating, comment, tabId = getCurrentTabId() } = payload;

  const { ratingPhoneCall } = selectTabState(global, tabId);
  if (!ratingPhoneCall) {
    return undefined;
  }

  callApi('setCallRating', { call: ratingPhoneCall, rating, comment });

  return updateTabState(global, {
    ratingPhoneCall: undefined,
  }, tabId);
});

addActionHandler('releasePhoneCall', (global): ActionReturnType => {
  const { phoneCall } = global;

  setupAttemptId++;
  callApiLocal('destroyPhoneCallState');
  stopPhoneCallRinging();
  if (phoneCall?.id && phoneCall.ownerTabId === getCurrentTabId()) markPhoneCallEnded(phoneCall.id);
  stopPhoneCallEngine();
});

addActionHandler('hangUp', (global, actions, payload): ActionReturnType => {
  const {
    isPageUnload, reason, callId, tabId = getCurrentTabId(),
  } = payload || {};
  const { phoneCall, currentUserId } = global;

  if (!phoneCall || (callId !== undefined && phoneCall.id !== callId)) return undefined;
  if (isPageUnload && !selectTabState(global, tabId).isMasterTab) return undefined;

  setupAttemptId++;
  const shouldDiscard = phoneCall.state !== 'discarded' && Boolean(phoneCall.id) && !getIsPhoneCallEnded(phoneCall.id);
  callApi('destroyPhoneCallState', { callId: phoneCall.id || undefined });
  stopPhoneCallEngine(phoneCall.id || undefined);
  if (shouldDiscard && !isPageUnload) rememberHungUpPhoneCall(phoneCall);

  const isDiscardScheduled = willSendOnUnload(getPhoneCallUnloadKey(phoneCall));
  const discardRequest = shouldDiscard && !isDiscardScheduled ? callApi('discardCall', {
    call: phoneCall,
    ...getPhoneCallOutcome(phoneCall, phoneCall.adminId === currentUserId, getServerTime(), reason),
    isPageUnload,
  }) : undefined;
  if (phoneCall.state !== 'discarded') actions.playGroupCallSound({ sound: 'end' });

  global = {
    ...global,
    phoneCall: undefined,
  };
  setGlobal(global);
  actions.toggleGroupCallPanel({ force: undefined, tabId });

  if (discardRequest) {
    const runAfterHangUp = () => actions.afterHangUp();
    void discardRequest.then(runAfterHangUp, runAfterHangUp);
  } else {
    actions.afterHangUp();
  }

  return undefined;
});

function getGroupCallLocalSource<T extends GlobalState>(global: T, groupCall: ApiGroupCall) {
  const localParticipantId = groupCall.localJoinAsId ?? global.currentUserId;
  return groupCall.localSource
    ?? (localParticipantId ? groupCall.participants[localParticipantId]?.source : undefined);
}

function getGroupCallUnloadKey(id: string, source?: number) {
  return `leaveGroupCall:${id}:${source}`;
}

// The reason and the duration depend on these, so the request is built anew once the call is answered
function getPhoneCallUnloadKey(call: ApiPhoneCall) {
  return `discardCall:${call.id}:${call.state}:${call.connectedDate}`;
}

let groupCallUnloadKey: string | undefined;
let phoneCallUnloadKey: string | undefined;

// A page that is gone ends its call on the server. Calls run in the master tab only, along with the API
export function updateCallUnloadRequests(global: GlobalState) {
  const tabId = getCurrentTabId();
  const isMasterTab = selectTabState(global, tabId)?.isMasterTab;

  const groupCall = isMasterTab ? selectActiveGroupCall(global) : undefined;
  const source = groupCall && getGroupCallLocalSource(global, groupCall);
  const newGroupCallKey = groupCall && groupCall.connectionState !== 'discarded'
    ? getGroupCallUnloadKey(groupCall.id, source)
    : undefined;
  if (newGroupCallKey !== groupCallUnloadKey) {
    if (groupCallUnloadKey) stopUnloadRequest(groupCallUnloadKey);
    groupCallUnloadKey = newGroupCallKey;
    if (newGroupCallKey) {
      startUnloadRequest(newGroupCallKey, () => callApi('buildLeaveGroupCallBeacon', { call: groupCall!, source }));
    }
  }

  const phoneCall = isMasterTab ? selectActivePhoneCall(global) : undefined;
  const callId = phoneCall?.id;
  const newPhoneCallKey = callId && phoneCall.accessHash && phoneCall.ownerTabId === tabId
    && !getIsPhoneCallEnded(callId)
    ? getPhoneCallUnloadKey(phoneCall)
    : undefined;
  if (newPhoneCallKey !== phoneCallUnloadKey) {
    if (phoneCallUnloadKey) stopUnloadRequest(phoneCallUnloadKey);
    phoneCallUnloadKey = newPhoneCallKey;
    if (newPhoneCallKey) {
      startUnloadRequest(newPhoneCallKey, () => {
        // The duration is taken anew on every refresh
        const { phoneCall: call, currentUserId } = getGlobal();
        if (!call || call.id !== callId) return Promise.resolve(undefined);
        return callApi('buildDiscardCallBeacon', {
          call, ...getPhoneCallOutcome(call, call.adminId === currentUserId, getServerTime()),
        });
      });
    }
  }
}

addCallback(updateCallUnloadRequests);
