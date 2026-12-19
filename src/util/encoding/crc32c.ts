const POLYNOMIAL = 0x82F63B78;
const BYTE_VALUE_COUNT = 256;
const BITS_IN_BYTE = 8;

let table: Uint32Array | undefined;

// CRC-32C (Castagnoli); the plain CRC-32 elsewhere in the codebase uses a different polynomial
export function crc32c(data: Uint8Array) {
  if (!table) {
    table = new Uint32Array(BYTE_VALUE_COUNT);

    for (let i = 0; i < BYTE_VALUE_COUNT; i++) {
      let value = i;

      for (let bit = 0; bit < BITS_IN_BYTE; bit++) {
        value = value & 1 ? (value >>> 1) ^ POLYNOMIAL : value >>> 1;
      }

      table[i] = value >>> 0;
    }
  }

  let crc = 0xFFFFFFFF;

  for (const byte of data) {
    crc = (crc >>> 8) ^ table[(crc ^ byte) & 0xFF];
  }

  return (crc ^ 0xFFFFFFFF) >>> 0;
}
