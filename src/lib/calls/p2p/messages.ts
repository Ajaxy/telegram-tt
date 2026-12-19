import { isLiteralObject } from '../../../util/iteratees';
import {
  isChannelCount,
  isClockrate,
  isCodecName,
  isCodecParameter,
  isDtlsSetup,
  isExtensionId,
  isExtensionUri,
  isFeedbackToken,
  isFingerprint,
  isIceCandidate,
  isIcePwd,
  isIceUfrag,
  isPayloadTypeId,
  isSsrcGroupSemantics,
  parseUint32,
} from '../sdp/sdpValidation';

export type P2pVideoState = 'inactive' | 'active' | 'suspended';

export type P2pVideoRotation = 0 | 90 | 180 | 270;

type P2pFingerprint = {
  hash: string;
  setup: string;
  fingerprint: string;
};

type P2pFeedbackType = {
  type: string;
  subtype: string;
};

export type P2pPayloadType = {
  id: number;
  name: string;
  clockrate: number;
  channels: number;
  parameters?: Record<string, string>;
  feedbackTypes?: P2pFeedbackType[];
};

type P2pSsrcGroup = {
  semantics: string;
  ssrcs: string[];
};

type P2pRtpExtension = {
  id: number;
  uri: string;
};

export type P2pMediaContent = {
  type: 'audio' | 'video';
  ssrc: string;
  ssrcGroups?: P2pSsrcGroup[];
  payloadTypes: P2pPayloadType[];
  rtpExtensions: P2pRtpExtension[];
};

export type InitialSetupMessage = {
  '@type': 'InitialSetup';
  ufrag: string;
  pwd: string;
  renomination: boolean;
  fingerprints: P2pFingerprint[];
};

export type NegotiateChannelsMessage = {
  '@type': 'NegotiateChannels';
  exchangeId: string;
  contents: P2pMediaContent[];
};

type CandidatesMessage = {
  '@type': 'Candidates';
  candidates: { sdpString: string }[];
};

export type MediaStateMessage = {
  '@type': 'MediaState';
  muted: boolean;
  videoState: P2pVideoState;
  videoRotation: P2pVideoRotation;
  screencastState: P2pVideoState;
  lowBattery: boolean;
};

export type P2pMessage = InitialSetupMessage | NegotiateChannelsMessage | CandidatesMessage | MediaStateMessage;

const MAX_FINGERPRINTS = 4;
const MAX_CONTENTS = 16;
const MAX_SSRC_GROUPS = 8;
const MIN_GROUP_SSRCS = 2;
const MAX_GROUP_SSRCS = 4;
const MAX_PAYLOAD_TYPES = 64;
const MAX_PARAMETERS = 32;
const MAX_FEEDBACK_TYPES = 16;
const MAX_RTP_EXTENSIONS = 32;
const MAX_CANDIDATES = 64;
const RTX_APT_PARAMETER = 'apt';
const VIDEO_STATES = new Set(['inactive', 'active', 'suspended']);
const VIDEO_ROTATIONS = new Set([0, 90, 180, 270]);

// The peer is not trusted: one malformed field drops the whole message, so nothing unchecked reaches SDP
export function parseP2pMessage(value: unknown): P2pMessage | undefined {
  if (!isRecord(value)) return undefined;

  switch (value['@type']) {
    case 'InitialSetup':
      return parseInitialSetup(value);
    case 'NegotiateChannels':
      return parseNegotiateChannels(value);
    case 'Candidates':
      return parseCandidates(value);
    case 'MediaState':
      return parseMediaState(value);
    default:
      return undefined;
  }
}

function parseInitialSetup(value: Record<string, unknown>): InitialSetupMessage | undefined {
  const {
    ufrag, pwd, renomination, fingerprints,
  } = value;
  if (!isIceUfrag(ufrag) || !isIcePwd(pwd)) return undefined;
  if (renomination !== undefined && typeof renomination !== 'boolean') return undefined;

  const parsedFingerprints = parseList(fingerprints, MAX_FINGERPRINTS, (item): P2pFingerprint | undefined => {
    if (!isRecord(item) || !isFingerprint(item.hash, item.fingerprint) || !isDtlsSetup(item.setup)) {
      return undefined;
    }

    return { hash: item.hash as string, setup: item.setup, fingerprint: item.fingerprint as string };
  });
  if (!parsedFingerprints?.length) return undefined;

  return {
    '@type': 'InitialSetup', ufrag, pwd, renomination: Boolean(renomination), fingerprints: parsedFingerprints,
  };
}

function parseNegotiateChannels(value: Record<string, unknown>): NegotiateChannelsMessage | undefined {
  const exchangeId = parseUint32(value.exchangeId);
  const contents = parseList(value.contents, MAX_CONTENTS, parseMediaContent);
  if (exchangeId === undefined || !contents) return undefined;

  const ssrcs = contents.map(({ ssrc }) => ssrc);
  if (new Set(ssrcs).size !== ssrcs.length) return undefined;

  return { '@type': 'NegotiateChannels', exchangeId: exchangeId.toString(), contents };
}

