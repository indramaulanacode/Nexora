import { AuthError, parseBearerToken } from './index.js';
import type { AuthService } from './index.js';

export interface AuthHttpRequest {
  readonly method: string;
  readonly path: string;
  readonly headers?: Readonly<Record<string, string | undefined>>;
  readonly body?: unknown;
}

export interface AuthHttpResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: unknown;
}

type Handler = (request: AuthHttpRequest) => Promise<AuthHttpResponse>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function json(status: number, body: unknown): AuthHttpResponse {
  return {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      pragma: 'no-cache',
      'x-content-type-options': 'nosniff'
    },
    body
  };
}

function credentials(body: unknown): { email: string; password: string } | null {
  if (
    !isRecord(body) ||
    typeof body['email'] !== 'string' ||
    typeof body['password'] !== 'string'
  ) {
    return null;
  }
  if (body['email'].length > 254 || body['password'].length > 128) return null;
  return { email: body['email'], password: body['password'] };
}

function refreshCredential(body: unknown): string | null {
  if (!isRecord(body) || typeof body['refreshToken'] !== 'string') return null;
  return body['refreshToken'];
}

function authorizationHeader(headers: AuthHttpRequest['headers']): string | undefined {
  if (!headers) return undefined;
  const key = Object.keys(headers).find((name) => name.toLowerCase() === 'authorization');
  return key ? headers[key] : undefined;
}

function safeError(route: string, error: unknown): AuthHttpResponse {
  if (!(error instanceof AuthError)) {
    return json(500, { error: 'Internal server error' });
  }
  if (['login', 'refresh', 'logout', 'me'].includes(route)) {
    return json(401, { error: 'Authentication failed' });
  }
  return json(400, { error: 'Invalid request' });
}

/**
 * Framework-neutral handlers for the auth service. A host must enforce HTTPS,
 * request-size limits, same-origin/CSRF checks, and rate limits before invoking these.
 */
export function createAuthHttpHandlers(auth: AuthService): Handler {
  return async (request) => {
    const method = request.method.toUpperCase();
    const path = request.path.split('?', 1)[0] ?? '';
    const route = path.startsWith('/auth/') ? path.slice('/auth/'.length) : '';

    try {
      if (method === 'POST' && route === 'register') {
        const input = credentials(request.body);
        if (!input || input.password.length < 12) {
          return json(400, { error: 'Invalid request' });
        }
        const session = await auth.register(input.email, input.password);
        return json(201, session);
      }

      if (method === 'POST' && route === 'login') {
        const input = credentials(request.body);
        if (!input || input.password.length < 1) {
          return json(400, { error: 'Invalid request' });
        }
        const session = await auth.login(input.email, input.password);
        return json(200, session);
      }

      if (method === 'POST' && route === 'refresh') {
        const token = refreshCredential(request.body);
        if (!token) return json(401, { error: 'Authentication failed' });
        const session = await auth.refresh(token);
        return json(200, session);
      }

      if (method === 'POST' && route === 'logout') {
        const token = refreshCredential(request.body);
        if (token) await auth.logout(token);
        return json(200, { ok: true });
      }

      if (method === 'GET' && route === 'me') {
        const token = parseBearerToken(authorizationHeader(request.headers));
        const user = await auth.authenticateAccessToken(token);
        return json(200, {
          user: { id: user.id, email: user.email, role: user.role }
        });
      }

      if (['register', 'login', 'refresh', 'logout', 'me'].includes(route)) {
        return json(405, { error: 'Method not allowed' });
      }
      return json(404, { error: 'Not found' });
    } catch (error) {
      return safeError(route, error);
    }
  };
}
