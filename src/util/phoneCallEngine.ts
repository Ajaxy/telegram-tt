import type {
  ApiUpdatePhoneCallConnectionState, ApiUpdatePhoneCallLocalMedia, ApiUpdatePhoneCallMediaState,
} from '../api/types';
import type { P2pVideoSource } from '../lib/calls/p2p/mediaController';
import type { P2pMessage } from '../lib/calls/p2p/messages';
import type { P2pCallState, P2pCallStreams } from '../lib/calls/p2p/p2pCall';
import type { ApiPhoneCallConnection } from '../lib/vibecalls';

import { P2pCall } from '../lib/calls/p2p/p2pCall';
import { reportActivity } from './passcode/autolock';
import { getIsPhoneCallEnded, markPhoneCallEnded } from './phoneCallEnded';

type EngineUpdate = ApiUpdatePhoneCallConnectionState | ApiUpdatePhoneCallMediaState | ApiUpdatePhoneCallLocalMedia;

export type PhoneCallEngineOptions = {
  callId: string;
  isOutgoing: boolean;
  isVideo?: boolean;
  isP2pAllowed?: boolean;
  connections: ApiPhoneCallConnection[];
  audio: HTMLAudioElement;
  onMessage: (message: P2pMessage) => void;
  onUpdate: (update: EngineUpdate) => void;
};

type Engine = {
  callId: string;
  call: P2pCall;
  activityTimer?: number;
  lastState?: P2pCallState;
  lastStreams: P2pCallStreams;
  audio: HTMLAudioElement;
  onUpdate: PhoneCallEngineOptions['onUpdate'];
};

// Shorter than any time of inactivity the app locks after
const ACTIVITY_REPORT_INTERVAL_MS = 10000;

let engine: Engine | undefined;

// The engine exists before the call is activated in the worker, so that the first messages have a receiver
export function createPhoneCallEngine({
  callId, isOutgoing, isVideo, isP2pAllowed, connections, audio, onMessage, onUpdate,
}: PhoneCallEngineOptions) {
  // A call can end while its start is still waiting for the API
  if (getIsPhoneCallEnded(callId)) return;

  stopPhoneCallEngine();

  const call = new P2pCall({
    isOutgoing,
    isVideo,
    iceServers: buildIceServers(connections, Boolean(isP2pAllowed)),
    iceTransportPolicy: isP2pAllowed ? 'all' : 'relay',
    setTimer: (callback, delayMs) => {
      const timeoutId = window.setTimeout(callback, delayMs);
      return () => window.clearTimeout(timeoutId);
    },
    onMessage: (message) => {
      if (engine?.call === call) onMessage(message);
    },
    onStateChange: (state) => {
      if (engine?.call === call) handleStateChange(engine, state);
    },
  });
  engine = {
    callId, call, lastStreams: {}, audio, onUpdate,
  };
}

export async function startPhoneCallEngine(callId: string) {
  if (engine?.callId !== callId) return;

  // A call needs no input from the user to go on. The reports begin with the watchdog that ends a call without
  // a connection, so they cannot outlive it.
  reportActivity();
  engine.activityTimer = window.setInterval(reportActivity, ACTIVITY_REPORT_INTERVAL_MS);
  await engine.call.start();
}

export function receivePhoneCallMessage(callId: string, message: unknown) {
  if (engine?.callId !== callId) return;

  engine.call.receiveMessage(message);
}

export function stopPhoneCallEngine(callId?: string) {
  const endedCallId = callId ?? engine?.callId;
  if (endedCallId !== undefined) markPhoneCallEnded(endedCallId);
  if (!engine || (callId !== undefined && engine.callId !== callId)) return;

  const { call, audio, activityTimer } = engine;
  engine = undefined;
  window.clearInterval(activityTimer);
  call.destroy();
  window.removeEventListener('pointerdown', playRemoteAudio);
  audio.pause();
  // eslint-disable-next-line no-null/no-null
  audio.srcObject = null;
}

export function getPhoneCallEngineCallId() {
  return engine?.callId;
}

export function getPhoneCallStreams() {
  return engine?.lastStreams;
}

export function getPhoneCallLocalMedia() {
  return engine?.lastState?.local;
}

export function setPhoneCallMuted(isMuted: boolean) {
  return engine?.call.setMuted(isMuted);
}

export async function setPhoneCallVideoSource(source: P2pVideoSource) {
  try {
    await engine?.call.setVideoSource(source);
    return true;
  } catch {
    return false;
  }
}

export async function switchPhoneCallCamera() {
  try {
    await engine?.call.switchCamera();
  } catch {
    // The other camera is unavailable: the current one stays
  }
}

function handleStateChange(current: Engine, state: P2pCallState) {
  const {
    lastState, lastStreams, audio, onUpdate,
  } = current;
  const streams = current.call.getStreams();
  const hasNewStreams = streams.remoteVideo !== lastStreams.remoteVideo || streams.ownVideo !== lastStreams.ownVideo;
  current.lastState = state;
  current.lastStreams = streams;

  if (streams.remoteAudio !== lastStreams.remoteAudio) {
    // eslint-disable-next-line no-null/no-null
    audio.srcObject = streams.remoteAudio ?? null;
    playRemoteAudio();
  }

  if (state.connection !== lastState?.connection) {
    onUpdate({ '@type': 'updatePhoneCallConnectionState', connectionState: state.connection });
  }

  const { local, remote } = state;
  if (remote && (remote !== lastState?.remote || hasNewStreams)) {
    onUpdate({ '@type': 'updatePhoneCallMediaState', ...remote });
  }

  const lastLocal = lastState?.local;
  if (local.isMuted !== lastLocal?.isMuted || local.videoSource !== lastLocal.videoSource || hasNewStreams) {
    onUpdate({ '@type': 'updatePhoneCallLocalMedia', localMedia: local });
  }
}

// The element is woken up by the press that starts the call; if the browser still refuses, the next press retries
function playRemoteAudio() {
  window.removeEventListener('pointerdown', playRemoteAudio);
  const audio = engine?.audio;
  if (!audio?.srcObject) return;

  audio.play().catch(() => {
    if (engine?.audio === audio) window.addEventListener('pointerdown', playRemoteAudio, { once: true });
  });
}

function buildIceServers(connections: ApiPhoneCallConnection[], isP2pAllowed: boolean) {
  const servers: RTCIceServer[] = [];

  connections.forEach(({
    ip, ipv6, port, username, password, isTurn, isStun,
  }) => {
    const hosts = ipv6 ? [ip, ipv6] : [ip];
    const urls = [
      ...(isTurn ? hosts.map((host) => buildIceServerUrl('turn', host, port)) : []),
      ...(isStun && isP2pAllowed ? hosts.map((host) => buildIceServerUrl('stun', host, port)) : []),
    ];
    if (urls.length) servers.push({ urls, username, credential: password });
  });

  return servers;
}

function buildIceServerUrl(protocol: 'stun' | 'turn', host: string, port: number) {
  const formattedHost = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
  return `${protocol}:${formattedHost}:${port}`;
}
