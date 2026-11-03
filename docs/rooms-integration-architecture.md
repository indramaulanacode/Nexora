# Rooms Network integration architecture

**Status: proposal / Phase 0.** This document defines a safe integration boundary between Rooms and Nexora. It does not claim that a Rooms module, wallet bridge, or production Nexora API already exists.

## Decision

Rooms remains an off-chain collaboration application. Nexora is the chain-backed identity, ownership, membership, and integrity layer.

- **Nexora canonical chain:** the committed Cosmos SDK application under `chain-sdk/`, using CometBFT through the Cosmos SDK. The TypeScript chain remains a development/reference implementation and is not a production trust root.
- **Rooms runtime:** React, Express, Socket.IO, Yjs, IndexedDB, WebRTC, and the existing account/session system continue to serve collaboration.
- **Integration:** a versioned Nexora client/API adapter connects the Rooms backend to a running Nexora node. No frontend component should talk directly to validator RPC for authorization decisions.

## Trust boundaries

```text
Rooms browser
  | existing Rooms session + optional wallet signature
  v
Rooms API / authorization adapter
  | query finalized chain state; submit signed transactions
  v
Nexora REST / gRPC gateway
  |
  v
Cosmos SDK app (x/rooms + auth/bank/staking) <-> CometBFT validators

Rooms API / Socket.IO <-> Yjs relay / IndexedDB / WebRTC
                 (collaboration payloads remain off-chain)
```

The Rooms backend is the enforcement point for HTTP and Socket.IO. It must verify chain membership and role state before granting collaboration access. A wallet signature proves control of an address; it does not, by itself, prove membership in a particular room.

## On-chain data contract

The proposed `x/rooms` module stores only the minimum deterministic state needed for ownership and authorization:

- opaque room identifier or commitment (never a user-visible room name);
- owner Cosmos address;
- member Cosmos addresses and role identifiers;
- room status and monotonically increasing revision;
- optional content commitment (hash, content type, revision, timestamp/height).

Proposed messages:

| Message            | Signer                               | Effect                             |
| ------------------ | ------------------------------------ | ---------------------------------- |
| `MsgCreateRoom`    | creator wallet                       | Register opaque room ID and owner  |
| `MsgUpdateRoom`    | owner                                | Advance room revision/status       |
| `MsgJoinRoom`      | joining wallet or authorized invitee | Add membership                     |
| `MsgLeaveRoom`     | member                               | Remove own membership              |
| `MsgGrantRole`     | owner/admin                          | Grant a bounded role               |
| `MsgRevokeMember`  | owner/admin                          | Revoke membership                  |
| `MsgAnchorContent` | member with permission               | Record a content hash and revision |

Queries should include `Room`, `Members`, `Member`, and `ContentAnchors`. Exact protobuf names and pagination are to be finalized during the module implementation.

### Never put on-chain

- document or board bodies, chat messages, meeting audio/video, attachments or file bytes;
- email addresses, real names, IP addresses, session identifiers, OAuth tokens, passwords, or private room titles/descriptions;
- encryption keys, wallet seeds, or other secrets.

A public blockchain exposes its state. Hashing a value does not make membership or transaction metadata confidential. Private-room content must remain off-chain and use application-layer encryption where confidentiality is required. A content hash proves equality to a committed digest, not authorship, confidentiality, or correctness of the underlying content.

## Wallet identity bridge

1. Rooms creates a short-lived, single-use challenge containing a cryptographic nonce, audience/origin, Rooms account ID, requested action, chain ID, and expiry.
2. The wallet signs the exact canonical challenge using a Cosmos-compatible signing method.
3. Rooms verifies the signature, address derivation, chain ID, audience, nonce, and expiry server-side.
4. Rooms links the verified chain address to the existing Rooms account only after explicit user confirmation.
5. The existing Rooms session cookie remains the application session. Wallet signatures are never stored as reusable bearer credentials.

The implementation must select and test a concrete Cosmos wallet signing standard and supported wallet set before shipping. Do not reuse the prototype's Ed25519 identity format as if it were automatically compatible with Cosmos account keys.

## Authorization and consistency rules

- The backend checks finalized chain state before authorizing room operations; it does not trust browser-supplied roles or membership claims.
- Chain writes are asynchronous. The UI must distinguish `pending`, `confirmed`, and `failed` transactions.
- Membership revocation is not instantaneous until the transaction is finalized and the Rooms backend has observed it. The backend should fail closed for sensitive operations while chain state is stale or unavailable.
- Cache chain reads only with a bounded TTL and invalidate on relevant events. Store the observed height/hash and last successful sync time.
- Make transaction submission idempotent at the integration layer; handle retries, duplicate submissions, reorg/finality assumptions, and account sequence errors explicitly.
- Preserve current Rooms account login as a fallback during rollout. Wallet login must be opt-in until the end-to-end acceptance suite passes.

## Delivery phases and gates

1. **Foundation audit:** confirm the committed `chain-sdk/` source, pinned SDK/CometBFT dependencies, reproducible build, unit tests, genesis, and local block production on the same commit.
2. **`x/rooms` module:** implement deterministic KV-backed room ownership, membership, roles, revisioning, events, queries, genesis, migration, and keeper/message/query tests. Do not modify the exchange module as part of this phase.
3. **Node API and client:** expose versioned REST/gRPC queries and transaction submission; publish a typed TypeScript SDK with explicit timeouts, retry rules, and error mapping.
4. **Rooms wallet bridge:** add challenge/signature verification and account linking behind a feature flag. Existing cookie sessions remain supported.
5. **Authorization adapter:** enforce on-chain membership/roles for room create/join/member operations and Socket.IO admission; add bounded cache and fail-closed behavior.
6. **Content anchoring:** optionally anchor Yjs document/board revision hashes. Keep all content bytes off-chain.
7. **Testnet and release:** run multi-validator tests, failure/restart tests, wallet compatibility tests, revocation tests, load/security review, and a documented rollback plan before enabling for users.

## Acceptance criteria

- A clean checkout builds and tests the canonical Cosmos SDK node from source.
- A local multi-validator network reaches deterministic finality and recovers after node restarts.
- Unauthorized and revoked wallets cannot access REST or Socket.IO collaboration endpoints.
- Invalid, expired, replayed, wrong-chain, and wrong-audience wallet challenges are rejected.
- Offline Rooms documents/boards continue to work without Nexora availability.
- Existing Rooms authentication and collaboration tests remain green with the integration flag disabled.
- No personal data or collaboration payloads are written to chain state or transaction events.
- The integration is not described as mainnet-ready until independent security review and testnet gates pass.

## Current repository reality

The Nexora README describes the TypeScript chain as a development prototype and identifies the Cosmos SDK/CometBFT migration as the intended canonical direction. The committed `chain-sdk/` tree contains the SDK app scaffold and initial exchange module, but `x/exchange` still returns `ErrOrderNotReady` for order placement. This Rooms integration must not depend on the TypeScript P2P protocol or claim production readiness. See `MIGRATION.md`, `docs/cosmos-sdk-scaffold.md`, and `docs/consensus-limitations.md`.
