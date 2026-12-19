import { DEBUG_CALLS } from '../../../config';
import { logDebugMessage } from '../../../util/debugConsole';
import {
  buffersEqual, concat, copy, readUint32BE, readUint32LE, writeUint32BE, writeUint32LE,
} from '../../../util/encoding/buffer';
import { crc32c } from '../../../util/encoding/crc32c';

export type SignalingTimer = (callback: NoneToVoidFunction, delayMs: number) => NoneToVoidFunction;

export type SctpTimeouts = {
  initMs?: number;
  cookieMs?: number;
  maxBackoffMs?: number;
};

type SctpChunk = {
  type: number;
  flags: number;
  body: Uint8Array;
};

type PeerDataChunk = {
  flags: number;
  body: Uint8Array;
};

type OutstandingData = {
  tsn: number;
  payload: Uint8Array;
  chunk: Uint8Array;
};

type AssociationState = 'closed' | 'cookieWait' | 'cookieEchoed' | 'established';

const PORT = 5000;
const STREAM_ID = 0;
const BINARY_PPID = 53;
const RECEIVE_WINDOW = 0x500000;
const MAX_STREAMS = 0xFFFF;

const CHUNK_DATA = 0;
const CHUNK_INIT = 1;
const CHUNK_INIT_ACK = 2;
const CHUNK_SACK = 3;
const CHUNK_HEARTBEAT = 4;
const CHUNK_HEARTBEAT_ACK = 5;
const CHUNK_ABORT = 6;
const CHUNK_COOKIE_ECHO = 10;
const CHUNK_COOKIE_ACK = 11;
const PARAMETER_STATE_COOKIE = 7;

const DATA_FLAG_END = 0x01;
const DATA_FLAG_BEGIN = 0x02;

const PACKET_HEADER_BYTES = 12;
const CHUNK_HEADER_BYTES = 4;
const DATA_HEADER_BYTES = 12;
const INIT_BODY_BYTES = 16;
const SACK_BODY_BYTES = 12;
const COOKIE_BYTES = 16;
const CHECKSUM_OFFSET = 8;

// A chunk stores its length in 16 bits and dcsctp accepts packets up to 65535 bytes
const MAX_PACKET_BYTES = 0xFFFF;
export const MAX_SCTP_PAYLOAD_BYTES = floor4(MAX_PACKET_BYTES - PACKET_HEADER_BYTES)
  - CHUNK_HEADER_BYTES - DATA_HEADER_BYTES;
// dcsctp fills one MTU with the earliest unacknowledged chunks when the retransmission timer fires
const RETRANSMISSION_PACKET_BYTES = 1191;

const MAX_QUEUED_PAYLOADS = 256;
const MAX_QUEUED_BYTES = 1024 * 1024;
const MAX_PENDING_PEER_DATA_CHUNKS = 256;
const MAX_PENDING_PEER_DATA_BYTES = 1024 * 1024;
const MAX_PENDING_PEER_TSN_GAP = 1024;
// Match tgcalls' encrypted-packet limit
const MAX_REASSEMBLED_BYTES = 128 * 1024;
const MAX_REASSEMBLED_PARTS = 256;

// Match tgcalls' signaling overrides of the dcsctp timers
const DEFAULT_INIT_TIMEOUT_MS = 400;
const DEFAULT_COOKIE_TIMEOUT_MS = 400;
const DEFAULT_MAX_BACKOFF_MS = 750;
const DATA_TIMEOUT_MS = 500;
const MIN_TIMEOUT_MS = 1;
const MAX_TIMEOUT_MS = 60000;

export class SctpAssociation {
  private state: AssociationState = 'closed';

  private localTag = generateUint32();

  private localTsn = generateUint32();

  private localSsn = 0;

  private peerTag?: number;

  private peerCumulativeTsn = 0;

  private cookie?: Uint8Array;

  private handshakePacket?: Uint8Array<ArrayBuffer>;

  private queuedPayloads: Uint8Array[] = [];

  private queuedBytes = 0;

  private outstanding: OutstandingData[] = [];

  private pendingPeerData = new Map<number, PeerDataChunk>();

  private pendingPeerDataSize = 0;

  private reassembly?: Uint8Array[];

