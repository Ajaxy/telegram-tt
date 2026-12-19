import { compareBuffersConstantTime, concat, readUint32BE, writeUint32BE } from '../../../util/encoding/buffer';
import { CTR } from '../../gramjs/crypto/CTR';

import { sha256 } from '../../gramjs/Helpers';

export const CALL_KEY_BYTES = 256;

const SEQ_BYTES = 4;
const MSG_KEY_BYTES = 16;
const MIN_PACKET_BYTES = MSG_KEY_BYTES + SEQ_BYTES + 1;
// Match tgcalls' encrypted-packet limit
const MAX_PACKET_BYTES = 128 * 1024;
const REPLAY_WINDOW = 64;
const KEY_OFFSET = 128;
const KEY_ROLE_SHIFT = 8;
const MSG_KEY_SALT_OFFSET = 88;
const MSG_KEY_SALT_BYTES = 32;

export class PacketCipher {
  private key: Uint8Array;

  private outboundSeq = 0;

  private maxInboundSeq = 0;

  private inboundSeqs = new Set<number>();

  constructor(key: Uint8Array, private isOutgoing: boolean) {
    if (key.length !== CALL_KEY_BYTES) {
      throw new Error(`Call key must be ${CALL_KEY_BYTES} bytes`);
    }

    this.key = key.slice();
  }

  destroy() {
    this.key.fill(0);
  }

  async encrypt(payload: Uint8Array) {
    const plaintext = new Uint8Array(SEQ_BYTES + payload.length);
    writeUint32BE(plaintext, ++this.outboundSeq);
    plaintext.set(payload, SEQ_BYTES);

    const msgKey = await this.computeMsgKey(plaintext, true);
    const { key, iv } = await this.deriveAesKey(msgKey, true);

    return concat(msgKey, new CTR(key, iv).encrypt(plaintext));
  }

  async decrypt(packet: Uint8Array) {
    if (packet.length < MIN_PACKET_BYTES || packet.length > MAX_PACKET_BYTES) {
      return undefined;
    }

    const msgKey = packet.slice(0, MSG_KEY_BYTES);
    const { key, iv } = await this.deriveAesKey(msgKey, false);
    const plaintext = new CTR(key, iv).decrypt(packet.slice(MSG_KEY_BYTES));

    if (!compareBuffersConstantTime(msgKey, await this.computeMsgKey(plaintext, false))) {
      return undefined;
    }

    const seq = readUint32BE(plaintext);
    if (!seq || seq <= this.maxInboundSeq - REPLAY_WINDOW || this.inboundSeqs.has(seq)) {
      return undefined;
    }
    this.markInboundSeq(seq);

    return plaintext.slice(SEQ_BYTES);
  }

  private async computeMsgKey(plaintext: Uint8Array, isOwn: boolean) {
    const offset = MSG_KEY_SALT_OFFSET + this.getKeyOffset(isOwn);
    const hash = await sha256(concat(this.key.slice(offset, offset + MSG_KEY_SALT_BYTES), plaintext));
    return hash.slice(8, 24);
  }

  private async deriveAesKey(msgKey: Uint8Array, isOwn: boolean) {
    const offset = this.getKeyOffset(isOwn);
    const [sha256a, sha256b] = await Promise.all([
      sha256(concat(msgKey, this.key.slice(offset, offset + 36))),
      sha256(concat(this.key.slice(offset + 40, offset + 76), msgKey)),
    ]);

    return {
      key: concat(sha256a.slice(0, 8), sha256b.slice(8, 24), sha256a.slice(24, 32)),
      iv: concat(sha256b.slice(0, 4), sha256a.slice(8, 16), sha256b.slice(24, 28)),
    };
  }

  private getKeyOffset(isOwn: boolean) {
    return KEY_OFFSET + (this.isOutgoing === isOwn ? 0 : KEY_ROLE_SHIFT);
  }

  private markInboundSeq(seq: number) {
    this.inboundSeqs.add(seq);
    if (seq > this.maxInboundSeq) {
      this.maxInboundSeq = seq;
    }

    const minSeq = this.maxInboundSeq - REPLAY_WINDOW;
    this.inboundSeqs.forEach((item) => {
      if (item <= minSeq) {
        this.inboundSeqs.delete(item);
      }
    });
  }
}
