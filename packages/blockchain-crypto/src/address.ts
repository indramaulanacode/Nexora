import { sha256Hex } from './hash.js';
import { hexToBytes } from './hex.js';
import { ED25519_PUBLIC_KEY_BYTES } from './ed25519.js';

/** Human-readable prefix for a Nexora account address. */
export const ADDRESS_PREFIX = 'nex1';

/**
 * An address is the first 20 bytes of SHA-256 over the raw 32-byte Ed25519 public
 * key, hex encoded. Truncating to 20 bytes keeps addresses short while the key
 * itself still appears in every transaction, so the full hash is not needed for
 * verification.
 */
export const ADDRESS_HASH_BYTES = 20;

export const ADDRESS_PATTERN = new RegExp(`^${ADDRESS_PREFIX}[0-9a-f]{${ADDRESS_HASH_BYTES * 2}}$`);

/**
 * Derives the address for a public key. Ownership of that address requires the
 * matching private key, which is exactly why transactions carry the public key and
 * a signature instead of trusting `from`.
 */
export function addressFromPublicKeyHex(publicKeyHex: string): string {
  const key = hexToBytes(publicKeyHex);
  if (key.length !== ED25519_PUBLIC_KEY_BYTES) {
    throw new TypeError(`public key must be ${ED25519_PUBLIC_KEY_BYTES} bytes`);
  }
  return `${ADDRESS_PREFIX}${sha256Hex(key).slice(0, ADDRESS_HASH_BYTES * 2)}`;
}

/**
 * Syntax check only. It proves the shape is plausible, not that anyone controls the
 * address — an address with no known key is still syntactically valid, and there is
 * no checksum, so a mistyped address cannot be detected here. Documented limitation.
 */
export function isValidAddress(value: string): boolean {
  return ADDRESS_PATTERN.test(value);
}

/** True when `publicKeyHex` derives to `address`. */
export function addressMatchesPublicKey(address: string, publicKeyHex: string): boolean {
  try {
    return addressFromPublicKeyHex(publicKeyHex).toLowerCase() === address.toLowerCase();
  } catch {
    return false;
  }
}
