import {
  createHmac,
  randomBytes,
  randomUUID,
  type ScryptOptions,
  scrypt as scryptCallback,
  timingSafeEqual
} from 'node:crypto';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';

// promisify() resolves the 3-argument scrypt overload, which drops the options object.
const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: ScryptOptions
) => Promise<Buffer>;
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
  const derived = await scrypt(password, salt, SCRYPT_KEY_LENGTH, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM
  });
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
    const actual = await scrypt(password, salt, SCRYPT_KEY_LENGTH, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
      maxmem: SCRYPT_MAXMEM
    });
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
  if (segments.length !== 3 || segments.some((segment) => !/^[A-Za-z0-9_-]+$/.test(segment))) {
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

  if (!isRecord(header) || header['alg'] !== 'HS256' || header['typ'] !== 'JWT') {
    throw new AuthError('Unsupported access token');
  }
  const expectedSignature = Buffer.from(
    signSegment(`${encodedHeader}.${encodedPayload}`, options.secret),
    'base64url'
  );
  const suppliedSignature = Buffer.from(encodedSignature, 'base64url');
  // A 32-byte HMAC encodes to 43 base64url characters, and the final character
  // carries only 4 significant bits. Decoding discards the other 2, so 4
  // distinct characters produce identical bytes: without the canonical-form
  // check, replacing the last signature character still verified the token about
  // 3 in 64 times.
  if (
    Buffer.from(suppliedSignature).toString('base64url') !== encodedSignature ||
    !safeEqual(expectedSignature, suppliedSignature)
  ) {
    throw new AuthError('Invalid access token');
  }

  if (!isRecord(payload)) throw new AuthError('Invalid access token');
  const now = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const { sub, role, iss, aud, iat, exp, jti } = payload;
  if (
    typeof sub !== 'string' ||
    sub.length === 0 ||
    (role !== 'user' && role !== 'admin') ||
    iss !== options.issuer ||
    aud !== options.audience ||
    typeof iat !== 'number' ||
    !Number.isSafeInteger(iat) ||
    iat > now ||
    typeof exp !== 'number' ||
    !Number.isSafeInteger(exp) ||
    exp <= now ||
    exp <= iat ||
    exp - iat > 3600 ||
    typeof jti !== 'string' ||
    jti.length === 0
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

export type AuthUserStatus = 'active' | 'disabled';

export interface AuthUser {
  readonly id: string;
  readonly email: string;
  readonly passwordHash: string;
  readonly role: AuthRole;
  readonly status: AuthUserStatus;
  readonly createdAt: number;
}

export interface NewAuthUser {
  readonly id: string;
  readonly email: string;
  readonly passwordHash: string;
  readonly role: 'user';
  readonly status: 'active';
  readonly createdAt: number;
}

export interface AuthUserRepository {
  findByEmail(normalizedEmail: string): Promise<AuthUser | null>;
  findById(id: string): Promise<AuthUser | null>;
  /** Must enforce a unique constraint on normalized email atomically. */
  create(user: NewAuthUser): Promise<AuthUser>;
}

export interface RefreshSession {
  readonly id: string;
  readonly userId: string;
  /** SHA-256 hex digest only; never persist the raw refresh token. */
  readonly tokenHash: string;
  readonly expiresAt: number;
  readonly createdAt: number;
}

export interface RefreshSessionRepository {
  create(session: RefreshSession): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<RefreshSession | null>;
  /** Atomically consumes the old token and inserts replacement, preventing replay. */
  rotate(oldTokenHash: string, replacement: RefreshSession, nowSeconds: number): Promise<boolean>;
  revoke(tokenHash: string, nowSeconds: number): Promise<void>;
}

export interface AuthServiceOptions {
  readonly users: AuthUserRepository;
  readonly sessions: RefreshSessionRepository;
  readonly jwtSecret: string;
  readonly issuer: string;
  readonly audience: string;
  readonly refreshTtlSeconds?: number;
  readonly nowSeconds?: () => number;
}

export interface AuthSessionResult {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly tokenType: 'Bearer';
  readonly expiresIn: number;
  readonly user: {
    readonly id: string;
    readonly email: string;
    readonly role: AuthRole;
  };
}

const DEFAULT_REFRESH_TTL_SECONDS = 60 * 60 * 24 * 7;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Application-level auth service. Persistence adapters must provide atomic email
 * uniqueness and atomic refresh rotation. HTTP routes, request throttling, CSRF,
 * and database adapters remain responsibilities of the API layer.
 */
export class AuthService {
  private readonly users: AuthUserRepository;
  private readonly sessions: RefreshSessionRepository;
  private readonly jwtSecret: string;
  private readonly issuer: string;
  private readonly audience: string;
  private readonly refreshTtlSeconds: number;
  private readonly nowSeconds: () => number;

  constructor(options: AuthServiceOptions) {
    assertSecret(options.jwtSecret);
    if (!options.issuer.trim() || !options.audience.trim()) {
      throw new AuthError('Token issuer and audience are required');
    }
    const refreshTtl = options.refreshTtlSeconds ?? DEFAULT_REFRESH_TTL_SECONDS;
    if (!Number.isSafeInteger(refreshTtl) || refreshTtl < 60 || refreshTtl > 60 * 60 * 24 * 30) {
      throw new AuthError('Refresh token lifetime must be between 60 seconds and 30 days');
    }
    this.users = options.users;
    this.sessions = options.sessions;
    this.jwtSecret = options.jwtSecret;
    this.issuer = options.issuer;
    this.audience = options.audience;
    this.refreshTtlSeconds = refreshTtl;
    this.nowSeconds = options.nowSeconds ?? (() => Math.floor(Date.now() / 1000));
  }

  async register(email: string, password: string): Promise<AuthSessionResult> {
    const normalizedEmail = normalizeEmail(email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 254) {
      throw new AuthError('Invalid email or password');
    }
    const existing = await this.users.findByEmail(normalizedEmail);
    if (existing) throw new AuthError('Unable to register with these credentials');

    const now = this.nowSeconds();
    const user = await this.users.create({
      id: randomUUID(),
      email: normalizedEmail,
      passwordHash: await hashPassword(password),
      role: 'user',
      status: 'active',
      createdAt: now
    });
    return this.issueSession(user);
  }

  async login(email: string, password: string): Promise<AuthSessionResult> {
    const normalizedEmail = normalizeEmail(email);
    const user = await this.users.findByEmail(normalizedEmail);
    if (!user) {
      // Perform a comparable scrypt operation to reduce user-enumeration timing leaks.
      await hashPassword(
        password.length >= 12 && password.length <= 128 ? password : 'invalid-login-placeholder'
      );
      throw new AuthError('Invalid email or password');
    }
    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid || user.status !== 'active') throw new AuthError('Invalid email or password');
    return this.issueSession(user);
  }

  async authenticateAccessToken(token: string): Promise<AuthUser> {
    const claims = verifyAccessToken(token, {
      secret: this.jwtSecret,
      issuer: this.issuer,
      audience: this.audience,
      nowSeconds: this.nowSeconds()
    });
    const user = await this.users.findById(claims.sub);
    if (!user || user.status !== 'active') throw new AuthError('Authentication required');
    // The current user record is authoritative; do not trust a stale role claim.
    return user;
  }

  async refresh(rawRefreshToken: string): Promise<AuthSessionResult> {
    if (!/^[A-Za-z0-9_-]{40,100}$/.test(rawRefreshToken)) {
      throw new AuthError('Invalid refresh token');
    }
    const now = this.nowSeconds();
    const oldHash = hashRefreshToken(rawRefreshToken);
    const oldSession = await this.sessions.findByTokenHash(oldHash);
    if (!oldSession || oldSession.expiresAt <= now) throw new AuthError('Invalid refresh token');

    const user = await this.users.findById(oldSession.userId);
    if (!user || user.status !== 'active') throw new AuthError('Invalid refresh token');

    const replacement = this.createRefreshSession(user.id, now);
    const rotated = await this.sessions.rotate(oldHash, replacement.session, now);
    if (!rotated) throw new AuthError('Invalid refresh token');
    return this.issueAccessWithRefresh(user, replacement.rawToken, now);
  }

  async logout(rawRefreshToken: string): Promise<void> {
    if (!/^[A-Za-z0-9_-]{40,100}$/.test(rawRefreshToken)) return;
    await this.sessions.revoke(hashRefreshToken(rawRefreshToken), this.nowSeconds());
  }

  private async issueSession(user: AuthUser): Promise<AuthSessionResult> {
    const now = this.nowSeconds();
    const refresh = this.createRefreshSession(user.id, now);
    await this.sessions.create(refresh.session);
    return this.issueAccessWithRefresh(user, refresh.rawToken, now);
  }

  private issueAccessWithRefresh(
    user: AuthUser,
    refreshToken: string,
    now: number
  ): AuthSessionResult {
    const expiresIn = DEFAULT_ACCESS_TOKEN_TTL_SECONDS;
    return {
      accessToken: signAccessToken({
        secret: this.jwtSecret,
        subject: user.id,
        role: user.role,
        issuer: this.issuer,
        audience: this.audience,
        nowSeconds: now,
        ttlSeconds: expiresIn
      }),
      refreshToken,
      tokenType: 'Bearer',
      expiresIn,
      user: { id: user.id, email: user.email, role: user.role }
    };
  }

  private createRefreshSession(
    userId: string,
    now: number
  ): {
    readonly rawToken: string;
    readonly session: RefreshSession;
  } {
    const rawToken = randomBytes(48).toString('base64url');
    return {
      rawToken,
      session: {
        id: randomUUID(),
        userId,
        tokenHash: hashRefreshToken(rawToken),
        createdAt: now,
        expiresAt: now + this.refreshTtlSeconds
      }
    };
  }
}
