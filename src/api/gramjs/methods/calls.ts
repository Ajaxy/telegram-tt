import { Api as GramJs } from '../../../lib/gramjs';
import { generateRandomInt32 } from '../../../lib/gramjs/Helpers';

import type { JoinGroupCallPayload } from '../../../lib/vibecalls';
import type {
  ApiChat, ApiGroupCall, ApiPeer, ApiPhoneCall, ApiPhoneCallDiscardReason, ApiUser,
} from '../../types';

import { GROUP_CALL_PARTICIPANTS_LIMIT } from '../../../limits';
import {
  buildApiGroupCall,
  buildApiGroupCallParticipant, buildApiPhoneCallConfig, buildCallProtocol,
  buildPhoneCall,
} from '../apiBuilders/calls';
import {
  buildInputGroupCall, buildInputPeer, buildInputPhoneCall, buildInputPhoneCallDiscardReason, buildInputUser,
  DEFAULT_PRIMITIVES,
} from '../gramjsBuilders';
import { sendApiUpdate } from '../updates/apiUpdateEmitter';
import { buildRequestBeacon, invokeRequest, invokeRequestBeacon } from './client';

const MAX_SIGNED_INT64 = (1n << 63n) - 1n;
const UINT64_MOD = 1n << 64n;

type DhConfig = {
  g: number;
  p: number[];
  random: number[];
};

function buildSignedLong(value: string) {
  const parsed = BigInt(value);
  return parsed > MAX_SIGNED_INT64 ? parsed - UINT64_MOD : parsed;
}

export async function getGroupCall({
  call,
}: {
  call: Partial<ApiGroupCall>;
}) {
  const result = await invokeRequest(new GramJs.phone.GetGroupCall({
    call: buildInputGroupCall(call),
    limit: DEFAULT_PRIMITIVES.INT,
  }));

  if (!result) {
    return undefined;
  }

  return {
    groupCall: buildApiGroupCall(result.call),
  };
}

export function discardGroupCall({
  call,
}: {
  call: ApiGroupCall;
}) {
  return invokeRequest(new GramJs.phone.DiscardGroupCall({
    call: buildInputGroupCall(call),
  }), {
    shouldReturnTrue: true,
  });
}

export function editGroupCallParticipant({
  call, participant, muted, presentationPaused, videoStopped, videoPaused, volume,
  raiseHand,
}: {
  call: ApiGroupCall; participant: ApiUser; muted?: boolean; presentationPaused?: boolean;
  videoStopped?: boolean; videoPaused?: boolean; raiseHand?: boolean; volume?: number;
}) {
  return invokeRequest(new GramJs.phone.EditGroupCallParticipant({
    call: buildInputGroupCall(call),
    participant: buildInputPeer(participant.id, participant.accessHash),
    ...(videoStopped !== undefined && { videoStopped }),
    ...(videoPaused !== undefined && { videoPaused }),
    ...(muted !== undefined && { muted }),
    ...(presentationPaused !== undefined && { presentationPaused }),
    ...(raiseHand !== undefined && { raiseHand }),
    ...(volume !== undefined && { volume }),
  }), {
    shouldReturnTrue: true,
  });
}

export function editGroupCallTitle({
  groupCall, title,
}: {
  groupCall: ApiGroupCall; title: string;
}) {
  return invokeRequest(new GramJs.phone.EditGroupCallTitle({
    title,
    call: buildInputGroupCall(groupCall),
  }), {
    shouldReturnTrue: true,
  });
}

export async function exportGroupCallInvite({
  call, canSelfUnmute,
}: {
  call: ApiGroupCall; canSelfUnmute: boolean;
}) {
  const result = await invokeRequest(new GramJs.phone.ExportGroupCallInvite({
    canSelfUnmute: canSelfUnmute || undefined,
    call: buildInputGroupCall(call),
  }));

  if (!result) {
    return undefined;
  }

  return result.link;
}

