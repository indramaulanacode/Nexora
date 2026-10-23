import { describe, expect, it } from 'vitest';
import {
  AuthError,
  hashPassword,
  parseBearerToken,
  signAccessToken,
  verifyPassword,
  verifyAccessToken
} from '@nexora/auth';

const secret = 'test-only-secret-with-more-than-32-characters';
const tokenOptions = {
  secret,
  subject: 'user-123',
  role: 'user' as const,
  issuer: 'nexora-test',
  audience: 'nexora-api',
  nowSeconds: 1_800_000_000
};

describe('password hashing', () => {
  it('uses a salted hash and verifies only the matching password', async () => {
    const first = await hashPassword('a-strong-test-password');
    const second = await hashPassword('a-strong-test-password');
    expect(first).not.toBe(second);
    expect(await verifyPassword('a-strong-test-password', first)).toBe(true);
    expect(await verifyPassword('another-password-value', first)).toBe(false);
    expect(await verifyPassword('a-strong-test-password', 'not-a-hash')).toBe(false);
  });

  it('rejects passwords outside the documented length range', async () => {
    await expect(hashPassword('short')).rejects.toBeInstanceOf(AuthError);
    await expect(hashPassword('x'.repeat(129))).rejects.toBeInstanceOf(AuthError);
  });
});

describe('JWT access tokens', () => {
  it('signs and verifies a short-lived token with required claims', () => {
    const token = signAccessToken(tokenOptions);
    const claims = verifyAccessToken(token, {
      secret,
      issuer: 'nexora-test',
      audience: 'nexora-api',
      nowSeconds: 1_800_000_001
    });
    expect(claims.sub).toBe('user-123');
    expect(claims.role).toBe('user');
    expect(claims.exp - claims.iat).toBe(900);
  });

  it('rejects tampering, wrong secret, issuer, audience and expiry', () => {
    const token = signAccessToken(tokenOptions);
    expect(() =>
      verifyAccessToken(`${token.slice(0, -1)}x`, {
        secret,
        issuer: 'nexora-test',
        audience: 'nexora-api',
        nowSeconds: 1_800_000_001
      })
    ).toThrow(AuthError);
    expect(() =>
      verifyAccessToken(token, {
        secret: 'different-test-secret-with-more-than-32-chars',
        issuer: 'nexora-test',
        audience: 'nexora-api',
        nowSeconds: 1_800_000_001
      })
    ).toThrow(AuthError);
    expect(() =>
      verifyAccessToken(token, {
        secret,
        issuer: 'wrong-issuer',
        audience: 'nexora-api',
        nowSeconds: 1_800_000_001
      })
    ).toThrow(AuthError);
    expect(() =>
      verifyAccessToken(token, {
        secret,
        issuer: 'nexora-test',
        audience: 'wrong-api',
        nowSeconds: 1_800_000_001
      })
    ).toThrow(AuthError);
    expect(() =>
      verifyAccessToken(token, {
        secret,
        issuer: 'nexora-test',
        audience: 'nexora-api',
        nowSeconds: 1_800_000_900
      })
    ).toThrow(AuthError);
  });

  it('rejects every non-canonical base64url spelling of a valid signature', () => {
    // The final base64url character of a 32-byte HMAC carries only 4 significant
    // bits, so decoding it discards 2 bits and 4 characters produce identical
    // bytes. Accepting any of those 4 let a one-character signature mutation
    // verify the token about 3 in 64 times.
    const token = signAccessToken(tokenOptions);
    const [header, payload, signature] = token.split('.');
    const verify = (candidate: string) => () =>
      verifyAccessToken(candidate, {
        secret,
        issuer: 'nexora-test',
        audience: 'nexora-api',
        nowSeconds: 1_800_000_001
      });

    expect(verify(token)).not.toThrow();

    const alphabet = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'];
    const last = signature as string;
    const canonical = Buffer.from(last, 'base64url').toString('base64url');
    expect(canonical).toBe(last);

    const aliases = alphabet.filter(
      (character) =>
        character !== last[last.length - 1] &&
        Buffer.from(`${last.slice(0, -1)}${character}`, 'base64url').equals(
          Buffer.from(last, 'base64url')
        )
    );
    expect(aliases).toHaveLength(3);

    for (const character of aliases) {
      expect(verify(`${header}.${payload}.${last.slice(0, -1)}${character}`)).toThrow(AuthError);
    }
  });

  it('rejects weak secrets and token lifetimes longer than one hour', () => {
    expect(() => signAccessToken({ ...tokenOptions, secret: 'short' })).toThrow(AuthError);
    expect(() => signAccessToken({ ...tokenOptions, ttlSeconds: 3601 })).toThrow(AuthError);
  });
});

describe('Authorization header parsing', () => {
  it('accepts a single Bearer token and rejects absent or malformed headers', () => {
    expect(parseBearerToken('Bearer abc.def_123')).toBe('abc.def_123');
    expect(() => parseBearerToken(undefined)).toThrow(AuthError);
    expect(() => parseBearerToken('Basic abc')).toThrow(AuthError);
    expect(() => parseBearerToken('Bearer abc extra')).toThrow(AuthError);
  });
});
