import { createHash } from 'node:crypto';
import { canonicalEncode } from './canonical.js';

export type Hashable = string | Uint8Array;

/** SHA-256 digest as lowercase hex. Strings are hashed over their UTF-8 bytes. */
export function sha256Hex(input: Hashable): string {
  const hash = createHash('sha256');
  if (typeof input === 'string') {
    hash.update(input, 'utf8');
  } else {
    hash.update(input);
  }
  return hash.digest('hex');
}

/**
 * SHA-256 over the canonical encoding of a structured value. This is the only
 * correct way to hash an object: `JSON.stringify` key order is insertion order and
 * bigint values are not serializable, so plain JSON is not deterministic here.
 */
export function hashStructure(value: unknown): string {
  return sha256Hex(canonicalEncode(value));
}
