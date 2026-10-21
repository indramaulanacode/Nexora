# Nexora

An independent blockchain network (**Nexora Core**) and a **simulated** cryptocurrency exchange
(**Nexora Exchange**), built as a TypeScript monorepo. The full specification lives in
[`NEXORA_DEVELOPMENT_PROMPT.md`](NEXORA_DEVELOPMENT_PROMPT.md).

> **This is a development prototype.** The native asset `NEX` is a provisional test ticker with **no
> monetary value**. There is no issuance mechanism, no mining, no staking and no real transfers of
> value. The exchange side is simulated. Nothing here is Byzantine fault tolerant, production-grade
> or final — read [`docs/consensus-limitations.md`](docs/consensus-limitations.md) before drawing
> any conclusion from a chain this code produces.

## What actually works today (Phase 1 + the core rules of Phase 2)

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
- **144 unit tests** across 8 files, plus `npm run smoke`, which runs the whole flow against the
  compiled packages outside the test runner: two nodes reproduce the same genesis, sign and validate
  transfers, apply two blocks, and reject three kinds of dishonest block (edited amount →
  `signature_invalid`, substituted transaction → `block_merkle_root_mismatch`, replay →
  `duplicate_transaction`).

Not built yet: persistence, P2P networking, a block-production loop, consensus beyond a documented
single-validator simulation, the REST API, the explorer, and every part of the exchange. See
[`docs/architecture.md`](docs/architecture.md) for the phase-by-phase status.

## Requirements

- Node.js `>= 22` (developed and verified on 22.17.1), npm `>= 10` (11.6.2).
- No Docker, database or Redis is needed for anything in this repository today.
  `docker-compose.yml` is a **committed but unverified** spec artifact — it was never executed,
  because the Phase 1 machine has no Docker.

## Setup

```bash
npm install
cp .env.example .env   # optional: everything has safe development defaults
```

## Commands

| Command                    | What it does                                                                            |
| -------------------------- | --------------------------------------------------------------------------------------- |
| `npm run dev`              | TypeScript in watch mode (type errors only; no app runs until Phase 3/4/6 exist)        |
| `npm run build`            | Compile every package to `dist/` + declaration files, in dependency order               |
| `npm run typecheck`        | `tsc --noEmit` over packages, tests, scripts and config                                 |
| `npm run lint`             | ESLint (type-aware) across the repo                                                     |
| `npm run lint:fix`         | ESLint with `--fix`                                                                     |
| `npm run format`           | Prettier `--write`                                                                      |
| `npm run format:check`     | Prettier check only                                                                     |
| `npm test`                 | Vitest unit suite (no network, no database)                                             |
| `npm run test:watch`       | Vitest watch mode                                                                       |
| `npm run smoke`            | Build, then run `scripts/smoke.ts` end to end against the compiled output               |
| `npm run audit`            | `npm audit --audit-level=high`                                                          |
| `npm run test:integration` | **Fails on purpose** — not implemented until Phase 3                                    |
| `npm run test:network`     | **Fails on purpose** — not implemented until Phase 4                                    |
| `npm run test:acceptance`  | **Fails on purpose** — not implemented until Phases 4 and 7                             |
| `npm run reset:dev-data`   | Move `NEXORA_DATA_DIR` node directories aside; requires `--yes`, never deletes silently |

The three gated test commands exist so that no one can report a green "integration", "network" or
"acceptance" run for suites that were never written.

## Layout

```
packages/
  shared-types/        all typed structures (no logic, no dependencies)
  config/              environment validation, token units, protocol limits, genesis parsing
  blockchain-crypto/   canonical serialization, SHA-256, Merkle, Ed25519, addresses
  blockchain-core/     transaction/block validation, state transitions, chain parameters
tests/unit/            Vitest unit tests (aliased to package sources)
scripts/smoke.ts       end-to-end development run against built packages
docs/                  architecture, hashing rules, consensus limitations
infrastructure/scripts/  phase gate, build clean, dev-data reset helpers
```

Later-phase packages (`blockchain-storage`, `blockchain-network`, `transaction-engine`,
`wallet-sdk`, `exchange-engine`) and `apps/` are **not** scaffolded as empty stubs; they are created
when a phase actually needs them.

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
- Startup configuration fails fast and names the variable, while secret values are masked in the
  error message.
- `npm run audit` is part of the verification loop; Phase 1 finished with zero reported
  vulnerabilities.

## Reading order for a new contributor

1. [`docs/architecture.md`](docs/architecture.md) — module boundaries and what each phase owns.
2. [`docs/hashing-and-serialization.md`](docs/hashing-and-serialization.md) — exactly what gets hashed.
3. [`docs/consensus-limitations.md`](docs/consensus-limitations.md) — what this chain is _not_.
4. `packages/blockchain-core/src/` — the rules themselves.
