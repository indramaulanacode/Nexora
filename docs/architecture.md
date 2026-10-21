# Nexora — architecture and phase status

This document describes **what exists in the repository today**, then the target structure. It is a
rule of this project that documentation reflects implemented features, not planned ones.

## Status at a glance

| Spec phase                    | State                | What exists here                                                                                                                                                                                  |
| ----------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 — Project Foundation        | **Done**             | npm workspaces, TypeScript project references, ESLint, Prettier, Vitest, env validation, `.env.example`, README, docs                                                                             |
| 2 — Blockchain Core           | **Mostly done**      | data structures, deterministic hashing, Ed25519 verification, transaction validation, block validation, state transitions, 144 unit tests. Missing: the mempool service and block-production loop |
| 3 — Persistent Storage        | **Done (dev store)** | `@nexora/blockchain-storage`: append-only block log + atomic state snapshot per node directory, replay-verified recovery, single-writer lock, 11 integration tests against real directories       |
| 4 — Three-Node P2P Network    | Not started          | only `NetworkMessage` types and P2P limits exist                                                                                                                                                  |
| 5 — Consensus and Test Coin   | Partial              | dev genesis allocation, transfers, fees; **no consensus protocol** — see `docs/consensus-limitations.md`                                                                                          |
| 6 — Blockchain API/Explorer   | Not started          | `blockchainStatus()` is the only prepared read model                                                                                                                                              |
| 7 — Exchange Backend          | Not started          | nothing                                                                                                                                                                                           |
| 8 — Exchange Frontend         | Not started          | nothing; no `apps/` directory yet                                                                                                                                                                 |
| 9 — Integration and Hardening | Partial              | lint/typecheck/test/build/audit run on every change; no security review beyond Phase 1 scope                                                                                                      |
| 10 — Testnet Readiness        | Not started          | —                                                                                                                                                                                                 |

## Implemented packages

```
packages/
  shared-types/        @nexora/shared-types        all typed structures, no logic, no dependencies
  config/              @nexora/config              environment validation, units, protocol limits, genesis config parsing
  blockchain-crypto/   @nexora/blockchain-crypto   canonical serialization, SHA-256, Merkle, Ed25519, addresses
  blockchain-core/     @nexora/blockchain-core     transaction/block validation, state transitions, dev parameters
  blockchain-storage/  @nexora/blockchain-storage  file-backed block log, state snapshot, recovery, indexes, locking
```

### Dependency direction (enforced by the build order, never circular)

```
shared-types  →  (nothing)
config        →  shared-types
blockchain-crypto → shared-types, config
blockchain-core   → shared-types, config, blockchain-crypto
blockchain-storage → shared-types, config, blockchain-crypto, blockchain-core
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

- `tests/unit/` — Vitest, aliased to package **sources** so no build step is needed. This is `npm test`.
- `tests/integration/` — `npm run test:integration`. Storage tests run against real temporary
  directories under the OS temp root: no filesystem call is mocked, every case writes bytes, closes
  the store and opens it again.
- `npm run smoke` — builds first, then runs `scripts/smoke.ts` against the compiled `dist` output:
  two nodes reproduce genesis, sign and validate transfers, apply two blocks, and reject a block whose
  transaction was edited in place (`signature_invalid`), a block whose transaction was substituted
  (`block_merkle_root_mismatch`) and a replayed transaction (`duplicate_transaction`). It proves the
  packages work as _consumers_ will consume them.
- `npm run smoke:persistence` — builds first, then runs `scripts/smoke-persistence.ts` against a real
  scratch directory: commits blocks, restarts the process, then damages the data the way a crash does
  (torn final line, inflated snapshot, lock held by a dead pid) and reports what recovery actually
  removed, refused and healed. The directory is deleted afterwards.
- `npm run test:network` / `test:acceptance` — these exist and **fail loudly** with "not implemented
  until Phase N" (`infrastructure/scripts/phase-gate.mjs`) instead of passing vacuously. A green run
  of a suite that does not exist would be a false claim.

## Planned layout (not created yet)

Empty stubs are deliberately not committed. These directories appear when a phase actually needs them:

```
packages/blockchain-network/   Phase 4   WebSocket peers, broadcast, sync
packages/transaction-engine/   Phase 4/5 mempool, block production loop
packages/wallet-sdk/           Phase 2/6 wallet key handling outside the node process
packages/exchange-engine/      Phase 7   auth, order book, matching, ledger
apps/api/                      Phase 6   versioned REST API
apps/explorer/                 Phase 6   block explorer
apps/dashboard/                Phase 8   Next.js + Tailwind exchange dashboard
```

Postgres and Redis are **not** required by anything in this repository. The Phase 3 store is
intentionally file-backed so that restart recovery can be tested on a machine with no daemon
available; a database driver would be a second implementation of the same contract, added in a later
phase only when there is something to scale.

## Machine constraints recorded while building

`docker-compose.yml` and the `DATABASE_URL` / `REDIS_URL` variables are committed as **unverified
spec artifacts**: the machine this code was built on has no Docker, no Redis and no running Postgres
server, so nothing that needs them was ever executed. Phase 3's storage target is therefore a
file-backed store under `.nexora-data/node-<id>/`, which is testable here without a daemon.