  private reassemblySize = 0;

  private canInitiate: boolean;

  private handshakeTimer: BackoffTimer;

  private dataTimer: BackoffTimer;

  private initTimeoutMs: number;

  private cookieTimeoutMs: number;

  private onPacket: (packet: Uint8Array<ArrayBuffer>) => void;

  private isDestroyed = false;

  constructor({
    isInitiator, setTimer, onPacket, timeouts,
  }: {
    isInitiator: boolean;
    setTimer: SignalingTimer;
    onPacket: (packet: Uint8Array<ArrayBuffer>) => void;
    timeouts?: SctpTimeouts;
  }) {
    this.canInitiate = isInitiator;
    this.onPacket = onPacket;
    this.initTimeoutMs = resolveTimeout(timeouts?.initMs, DEFAULT_INIT_TIMEOUT_MS);
    this.cookieTimeoutMs = resolveTimeout(timeouts?.cookieMs, DEFAULT_COOKIE_TIMEOUT_MS);

    const maxBackoffMs = resolveTimeout(timeouts?.maxBackoffMs, DEFAULT_MAX_BACKOFF_MS);
    this.handshakeTimer = new BackoffTimer(setTimer, maxBackoffMs, () => {
      if (this.handshakePacket) this.onPacket(this.handshakePacket);
    });
    this.dataTimer = new BackoffTimer(setTimer, maxBackoffMs, () => this.retransmitData());
  }

  destroy() {
    this.isDestroyed = true;
    this.handshakeTimer.stop();
    this.dataTimer.stop();
    this.handshakePacket = undefined;
    this.queuedPayloads = [];
    this.queuedBytes = 0;
    this.outstanding = [];
    this.clearPeerData();
  }

  send(payload: Uint8Array) {
    if (this.isDestroyed) return;

    if (payload.length > MAX_SCTP_PAYLOAD_BYTES) {
      throw new Error('Signaling message is too large');
    }

    if (this.state === 'established') {
      this.sendData(payload);
      return;
    }

    if (
      this.queuedPayloads.length >= MAX_QUEUED_PAYLOADS
      || this.queuedBytes + payload.length > MAX_QUEUED_BYTES
    ) {
      throw new Error('Signaling queue is full');
    }

    this.queuedPayloads.push(payload);
    this.queuedBytes += payload.length;
    if (this.canInitiate && this.state === 'closed') {
      this.startHandshake();
    }
  }

  receive(packet: Uint8Array) {
    const payloads: Uint8Array[] = [];
    if (this.isDestroyed) return payloads;

    if (!hasValidChecksum(packet)) {
      logSctp('packet dropped: invalid CRC32C', { length: packet.length });
      return payloads;
    }

    const verificationTag = readUint32BE(packet, 4);
    for (const chunk of parseChunks(packet)) {
      if (verificationTag !== (chunk.type === CHUNK_INIT ? 0 : this.localTag)) {
        logSctp('chunk dropped: invalid verification tag', { chunkType: chunk.type, verificationTag });
        continue;
      }

      switch (chunk.type) {
        case CHUNK_INIT:
          this.handleInit(chunk.body);
          break;
        case CHUNK_INIT_ACK:
          this.handleInitAck(chunk.body);
          break;
        case CHUNK_COOKIE_ECHO:
          this.handleCookieEcho(chunk.body);
          break;
        case CHUNK_COOKIE_ACK:
          if (this.state === 'cookieEchoed') this.establish();
          break;
        case CHUNK_DATA:
          payloads.push(...this.handleData(chunk.flags, chunk.body));
          break;
        case CHUNK_SACK:
          this.handleSack(chunk.body);
          break;
        case CHUNK_HEARTBEAT:
          if (this.peerTag !== undefined) {
            this.sendChunk(createChunk(CHUNK_HEARTBEAT_ACK, 0, chunk.body), this.peerTag);
          }
          break;
        case CHUNK_HEARTBEAT_ACK:
          break;
        case CHUNK_ABORT:
          logSctp('ABORT received; restarting association', { bodyLength: chunk.body.length });
          this.restart();
          break;
        default:
          logSctp('chunk ignored: unsupported type', { chunkType: chunk.type });
      }
    }

    return payloads;
  }

