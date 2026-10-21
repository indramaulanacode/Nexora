import { describe, expect, it } from 'vitest';
import {
  ADDRESS_PREFIX,
  ED25519_PUBLIC_KEY_BYTES,
  ED25519_SIGNATURE_BYTES,
  addressFromPublicKeyHex,
  addressMatchesPublicKey,
  generateEd25519KeyPair,
  hexToBytes,
  isValidAddress,
  publicKeyFromSeedHex,
  signPayload,
  verifySignature
} from '@nexora/blockchain-crypto';

const PAYLOAD = 'nexora-tx-sign-v1|100000000';

describe('Ed25519 signing', () => {
  it('verifies a signature produced by the matching key', () => {
    const key = generateEd25519KeyPair();
    expect(
      verifySignature(PAYLOAD, signPayload(PAYLOAD, key.privateKeyHex), key.publicKeyHex)
    ).toBe(true);
  });

  it('is deterministic: the same key and payload always produce the same signature', () => {
    const key = generateEd25519KeyPair();
    expect(signPayload(PAYLOAD, key.privateKeyHex)).toBe(signPayload(PAYLOAD, key.privateKeyHex));
  });

  it('rejects a tampered payload', () => {
    const key = generateEd25519KeyPair();
    const signature = signPayload(PAYLOAD, key.privateKeyHex);
    expect(verifySignature(`${PAYLOAD}-more`, signature, key.publicKeyHex)).toBe(false);
  });

  it('rejects another key of the same valid shape', () => {
    const signer = generateEd25519KeyPair();
    const attacker = generateEd25519KeyPair();
    const signature = signPayload(PAYLOAD, signer.privateKeyHex);
    expect(verifySignature(PAYLOAD, signature, attacker.publicKeyHex)).toBe(false);
  });

  it('returns false instead of throwing on malformed signatures', () => {
    const key = generateEd25519KeyPair();
    for (const bad of ['', 'zz'.repeat(ED25519_SIGNATURE_BYTES), 'ab', 'AB'.repeat(64)]) {
      expect(verifySignature(PAYLOAD, bad, key.publicKeyHex)).toBe(false);
    }
  });

  it('returns false instead of throwing on a malformed public key', () => {
    const key = generateEd25519KeyPair();
    const signature = signPayload(PAYLOAD, key.privateKeyHex);
    expect(verifySignature(PAYLOAD, signature, 'deadbeef')).toBe(false);
  });

  it('produces keys of the documented size', () => {
    const key = generateEd25519KeyPair();
    expect(hexToBytes(key.publicKeyHex)).toHaveLength(ED25519_PUBLIC_KEY_BYTES);
    expect(hexToBytes(key.privateKeyHex)).toHaveLength(ED25519_PUBLIC_KEY_BYTES);
    expect(hexToBytes(signPayload(PAYLOAD, key.privateKeyHex))).toHaveLength(
      ED25519_SIGNATURE_BYTES
    );
  });

  it('derives the same public key from the same seed, and a different one otherwise', () => {
    const key = generateEd25519KeyPair();
    expect(publicKeyFromSeedHex(key.privateKeyHex)).toBe(key.publicKeyHex);
    const other = generateEd25519KeyPair();
    expect(publicKeyFromSeedHex(other.privateKeyHex)).toBe(other.publicKeyHex);
    expect(publicKeyFromSeedHex(other.privateKeyHex)).not.toBe(key.publicKeyHex);
  });

  it('refuses keys that are not 32 bytes of lowercase hex', () => {
    expect(() => signPayload(PAYLOAD, 'short')).toThrow(TypeError);
    expect(() => publicKeyFromSeedHex('AA'.repeat(32))).toThrow(TypeError);
  });
});

describe('address derivation', () => {
  const key = generateEd25519KeyPair();
  const address = addressFromPublicKeyHex(key.publicKeyHex);

  it('derives a stable, well-formed address from a public key', () => {
    expect(address).toBe(addressFromPublicKeyHex(key.publicKeyHex));
    expect(address.startsWith(ADDRESS_PREFIX)).toBe(true);
    expect(address).toMatch(/^nex1[0-9a-f]{40}$/);
    expect(isValidAddress(address)).toBe(true);
  });

  it('maps different keys to different addresses', () => {
    expect(addressFromPublicKeyHex(generateEd25519KeyPair().publicKeyHex)).not.toBe(address);
  });

  it('compares addresses case-insensitively in the ownership check', () => {
    expect(addressMatchesPublicKey(address.replace('nex1', 'NEX1'), key.publicKeyHex)).toBe(true);
  });

  it('rejects malformed addresses and unusable keys', () => {
    expect(isValidAddress('nex1zzz')).toBe(false);
    expect(isValidAddress(`eth${'0'.repeat(40)}`)).toBe(false);
    expect(addressMatchesPublicKey('nex1nope', key.publicKeyHex)).toBe(false);
    expect(() => addressFromPublicKeyHex('not hex')).toThrow(TypeError);
  });

  it('does not claim to detect a mistyped address', () => {
    // Documented limitation: there is no checksum, so a wrong-but-well-formed
    // address still passes the syntax check.
    const mistyped = `${ADDRESS_PREFIX}${'f'.repeat(40)}`;
    expect(isValidAddress(mistyped)).toBe(true);
    expect(addressMatchesPublicKey(mistyped, key.publicKeyHex)).toBe(false);
  });
});
