# Nexora authentication security

## Status and scope

The current repository has no integrated REST server, user database, or exchange backend. The `@nexora/auth` package includes reusable security primitives, an application-level `AuthService`, and framework-neutral HTTP handlers for registration, login, refresh, logout, and identity checks. The handlers are not mounted into a running server and no persistent database adapter is included, so this is not yet a deployable login API.

## Implemented primitives

- Password hashing with Node.js `scrypt`, random 128-bit salts, a 64-byte derived key, and a fixed reviewed parameter set.
- Password verification with malformed-hash rejection and constant-time comparison.
- HS256 JWT access-token signing and verification with a fixed algorithm allowlist, issuer, audience, subject, role, issued-at, expiration, and unique token ID.
- Access-token TTL limited to 1–3600 seconds (default 15 minutes).
- Strict Bearer-header parsing.
- Service-level registration/login with normalized email, generic login errors, and an inactive-account check.
- Framework-neutral handlers for `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, and `GET /auth/me`; responses use `no-store` and generic authentication failure responses.
- Random refresh tokens whose SHA-256 hashes are persisted through an adapter interface; refresh rotation must be atomic and replay is rejected.
- Access-token authentication re-reads the user record so disabled accounts and role changes can be enforced server-side.

## Required integration before deployment

1. Implement a persistent user repository with unique normalized email, account status, role, password hash, and password-change timestamp. Its create operation must enforce email uniqueness atomically.
2. Mount the HTTP handlers in the real API server and adapt its request/response types. Enforce body-size limits and request parsing before invoking handlers. Registration must validate input, normalize identifiers, handle duplicate races in the database, and never return password hashes.
3. Login must use a generic error for unknown users and wrong passwords, rate-limit by account and source, and perform a dummy password-hash verification for unknown accounts to reduce timing leaks.
4. Verify tokens on every protected request. Check account status and authorization against current server-side state; a token's `role` claim alone must not authorize sensitive operations if roles can change.
5. Use short-lived access tokens. The service supports refresh-token rotation and logout through `RefreshSessionRepository`; implement durable session storage and make `rotate` atomic before deploying. Access JWTs remain valid until expiry unless a request checks current user status or a revocation strategy is added.
6. Use HTTPS only outside local development. For browser sessions, prefer Secure, HttpOnly, SameSite cookies and CSRF defenses for cookie-authenticated state-changing requests. Do not store long-lived tokens in localStorage.
7. Generate independent high-entropy `JWT_SECRET` and `SESSION_SECRET` values with a cryptographically secure generator, keep them in a deployment secret manager, and plan rotation. Never reuse wallet keys, API keys, or blockchain signing keys.
8. Add endpoint authorization tests for cross-account access, role changes, disabled users, brute force, replay, token expiry, refresh rotation, and logout/revocation.
9. Keep the exchange unavailable to real funds until account ownership, withdrawal authorization, MFA, audit trails, operational controls, and a full security review are complete.

## Local validation

Run:

```bash
npm install
npm run build
npm run typecheck
npm test
npm run lint
npm run format:check
npm run audit
```

These commands must pass in CI before merge. A dependency audit does not replace application security testing.
