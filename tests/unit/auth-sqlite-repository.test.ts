import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  type NewAuthUser,
  type RefreshSession
} from '../../packages/auth/src/index.js';
import { SqliteAuthRepositories } from '../../packages/auth/src/sqlite-repository.js';

let directory = '';

afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
  directory = '';
});

async function makeDirectory(): Promise<string> {
  directory = await mkdtemp(join(tmpdir(), 'nexora-auth-'));
  return directory;
}

describe('SQLite authentication repositories', () => {
  it('persists users and refresh-session hashes across database reopen', async () => {
    const databasePath = join(await makeDirectory(), 'auth.sqlite');
    const repositories = new SqliteAuthRepositories(databasePath);
    const user: NewAuthUser = {
      id: randomUUID(),
      email: 'person@example.com',
      passwordHash: 'scrypt$test-only',
      role: 'user',
      status: 'active',
      createdAt: 100
    };
    const session: RefreshSession = {
      id: randomUUID(),
      userId: user.id,
      tokenHash: 'a'.repeat(64),
      createdAt: 100,
      expiresAt: 500
    };

    await repositories.create(user);
    await repositories.create(session);
    repositories.close();

    const reopened = new SqliteAuthRepositories(databasePath);
    expect(await reopened.findByEmail('PERSON@example.com')).toMatchObject({
      id: user.id,
      email: user.email,
      status: 'active'
    });
    expect(await reopened.findByTokenHash(session.tokenHash)).toMatchObject({
      id: session.id,
      userId: user.id,
      tokenHash: session.tokenHash
    });
    reopened.close();
  });

  it('allows exactly one use of a refresh token during rotation', async () => {
    const repositories = new SqliteAuthRepositories(join(await makeDirectory(), 'auth.sqlite'));
    const user: NewAuthUser = {
      id: randomUUID(),
      email: 'person@example.com',
      passwordHash: 'scrypt$test-only',
      role: 'user',
      status: 'active',
      createdAt: 100
    };
    const current: RefreshSession = {
      id: randomUUID(),
      userId: user.id,
      tokenHash: 'b'.repeat(64),
      createdAt: 100,
      expiresAt: 500
    };
    const replacement: RefreshSession = {
      id: randomUUID(),
      userId: user.id,
      tokenHash: 'c'.repeat(64),
      createdAt: 200,
      expiresAt: 600
    };

    await repositories.create(user);
    await repositories.create(current);

    const results = await Promise.all([
      repositories.rotate(current.tokenHash, replacement, 200),
      repositories.rotate(
        current.tokenHash,
        { ...replacement, id: randomUUID(), tokenHash: 'd'.repeat(64) },
        200
      )
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await repositories.findByTokenHash(current.tokenHash)).toBeNull();
    repositories.close();
  });
});