  private startHandshake() {
    this.state = 'cookieWait';
    this.sendHandshakePacket(
      createPacket([createChunk(CHUNK_INIT, 0, createInitBody(this.localTag, this.localTsn))], 0),
      this.initTimeoutMs,
    );
  }

  private sendHandshakePacket(packet: Uint8Array<ArrayBuffer>, timeoutMs: number) {
    this.handshakePacket = packet;
    this.onPacket(packet);
    this.handshakeTimer.start(timeoutMs);
  }

  private establish() {
    this.state = 'established';
    this.handshakeTimer.stop();
    this.handshakePacket = undefined;

    const payloads = this.queuedPayloads;
    this.queuedPayloads = [];
    this.queuedBytes = 0;
    payloads.forEach((payload) => this.sendData(payload));
  }

  private requeueOutstanding() {
    this.dataTimer.stop();
    this.queuedPayloads = [...this.outstanding.map(({ payload }) => payload), ...this.queuedPayloads];
    this.queuedBytes = this.queuedPayloads.reduce((total, payload) => total + payload.length, 0);
    this.outstanding = [];
  }

  private restart() {
    this.requeueOutstanding();
    this.state = 'closed';
    this.handshakeTimer.stop();
    this.handshakePacket = undefined;
    this.localTag = generateUint32();
    this.localTsn = generateUint32();
    this.localSsn = 0;
    this.peerTag = undefined;
    this.cookie = undefined;
    this.clearPeerData();

    // The peer has dropped the association, so it will not start a handshake on its own
    this.canInitiate = true;
    if (this.queuedPayloads.length) {
      this.startHandshake();
    }
  }

  private handleInit(body: Uint8Array) {
    if (body.length < INIT_BODY_BYTES) {
      logSctp('INIT ignored: body too short', { bodyLength: body.length });
      return;
    }

    // A repeated INIT gets the cookie issued for the first one, so it cannot change the association
    const peerTag = readUint32BE(body, 0);
    if (!this.cookie || readCookie(this.cookie).peerTag !== peerTag) {
      this.cookie = createCookie(this.localTag, peerTag, this.localTsn, readUint32BE(body, 12));
    }

    const { localTag, localTsn } = readCookie(this.cookie);
    this.sendChunk(createChunk(CHUNK_INIT_ACK, 0, concat(
      createInitBody(localTag, localTsn),
      createParameter(PARAMETER_STATE_COOKIE, this.cookie),
    )), peerTag);
  }

  private handleInitAck(body: Uint8Array) {
    if (this.state !== 'cookieWait') return;

    const cookie = body.length < INIT_BODY_BYTES
      ? undefined
      : findParameter(body.subarray(INIT_BODY_BYTES), PARAMETER_STATE_COOKIE);
    if (!cookie) {
      logSctp('INIT_ACK ignored: missing state cookie', { bodyLength: body.length });
      return;
    }

    this.peerTag = readUint32BE(body, 0);
    this.peerCumulativeTsn = (readUint32BE(body, 12) - 1) >>> 0;
    this.state = 'cookieEchoed';
    this.sendHandshakePacket(
      createPacket([createChunk(CHUNK_COOKIE_ECHO, 0, cookie)], this.peerTag),
      this.cookieTimeoutMs,
    );
  }

  private handleCookieEcho(echoedCookie: Uint8Array) {
    if (!this.cookie || !buffersEqual(echoedCookie, this.cookie)) {
      logSctp('COOKIE_ECHO ignored: invalid cookie', { cookieLength: echoedCookie.length });
      return;
    }

    const { peerTag, localTsn, peerInitialTsn } = readCookie(this.cookie);
    const isEstablished = this.state === 'established';
    if (isEstablished && peerTag === this.peerTag) {
      this.sendChunk(createChunk(CHUNK_COOKIE_ACK, 0, new Uint8Array(0)), peerTag);
      return;
    }

    if (isEstablished) {
      this.requeueOutstanding();
    }
    this.peerTag = peerTag;
    this.peerCumulativeTsn = (peerInitialTsn - 1) >>> 0;
    this.localTsn = localTsn;
    this.localSsn = 0;
    this.clearPeerData();

    this.sendChunk(createChunk(CHUNK_COOKIE_ACK, 0, new Uint8Array(0)), peerTag);
    this.establish();
  }

