# Nexora — architecture and phase status

This document describes **what exists in the repository today**, then the target structure. It is a
rule of this project that documentation reflects implemented features, not planned ones.

> **Scope:** the phase table and package descriptions below describe the TypeScript prototype under
> `packages/` and the legacy `chain/` mock. The canonical implementation is now `chain-sdk/`, a
> Cosmos SDK `v0.53.6` application backed by CometBFT `v0.38.21`. Its verified local Phase 1 state
> is recorded in [`PHASE1_COSMOS_SDK_FOUNDATION_AUDIT.md`](PHASE1_COSMOS_SDK_FOUNDATION_AUDIT.md).
> Do not apply the prototype's "no consensus protocol" limitation to `chain-sdk/`.

## Canonical SDK implementation

`chain-sdk/` is an SDK application, not a custom consensus engine:

- `app/app_config.go` registers auth, bank, staking, distribution, slashing, governance, mint,
  consensus, evidence, authz, feegrant, group, NFT, upgrade, circuit, params, epochs, IBC, and the
  Nexora exchange module.
- `cmd/nexorad/` provides `init`, `start`, genesis, key, query, and transaction commands.
- `x/exchange/` has protobuf message/query services and a collections-backed params item. Its
  `MsgPlaceOrder` and `MsgCancelOrder` handlers are stubs that validate input and return
  `ErrOrderNotReady`.
- A disposable single-validator node produced blocks and served RPC, gRPC, and REST. Multi-validator
  operation and the exchange business logic are not implemented or verified yet.

The prototype sections below remain accurate for `packages/` and `chain/`.

## Status at a glance

| Spec phase                    | State                  | What exists here                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 — Project Foundation        | **Done**               | npm workspaces, TypeScript project references, ESLint, Prettier, Vitest, env validation, `.env.example`, README, docs                                                                                                                                                                                                                                                                                                                         |
| 2 — Blockchain Core           | **Done**               | data structures, deterministic hashing, Ed25519 verification, transaction validation, block validation, state transitions, pending pool, block production, 231 unit tests                                                                                                                                                                                                                                                                     |
| 3 — Persistent Storage        | **Done (dev store)**   | `@nexora/blockchain-storage`: append-only block log + atomic state snapshot per node directory, replay-verified recovery, single-writer lock, 11 integration tests against real directories                                                                                                                                                                                                                                                   |
| 4 — Three-Node P2P Network    | **Done (dev network)** | `@nexora/blockchain-network`: `nexora-p2p/0.1` over `ws://127.0.0.1`, handshake, gossip, bounded height-based sync, per-peer rate limits, three-node integration suite, `npm run dev:node` and `npm run smoke:network`                                                                                                                                                                                                                        |
| 5 — Consensus and Test Coin   | Partial                | dev genesis allocation, transfers, fees; **no consensus protocol** — see `docs/consensus-limitations.md`                                                                                                                                                                                                                                                                                                                                      |
| 6 — Blockchain API/Explorer   | Not started            | `blockchainStatus()` and `NexoraNode.account()` are the only prepared read models                                                                                                                                                                                                                                                                                                                                                             |
| 7 — Exchange Backend          | Partial (auth only)    | `@nexora/auth`: scrypt password hashing, HS256 access tokens, refresh rotation, framework-neutral HTTP handlers for register/login/refresh/logout/me (`src/http.ts`) and a `node:sqlite` adapter for users and sessions (`src/sqlite-repository.ts`). **No order book, no matching engine, no exchange ledger, no REST API for the chain.**                                                                                                   |
| 8 — Exchange Frontend         | Partial (auth UI only) | `apps/dashboard` exists (Next.js 16 pages router + Tailwind 4) and `next build` succeeds: login/registration screen, `AuthGate`, and `/api/auth/[action]` issuing HttpOnly `SameSite=Strict` cookies with an origin check and a per-IP write limit, resolved through `@nexora/auth`'s exports map. `OrderBook.tsx` and `TradeForm.tsx` compile but call the Go mock's `/api/v1/*` endpoints on port 8080, which the real node does not serve. |
| 9 — Integration and Hardening | Partial                | `build`, `typecheck`, `lint`, `format:check`, `test`, `test:integration` and `audit` all pass and run in CI. Three executed test tiers plus three smoke scripts; no security review beyond what is written down                                                                                                                                                                                                                               |
| 10 — Testnet Readiness        | Not started            | —                                                                                                                                                                                                                                                                                                                                                                                                                                             |

## Implemented packages

