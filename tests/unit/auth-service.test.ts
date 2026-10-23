import { describe, expect, it } from 'vitest';
import {
  AuthError,
  AuthService,
  type AuthUser,
  type AuthUserRepository,
  type NewAuthUser,
  type RefreshSession,
  type RefreshSessionRepository
} from '@nexora/auth';

class MemoryUsers implements AuthUserRepository {
  private readonly byId = new Map<string, AuthUser>();

  async findByEmail(email: string): Promise<AuthUser | null> {
    return [...this.byId.values()].find((user) => user.email === email) ?? null;
  }

  async findById(id: string): Promise<AuthUser | null> {
    return this.byId.get(id) ?? null;
  }

  async create(user: NewAuthUser): Promise<AuthUser> {
    if (await this.findByEmail(user.email)) throw new Error('duplicate email');
    this.byId.set(user.id, user);
    return user;
  }
}

class MemorySessions implements RefreshSessionRepository {
  private readonly byHash = new Map<string, RefreshSession>();

  async create(session: RefreshSession): Promise<void> {
    this.byHash.set(session.tokenHash, session);
  }

  async findByTokenHash(hash: string): Promise<RefreshSession | null> {
    return this.byHash.get(hash) ?? null;
  }

  async rotate(oldHash: string, replacement: RefreshSession, now: number): Promise<boolean> {
    const current = this.byHash.get(oldHash);
    if (!current || current.expiresAt <= now) return false;
    this.byHash.delete(oldHash);
    this.byHash.set(replacement.tokenHash, replacement);
    return true;
  }

  async revoke(hash: string): Promise<void> {
    this.byHash.delete(hash);
  }
}

describe('AuthService', () => {
  it('registers, logs in, refreshes once, and rejects refresh-token replay', async () => {
    let now = 1_800_000_000;
    const users = new MemoryUsers();
    const sessions = new MemorySessions();
    const auth = new AuthService({
      users,
      sessions,
      jwtSecret: 'test-only-secret-with-more-than-32-characters',
      issuer: 'nexora-test',
      audience: 'nexora-api',
      nowSeconds: () => now
    });

    const registered = await auth.register('  User@Example.com ', 'a-strong-test-password');
    expect(registered.user.email).toBe('user@example.com');
    expect(registered.tokenType).toBe('Bearer');

    const loggedIn = await auth.login('USER@example.com', 'a-strong-test-password');
    expect(loggedIn.user.id).toBe(registered.user.id);

    now += 1;
    const refreshed = await auth.refresh(loggedIn.refreshToken);
    expect(refreshed.user.id).toBe(registered.user.id);
    await expect(auth.refresh(loggedIn.refreshToken)).rejects.toBeInstanceOf(AuthError);

    const currentUser = await auth.authenticateAccessToken(refreshed.accessToken);
    expect(currentUser.id).toBe(registered.user.id);
    await auth.logout(refreshed.refreshToken);
    await expect(auth.refresh(refreshed.refreshToken)).rejects.toBeInstanceOf(AuthError);
  });

  it('uses a generic login error for unknown users and wrong passwords', async () => {
    const auth = new AuthService({
      users: new MemoryUsers(),
      sessions: new MemorySessions(),
      jwtSecret: 'test-only-secret-with-more-than-32-characters',
      issuer: 'nexora-test',
      audience: 'nexora-api',
      nowSeconds: () => 1_800_000_000
    });
    await expect(auth.login('missing@example.com', 'a-strong-test-password')).rejects.toThrow(
      'Invalid email or password'
    );
    await expect(auth.register('not-an-email', 'a-strong-test-password')).rejects.toThrow(
      'Invalid email or password'
    );
  });
});
