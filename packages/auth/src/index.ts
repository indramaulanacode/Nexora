import {
  createHmac,
  randomBytes,
  randomUUID,
  scrypt as scryptCallback,
  timingSafeEqual
} from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const SCRYPT_N = 32_768;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEY_LENGTH = 64;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;
const MIN_SECRET_LENGTH = 32;
const DEFAULT_ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const ROLES = new Set(['user', 'admin'] as const);

export type AuthRole = 'user' | 'admin';

export interface AccessTokenClaims {
  readonly sub: string;
  readonly role: AuthRole;
  readonly iss: string;
  readonly aud: string;
  readonly iat: number;
  readonly exp: number;
  readonly jti: string;
}

export interface SignAccessTokenOptions {
  readonly secret: string;
  readonly subject: string;
  readonly role: AuthRole;
  readonly issuer: string;
  readonly audience: string;
  readonly nowSeconds?: number;
  readonly ttlSeconds?: number;
}

export interface VerifyAccessTokenOptions {
  readonly secret: string;
  readonly issuer: string;
  readonly audience: string;
  readonly nowSeconds?: number;
}

export class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthError';
  }
}

function assertSecret(secret: string): void {
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new AuthError('JWT secret must contain at least 32 characters');
  }
}

function safeEqual(left: Buffer, right: Buffer): boolean {
  return left.length === right.length && timingSafeEqual(left, right);
}

function encodeJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

function signSegment(input: string, secret: string): string {
  return createHmac('sha256', secret).update(input).digest('base64url');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Hash a password with Node.js scrypt and a fresh 128-bit salt.
 * Password policy: 12–128 characters. Callers must avoid logging input values.
 */
export async function hashPassword(password: string): Promise<string> {
  if (password.length < 12 || password.length > 128) {
    throw new AuthError('Password must contain between 12 and 128 characters');
  }
  const salt = randomBytes(16);
  const derived = (await scrypt(password, salt, SCRYPT_KEY_LENGTH, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM
  })) as Buffer;
  return [
    'scrypt',
    SCRYPT_N,
    SCRYPT_R,
    SCRYPT_P,
    salt.toString('base64url'),
    derived.toString('base64url')
  ].join('$');
}

/** Verify a scrypt hash; malformed encodings fail closed. */
export async function verifyPassword(password: string, encodedHash: string): Promise<boolean> {
  const parts = encodedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;

  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (n !== SCRYPT_N || r !== SCRYPT_R || p !== SCRYPT_P) return false;

  try {
    const salt = Buffer.from(parts[4] ?? '', 'base64url');
    const expected = Buffer.from(parts[5] ?? '', 'base64url');
    if (salt.length !== 16 || expected.length !== SCRYPT_KEY_LENGTH) return false;
    const actual = (await scrypt(password, salt, SCRYPT_KEY_LENGTH, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
      maxmem: SCRYPT_MAXMEM
    })) as Buffer;
    return safeEqual(actual, expected);
  } catch {
    return false;
  }
}

/** Sign a short-lived HS256 access token. Never use a wallet private key as this secret. */
export function signAccessToken(options: SignAccessTokenOptions): string {
  assertSecret(options.secret);
  if (!options.subject.trim()) throw new AuthError('Token subject is required');
  if (!options.issuer.trim() || !options.audience.trim()) {
    throw new AuthError('Token issuer and audience are required');
  }
  if (!ROLES.has(options.role)) throw new AuthError('Unsupported role');
  const now = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttl = options.ttlSeconds ?? DEFAULT_ACCESS_TOKEN_TTL_SECONDS;
  if (!Number.isSafeInteger(now) || !Number.isSafeInteger(ttl) || ttl < 1 || ttl > 3600) {
    throw new AuthError('Access token lifetime must be between 1 and 3600 seconds');
  }
  const header = encodeJson({ alg: 'HS256', typ: 'JWT' });
  const payload = encodeJson({
    sub: options.subject,
    role: options.role,
    iss: options.issuer,
    aud: options.audience,
    iat: now,
    exp: now + ttl,
    jti: randomUUID()
  } satisfies AccessTokenClaims);
  const input = `${header}.${payload}`;
  return `${input}.${signSegment(input, options.secret)}`;
}

/**
 * Verify signature and all required claims. This function does not check account
 * status, permissions, or revocation; callers must do those at the API boundary.
 */
export function verifyAccessToken(
  token: string,
  options: VerifyAccessTokenOptions
): AccessTokenClaims {
  assertSecret(options.secret);
  const segments = token.split('.');
  if (
    segments.length !== 3 ||
    segments.some((segment) => !/^[A-Za-z0-9_-]+$/.test(segment))
  ) {
    throw new AuthError('Invalid access token');
  }

  const [encodedHeader, encodedPayload, encodedSignature] = segments as [string, string, string];
  let header: unknown;
  let payload: unknown;
  try {
    header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8')) as unknown;
    payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as unknown;
  } catch {
    throw new AuthError('Invalid access token');
  }

  if (!isRecord(header) || header.alg !== 'HS256' || header.typ !== 'JWT') {
    throw new AuthError('Unsupported access token');
  }
  const expectedSignature = Buffer.from(
    signSegment(`${encodedHeader}.${encodedPayload}`, options.secret),
    'base64url'
  );
  const suppliedSignature = Buffer.from(encodedSignature, 'base64url');
  if (!safeEqual(expectedSignature, suppliedSignature)) {
    throw new AuthError('Invalid access token');
  }

  if (!isRecord(payload)) throw new AuthError('Invalid access token');
  const now = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const { sub, role, iss, aud, iat, exp, jti } = payload;
  if (
    typeof sub !== 'string' || sub.length === 0 ||
    (role !== 'user' && role !== 'admin') ||
    iss !== options.issuer ||
    aud !== options.audience ||
    typeof iat !== 'number' || !Number.isSafeInteger(iat) || iat > now ||
    typeof exp !== 'number' || !Number.isSafeInteger(exp) || exp <= now ||
    exp <= iat || exp - iat > 3600 ||
    typeof jti !== 'string' || jti.length === 0
  ) {
    throw new AuthError('Invalid or expired access token');
  }

  return { sub, role, iss, aud, iat, exp, jti };
}

/** Extract a single Bearer credential from an Authorization header. */
export function parseBearerToken(header: string | undefined): string {
  if (header === undefined) throw new AuthError('Authentication required');
  const match = /^Bearer ([A-Za-z0-9._~-]+)$/i.exec(header);
  if (!match?.[1]) throw new AuthError('Authentication required');
  return match[1];
}
