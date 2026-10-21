import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign as cryptoSign,
  verify as cryptoVerify,
  type KeyObject
} from 'node:crypto';
import { hexToBytes, toHex } from './hex.js';

/** Ed25519 public keys, private seeds and signatures are fixed-size. */
export const ED25519_PUBLIC_KEY_BYTES = 32;
export const ED25519_PRIVATE_KEY_BYTES = 32;
export const ED25519_SIGNATURE_BYTES = 64;

// DER wrappers, so raw 32-byte keys can be handed to node:crypto.
const SPKI_ED25519_PREFIX = '302a300506032b6570032100';
const PKCS8_ED25519_PREFIX = '302e020100300506032b657004220420';

export interface Ed25519KeyPair {
  readonly publicKeyHex: string;
  /**
   * Raw 32-byte seed. Secret material: never log it, never send it to an API,
   * never store it beside chain state.
   */
  readonly privateKeyHex: string;
}

function assertHexLength(value: string, bytes: number, label: string): void {
  if (value.length !== bytes * 2 || !/^[0-9a-f]*$/.test(value)) {
    throw new TypeError(`${label} must be ${bytes} bytes of lowercase hex`);
  }
}

export function publicKeyFromRawHex(publicKeyHex: string): KeyObject {
  assertHexLength(publicKeyHex, ED25519_PUBLIC_KEY_BYTES, 'public key');
  return createPublicKey({
    key: Buffer.from(SPKI_ED25519_PREFIX + publicKeyHex, 'hex'),
    format: 'der',
    type: 'spki'
  });
}

export function privateKeyFromSeedHex(privateKeyHex: string): KeyObject {
  assertHexLength(privateKeyHex, ED25519_PRIVATE_KEY_BYTES, 'private key');
  return createPrivateKey({
    key: Buffer.from(PKCS8_ED25519_PREFIX + privateKeyHex, 'hex'),
    format: 'der',
    type: 'pkcs8'
  });
}

function exportDer(key: KeyObject, type: 'spki' | 'pkcs8'): Buffer {
  const der = key.export({ type, format: 'der' }) as ArrayBuffer | Buffer;
  return Buffer.isBuffer(der) ? der : Buffer.from(der);
}

function rawPublicKey(key: KeyObject): string {
  const der = exportDer(key, 'spki');
  return toHex(new Uint8Array(der.subarray(der.length - ED25519_PUBLIC_KEY_BYTES)));
}

function rawSeed(key: KeyObject): string {
  const der = exportDer(key, 'pkcs8');
  return toHex(new Uint8Array(der.subarray(der.length - ED25519_PRIVATE_KEY_BYTES)));
}

/** Cryptographically random key pair (CSPRNG-backed via node:crypto). */
export function generateEd25519KeyPair(): Ed25519KeyPair {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return { publicKeyHex: rawPublicKey(publicKey), privateKeyHex: rawSeed(privateKey) };
}

/**
 * Derives the public key belonging to a seed. Used by tests and the deterministic
 * development genesis; end-user wallets should not re-derive keys in-process.
 */
export function publicKeyFromSeedHex(privateKeyHex: string): string {
  return rawPublicKey(createPublicKey(privateKeyFromSeedHex(privateKeyHex)));
}

/** Signs a UTF-8 string payload. Ed25519 is deterministic: same key and payload, same signature. */
export function signPayload(payload: string, privateKeyHex: string): string {
  const signature = cryptoSign(
    null,
    Buffer.from(payload, 'utf8'),
    privateKeyFromSeedHex(privateKeyHex)
  );
  return toHex(new Uint8Array(signature));
}

/**
 * Verifies a signature over a UTF-8 payload. Returns `false` and never throws, so
 * callers treat a malformed key or signature as a rejected message.
 */
export function verifySignature(
  payload: string,
  signatureHex: string,
  publicKeyHex: string
): boolean {
  if (signatureHex.length !== ED25519_SIGNATURE_BYTES * 2 || !/^[0-9a-f]*$/.test(signatureHex)) {
    return false;
  }
  try {
    return cryptoVerify(
      null,
      Buffer.from(payload, 'utf8'),
      publicKeyFromRawHex(publicKeyHex),
      hexToBytes(signatureHex)
    );
  } catch {
    return false;
  }
}
