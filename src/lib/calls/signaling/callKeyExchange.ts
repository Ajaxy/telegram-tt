import { compareBuffersConstantTime, concat } from '../../../util/encoding/buffer';
import { SecurityError } from '../../gramjs/errors';

import {
  DH_PRIME_BYTES,
  generateDhPrivateExponent,
  modExp,
  readBigIntFromBuffer,
  readBufferFromBigInt,
  sha1,
  sha256,
  validateDhParameters,
  validateDhPublicValue,
} from '../../gramjs/Helpers';

const SHA256_HASH_BYTES = 32;
const FINGERPRINT_BYTES = 8;
const EMOJI_PART_BYTES = 8;

type CallDhConfig = {
  p: Uint8Array;
  g: number;
  random: Uint8Array;
};

type CallEmojiTable = {
  data: Uint16Array;
  offsets: number[];
};

export class CallKeyExchange {
  private prime?: bigint;

  private privateExponent?: bigint;

  private gA?: bigint;

  private gAHash?: Uint8Array;

  private key?: Uint8Array;

  private keyFingerprint?: string;

  private isConfirmationStarted = false;

  private isKeyVerified = false;

  constructor(private isOutgoing: boolean) {}

  destroy() {
    this.key?.fill(0);
    this.key = undefined;
    this.privateExponent = undefined;
    this.isKeyVerified = false;
  }

  async requestCall({ p, g, random }: CallDhConfig) {
    const prime = validateDhParameters(p, g);
    const privateExponent = generateDhPrivateExponent(prime, random);

    const gA = modExp(BigInt(g), privateExponent, prime);
    validateDhPublicValue(gA, prime, 'g_a');

    this.gA = gA;
    this.prime = prime;
    this.privateExponent = privateExponent;

    return sha256(readBufferFromBigInt(gA, DH_PRIME_BYTES, false));
  }

  acceptCall({ p, g, random }: CallDhConfig, gAHash: Uint8Array) {
    if (gAHash.length !== SHA256_HASH_BYTES) {
      throw new SecurityError('Invalid phone call gA hash');
    }

    // The commitment is pinned before `g_b` is revealed, so later updates cannot replace it
    this.gAHash = gAHash.slice();

    const prime = validateDhParameters(p, g);
    const privateExponent = generateDhPrivateExponent(prime, random);

    const gB = modExp(BigInt(g), privateExponent, prime);
    validateDhPublicValue(gB, prime, 'g_b');

    this.prime = prime;
    this.privateExponent = privateExponent;

    return readBufferFromBigInt(gB, DH_PRIME_BYTES, false);
  }

  async confirmCall({
    peerValue,
    emojiTable,
    expectedKeyFingerprint,
  }: {
    peerValue: Uint8Array;
    emojiTable: CallEmojiTable;
    expectedKeyFingerprint?: string;
  }) {
    if (!this.privateExponent || !this.prime) {
      throw new Error('Values not set');
    }

    // Each call derives exactly one key; re-keying after users compare emojis enables a MITM
    if (this.isConfirmationStarted) {
      throw new SecurityError('Phone call key exchange is already started');
    }
    this.isConfirmationStarted = true;

    const peerPublicValue = readBigIntFromBuffer(peerValue, false);
    if (this.isOutgoing) {
      validateDhPublicValue(peerPublicValue, this.prime, 'g_b');
    } else {
      if (expectedKeyFingerprint === undefined) {
        throw new SecurityError('Missing phone call key fingerprint');
      }

      if (!compareBuffersConstantTime(await sha256(peerValue), this.gAHash!)) {
        throw new SecurityError('Phone call gA hash mismatch');
      }
      validateDhPublicValue(peerPublicValue, this.prime, 'g_a');
    }

    const key = readBufferFromBigInt(modExp(peerPublicValue, this.privateExponent, this.prime), DH_PRIME_BYTES, false);
    const keyHash = await sha1(key);
    const keyFingerprint = readBigIntFromBuffer(keyHash.slice(-FINGERPRINT_BYTES), true, true).toString();

    if (expectedKeyFingerprint !== undefined && keyFingerprint !== expectedKeyFingerprint) {
      throw new SecurityError('Phone call key fingerprint mismatch');
    }

    // Emojis come from `g_a` exactly as the caller sent it: native callers do not pad a shorter value
    const gA = this.isOutgoing ? readBufferFromBigInt(this.gA!, DH_PRIME_BYTES, false) : peerValue;
    const emojis = await generateEmojiFingerprint(key, gA, emojiTable);

    this.key = key;
    this.keyFingerprint = keyFingerprint;
    this.isKeyVerified = expectedKeyFingerprint !== undefined;

    return { gA, keyFingerprint, emojis };
  }

  verifyKeyFingerprint(expectedKeyFingerprint: string) {
    if (!this.keyFingerprint) {
      throw new SecurityError('Phone call key fingerprint is not set');
    }

    if (this.keyFingerprint !== expectedKeyFingerprint) {
      throw new SecurityError('Phone call key fingerprint mismatch');
    }

    this.isKeyVerified = true;
  }

  getVerifiedKey() {
    return this.isKeyVerified ? this.key : undefined;
  }
}

async function generateEmojiFingerprint(key: Uint8Array, gA: Uint8Array, { data, offsets }: CallEmojiTable) {
  const hash = await sha256(concat(key, gA));
  const emojiCount = BigInt(offsets.length - 1);
  const emojis: string[] = [];
  for (let partOffset = 0; partOffset < hash.length; partOffset += EMOJI_PART_BYTES) {
    const part = readBigIntFromBuffer(hash.subarray(partOffset, partOffset + EMOJI_PART_BYTES), false);
    const index = Number((part & 0x7FFFFFFFFFFFFFFFn) % emojiCount);
    emojis.push(String.fromCharCode(...data.subarray(offsets[index], offsets[index + 1])));
  }
  return emojis.join('');
}