function parseMediaContent(value: unknown): P2pMediaContent | undefined {
  if (!isRecord(value)) return undefined;

  const { type } = value;
  const ssrc = parseUint32(value.ssrc);
  const payloadTypes = parseList(value.payloadTypes ?? [], MAX_PAYLOAD_TYPES, parsePayloadType);
  const rtpExtensions = parseList(value.rtpExtensions ?? [], MAX_RTP_EXTENSIONS, parseRtpExtension);
  const ssrcGroups = parseList(value.ssrcGroups ?? [], MAX_SSRC_GROUPS, parseSsrcGroup);
  if ((type !== 'audio' && type !== 'video') || ssrc === undefined) return undefined;
  if (!payloadTypes || !rtpExtensions || !ssrcGroups) return undefined;

  const payloadTypeIds = new Set(payloadTypes.map(({ id }) => id));
  const extensionIds = new Set(rtpExtensions.map(({ id }) => id));
  if (payloadTypeIds.size !== payloadTypes.length || extensionIds.size !== rtpExtensions.length) return undefined;

  const hasBrokenRtx = payloadTypes.some(({ id, parameters }) => {
    const apt = parameters?.[RTX_APT_PARAMETER];
    return apt !== undefined && !(/^\d+$/.test(apt) && Number(apt) !== id && payloadTypeIds.has(Number(apt)));
  });
  if (hasBrokenRtx) return undefined;

  return {
    type,
    ssrc: ssrc.toString(),
    ssrcGroups: ssrcGroups.length ? ssrcGroups : undefined,
    payloadTypes,
    rtpExtensions,
  };
}

function parsePayloadType(value: unknown): P2pPayloadType | undefined {
  if (!isRecord(value)) return undefined;

  const {
    id, name, clockrate, channels = 0, parameters = {}, feedbackTypes = [],
  } = value;
  if (!isPayloadTypeId(id) || !isCodecName(name) || !isClockrate(clockrate) || !isChannelCount(channels)) {
    return undefined;
  }

  if (!isRecord(parameters)) return undefined;
  const parameterEntries = Object.entries(parameters);
  if (parameterEntries.length > MAX_PARAMETERS) return undefined;

  const parsedParameters: Record<string, string> = {};
  for (const [key, parameter] of parameterEntries) {
    if (!isCodecParameter(key) || !isCodecParameter(parameter)) return undefined;
    // A parameter without a name is written as a bare value and must not turn into a named one
    if (key.includes('=') || (!key && parameter.includes('='))) return undefined;

    parsedParameters[key] = parameter;
  }

  const parsedFeedbackTypes = parseList(feedbackTypes, MAX_FEEDBACK_TYPES, (item): P2pFeedbackType | undefined => {
    if (!isRecord(item)) return undefined;

    const { type, subtype = '' } = item;
    return isFeedbackToken(type) && isFeedbackToken(subtype, true) ? { type, subtype } : undefined;
  });
  if (!parsedFeedbackTypes) return undefined;

  return {
    id,
    name,
    clockrate,
    channels,
    parameters: parsedParameters,
    feedbackTypes: parsedFeedbackTypes,
  };
}

function parseRtpExtension(value: unknown): P2pRtpExtension | undefined {
  if (!isRecord(value) || !isExtensionId(value.id) || !isExtensionUri(value.uri)) return undefined;

  return { id: value.id, uri: value.uri };
}

function parseSsrcGroup(value: unknown): P2pSsrcGroup | undefined {
  if (!isRecord(value) || !isSsrcGroupSemantics(value.semantics)) return undefined;

  const ssrcs = parseList(value.ssrcs, MAX_GROUP_SSRCS, (item) => parseUint32(item)?.toString());
  if (!ssrcs || ssrcs.length < MIN_GROUP_SSRCS) return undefined;

  return { semantics: value.semantics, ssrcs };
}

function parseCandidates(value: Record<string, unknown>): CandidatesMessage | undefined {
  const candidates = parseList(value.candidates, MAX_CANDIDATES, (item) => {
    return isRecord(item) && isIceCandidate(item.sdpString) ? { sdpString: item.sdpString } : undefined;
  });

  return candidates ? { '@type': 'Candidates', candidates } : undefined;
}

function parseMediaState(value: Record<string, unknown>): MediaStateMessage | undefined {
  const {
    muted, lowBattery = false, videoState, screencastState = 'inactive', videoRotation = 0,
  } = value;
  if (typeof muted !== 'boolean' || typeof lowBattery !== 'boolean') return undefined;
  if (!isVideoState(videoState) || !isVideoState(screencastState)) return undefined;
  if (!isVideoRotation(videoRotation)) return undefined;

  return {
    '@type': 'MediaState', muted, lowBattery, videoState, screencastState, videoRotation,
  };
}

function parseList<T>(value: unknown, maxLength: number, parseItem: (item: unknown) => T | undefined) {
  if (!Array.isArray(value) || value.length > maxLength) return undefined;

  const result: T[] = [];
  for (const item of value) {
    const parsed = parseItem(item);
    if (parsed === undefined) return undefined;

    result.push(parsed);
  }
  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return isLiteralObject(value);
}

function isVideoState(value: unknown): value is P2pVideoState {
  return typeof value === 'string' && VIDEO_STATES.has(value);
}

function isVideoRotation(value: unknown): value is P2pVideoRotation {
  return typeof value === 'number' && VIDEO_ROTATIONS.has(value);
}
