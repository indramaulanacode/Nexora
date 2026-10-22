import { AuthError, AuthService, parseBearerToken } from './index.js';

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

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function json(status: number, body: unknown): AuthHttpResponse {
  return {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'pragma': 'no-cache',
      'x-content-type-options': 'nosniff'
    },
    body
  };
}

function credentials(body: unknown): { email: string; password: string } | null {
  if (!isRecord(body) || typeof body.email !== 'string' || typeof body.password !== 'string') {
    return null;
  }
  if (body.email.length > 254 || body.password.length > 128) return null;
  return { email: body.email, password: body.password };
}

function refreshCredential(body: unknown): string | null {
  if (!isRecord(body) || typeof body.refreshToken !== 'string') return null;
  return body.refreshToken;
}

/**
 * Framework-neutral HTTP handlers for an API server to mount.
 *
 * The host server must enforce HTTPS, request/body size limits, origin policy,
 * rate limiting, and production cookie/CSRF policy. Refresh tokens are returned
 * in JSON here for API clients; browser deployments should adapt this boundary
 * to Secure + HttpOnly + SameSite cookies and CSRF protection.
 */
export function createAuthHttpHandlers(auth: AuthService) {
  return async function handleAuthRequest(request: AuthHttpRequest): Promise<AuthHttpResponse> {
    const method = request.method.toUpperCase();
    const path = request.path.split('?')[0];

    try {
      if (method === 'POST' && path === '/auth/register') {
        const input = credentials(request.body);
        if (!input) return json(400, { error: 'Invalid request' });
        return json(201, await auth.register(input.email, input.password));
      }

      if (method === 'POST' && path === '/auth/login') {
        const input = credentials(request.body);
        if (!input) return json(400, { error: 'Invalid request' });
        return json(200, await auth.login(input.email, input.password));
      }

      if (method === 'POST' && path === '/auth/refresh') {
        const token = refreshCredential(request.body);
        if (!token) return json(400, { error: 'Invalid request' });
        return json(200, await auth.refresh(token));
      }

      if (method === 'POST' && path === '/auth/logout') {
        const token = refreshCredential(request.body);
        if (!token) return json(400, { error: 'Invalid request' });
        await auth.logout(token);
        return json(204, null);
      }

      if (method === 'GET' && path === '/auth/me') {
        const authorization = request.headers?.authorization ?? request.headers?.Authorization;
        const token = parseBearerToken(authorization);
        const user = await auth.authenticateAccessToken(token);
        return json(200, { user: { id: user.id, email: user.email, role: user.role } });
      }

      if (path === '/auth/register' || path === '/auth/login' ||
          path === '/auth/refresh' || path === '/auth/logout' || path === '/auth/me') {
        return json(405, { error: 'Method not allowed' });
      }
      return json(404, { error: 'Not found' });
    } catch (error) {
      if (error instanceof AuthError) {
        const message = error.message;
        const status = message === 'Authentication required' ? 401
          : message === 'Invalid access token' || message === 'Invalid or expired access token' ||
            message === 'Invalid refresh token' || message === 'Invalid email or password' ? 401
          : message === 'Unable to register with these credentials' ? 409
          : 400;
        return json(status, { error: status === 401 ? 'Authentication failed' : message });
      }
      // Do not leak persistence or internal implementation errors to clients.
      return json(500, { error: 'Internal server error' });
    }
  };
}