  private sendData(payload: Uint8Array) {
    const body = new Uint8Array(DATA_HEADER_BYTES + payload.length);
    const bodyView = new DataView(body.buffer);
    const tsn = this.localTsn;
    this.localTsn = (tsn + 1) >>> 0;
    bodyView.setUint32(0, tsn, false);
    bodyView.setUint16(4, STREAM_ID, false);
    bodyView.setUint16(6, this.localSsn, false);
    this.localSsn = (this.localSsn + 1) & 0xFFFF;
    bodyView.setUint32(8, BINARY_PPID, false);
    body.set(payload, DATA_HEADER_BYTES);

    const chunk = createChunk(CHUNK_DATA, DATA_FLAG_BEGIN | DATA_FLAG_END, body);
    this.outstanding.push({ tsn, payload, chunk });
    this.sendChunk(chunk, this.peerTag!);
    if (!this.dataTimer.isRunning) {
      this.dataTimer.start(DATA_TIMEOUT_MS);
    }
  }

  private retransmitData() {
    const chunks: Uint8Array[] = [];
    let packetBytes = PACKET_HEADER_BYTES;
    for (const { chunk } of this.outstanding) {
      if (chunks.length && packetBytes + chunk.length > RETRANSMISSION_PACKET_BYTES) break;

      chunks.push(chunk);
      packetBytes += chunk.length;
    }

    if (chunks.length) {
      this.onPacket(createPacket(chunks, this.peerTag!));
    }
  }

  private handleSack(body: Uint8Array) {
    if (body.length < SACK_BODY_BYTES) {
      logSctp('SACK ignored: body too short', { bodyLength: body.length });
      return;
    }

    if (this.state === 'cookieEchoed') {
      this.establish();
    }
    if (!this.outstanding.length) return;

    const acknowledgedCount = ((readUint32BE(body, 0) - this.outstanding[0].tsn) >>> 0) + 1;
    if (acknowledgedCount > this.outstanding.length) return;

    this.outstanding.splice(0, acknowledgedCount);
    if (this.outstanding.length) {
      this.dataTimer.start(DATA_TIMEOUT_MS);
    } else {
      this.dataTimer.stop();
    }
  }

  private handleData(flags: number, body: Uint8Array) {
    if (body.length < DATA_HEADER_BYTES) {
      logSctp('DATA ignored: body too short', { bodyLength: body.length });
      return [];
    }

    if (this.state === 'cookieEchoed') {
      this.establish();
    }
    if (this.state !== 'established') {
      logSctp('DATA ignored: association is not established', { state: this.state });
      return [];
    }

    const bodyView = new DataView(body.buffer, body.byteOffset, body.byteLength);
    const tsn = bodyView.getUint32(0, false);
    const streamId = bodyView.getUint16(4, false);
    const ppid = bodyView.getUint32(8, false);
    if (streamId !== STREAM_ID || ppid !== BINARY_PPID) {
      logSctp('DATA ignored: unsupported stream or PPID', { streamId, ppid });
      return [];
    }

    const expectedTsn = this.getNextPeerTsn();
    if (tsn !== expectedTsn) {
      if (isTsnAfter(tsn, expectedTsn)) {
        this.bufferPeerData(tsn, flags, body, expectedTsn);
      } else {
        logSctp('DATA ignored: duplicate TSN', { tsn, expectedTsn });
      }
      this.sendSack();
      return [];
    }

    const payloads: Uint8Array[] = [];
    let chunk: PeerDataChunk | undefined = { flags, body };
    while (chunk) {
      const payload = this.readDataPayload(chunk);
      if (payload) {
        payloads.push(payload);
      }

      const nextTsn = this.getNextPeerTsn();
      chunk = this.pendingPeerData.get(nextTsn);
      if (chunk) {
        this.pendingPeerDataSize -= chunk.body.length;
        this.pendingPeerData.delete(nextTsn);
      }
    }

    this.sendSack();
    return payloads;
  }

