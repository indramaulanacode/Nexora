import { chmodSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  AuthError,
  type AuthUser,
  type AuthUserRepository,
  type NewAuthUser,
  type RefreshSession,
  type RefreshSessionRepository
} from './index.js';

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  role: 'user' | 'admin';
  status: 'active' | 'disabled';
  created_at: number;
}

interface SessionRow {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: number;
  created_at: number;
}

function asUser(row: UserRow | undefined): AuthUser | null {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    role: row.role,
    status: row.status,
    createdAt: Number(row.created_at)
  };
}

function asSession(row: SessionRow | undefined): RefreshSession | null {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    tokenHash: row.token_hash,
    expiresAt: Number(row.expires_at),
    createdAt: Number(row.created_at)
  };
}

/**
 * Single-instance SQLite adapter for self-hosted development/test deployments.
 * Do not use a serverless/ephemeral filesystem or multiple app replicas; use a
 * transactional shared database adapter for those deployment models.
 */
export class SqliteAuthRepositories implements AuthUserRepository, RefreshSessionRepository {
  private readonly db: DatabaseSync;

  constructor(filePath: string) {
    if (!filePath.trim()) throw new AuthError('NEXORA_AUTH_DB_PATH must be configured');

    const location = filePath === ':memory:' ? filePath : resolve(filePath);
    if (location !== ':memory:') {
      mkdirSync(dirname(location), { recursive: true, mode: 0o700 });
    }

    this.db = new DatabaseSync(location);
    this.db.exec(
      'PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;'
    );
    this.db.exec(
      [
        'CREATE TABLE IF NOT EXISTS auth_users (',
        '  id TEXT PRIMARY KEY,',
        '  email TEXT NOT NULL COLLATE NOCASE UNIQUE,',
        "  password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('user', 'admin')),",
        "  status TEXT NOT NULL CHECK (status IN ('active', 'disabled')),",
        '  created_at INTEGER NOT NULL',
        ');',
        'CREATE TABLE IF NOT EXISTS auth_refresh_sessions (',
        '  id TEXT PRIMARY KEY,',
        '  user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,',
        '  token_hash TEXT NOT NULL UNIQUE,',
        '  expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL',
        ');',
        'CREATE INDEX IF NOT EXISTS auth_refresh_sessions_user_id_idx',
        '  ON auth_refresh_sessions(user_id);',
        'CREATE INDEX IF NOT EXISTS auth_refresh_sessions_expiry_idx',
        '  ON auth_refresh_sessions(expires_at);'
      ].join('\n')
    );

    if (location !== ':memory:') {
      try {
        chmodSync(location, 0o600);
      } catch {
        // File permissions may be managed by the host.
      }
    }
  }

  async findByEmail(normalizedEmail: string): Promise<AuthUser | null> {
    const row = this.db
      .prepare(
        'SELECT id, email, password_hash, role, status, created_at FROM auth_users WHERE email = ?'
      )
      .get(normalizedEmail.toLowerCase()) as unknown as UserRow | undefined;
    return asUser(row);
  }

  async findById(id: string): Promise<AuthUser | null> {
    const row = this.db
      .prepare(
        'SELECT id, email, password_hash, role, status, created_at FROM auth_users WHERE id = ?'
      )
      .get(id) as unknown as UserRow | undefined;
    return asUser(row);
  }

  create(user: NewAuthUser): Promise<AuthUser>;
  create(session: RefreshSession): Promise<void>;
  async create(value: NewAuthUser | RefreshSession): Promise<AuthUser | void> {
    if ('passwordHash' in value) {
      const user = value;
      try {
        this.db
          .prepare(
            'INSERT INTO auth_users (id, email, password_hash, role, status, created_at) ' +
              'VALUES (?, ?, ?, ?, ?, ?)'
          )
          .run(
            user.id,
            user.email.toLowerCase(),
            user.passwordHash,
            user.role,
            user.status,
            user.createdAt
          );
      } catch (error) {
        if (
          error instanceof Error &&
          /UNIQUE constraint failed: auth_users\.email/i.test(error.message)
        ) {
          throw new AuthError('Unable to register with these credentials');
        }
        throw error;
      }
      return user;
    }

    const session = value;
    this.db
      .prepare(
        'INSERT INTO auth_refresh_sessions (id, user_id, token_hash, expires_at, created_at) ' +
          'VALUES (?, ?, ?, ?, ?)'
      )
      .run(session.id, session.userId, session.tokenHash, session.expiresAt, session.createdAt);
  }

  async findByTokenHash(tokenHash: string): Promise<RefreshSession | null> {
    const row = this.db
      .prepare(
        'SELECT id, user_id, token_hash, expires_at, created_at FROM auth_refresh_sessions WHERE token_hash = ?'
      )
      .get(tokenHash) as unknown as SessionRow | undefined;
    return asSession(row);
  }

  async rotate(
    oldTokenHash: string,
    replacement: RefreshSession,
    nowSeconds: number
  ): Promise<boolean> {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const current = this.db
        .prepare('SELECT id FROM auth_refresh_sessions WHERE token_hash = ? AND expires_at > ?')
        .get(oldTokenHash, nowSeconds);
      if (!current) {
        this.db.exec('ROLLBACK');
        return false;
      }

      const removed = this.db
        .prepare('DELETE FROM auth_refresh_sessions WHERE token_hash = ? AND expires_at > ?')
        .run(oldTokenHash, nowSeconds);
      if (Number(removed.changes) !== 1) {
        this.db.exec('ROLLBACK');
        return false;
      }

      this.db
        .prepare(
          'INSERT INTO auth_refresh_sessions (id, user_id, token_hash, expires_at, created_at) ' +
            'VALUES (?, ?, ?, ?, ?)'
        )
        .run(
          replacement.id,
          replacement.userId,
          replacement.tokenHash,
          replacement.expiresAt,
          replacement.createdAt
        );
      this.db.exec('COMMIT');
      return true;
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // The transaction may already be rolled back.
      }
      throw error;
    }
  }

  async revoke(tokenHash: string, _nowSeconds: number): Promise<void> {
    this.db.prepare('DELETE FROM auth_refresh_sessions WHERE token_hash = ?').run(tokenHash);
  }

  close(): void {
    this.db.close();
  }
}