export async function fetchGroupCallParticipants({
  call,
  offset = DEFAULT_PRIMITIVES.STRING,
}: {
  call: ApiGroupCall; offset?: string;
}) {
  const result = await invokeRequest(new GramJs.phone.GetGroupParticipants({
    call: buildInputGroupCall(call),
    ids: [],
    sources: [],
    offset,
    limit: GROUP_CALL_PARTICIPANTS_LIMIT,
  }));

  if (!result) {
    return;
  }

  sendApiUpdate({
    '@type': 'updateGroupCallParticipants',
    groupCallId: call.id,
    participants: result.participants.map(buildApiGroupCallParticipant),
    nextOffset: result.nextOffset,
  });
}

function buildLeaveGroupCallRequest(call: ApiGroupCall, source?: number) {
  return new GramJs.phone.LeaveGroupCall({
    call: buildInputGroupCall(call),
    source: source ?? DEFAULT_PRIMITIVES.INT,
  });
}

export function buildLeaveGroupCallBeacon({ call, source }: { call: ApiGroupCall; source?: number }) {
  return buildRequestBeacon(buildLeaveGroupCallRequest(call, source));
}

export function leaveGroupCall({
  call, isPageUnload, source,
}: {
  call: ApiGroupCall; isPageUnload?: boolean; source?: number;
}) {
  const request = buildLeaveGroupCallRequest(call, source);

  if (isPageUnload) {
    invokeRequestBeacon(request);
    return;
  }

  return invokeRequest(request, {
    shouldReturnTrue: true,
  });
}

export async function joinGroupCall({
  call, inviteHash, params, joinAs,
}: {
  call: ApiGroupCall; inviteHash?: string; params: JoinGroupCallPayload; joinAs?: ApiPeer;
}) {
  const result = await invokeRequest(new GramJs.phone.JoinGroupCall({
    call: buildInputGroupCall(call),
    joinAs: joinAs ? buildInputPeer(joinAs.id, joinAs.accessHash) : new GramJs.InputPeerSelf(),
    muted: true,
    videoStopped: true,
    params: new GramJs.DataJSON({
      data: JSON.stringify(params),
    }),
    inviteHash,
  }), {
    shouldRetryOnTimeout: true,
    abortControllerGroup: 'call',
  });

  if (!result) return undefined;

  if (result instanceof GramJs.Updates) {
    const update = result.updates.find((u) => u instanceof GramJs.UpdateGroupCall);
    if (!(update instanceof GramJs.UpdateGroupCall)) return undefined;

    return buildApiGroupCall(update.call);
  }

  return undefined;
}

export async function createGroupCall({
  peer,
}: {
  peer: ApiChat;
}) {
  const randomId = generateRandomInt32();
  const result = await invokeRequest(new GramJs.phone.CreateGroupCall({
    peer: buildInputPeer(peer.id, peer.accessHash),
    randomId,
  }));

  if (!result) return undefined;

  if (result instanceof GramJs.Updates) {
    const update = result.updates[0];
    if (update instanceof GramJs.UpdateGroupCall) {
      return buildApiGroupCall(update.call);
    }
  }

  return undefined;
}

export function joinGroupCallPresentation({
  call, params,
}: {
  call: ApiGroupCall; params: JoinGroupCallPayload;
}) {
  return invokeRequest(new GramJs.phone.JoinGroupCallPresentation({
    call: buildInputGroupCall(call),
    params: new GramJs.DataJSON({
      data: JSON.stringify(params),
    }),
  }), {
    shouldReturnTrue: true,
  });
}

export function toggleGroupCallStartSubscription({
  call, subscribed,
}: {
  call: ApiGroupCall; subscribed: boolean;
}) {
  return invokeRequest(new GramJs.phone.ToggleGroupCallStartSubscription({
    call: buildInputGroupCall(call),
    subscribed,
  }), {
    shouldReturnTrue: true,
    shouldIgnoreErrors: true,
  });
}

export function leaveGroupCallPresentation({
  call,
}: {
  call: ApiGroupCall;
}) {
  return invokeRequest(new GramJs.phone.LeaveGroupCallPresentation({
    call: buildInputGroupCall(call),
  }), {
    shouldReturnTrue: true,
  });
}

