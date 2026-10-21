# Nexora

An independent blockchain network (**Nexora Core**) and a **simulated** cryptocurrency exchange
(**Nexora Exchange**), built as a TypeScript monorepo. The full specification lives in
[`NEXORA_DEVELOPMENT_PROMPT.md`](NEXORA_DEVELOPMENT_PROMPT.md).

> **This is a development prototype.** The native asset `NEX` is a provisional test ticker with **no
> monetary value**. There is no issuance mechanism, no mining, no staking and no real transfers of
> value. The exchange side is simulated. Nothing here is Byzantine fault tolerant, production-grade
> or final — read [`docs/consensus-limitations.md`](docs/consensus-limitations.md) before drawing
> any conclusion from a chain this code produces.
>
> `NEXORA_L1_SPEC.md`, `NEXORA_L1_ENGINEER_PROMPT.md` and `NEXORA_CLI_IMPLEMENTATION.md` describe a
> Go + Cosmos SDK "sovereign L1" that is **not implemented in this repository** — they are design
> proposals, not a status record. [`NEXORA_PROGRESS_REPORT.md`](NEXORA_PROGRESS_REPORT.md) is.

## What actually works today (Phases 1–3)

- **Monorepo foundation** — npm workspaces, TypeScript project references, ESM, strict compiler
  flags, ESLint with type-aware rules, Prettier, Vitest.
- **Deterministic hashing and serialization** — type-tagged canonical encoding, SHA-256, Merkle
  trees, domain-separated hash preimages. See
  [`docs/hashing-and-serialization.md`](docs/hashing-and-serialization.md).
- **Ed25519 keys, signatures and addresses** — via `node:crypto` only; no custom cryptography.
- **Transaction validation** — signature verified against the embedded public key, sender address
  derived from that key (a `from` field is never trusted as proof of ownership), replay protection
  by nonce and transaction id, balance and fee checks.
- **Block validation** — recomputed block hash, `previousHash` and height continuity, timestamp
  bounds, Merkle root recomputation, per-transaction re-validation, producer authorization. An
  invalid block is rejected regardless of who sent it.
- **State transitions** — all-or-nothing block application, fee burning or fee payout, and the
  supply invariant `sum(balances) + burnedFees === totalSupply`.
- **Environment configuration** — validated at startup, names the offending variable, never echoes
  secret values, keeps one data directory per node.
- **Persistent development storage** — `@nexora/blockchain-storage` keeps an append-only block log
  plus an atomic account snapshot per node directory. Opening a directory **replays and re-validates
  every stored block** through the same rules, verifies the snapshot against that replay instead of
  trusting it, repairs only a torn final line, refuses mid-log corruption, and locks the directory to
  one writer. See [`docs/persistence-and-recovery.md`](docs/persistence-and-recovery.md).
- **144 unit tests** across 8 files and **11 integration tests** that run the store against real
  temporary directories, plus `npm run smoke`, which runs the whole flow against the compiled
  packages outside the test runner: two nodes reproduce the same genesis, sign and validate transfers,
  apply two blocks, and reject three kinds of dishonest block (edited amount → `signature_invalid`,
  substituted transaction → `block_merkle_root_mismatch`, replay → `duplicate_transaction`).
  `npm run smoke:persistence` does the same for durability — restart, torn log, lying snapshot,
  contested lock — reading every number back off disk.

Not built yet: P2P networking, a block-production loop, consensus beyond a documented single-validator
simulation, the REST API, the explorer, and every part of the exchange. See
[`docs/architecture.md`](docs/architecture.md) for the phase-by-phase status.

## Requirements

- Node.js `>= 22` (developed and verified on 22.17.1), npm `>= 10` (11.6.2).
- No Docker, database or Redis is needed for anything in this repository today. Phase 3's storage is
  a plain file store, verified by writing and re-reading real directories under the OS temp root.
  `docker-compose.yml` is a **committed but unverified** spec artifact — it was never executed,
  because this machine has no Docker.

## Setup

```bash
npm install
cp .env.example .env   # optional: everything has safe development defaults
```

## Commands

| Command                     | What it does                                                                            |
| --------------------------- | --------------------------------------------------------------------------------------- |
| `npm run dev`               | TypeScript in watch mode (type errors only; no node runs until Phase 4/5/6 exist)       |
| `npm run build`             | Compile every package to `dist/` + declaration files, in dependency order               |
| `npm run typecheck`         | `tsc --noEmit` over packages, tests, scripts and config                                 |
| `npm run lint`              | ESLint (type-aware) across the repo                                                     |
| `npm run lint:fix`          | ESLint with `--fix`                                                                     |
| `npm run format`            | Prettier `--write`                                                                      |
| `npm run format:check`      | Prettier check only                                                                     |
| `npm test`                  | Vitest unit suite (no network, no database)                                             |
| `npm run test:watch`        | Vitest watch mode                                                                       |
| `npm run test:integration`  | Storage suite against real temporary directories (writes, closes, reopens)              |
| `npm run smoke`             | Build, then run `scripts/smoke.ts` end to end against the compiled output               |
| `npm run smoke:persistence` | Build, then restart-and-recover a real store in a scratch directory, and clean it up    |
| `npm run audit`             | `npm audit --audit-level=high`                                                          |
| `npm run test:network`      | **Fails on purpose** — not implemented until Phase 4                                    |
| `npm run test:acceptance`   | **Fails on purpose** — not implemented until Phases 4 and 7                             |
| `npm run reset:dev-data`    | Move `NEXORA_DATA_DIR` node directories aside; requires `--yes`, never deletes silently |

