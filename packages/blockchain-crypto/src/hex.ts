/** Hex helpers. All hex in Nexora is lowercase and unprefixed. */

const HEX_PATTERN = /^(?:[0-9a-f]{2})*$/;
const DIGEST_PATTERN = /^[0-9a-f]{64}$/;

/** A SHA-256 digest, as every hash and id field in Nexora is encoded. */
export function isHexDigest(value: string): boolean {
  return DIGEST_PATTERN.test(value);
}

export function toHex(bytes: Uint8Array): string {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('hex');
}

export function isHex(value: string): boolean {
  return HEX_PATTERN.test(value);
}

export function hexToBytes(value: string): Uint8Array {
  if (!isHex(value)) {
    throw new TypeError('expected lowercase hex string without a 0x prefix');
  }
  return new Uint8Array(Buffer.from(value, 'hex'));
}

/** Constant-time-ish equality for hex digests; avoids leaking length differences early. */
export function hexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let index = 0; index < a.length; index += 1) {
    mismatch |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return mismatch === 0;
}