export async function fetchDhConfig(): Promise<DhConfig | undefined> {
  const dhConfig = await invokeRequest(new GramJs.messages.GetDhConfig({
    version: DEFAULT_PRIMITIVES.INT,
    randomLength: DEFAULT_PRIMITIVES.INT,
  }));

  if (!dhConfig || dhConfig instanceof GramJs.messages.DhConfigNotModified) return undefined;

  return {
    g: dhConfig.g,
    p: Array.from(dhConfig.p),
    random: Array.from(dhConfig.random),
  };
}

function buildDiscardCallRequest(call: ApiPhoneCall, reason: ApiPhoneCallDiscardReason, duration: number) {
  return new GramJs.phone.DiscardCall({
    peer: buildInputPhoneCall(call),
    reason: buildInputPhoneCallDiscardReason(reason),
    duration,
    connectionId: DEFAULT_PRIMITIVES.BIGINT,
  });
}

export function buildDiscardCallBeacon({ call, reason, duration }: {
  call: ApiPhoneCall; reason: ApiPhoneCallDiscardReason; duration: number;
}) {
  return buildRequestBeacon(buildDiscardCallRequest(call, reason, duration));
}

export function discardCall({
  call, reason, duration, isPageUnload,
}: {
  call: ApiPhoneCall; reason: ApiPhoneCallDiscardReason; duration: number; isPageUnload?: boolean;
}) {
  const request = buildDiscardCallRequest(call, reason, duration);

  if (isPageUnload) {
    invokeRequestBeacon(request);
    return undefined;
  }

  return invokeRequest(request, {
    shouldReturnTrue: true,
  });
}

export async function requestCall({
  user, gAHash, isVideo,
}: {
  user: ApiUser; gAHash: number[]; isVideo?: boolean;
}) {
  const result = await invokeRequest(new GramJs.phone.RequestCall({
    randomId: generateRandomInt32(),
    userId: buildInputUser(user.id, user.accessHash),
    gAHash: Uint8Array.from(gAHash),
    video: isVideo ? true : undefined,
    protocol: buildCallProtocol(),
  }));

  if (!result) {
    return undefined;
  }

  return buildPhoneCall(result.phoneCall);
}

export function setCallRating({
  call, rating, comment,
}: {
  call: ApiPhoneCall; rating: number; comment: string;
}) {
  return invokeRequest(new GramJs.phone.SetCallRating({
    rating,
    peer: buildInputPhoneCall(call),
    comment,
  }), {
    shouldReturnTrue: true,
  });
}

export function receivedCall({
  call,
}: {
  call: ApiPhoneCall;
}) {
  return invokeRequest(new GramJs.phone.ReceivedCall({
    peer: buildInputPhoneCall(call),
  }));
}

export async function acceptCall({
  call, gB,
}: {
  call: ApiPhoneCall; gB: number[];
}) {
  const result = await invokeRequest(new GramJs.phone.AcceptCall({
    peer: buildInputPhoneCall(call),
    gB: Uint8Array.from(gB),
    protocol: buildCallProtocol(),
  }));

  if (!result) {
    return undefined;
  }

  call = buildPhoneCall(result.phoneCall);

  sendApiUpdate({
    '@type': 'updatePhoneCall',
    call,
  });

  return true;
}

export async function confirmCall({
  call, gA, keyFingerprint,
}: {
  call: ApiPhoneCall; gA: number[]; keyFingerprint: string;
}) {
  const result = await invokeRequest(new GramJs.phone.ConfirmCall({
    peer: buildInputPhoneCall(call),
    gA: Uint8Array.from(gA),
    keyFingerprint: buildSignedLong(keyFingerprint),
    protocol: buildCallProtocol(),
  }));

  if (!result) {
    return undefined;
  }

  call = buildPhoneCall(result.phoneCall);

  sendApiUpdate({
    '@type': 'updatePhoneCall',
    call,
  });

  return true;
}

export async function fetchCallConfig() {
  const result = await invokeRequest(new GramJs.phone.GetCallConfig());
  if (!result) {
    return undefined;
  }

  return buildApiPhoneCallConfig(result);
}
