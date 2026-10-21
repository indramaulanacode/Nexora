/**
 * Deterministic, self-describing canonical encoding used for every hash preimage
 * in Nexora (see docs/hashing-and-serialization.md).
 *
 * Rules, in order of importance:
 *  - Object keys are sorted by UTF-16 code unit order at every depth, so insertion
 *    order can never change a hash.
 *  - Every value carries a type tag (`s:` string, `i:` bigint, `n:` integer number,
 *    `b:` bytes, `a:` array, `o:` object, `m:` map). Without tags, `1` and `"1"`
 *    would collide, which would let an attacker craft a second payload with the same hash.
 *  - `bigint` is emitted as a decimal string, so token amounts never pass through a
 *    double and hashes stay identical across platforms.
 *  - Non-integer numbers, `NaN`, `Infinity`, `undefined`, functions and symbols are
 *    rejected instead of being silently coerced.
 *  - `null` is allowed and encoded explicitly.
 */

type Encode = (value: unknown, path: string) => string;

const PLAIN_OBJECT_TAG = '[object Object]';

function isPlainObject(value: object): boolean {
  const prototype = Object.getPrototypeOf(value) as object | null;
  return (
    (prototype === Object.prototype || prototype === null) &&
    Object.prototype.toString.call(value) === PLAIN_OBJECT_TAG
  );
}

function quoteString(value: string): string {
  // JSON.stringify escapes quotes, backslashes and control characters deterministically.
  return JSON.stringify(value);
}

function encodeNumber(value: number, path: string): string {
  if (!Number.isFinite(value)) {
    throw new TypeError(`${path}: non-finite numbers cannot be serialized`);
  }
  if (!Number.isInteger(value)) {
    throw new TypeError(
      `${path}: fractional numbers cannot be serialized; use bigint base units for value data`
    );
  }
  return `n:${value}`;
}

const encode: Encode = (value, path) => {
  if (value === null) return 'null';
  if (value === undefined) {
    throw new TypeError(`${path}: undefined is not encodable; omit the property or use null`);
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'string') return `s:${quoteString(value)}`;
  if (typeof value === 'bigint') return `i:${value.toString()}`;
  if (typeof value === 'number') return encodeNumber(value, path);

  if (typeof value === 'object') {
    if (Array.isArray(value)) {
      const items = value.map((item, index) => encode(item, `${path}[${index}]`));
      return `a:[${items.join(',')}]`;
    }
    if (value instanceof Uint8Array) {
      return `b:${Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('hex')}`;
    }
    if (value instanceof Map) {
      const entries = [...value.entries()].map(
        ([key, item]) => [encodeKey(key, `${path}<key>`), encode(item, `${path}<value>`)] as const
      );
      entries.sort((left, right) => (left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0));
      return `m:{${entries.map(([key, item]) => `${key}=>${item}`).join(',')}}`;
    }
    if (value instanceof Set) {
      const items = [...value].map((item) => encode(item, path));
      items.sort();
      return `t:[${items.join(',')}]`;
    }
    if (isPlainObject(value)) {
      const record = value as Record<string, unknown>;
      const keys = Object.keys(record).sort();
      const parts = keys.map((key) => `${s(key)}:${encode(record[key], `${path}.${key}`)}`);
      return `o:{${parts.join(',')}}`;
    }
    throw new TypeError(
      `${path}: cannot serialize a value of type ${Object.prototype.toString.call(value)}`
    );
  }

  throw new TypeError(`${path}: cannot serialize ${typeof value}`);
};

/** Encodes a property name or Map key, which is always hash-prefixed as a string. */
function encodeKey(key: unknown, path: string): string {
  if (typeof key === 'string') return s(key);
  if (typeof key === 'number' && Number.isInteger(key)) return s(String(key));
  throw new TypeError(`${path}: object keys must be strings for canonical serialization`);
}

/** Shorthand: canonical encoding of a string, used for keys. */
export function s(value: string): string {
  return `s:${quoteString(value)}`;
}

/** Public entry point. `path` only appears in error messages to locate the bad field. */
export function canonicalEncode(value: unknown, path = 'value'): string {
  return encode(value, path);
}
