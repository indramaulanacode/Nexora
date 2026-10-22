# Nexora authentication security

## Status and scope

The current repository has no REST API, user database, registration/login routes, or exchange backend. The `@nexora/auth` package adds reusable security primitives; it does **not** by itself make any existing route private. The API and persistent account/session store must be implemented before this can be used as a complete login system.

## Implemented primitives

- Password hashing with Node.js `scrypt`, random 128-bit salts, a 64-byte derived key, and a fixed reviewed parameter set.
- Password verification with malformed-hash rejection and constant-time comparison.
- HS256 JWT access-token signing and verification with a fixed algorithm allowlist, issuer, audience, subject, role, issued-at, expiration, and unique token ID.
- Access-token TTL limited to 1–3600 seconds (default 15 minutes).
- Strict Bearer-header parsing.

## Required integration before deployment

1. Add a persistent user repository with unique normalized email/username, account status, role, password hash, and password-change timestamp.
2. Registration must validate input, normalize identifiers, handle duplicate races in the database, and never return password hashes.
3. Login must use a generic error for unknown users and wrong passwords, rate-limit by account and source, and perform a dummy password-hash verification for unknown accounts to reduce timing leaks.
4. Verify tokens on every protected request. Check account status and authorization against current server-side state; a token's `role` claim alone must not authorize sensitive operations if roles can change.
5. Use short-lived access tokens. Add refresh-token rotation and server-side revocation/session records before issuing long-lived sessions. The current primitives do not implement refresh tokens or revocation.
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