```
packages/
  shared-types/        @nexora/shared-types        all typed structures, no logic, no dependencies
  config/              @nexora/config              environment validation, units, protocol limits, genesis config parsing
  auth/                @nexora/auth                scrypt password hashes, HS256 JWT, register/login/refresh/logout service, Bearer parsing, framework-neutral HTTP handlers, `node:sqlite` user and session adapter
  blockchain-crypto/   @nexora/blockchain-crypto   canonical serialization, SHA-256, Merkle, Ed25519, addresses
  blockchain-core/     @nexora/blockchain-core     transaction/block validation, state transitions, dev parameters
  blockchain-storage/  @nexora/blockchain-storage  file-backed block log, state snapshot, recovery, indexes, locking
  transaction-engine/  @nexora/transaction-engine  pending pool, block production (still no I/O)
  blockchain-network/  @nexora/blockchain-network  ws transport, peer table, sync decisions, NexoraNode
  sdk-js/              @nexora/sdk-js              33 lines calling the Go mock's `/api/v1/*` endpoints; not part of the build order and not usable against a real node
```

### Dependency direction (enforced by the build order, never circular)

```
shared-types  →  (nothing)
config        →  shared-types
blockchain-crypto → shared-types, config
blockchain-core   → shared-types, config, blockchain-crypto
blockchain-storage → shared-types, config, blockchain-crypto, blockchain-core
transaction-engine → shared-types, config, blockchain-crypto, blockchain-core, blockchain-storage
blockchain-network → everything above, plus `ws`
```

`@nexora/config` deliberately depends only on `shared-types`, so limits such as `GENESIS_HEIGHT` and
`MIN_FEE_BASE_UNITS` have exactly one definition used by both the crypto and the core layers.

### Package boundaries

- **`@nexora/shared-types`** — types plus two format-version constants
  (`TRANSACTION_FORMAT_VERSION`, `BLOCK_FORMAT_VERSION`) and `MAX_TRANSACTION_DATA_BYTES`. No
  runtime logic. Amounts are `BaseUnitAmount = bigint`, addresses are `WalletAddress = string`,
  digests are `HexString`.
- **`@nexora/config`** — `loadEnv()`/`parseEnv()` validate every environment variable at startup
  and throw a `ConfigError` naming the offending variable; secret values are never echoed.
  `parseBaseUnits`/`formatBaseUnits` convert between whole tokens and integer base units using
  string arithmetic only. Limits live in `limits.ts`.
- **`@nexora/blockchain-crypto`** — the only place that hashes, signs or verifies.
  `canonicalEncode` (deterministic, type-tagged), `sha256Hex`, `computeMerkleRoot`,
  `transactionSignPayload` / `transactionIdPayload` / `blockHeaderHashPayload`, `sealBlock`,
  `generateEd25519KeyPair` / `signPayload` / `verifySignature`, `addressFromPublicKeyHex`.
  All primitives come from `node:crypto`; there is no hand-written cryptography.
- **`@nexora/blockchain-core`** — the consensus _rules_.
  `inspectTransaction` (stateless), `validateTransaction` (adds replay + ledger checks),
  `validateBlock`, `applyBlock`, `validateAndApplyBlock`, `createGenesis`, `createChainParams`,
  `supplyInvariantViolation`, `blockchainStatus`, `createConsensusState`.
  **Pure and synchronous: no HTTP, no sockets, no database, no filesystem.** That is what makes the
  rules testable and keeps consensus logic out of future controllers.
- **`@nexora/blockchain-storage`** — the only package allowed to touch the disk.
  `FileChainStore.open()` locks a directory, replays and re-validates the stored block log, verifies
  the account snapshot against that replay, and rebuilds the height / hash / transaction indexes.
  `commit()` re-checks header integrity, continuity and the supply invariant before appending. See
  [`docs/persistence-and-recovery.md`](docs/persistence-and-recovery.md). It contains **no consensus
  rule**: it refuses honest-but-wrong writes, and a peer-supplied block still goes through
  `validateAndApplyBlock` first.
- **`@nexora/transaction-engine`** — what waits to be committed, and how a block gets made.
  `TransactionPool` admits a transaction only after `validateTransaction` against real ledger state,
  keeps one next-expected nonce per sender, preserves arrival order (`selectForBlock`) and is
  explicitly **not** the replay authority — `includedTransactionIds` in the state is. `produceBlock`
  packs the pool, seals the header and then runs the result through the same validation-and-apply path
  a peer's block uses. Still no sockets, no timers, no filesystem: the node owns those.
- **`@nexora/blockchain-network`** — the only package that opens a socket. `NexoraNode` owns a store, a
  pool, a `PeerRegistry` and a transport, and drives one serialized handler queue so a peer cannot
  interleave itself between a status update and the request it triggered. `sync.ts` holds the decisions
  as pure functions (`planPeerSync`, `decideIngestion`, `planBlockResponse`). It adds **no** validation
  rule and **no** trust: see [`docs/p2p-networking-and-sync.md`](docs/p2p-networking-and-sync.md).

## The validation pipeline

Order matters; each stage is a separate test case.

1. **`inspectTransaction`** — shape → format version → `chainId` matches this node → both addresses
   well-formed → `amount > 0` → `fee >= 0` and `fee >= minFeeBaseUnits` → `nonce >= 0` → `data` size
   → public key and signature are well-formed hex → **`from` must derive from the embedded public
   key** → **Ed25519 signature verifies** → recomputed id equals the stated id.
   A sender address is never accepted as proof of ownership.
2. **`validateBlock`** — shape → version → recomputed header hash equals `block.hash` → header
   `nonce` is 0 → producer is in the validator set → transaction count within the limit →
   Merkle root recomputes → (with a parent) height, `previousHash`, timestamp bounds → every
   transaction re-inspected, plus duplicate-id checks inside the block and against the chain.
   A block from a connected peer is validated exactly like a block from a stranger.
3. **`applyBlock`** — copies the account map, then in block order: replay check first (so a replayed
   transaction fails on its id, not incidentally on a moved nonce), nonce equals the account nonce,
   `amount + fee <= balance`, debit / credit / nonce bump, fee routed by `feeMode`. Any failure
   returns an error and the caller keeps the untouched state: application is all-or-nothing.
   Finally `sum(balances) + burnedFees === totalSupplyBaseUnits` must hold.

Errors come back as `ValidationResult` values with a `ChainErrorCode` (`insufficient_balance`,
`block_previous_hash_mismatch`, `supply_invariant_violated`, …) rather than thrown strings, so an
API layer can map them to responses without parsing messages.

## Testing strategy

- `tests/unit/` — Vitest, aliased to package **sources** so no build step is needed. This is `npm test`
  (230 tests / 17 files, including the protocol, peer-table, sync-decision and auth suites).
- `tests/integration/` — `npm run test:integration` (21 tests / 2 files). Storage tests run against
  real temporary directories under the OS temp root: no filesystem call is mocked, every case writes
  bytes, closes the store and opens it again. Network tests start **three real in-process nodes** on
  real `ws` ports and a raw `ws` peer that misbehaves on purpose.
- `npm run test:network` — the same network suite, addressable on its own (60 tests across the four
  network files). It was a phase gate until Phase 4 replaced it.
- `npm run smoke` — builds first, then runs `scripts/smoke.ts` against the compiled `dist` output:
  two nodes reproduce genesis, sign and validate transfers, apply two blocks, and reject a block whose
  transaction was edited in place (`signature_invalid`), a block whose transaction was substituted
  (`block_merkle_root_mismatch`) and a replayed transaction (`duplicate_transaction`). It proves the
  packages work as _consumers_ will consume them.
- `npm run smoke:persistence` — builds first, then runs `scripts/smoke-persistence.ts` against a real
  scratch directory: commits blocks, restarts the process, then damages the data the way a crash does
  (torn final line, inflated snapshot, lock held by a dead pid) and reports what recovery actually
  removed, refused and healed. The directory is deleted afterwards.
- `npm run smoke:network` — builds first, then starts three nodes on the documented development ports
  `127.0.0.1:4101/4102/4103`, each with its own data directory, forms the mesh, relays a signed
  transfer, produces and propagates blocks, stops one node, lets the chain outrun it by three blocks,
  restarts it from its own directory and waits for it to catch up from its peers. Prints what each node
  actually counted; deletes only the scratch directories it made.
- `npm run dev:node` — starts one real node from validated environment variables. Three of them are how
  the smoke claim above was checked outside the test runner.
- `npm run test:acceptance` — exists and **fails loudly** with "not implemented until Phase N"
  (`infrastructure/scripts/phase-gate.mjs`) instead of passing vacuously. A green run of a suite that
  does not exist would be a false claim.

## Planned layout (not created yet)

Empty stubs are deliberately not committed. These directories appear when a phase actually needs them:

```
packages/wallet-sdk/           Phase 2/6 wallet key handling outside the node process
packages/exchange-engine/      Phase 7   auth, order book, matching, ledger
apps/api/                      Phase 6   versioned REST API
apps/explorer/                 Phase 6   block explorer — not in git; a stray empty directory
                                          exists locally on some machines and is untracked
```

`apps/dashboard/` (Phase 8) is the exception: it exists, is committed and builds, but only its auth
screens and `/api/auth/[action]` route are real. See the Phase 8 row above and
`packages/sdk-js` in Implemented packages for why the trading side has nothing to talk to.

Postgres and Redis are **not** required by anything in this repository. The Phase 3 store is
intentionally file-backed so that restart recovery can be tested on a machine with no daemon
available; a database driver would be a second implementation of the same contract, added in a later
phase only when there is something to scale.

## Machine constraints recorded while building

`docker-compose.yml` and the `DATABASE_URL` / `REDIS_URL` variables are committed as **unverified
spec artifacts**: the machine this code was built on has no Docker, no Redis and no running Postgres
server, so nothing that needs them was ever executed. Phase 3's storage target is therefore a
file-backed store under `.nexora-data/node-<id>/`, which is testable here without a daemon.
