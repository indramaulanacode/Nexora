import { describe, expect, it } from 'vitest';
import { canonicalEncode } from '@nexora/blockchain-crypto';

describe('canonicalEncode', () => {
  it('emits the documented encoding for a small object', () => {
    expect(canonicalEncode({ b: 1n, a: 'x' })).toBe('o:{s:"a":s:"x",s:"b":i:1}');
  });

  it('sorts object keys at every depth, so insertion order cannot change a hash', () => {
    const left = canonicalEncode({ z: 1, nested: { b: 'two', a: 3 } });
    const right = canonicalEncode({ nested: { a: 3, b: 'two' }, z: 1 });
    expect(left).toBe(right);
  });

  it('tags every type so 1, "1" and 1n cannot collide', () => {
    const encodings = [
      canonicalEncode(1),
      canonicalEncode('1'),
      canonicalEncode(1n),
      canonicalEncode(true),
      canonicalEncode(null)
    ];
    expect(new Set(encodings).size).toBe(encodings.length);
    expect(encodings).toEqual(['n:1', 's:"1"', 'i:1', 'true', 'null']);
  });

  it('encodes bigint beyond the safe integer range exactly', () => {
    expect(canonicalEncode(123456789012345678901234567890n)).toBe(
      'i:123456789012345678901234567890'
    );
  });

  it('encodes bytes as lowercase hex', () => {
    expect(canonicalEncode(new Uint8Array([0, 255, 16]))).toBe('b:00ff10');
  });

  it('sorts Map entries by encoded key and Set members by encoded value', () => {
    const map = new Map([
      ['b', 2],
      ['a', 1]
    ]);
    expect(canonicalEncode(map)).toBe('m:{s:"a"=>n:1,s:"b"=>n:2}');
    expect(canonicalEncode(new Set([2, 1]))).toBe('t:[n:1,n:2]');
  });

  it('rejects fractional numbers rather than rounding token-like values', () => {
    expect(() => canonicalEncode(1.5)).toThrow(TypeError);
    expect(() => canonicalEncode(Number.NaN)).toThrow(TypeError);
    expect(() => canonicalEncode(Number.POSITIVE_INFINITY)).toThrow(TypeError);
  });

  it('rejects undefined so a missing field cannot be silently dropped from a hash', () => {
    expect(() => canonicalEncode({ a: undefined })).toThrow(/undefined/);
  });

  it('rejects values with no stable representation', () => {
    expect(() => canonicalEncode(() => 1)).toThrow(TypeError);
    expect(() => canonicalEncode(new (class Thing {})())).toThrow(TypeError);
    expect(() => canonicalEncode(Symbol('x'))).toThrow(TypeError);
  });

  it('reports where in the structure the offending value sits', () => {
    expect(() => canonicalEncode({ tx: { amount: 1.5 } })).toThrow('value.tx.amount');
  });
});