The two remaining gated test commands exist so that no one can report a green "network" or
"acceptance" run for suites that were never written.

### Commands the specification asks for that this repository does not have yet

`reset:dev-data` above is implemented and verified (it refuses to run without `--yes` and renames
rather than deletes). These are deliberately **absent**, because there is nothing to run:

| Command (when it lands)   | Needs                                              | Phase |
| ------------------------- | -------------------------------------------------- | ----- |
| `npm run dev:node`        | a node process with a P2P server and a block loop  | 4 / 5 |
| `npm run start:api`       | the versioned REST API                             | 6     |
| `npm run start:explorer`  | the explorer app                                   | 6     |
| `npm run start:dashboard` | the Next.js exchange dashboard                     | 8     |
| `npm run migrate`         | a database — the current store needs no migrations | later |

A stub script that printed "starting node" while starting nothing would be a false claim, so the gap is
documented instead.

## Layout

```
packages/
  shared-types/          all typed structures (no logic, no dependencies)
  config/                environment validation, token units, protocol limits, genesis parsing
  blockchain-crypto/     canonical serialization, SHA-256, Merkle, Ed25519, addresses
  blockchain-core/       transaction/block validation, state transitions, chain parameters
  blockchain-storage/    append-only block log, state snapshot, recovery, indexes, write lock
tests/unit/              Vitest unit tests (aliased to package sources)
tests/integration/       Vitest integration tests against real temporary directories
scripts/                 smoke.ts, smoke-persistence.ts (built packages, no test runner)
docs/                    architecture, hashing rules, persistence, consensus limitations
infrastructure/scripts/  phase gate, build clean, dev-data reset helpers
```

Later-phase packages (`blockchain-network`, `transaction-engine`, `wallet-sdk`, `exchange-engine`) and
`apps/` are **not** scaffolded as empty stubs; they are created when a phase actually needs them.

## Environment variables

All of them are optional for development and validated by `@nexora/config`; see
[`.env.example`](.env.example) for the annotated list. Notable ones:

- `NEXORA_CHAIN_ID` (`nexora-dev-1`), `NEXORA_NETWORK_ID`, `NEXORA_NODE_ID` — chain and node identity.
- `NEXORA_DATA_DIR` (`.nexora-data`) — root for one `node-<id>/` subdirectory per node.
- `NEXORA_TOKEN_TICKER` (`NEX`, test asset) and `NEXORA_TOKEN_DECIMALS` (8).
- `NEXORA_FEE_MODE` (`burn` | `validator`), `NEXORA_VALIDATOR_ADDRESS`.
- `SESSION_SECRET` / `JWT_SECRET` — must be ≥ 32 characters when a service needs them, never
  committed, never logged, never generated silently. `requireAuthSecrets()` enforces this from
  Phase 7 onward.
- `DATABASE_URL` / `REDIS_URL` — placeholders for later phases; nothing here connects to them.

## Security posture

- Amounts are `bigint` base units end to end. Token values are parsed from decimal **strings**, so
  no amount ever passes through a floating-point number.
- Private keys never enter chain state, block data, logs or this repository's storage paths. The
  development accounts in `blockchain-core/dev-accounts.ts` are derived from **publicly known
  labels on purpose** so a local chain needs no key management — they must never hold anything of
  value, and real wallets will sign outside the node process (Phase 2's `wallet-sdk`).
- Sender ownership is proven by signature + derived address, never by the address a caller typed.
- Every inbound block is fully re-validated; peer identity grants no trust.
- **On disk**: the block log is authoritative and the account snapshot is verified against a full
  replay before it is used, so a tampered `state.json` cannot change the ledger. One writer per data
  directory is enforced with a lock file, and a damaged log stops the node instead of silently
  shortening the chain. Both properties are covered by tests that write the damage on purpose.
- Startup configuration fails fast and names the variable, while secret values are masked in the
  error message.
- `npm run audit` is part of the verification loop; the current dependency tree reports zero
  vulnerabilities at `--audit-level=high`.

## Reading order for a new contributor

1. [`docs/architecture.md`](docs/architecture.md) — module boundaries and what each phase owns.
2. [`docs/hashing-and-serialization.md`](docs/hashing-and-serialization.md) — exactly what gets hashed.
3. [`docs/persistence-and-recovery.md`](docs/persistence-and-recovery.md) — what gets stored and how a
   damaged directory is recovered.
4. [`docs/consensus-limitations.md`](docs/consensus-limitations.md) — what this chain is _not_.
5. `packages/blockchain-core/src/` — the rules themselves.
