# Nexora authentication security

## Status and scope

The authentication flow is mounted in the Next.js dashboard at `apps/dashboard/src/pages/api/auth/[action].ts`. It exposes these same-origin endpoints:

- `POST /api/auth/register` and `POST /api/auth/login`
- `POST /api/auth/refresh` and `POST /api/auth/logout`
- `GET /api/auth/me`

The dashboard includes a sign-in/register screen at `/login`. Successful authentication sets short-lived access and refresh credentials in `HttpOnly`, `SameSite=Strict` cookies; browser JavaScript does not receive the raw tokens. The route checks request origin for state-changing requests, caps JSON bodies, and applies a process-local write-rate limit. Reverse proxies must preserve the original host/origin correctly.

The included SQLite adapter is intended for self-hosted, single-instance development. It is not suitable for serverless or multi-replica deployments with ephemeral local filesystems. Use a shared transactional database adapter before using that deployment model. The prototype still does not provide a complete exchange API, authorization on simulated trade routes, MFA, or withdrawal controls. Never use real funds.

## Configuration

For local development, copy `apps/dashboard/.env.example` to `apps/dashboard/.env.local`, generate a new high-entropy `JWT_SECRET`, and keep `.env.local` untracked. Next.js reads environment files from the dashboard project directory. For hosted deployments, set the same variables in the hosting environment.

Required variables:

- `JWT_SECRET`: independently generated high-entropy secret, at least 32 characters.
- `NEXORA_AUTH_DB_PATH`: path to a persistent SQLite file; prefer an absolute path on a private persistent volume.
- `NEXORA_AUTH_ISSUER` and `NEXORA_AUTH_AUDIENCE`: optional identity strings with safe defaults.

Generate a secret with:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Do not commit secrets. Do not place database files in source control or a public/static directory. The SQLite adapter enables foreign keys, a busy timeout and WAL mode, enforces unique normalized email, stores only refresh-token hashes, and rotates sessions inside an immediate transaction. File permissions are tightened where the host OS permits it.

The in-process rate limiter is only a defense-in-depth measure; it resets when the process restarts and is not shared across workers. Add edge/platform rate limiting and monitoring before exposure to the public internet. Enforce HTTPS in the hosting layer; production cookies are marked Secure.

## Implemented primitives

- Password hashing with Node.js `scrypt`, random 128-bit salts and a 64-byte derived key.
- Password verification with malformed-hash rejection and constant-time comparison.
- HS256 JWT access-token signing and verification with a fixed algorithm allowlist, issuer, audience, subject, role, issued-at, expiration, and unique token ID.
- Access-token TTL limited to 1–3600 seconds (default 15 minutes).
- Strict Bearer-header parsing and generic authentication errors.
- Service-level registration/login with normalized email and inactive-account checks.
- Random refresh tokens whose SHA-256 hashes are persisted; refresh rotation must be atomic and replay is rejected.
- Access-token authentication re-reads the user record so disabled accounts and role changes can be enforced server-side.

## Local setup

1. From the repository root, run `npm install` using Node.js 22.13 or newer.
2. Copy `apps/dashboard/.env.example` to `apps/dashboard/.env.local`, set a real generated `JWT_SECRET`, and keep the file untracked.
3. Ensure `NEXORA_AUTH_DB_PATH` points to persistent local storage; the example path is relative to the dashboard process working directory.
4. Start the Next.js dashboard from `apps/dashboard` and open `/login`.
5. Check the session with `GET /api/auth/me`; log out with `POST /api/auth/logout`.

Before deployment, pass build/typecheck/unit/integration/lint/format/audit in CI, verify the supported Node runtime, and complete security testing. In particular, test refresh replay, concurrent registration, rate-limit behavior behind the real proxy, disabled accounts, cookie policy, and error paths.

## Known validation limitation

The repository's GitHub Actions run for this PR reports `startup_failure` with zero jobs, so the CI verification steps have not executed. No test/build pass is claimed. The existing lockfile also needs to be regenerated from the current declared workspaces before depending on `npm ci`; this repository update must be validated in a working checkout before deployment.
