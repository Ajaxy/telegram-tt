import { decodeSignalingMessage, encodeSignalingMessage } from './messageCodec';
import { PacketCipher } from './packetCipher';
import {
  isSctpPacket, SctpAssociation, type SctpTimeouts, type SignalingTimer,
} from './sctpAssociation';

export const MAX_INBOUND_PACKET_BYTES = 1024 * 1024;

export class SignalingChannel<Message = unknown> {
  private cipher: PacketCipher;

  private sctp?: SctpAssociation;

  private onPacket: (packet: Uint8Array<ArrayBuffer>) => void;

  private sendQueue = Promise.resolve();

  private receiveQueue = Promise.resolve();

  private isDestroyed = false;

  constructor({
    key, isOutgoing, shouldUseSctp = true, sctpTimeouts, setTimer, onPacket,
  }: {
    key: Uint8Array;
    isOutgoing: boolean;
    shouldUseSctp?: boolean;
    sctpTimeouts?: SctpTimeouts;
    setTimer: SignalingTimer;
    onPacket: (packet: Uint8Array<ArrayBuffer>) => void;
  }) {
    this.cipher = new PacketCipher(key, isOutgoing);
    this.onPacket = onPacket;
    if (shouldUseSctp) {
      this.sctp = new SctpAssociation({
        isInitiator: isOutgoing, setTimer, onPacket, timeouts: sctpTimeouts,
      });
    }
  }

  destroy() {
    this.isDestroyed = true;
    this.sctp?.destroy();
    this.cipher.destroy();
  }

  // Hashing is asynchronous, so messages are encrypted one at a time to keep their numbers in sending order
  send(message: Message) {
    const result = this.sendQueue.then(async () => {
      if (this.isDestroyed) return;

      const packet = await this.cipher.encrypt(encodeSignalingMessage(message));
      if (this.isDestroyed) return;

      if (this.sctp) {
        this.sctp.send(packet);
      } else {
        this.onPacket(packet);
      }
    });
    this.sendQueue = result.catch(() => undefined);
    return result;
  }

  receive(packet: Uint8Array) {
    const result = this.receiveQueue.then(async () => {
      const messages: unknown[] = [];
      if (this.isDestroyed || packet.length > MAX_INBOUND_PACKET_BYTES) return messages;

      const encryptedMessages = this.sctp && isSctpPacket(packet) ? this.sctp.receive(packet) : [packet];
      for (const encryptedMessage of encryptedMessages) {
        const payload = await this.cipher.decrypt(encryptedMessage);
        const message = payload && !this.isDestroyed ? decodeSignalingMessage(payload) : undefined;
        if (message !== undefined) {
          messages.push(message);
        }
      }
      return messages;
    });
    this.receiveQueue = result.then(() => undefined, () => undefined);
    return result;
  }
}
