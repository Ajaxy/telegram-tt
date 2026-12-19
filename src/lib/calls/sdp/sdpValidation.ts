const UINT32_MAX = 0xFFFFFFFF;
const MIN_ICE_UFRAG_LENGTH = 4;
const MIN_ICE_PWD_LENGTH = 22;
const MAX_ICE_TOKEN_LENGTH = 256;
const MAX_NAME_LENGTH = 32;
const MAX_VALUE_LENGTH = 256;
const MAX_CANDIDATE_LENGTH = 512;
const MAX_CANDIDATE_EXTENSIONS = 16;
const MAX_PORT = 65535;
const MAX_PAYLOAD_TYPE_ID = 127;
const MAX_CLOCKRATE = 384000;
const MAX_CHANNELS = 8;
const MAX_EXTENSION_ID = 255;
const CANDIDATE_PREFIX = 'candidate:';
const CANDIDATE_COMPONENT = '1';

const FINGERPRINT_BYTES = new Map([
  ['sha-1', 20],
  ['sha-224', 28],
  ['sha-256', 32],
  ['sha-384', 48],
  ['sha-512', 64],
]);

const DTLS_SETUPS = new Set(['actpass', 'active', 'passive']);
const SSRC_GROUP_SEMANTICS = new Set(['FID', 'SIM', 'FEC-FR']);
const CANDIDATE_TRANSPORTS = new Set(['udp', 'tcp']);
const CANDIDATE_TYPES = new Set(['host', 'srflx', 'prflx', 'relay']);

const DECIMAL_UINT = /^[1-9]\d{0,9}$/;
const ICE_CHARS = /^[A-Za-z0-9+/]+$/;
const CODEC_NAME = /^[A-Za-z0-9.-]+$/;
const FEEDBACK_TOKEN = /^[A-Za-z0-9-]*$/;
const VISIBLE_CHARS = /^[\x21-\x7E]+$/;
// Visible characters without `;`, which separates parameters in `a=fmtp`
const CODEC_PARAMETER = /^[\x21-\x3A\x3C-\x7E]*$/;
const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
const IPV6 = /^(?=.*:)[0-9A-Fa-f:.]{2,45}$/;
const MDNS_NAME = /^[A-Za-z0-9-]{1,64}\.local$/;

export function parseUint32(value: unknown) {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= 1 && value <= UINT32_MAX ? value : undefined;
  }

  if (typeof value !== 'string' || !DECIMAL_UINT.test(value)) return undefined;

  const parsed = Number(value);
  return parsed <= UINT32_MAX ? parsed : undefined;
}

export function isPayloadTypeId(value: unknown): value is number {
  return isIntegerInRange(value, 0, MAX_PAYLOAD_TYPE_ID);
}

export function isClockrate(value: unknown): value is number {
  return isIntegerInRange(value, 1, MAX_CLOCKRATE);
}

export function isChannelCount(value: unknown): value is number {
  return isIntegerInRange(value, 0, MAX_CHANNELS);
}

export function isExtensionId(value: unknown): value is number {
  return isIntegerInRange(value, 1, MAX_EXTENSION_ID);
}

export function isIceUfrag(value: unknown): value is string {
  return isIceToken(value, MIN_ICE_UFRAG_LENGTH);
}

export function isIcePwd(value: unknown): value is string {
  return isIceToken(value, MIN_ICE_PWD_LENGTH);
}

export function isFingerprint(hash: unknown, value: unknown) {
  if (typeof hash !== 'string' || typeof value !== 'string') return false;

  const byteCount = FINGERPRINT_BYTES.get(hash.toLowerCase());
  return byteCount !== undefined && new RegExp(`^(?:[0-9A-Fa-f]{2}:){${byteCount - 1}}[0-9A-Fa-f]{2}$`).test(value);
}

export function isDtlsSetup(value: unknown): value is string {
  return typeof value === 'string' && DTLS_SETUPS.has(value);
}

export function isSsrcGroupSemantics(value: unknown): value is string {
  return typeof value === 'string' && SSRC_GROUP_SEMANTICS.has(value);
}

export function isCodecName(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_NAME_LENGTH && CODEC_NAME.test(value);
}

export function isFeedbackToken(value: unknown, isEmptyAllowed?: boolean): value is string {
  return typeof value === 'string'
    && (isEmptyAllowed || value.length > 0) && value.length <= MAX_NAME_LENGTH
    && FEEDBACK_TOKEN.test(value);
}

export function isCodecParameter(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_VALUE_LENGTH && CODEC_PARAMETER.test(value);
}

export function isExtensionUri(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_VALUE_LENGTH && VISIBLE_CHARS.test(value);
}

// https://www.rfc-editor.org/rfc/rfc8839#section-5.1
export function isIceCandidate(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > MAX_CANDIDATE_LENGTH || !value.startsWith(CANDIDATE_PREFIX)) {
    return false;
  }

  const [foundation, component, transport, priority, address, port, typ, type, ...extensions] = value
    .slice(CANDIDATE_PREFIX.length).split(' ');
  if (
    !foundation || foundation.length > MAX_NAME_LENGTH || !ICE_CHARS.test(foundation)
    || component !== CANDIDATE_COMPONENT
    || !transport || !CANDIDATE_TRANSPORTS.has(transport.toLowerCase())
    || parseUint32(priority) === undefined
    || !address || !isCandidateAddress(address)
    || !isPort(port)
    || typ !== 'typ' || !CANDIDATE_TYPES.has(type)
    || extensions.length % 2 || extensions.length > MAX_CANDIDATE_EXTENSIONS * 2
  ) {
    return false;
  }

  return extensions.every((token) => VISIBLE_CHARS.test(token));
}

function isIntegerInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function isIceToken(value: unknown, minLength: number): value is string {
  return typeof value === 'string'
    && value.length >= minLength && value.length <= MAX_ICE_TOKEN_LENGTH
    && ICE_CHARS.test(value);
}

function isCandidateAddress(value: string) {
  return IPV4.test(value) || IPV6.test(value) || MDNS_NAME.test(value);
}

function isPort(value?: string) {
  return value !== undefined && /^\d{1,5}$/.test(value) && Number(value) >= 1 && Number(value) <= MAX_PORT;
}
