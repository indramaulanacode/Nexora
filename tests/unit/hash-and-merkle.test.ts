import { describe, expect, it } from 'vitest';
import {
  EMPTY_MERKLE_ROOT,
  canonicalEncode,
  computeMerkleRoot,
  hashStructure,
  sha256Hex
} from '@nexora/blockchain-crypto';

const leaf = (label: string) => sha256Hex(label);

describe('sha256Hex', () => {
  it('matches published SHA-256 test vectors', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
  });

  it('hashes bytes and their UTF-8 string form identically', () => {
    expect(sha256Hex(new Uint8Array(Buffer.from('abc', 'utf8')))).toBe(sha256Hex('abc'));
  });

  it('is stable across calls', () => {
    expect(sha256Hex('nexora')).toBe(sha256Hex('nexora'));
  });
});

describe('hashStructure', () => {
  it('is SHA-256 over the canonical encoding', () => {
    const value = { b: 2n, a: [1, 'x'] };
    expect(hashStructure(value)).toBe(sha256Hex(canonicalEncode(value)));
  });

  it('gives equal-but-differently-ordered objects the same digest', () => {
    expect(hashStructure({ a: 1, b: 'two' })).toBe(hashStructure({ b: 'two', a: 1 }));
  });

  it('gives different types different digests', () => {
    expect(hashStructure({ a: 1n })).not.toBe(hashStructure({ a: '1' }));
  });
});

describe('computeMerkleRoot', () => {
  it('returns the documented empty root for no leaves', () => {
    expect(EMPTY_MERKLE_ROOT).toBe(sha256Hex(canonicalEncode([] as string[])));
    expect(computeMerkleRoot([])).toBe(EMPTY_MERKLE_ROOT);
  });

  it('uses the transaction id itself as the root of a single-transaction block', () => {
    const only = leaf('one');
    expect(computeMerkleRoot([only])).toBe(only);
  });

  it('does not confuse a single leaf with the empty root', () => {
    expect(computeMerkleRoot([leaf('one')])).not.toBe(EMPTY_MERKLE_ROOT);
  });

  it('duplicates the last node on an odd level, so shape depends only on leaf count', () => {
    const three = [leaf('a'), leaf('b'), leaf('c')];
    const nodeAb = sha256Hex(canonicalEncode(['nexora-merkle-node-v1', three[0], three[1]]));
    const nodeCc = sha256Hex(canonicalEncode(['nexora-merkle-node-v1', three[2], three[2]]));
    expect(computeMerkleRoot(three)).toBe(
      sha256Hex(canonicalEncode(['nexora-merkle-node-v1', nodeAb, nodeCc]))
    );
  });

  it('is deterministic and order sensitive', () => {
    const a = leaf('a');
    const b = leaf('b');
    expect(computeMerkleRoot([a, b])).toBe(computeMerkleRoot([a, b]));
    expect(computeMerkleRoot([a, b])).not.toBe(computeMerkleRoot([b, a]));
  });

  it('differs from a plain concatenation hash, which domain separation guarantees', () => {
    const a = leaf('a');
    const b = leaf('b');
    expect(computeMerkleRoot([a, b])).not.toBe(sha256Hex(a + b));
  });

  it('rejects leaves that are not hex digests', () => {
    expect(() => computeMerkleRoot(['not-a-hash'])).toThrow(TypeError);
    expect(() => computeMerkleRoot(['AB'.repeat(32)])).toThrow(TypeError);
  });
});
