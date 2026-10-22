import { describe, expect, it } from 'vitest';
import { AuthService, type AuthUser, type AuthUserRepository, type NewAuthUser, type RefreshSession, type RefreshSessionRepository } from '@nexora/auth';
import { createAuthHttpHandlers } from '../../packages/auth/src/http.js';

class Users implements AuthUserRepository {
  private readonly users = new Map<string, AuthUser>();
  async findByEmail(email: string): Promise<AuthUser | null> {
    return [...this.users.values()].find((user) => user.email === email) ?? null;
  }
  async findById(id: string): Promise<AuthUser | null> { return this.users.get(id) ?? null; }
  async create(user: NewAuthUser): Promise<AuthUser> {
    if (await this.findByEmail(user.email)) throw new Error('duplicate email');
    this.users.set(user.id, user);
    return user;
  }
}

class Sessions implements RefreshSessionRepository {
  private readonly sessions = new Map<string, RefreshSession>();
  async create(session: RefreshSession): Promise<void> { this.sessions.set(session.tokenHash, session); }
  async findByTokenHash(hash: string): Promise<RefreshSession | null> { return this.sessions.get(hash) ?? null; }
  async rotate(oldHash: string, next: RefreshSession, now: number): Promise<boolean> {
    const current = this.sessions.get(oldHash);
    if (!current || current.expiresAt <= now) return false;
    this.sessions.delete(oldHash);
    this.sessions.set(next.tokenHash, next);
    return true;
  }
  async revoke(hash: string): Promise<void> { this.sessions.delete(hash); }
}

describe('auth HTTP handlers', () => {
  const makeHandler = () => createAuthHttpHandlers(new AuthService({
    users: new Users(),
    sessions: new Sessions(),
    jwtSecret: 'test-only-secret-with-more-than-32-characters',
    issuer: 'nexora-test',
    audience: 'nexora-api',
    nowSeconds: () => 1_800_000_000
  }));

  it('rejects malformed credentials without invoking registration', async () => {
    const response = await makeHandler()({
      method: 'POST',
      path: '/auth/register',
      body: { email: 'person@example.com' }
    });
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'Invalid request' });
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('does not disclose internal errors for unknown routes', async () => {
    const response = await makeHandler()({ method: 'GET', path: '/admin/debug' });
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Not found' });
  });

  it('requires authentication for the identity endpoint', async () => {
    const response = await makeHandler()({ method: 'GET', path: '/auth/me' });
    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: 'Authentication failed' });
  });
});