  private readDataPayload({ flags, body }: PeerDataChunk) {
    this.peerCumulativeTsn = this.getNextPeerTsn();

    const userData = body.slice(DATA_HEADER_BYTES);
    const isBegin = Boolean(flags & DATA_FLAG_BEGIN);
    const isEnd = Boolean(flags & DATA_FLAG_END);
    if (isBegin && isEnd) {
      return userData;
    }

    if (isBegin) {
      this.reassembly = [];
      this.reassemblySize = 0;
    }

    if (!this.reassembly) {
      logSctp('DATA ignored: missing reassembly start', { flags });
      return undefined;
    }

    this.reassemblySize += userData.length;
    if (this.reassemblySize > MAX_REASSEMBLED_BYTES || this.reassembly.length >= MAX_REASSEMBLED_PARTS) {
      logSctp('DATA ignored: message is too large', { size: this.reassemblySize, parts: this.reassembly.length });
      this.reassembly = undefined;
      return undefined;
    }

    this.reassembly.push(userData);
    if (!isEnd) {
      return undefined;
    }

    const result = concat(...this.reassembly);
    this.reassembly = undefined;
    return result;
  }

  private getNextPeerTsn() {
    return (this.peerCumulativeTsn + 1) >>> 0;
  }

  private bufferPeerData(tsn: number, flags: number, body: Uint8Array, expectedTsn: number) {
    if (this.pendingPeerData.has(tsn)) return;

    if (
      ((tsn - expectedTsn) >>> 0) > MAX_PENDING_PEER_TSN_GAP
      || this.pendingPeerData.size >= MAX_PENDING_PEER_DATA_CHUNKS
      || this.pendingPeerDataSize + body.length > MAX_PENDING_PEER_DATA_BYTES
    ) {
      logSctp('DATA ignored: TSN gap buffer full', { tsn, expectedTsn, pendingCount: this.pendingPeerData.size });
      return;
    }

    this.pendingPeerData.set(tsn, { flags, body });
    this.pendingPeerDataSize += body.length;
  }

  private clearPeerData() {
    this.pendingPeerData.clear();
    this.pendingPeerDataSize = 0;
    this.reassembly = undefined;
  }

  private sendSack() {
    const body = new Uint8Array(SACK_BODY_BYTES);
    writeUint32BE(body, this.peerCumulativeTsn, 0);
    writeUint32BE(body, RECEIVE_WINDOW, 4);
    this.sendChunk(createChunk(CHUNK_SACK, 0, body), this.peerTag!);
  }

  private sendChunk(chunk: Uint8Array, verificationTag: number) {
    this.onPacket(createPacket([chunk], verificationTag));
  }
}

class BackoffTimer {
  private cancel?: NoneToVoidFunction;

  private baseMs = 0;

  private expirationCount = 0;

  constructor(
    private setTimer: SignalingTimer,
    private maxBackoffMs: number,
    private onExpire: NoneToVoidFunction,
  ) {}

  get isRunning() {
    return Boolean(this.cancel);
  }

  start(baseMs: number) {
    this.stop();
    this.baseMs = baseMs;
    this.expirationCount = 0;
    this.schedule();
  }

  stop() {
    this.cancel?.();
    this.cancel = undefined;
  }

  private schedule() {
    const delayMs = Math.min(this.baseMs * 2 ** this.expirationCount, this.maxBackoffMs);
    this.cancel = this.setTimer(() => {
      this.expirationCount++;
      this.schedule();
      this.onExpire();
    }, delayMs);
  }
}

export function isSctpPacket(packet: Uint8Array) {
  if (packet.length < PACKET_HEADER_BYTES) {
    return false;
  }

  const packetView = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
  return packetView.getUint16(0, false) === PORT && packetView.getUint16(2, false) === PORT;
}

function resolveTimeout(value: number | undefined, defaultValue: number) {
  return value !== undefined && value >= MIN_TIMEOUT_MS && value <= MAX_TIMEOUT_MS ? value : defaultValue;
}

function createPacket(chunks: Uint8Array[], verificationTag: number) {
  const packet = concat(new Uint8Array(PACKET_HEADER_BYTES), ...chunks);
  const packetView = new DataView(packet.buffer);
  packetView.setUint16(0, PORT, false);
  packetView.setUint16(2, PORT, false);
  packetView.setUint32(4, verificationTag, false);
  writeUint32LE(packet, computeChecksum(packet), CHECKSUM_OFFSET);
  return packet;
}

