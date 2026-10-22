import type { NextApiRequest, NextApiResponse } from 'next';
import { AuthService } from '../../../../../../packages/auth/src/index.js';
import { createAuthHttpHandlers } from '../../../../../../packages/auth/src/http.js';
import { SqliteAuthRepositories } from '../../../../../../packages/auth/src/sqlite-repository.js';

export const config = {
  api: { bodyParser: { sizeLimit: '8kb' } }
};

type JsonObject = Record<string, unknown>;
const attempts = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 60_000;
const MAX_WRITES_PER_WINDOW = 10;
const ACCESS_COOKIE = 'nexora_access';
const REFRESH_COOKIE = 'nexora_refresh';

function originIsSame(request: NextApiRequest): boolean {
  const origin = request.headers.origin;
  const host = request.headers.host;
  if (typeof origin !== 'string' || typeof host !== 'string') return false;

  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

function allowWrite(ip: string): boolean {
  const now = Date.now();

  if (attempts.size > 3000) {
    for (const [key, value] of attempts) {
      if (value.resetAt <= now) attempts.delete(key);
    }
  }

  const current = attempts.get(ip);
  if (!current || current.resetAt <= now) {
    attempts.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }
  if (current.count >= MAX_WRITES_PER_WINDOW) return false;

  current.count += 1;
  return true;
}

function setSessionCookies(
  response: NextApiResponse,
  accessToken: string | null,
  refreshToken: string | null
): void {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  const access = accessToken
    ? ACCESS_COOKIE +
      '=' +
      encodeURIComponent(accessToken) +
      '; Path=/api/auth; HttpOnly; SameSite=Strict; Max-Age=900' +
      secure
    : ACCESS_COOKIE + '=; Path=/api/auth; HttpOnly; SameSite=Strict; Max-Age=0' + secure;
  const refresh = refreshToken
    ? REFRESH_COOKIE +
      '=' +
      encodeURIComponent(refreshToken) +
      '; Path=/api/auth; HttpOnly; SameSite=Strict; Max-Age=604800' +
      secure
    : REFRESH_COOKIE + '=; Path=/api/auth; HttpOnly; SameSite=Strict; Max-Age=0' + secure;
  response.setHeader('Set-Cookie', [access, refresh]);
}

function sendError(response: NextApiResponse, status: number, error: string): void {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.status(status).json({ error });
}

function cleanTokenResponse(
  body: unknown
): { body: unknown; accessToken: string; refreshToken: string } | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const value = body as JsonObject;
  if (typeof value.accessToken !== 'string' || typeof value.refreshToken !== 'string') return null;

  const { accessToken, refreshToken, ...safeBody } = value;
  return { body: safeBody, accessToken, refreshToken };
}

export default async function authApi(
  request: NextApiRequest,
  response: NextApiResponse
): Promise<void> {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');

  const action = request.query.action;
  if (
    typeof action !== 'string' ||
    !['register', 'login', 'refresh', 'logout', 'me'].includes(action)
  ) {
    sendError(response, 404, 'Not found');
    return;
  }

  if (request.method !== 'GET' && request.method !== 'POST') {
    response.setHeader('Allow', action === 'me' ? 'GET' : 'POST');
    sendError(response, 405, 'Method not allowed');
    return;
  }
  if (action === 'me' && request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    sendError(response, 405, 'Method not allowed');
    return;
  }
  if (action !== 'me' && request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    sendError(response, 405, 'Method not allowed');
    return;
  }

  if (request.method === 'POST') {
    if (!originIsSame(request)) {
      sendError(response, 403, 'Request origin not allowed');
      return;
    }

    const ip = request.socket.remoteAddress ?? 'unknown';
    if (!allowWrite(ip)) {
      response.setHeader('Retry-After', '60');
      sendError(response, 429, 'Too many requests');
      return;
    }
  }

  const jwtSecret = process.env.JWT_SECRET;
  const databasePath = process.env.NEXORA_AUTH_DB_PATH;
  if (!jwtSecret || jwtSecret.length < 32 || !databasePath) {
    sendError(response, 503, 'Authentication is not configured');
    return;
  }

  let repositories: SqliteAuthRepositories | undefined;
  try {
    repositories = new SqliteAuthRepositories(databasePath);
    const auth = new AuthService({
      users: repositories,
      sessions: repositories,
      jwtSecret,
      issuer: process.env.NEXORA_AUTH_ISSUER || 'nexora-auth',
      audience: process.env.NEXORA_AUTH_AUDIENCE || 'nexora-dashboard'
    });

    let body: unknown = request.body;
    if (action === 'refresh' || action === 'logout') {
      body = { refreshToken: request.cookies[REFRESH_COOKIE] ?? '' };
    }

    const headers: Record<string, string | undefined> = {};
    const accessCookie = request.cookies[ACCESS_COOKIE];
    if (action === 'me' && accessCookie) {
      headers.authorization = 'Bearer ' + accessCookie;
    }

    const handler = createAuthHttpHandlers(auth);
    const result = await handler({
      method: request.method,
      path: '/auth/' + action,
      headers,
      body
    });

    if (
      (action === 'register' || action === 'login' || action === 'refresh') &&
      result.status >= 200 &&
      result.status < 300
    ) {
      const session = cleanTokenResponse(result.body);
      if (!session) {
        sendError(response, 500, 'Internal server error');
        return;
      }

      setSessionCookies(response, session.accessToken, session.refreshToken);
      response.status(result.status).json(session.body);
      return;
    }

    if (action === 'logout' && result.status >= 200 && result.status < 300) {
      setSessionCookies(response, null, null);
    }
    response.status(result.status).json(result.body);
  } catch {
    sendError(response, 503, 'Authentication service unavailable');
  } finally {
    repositories?.close();
  }
}
