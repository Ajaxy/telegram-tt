import type { P2pVideoSource } from '../../lib/calls/p2p/mediaController';
import type { P2pVideoRotation, P2pVideoState } from '../../lib/calls/p2p/messages';
import type {
  ApiCallProtocol, ApiPhoneCallConnection,
  GroupCallConnectionState,
  GroupCallParticipant,
} from '../../lib/vibecalls';
export type ApiPhoneCallConfig = {
  shouldUseSctp?: boolean;
  sctpInitTimeoutMs?: number;
  sctpCookieTimeoutMs?: number;
  sctpMaxBackoffMs?: number;
};

export type ApiPhoneCallCustomParameters = ApiPhoneCallConfig;

export interface ApiGroupCall {
  chatId?: string;
  isLoaded?: boolean;
  id: string;
  accessHash: string;
  joinMuted?: true;
  canChangeJoinMuted?: true;
  canStartVideo?: true;
  joinDateAsc?: true;
  scheduleStartSubscribed?: true;
  participantsCount: number;
  params?: any;
  title?: string;
  streamDcId?: number;
  recordStartDate?: number;
  scheduleDate?: number;
  version: number;
  inviteHash?: string;

  nextOffset?: string;
  localSource?: number;
  localJoinAsId?: string;
  participants: Record<string, GroupCallParticipant>;
  connectionState: GroupCallConnectionState;
  isSpeakerDisabled?: boolean;
}

export type ApiPhoneCallLocalMedia = {
  isMuted: boolean;
  videoSource: P2pVideoSource;
};

export interface ApiPhoneCall {
  state?: 'active' | 'waiting' | 'discarded' | 'requested' | 'accepted' | 'requesting';
  isConnected?: boolean;
  isReconnecting?: boolean;
  id: string;
  accessHash?: string;
  adminId?: string;
  participantId?: string;
  isVideo?: boolean;
  isP2pAllowed?: boolean;
  date?: number;
  receiveDate?: number;
  connectedDate?: number;
  p2pAllowed?: boolean;
  connections?: ApiPhoneCallConnection[];
  protocol?: ApiCallProtocol;
  needRating?: boolean;
  needDebug?: boolean;
  reason?: 'missed' | 'disconnect' | 'hangup' | 'busy';
  duration?: number;
  customParameters?: ApiPhoneCallCustomParameters;
  // The tab of this session that requested or accepted the call and therefore drives its key exchange
  ownerTabId?: number;

  emojis?: string;
  gA?: number[];
  gB?: number[];
  pLast?: number[];
  randomLast?: number[];
  gAOrB?: number[];
  gAHash?: number[];
  keyFingerprint?: string;

  // The peer's media
  isMuted?: boolean;
  videoState?: P2pVideoState;
  videoRotation?: P2pVideoRotation;
  screencastState?: P2pVideoState;
  isBatteryLow?: boolean;

  localMedia?: ApiPhoneCallLocalMedia;
}

export type ApiPhoneCallDiscardReason = 'missed' | 'disconnect' | 'hangup' | 'busy';