function createChunk(type: number, flags: number, body: Uint8Array) {
  const length = CHUNK_HEADER_BYTES + body.length;
  const chunk = new Uint8Array(align4(length));
  chunk[0] = type;
  chunk[1] = flags;
  new DataView(chunk.buffer).setUint16(2, length, false);
  chunk.set(body, CHUNK_HEADER_BYTES);
  return chunk;
}

function createInitBody(tag: number, initialTsn: number) {
  const body = new Uint8Array(INIT_BODY_BYTES);
  const bodyView = new DataView(body.buffer);
  bodyView.setUint32(0, tag, false);
  bodyView.setUint32(4, RECEIVE_WINDOW, false);
  bodyView.setUint16(8, MAX_STREAMS, false);
  bodyView.setUint16(10, MAX_STREAMS, false);
  bodyView.setUint32(12, initialTsn, false);
  return body;
}

function createCookie(localTag: number, peerTag: number, localTsn: number, peerInitialTsn: number) {
  const cookie = new Uint8Array(COOKIE_BYTES);
  writeUint32BE(cookie, localTag, 0);
  writeUint32BE(cookie, peerTag, 4);
  writeUint32BE(cookie, localTsn, 8);
  writeUint32BE(cookie, peerInitialTsn, 12);
  return cookie;
}

function readCookie(cookie: Uint8Array) {
  return {
    localTag: readUint32BE(cookie, 0),
    peerTag: readUint32BE(cookie, 4),
    localTsn: readUint32BE(cookie, 8),
    peerInitialTsn: readUint32BE(cookie, 12),
  };
}

function createParameter(type: number, value: Uint8Array) {
  const length = CHUNK_HEADER_BYTES + value.length;
  const parameter = new Uint8Array(align4(length));
  const parameterView = new DataView(parameter.buffer);
  parameterView.setUint16(0, type, false);
  parameterView.setUint16(2, length, false);
  parameter.set(value, CHUNK_HEADER_BYTES);
  return parameter;
}

function findParameter(parameters: Uint8Array, type: number) {
  const parametersView = new DataView(parameters.buffer, parameters.byteOffset, parameters.byteLength);
  let offset = 0;
  while (offset + CHUNK_HEADER_BYTES <= parameters.length) {
    const parameterType = parametersView.getUint16(offset, false);
    const length = parametersView.getUint16(offset + 2, false);
    if (length < CHUNK_HEADER_BYTES || offset + length > parameters.length) {
      return undefined;
    }

    if (parameterType === type) {
      return parameters.slice(offset + CHUNK_HEADER_BYTES, offset + length);
    }

    offset += align4(length);
  }

  return undefined;
}

function parseChunks(packet: Uint8Array) {
  const chunks: SctpChunk[] = [];
  const packetView = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
  let offset = PACKET_HEADER_BYTES;
  while (offset + CHUNK_HEADER_BYTES <= packet.length) {
    const length = packetView.getUint16(offset + 2, false);
    if (length < CHUNK_HEADER_BYTES || offset + length > packet.length) {
      break;
    }

    chunks.push({
      type: packet[offset],
      flags: packet[offset + 1],
      body: packet.slice(offset + CHUNK_HEADER_BYTES, offset + length),
    });
    offset += align4(length);
  }

  return chunks;
}

function hasValidChecksum(packet: Uint8Array) {
  return isSctpPacket(packet) && readUint32LE(packet, CHECKSUM_OFFSET) === computeChecksum(packet);
}

function align4(value: number) {
  return (value + 3) & ~3;
}

function floor4(value: number) {
  return value & ~3;
}

function generateUint32() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

function isTsnAfter(tsn: number, expectedTsn: number) {
  return ((tsn - expectedTsn) >>> 0) < 0x80000000;
}

function computeChecksum(packet: Uint8Array) {
  const buffer = copy(packet);
  writeUint32LE(buffer, 0, CHECKSUM_OFFSET);
  return crc32c(buffer);
}

function logSctp<Data extends object>(message: string, data: Data) {
  if (!DEBUG_CALLS) {
    return;
  }

  logDebugMessage('debug', `[PhoneCall][SCTP] ${message}`, data);
}
