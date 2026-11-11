# Nexora

Nexora is a sovereign Layer-1 project with three code surfaces:

- **`chain-sdk/` — canonical implementation.** A Cosmos SDK `v0.53.6` application backed by
  CometBFT `v0.38.21`, with standard auth, bank, staking, distribution, slashing, governance,
  mint, evidence, upgrade, and IBC module wiring. This is the implementation that matters.
- **`packages/` — TypeScript development prototype/reference.** A deterministic ledger, storage,
  and three-node development network with no production consensus.
- **`chain/` — abandoned in-memory Go mock.** It has no Cosmos SDK dependencies and is kept only
  as a reference; see [`chain/README.md`](chain/README.md).

> **This is not a production network.** `NEX` is a provisional test ticker with **no monetary
> value**. The canonical SDK app currently uses the development denomination `stake`; that is not
> approved NEX tokenomics. The exchange module is a scaffold and rejects order messages with
> `ErrOrderNotReady`. Nothing here is mainnet-ready. Read
> [`docs/consensus-limitations.md`](docs/consensus-limitations.md) before drawing conclusions from
> any chain this code produces.
>
> **Verified status (2026-11-11):** from `chain-sdk/`, `go mod verify`, the test suite, the
> race-enabled suite, `go vet`, and `make install` passed. A disposable single-validator node
> initialized from fresh genesis, produced blocks, served RPC/gRPC/REST, accepted a bank
> transaction, shut down gracefully, restarted, and preserved state. See
> [`docs/PHASE1_COSMOS_SDK_FOUNDATION_AUDIT.md`](docs/PHASE1_COSMOS_SDK_FOUNDATION_AUDIT.md) for
> exact commands, exit codes, and commit SHA. CI on the same commit and a multi-validator testnet
> remain outstanding.
>
> `NEXORA_L1_SPEC.md`, `NEXORA_L1_ENGINEER_PROMPT.md`, and `NEXORA_CLI_IMPLEMENTATION.md` are design
> proposals, not status records. [`MIGRATION.md`](MIGRATION.md) tracks the staged SDK/CometBFT
> migration and its gates. `NEXORA_PROGRESS_REPORT.md` is superseded and says so.

## Canonical Cosmos SDK application (`chain-sdk/`)

The following was executed locally against commit `0686336` and is recorded in the Phase 1 audit:

- `go version`, `go mod verify`, `go test -mod=readonly ./...`,
  `go test -mod=readonly -race ./...`, `go vet ./...`, and `make install` all passed.
- `nexorad init` produced a fresh genesis; `genesis validate` accepted it.
- A single validator produced blocks; RPC (`26657`), gRPC (`9090`), and REST (`1317`) responded.
- A signed `MsgSend` transaction was included in a block and changed the recipient balance.
- `SIGTERM` shut the node down cleanly; a restart reloaded state and continued from the previous
  height without replaying from genesis.
- The exchange query service responds over gRPC and REST, but the exchange message handlers are
  still stubs. See the audit for the current REST path.

**Not verified yet:** multi-validator consensus, staking/slashing/governance flows, the exchange
matching engine, CI execution on this commit, and any mainnet configuration.

## TypeScript prototype (Phases 1–4)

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
- **Pending pool and development block production** — `@nexora/transaction-engine` admits a
  transaction only after validating it against real ledger state (next expected nonce per sender, fee
  floor, balance), preserves arrival order when packing a block, and puts every produced block through
  the same `validateAndApplyBlock` a peer's block uses. An idle tick produces nothing rather than
  writing an empty block.
- **Three-node WebSocket P2P network** — `@nexora/blockchain-network`: `nexora-p2p/0.1` messages over
  `ws://127.0.0.1`, a symmetric handshake with chain-id and self-connection refusal, transaction and
  block gossip, height-based catch-up in bounded pages, per-peer rate limiting, message-size caps, and
  a deterministic rule for the two sockets that appear when two nodes dial each other. A node refuses
  an invalid block **and drops the peer that sent it**. See
  [`docs/p2p-networking-and-sync.md`](docs/p2p-networking-and-sync.md). There is **no fork-choice rule**:
  a peer at the same height with a different head is reported as `syncStalled` and never followed.
- **231 unit tests** across 17 files, **21 integration tests** across 2 files (storage against real
  temporary directories; the network suite against three in-process nodes on real sockets), and
  `npm run smoke`, which runs the whole flow against the compiled packages outside the test runner: two
  nodes reproduce the same genesis, sign and validate transfers, apply two blocks, and reject three
  kinds of dishonest block (edited amount → `signature_invalid`, substituted transaction →
  `block_merkle_root_mismatch`, replay → `duplicate_transaction`). `npm run smoke:persistence` does the
  same for durability — restart, torn log, lying snapshot, contested lock — reading every number back
  off disk. `npm run smoke:network` starts three nodes on the documented ports 4101/4102/4103 with
  three separate data directories, then forms the mesh, relays a transaction, shares one head, and
  restarts a node that had fallen three blocks behind.

Not built in the TypeScript prototype: consensus beyond a documented single-validator simulation,
the REST API, the explorer, and every part of the exchange. See
[`docs/architecture.md`](docs/architecture.md) for the phase-by-phase prototype status. The
canonical SDK app in `chain-sdk/` is tracked separately in the Phase 1 audit.

## Requirements

- Node.js `>= 22.13.0` (needed for the built-in `node:sqlite` adapter; developed on Node 22), npm `>= 11`.
- Both floors are enforced by `.npmrc` (`engine-strict=true`), so `npm ci` on an older toolchain stops with
  `EBADENGINE` and the actual versions. npm 10 is specifically rejected because `npm ci` under npm 10.8.2
  silently omits the optional `@rolldown/binding-linux-x64-gnu` package that vitest 5 loads, which makes the
  whole test suite fail with `Cannot find native binding` rather than an engine warning. If you see that error,
  upgrade npm (`npm install -g npm@11`) rather than debugging vitest.
- No Docker, database or Redis is needed for anything in this repository today. Phase 3's storage is
  a plain file store, verified by writing and re-reading real directories under the OS temp root, and
  Phase 4's network is verified with real `ws` sockets on `127.0.0.1` — no external service, no daemon,
  no inbound firewall rule. `docker-compose.yml` is a **committed but unverified** spec artifact — it
  was never executed, because this machine has no Docker.

## Setup

```bash
npm install
cp .env.example .env   # optional: everything has safe development defaults
```

`.nvmrc` selects Node 24 for local use because it bundles an npm that satisfies the `>= 11` floor. CI runs the
floor itself (Node 22) with `npm-version: 11` pinned, so the minimum supported version stays exercised rather
than only the version developers happen to have installed.

## Commands

| Command                     | What it does                                                                                |
| --------------------------- | ------------------------------------------------------------------------------------------- |
| `npm run dev`               | TypeScript in watch mode (type errors only)                                                 |
| `npm run dev:node`          | Build, then start one real P2P node from `NEXORA_*` environment variables (Ctrl-C stops it) |
| `npm run build`             | Compile the 8 chain/auth packages to `dist/` + declaration files, in dependency order       |
| `npm run typecheck`         | `tsc --noEmit` over packages, tests, scripts and config                                     |
| `npm run lint`              | ESLint (type-aware) across the repo                                                         |
| `npm run lint:fix`          | ESLint with `--fix`                                                                         |
| `npm run format`            | Prettier `--write`                                                                          |
| `npm run format:check`      | Prettier check only                                                                         |
| `npm test`                  | Vitest unit suite (no network, no database)                                                 |
| `npm run test:watch`        | Vitest watch mode                                                                           |
| `npm run test:integration`  | Storage + network suites against real temporary directories and real sockets                |
| `npm run test:network`      | The P2P suite: protocol, peer table, sync decisions, and three nodes on real ports          |
| `npm run smoke`             | Build, then run `scripts/smoke.ts` end to end against the compiled output                   |
| `npm run smoke:persistence` | Build, then restart-and-recover a real store in a scratch directory, and clean it up        |
| `npm run smoke:network`     | Build, then run three nodes on 127.0.0.1:4101-4103 and clean their scratch directories      |
| `npm run audit`             | `npm audit --audit-level=high`                                                              |
| `npm run test:acceptance`   | **Fails on purpose** — not implemented until Phases 6, 7 and 9                              |
| `npm run reset:dev-data`    | Move `NEXORA_DATA_DIR` node directories aside; requires `--yes`, never deletes silently     |

### Canonical Go chain commands

Run these from `chain-sdk/`:

| Command                                                 | What it does                                                     |
| ------------------------------------------------------- | ---------------------------------------------------------------- |
| `go test -mod=readonly ./...`                           | Unit/integration tests for the app and exchange packages         |
| `go test -mod=readonly -race ./...`                     | The same suite with the race detector                            |
| `go vet ./...`                                          | Static vet checks                                                |
| `make install`                                          | Verify modules and install `nexorad` into `$(go env GOPATH)/bin` |
| `nexorad init <moniker> --chain-id <id> --home <dir>`   | Create a disposable local genesis                                |
| `nexorad start --home <dir> --api.enable --grpc.enable` | Start the node locally                                           |

`make test` currently fails in its `govulncheck` step because the Makefile uses an invalid
`go tool …@latest` invocation. That is a Phase 6 tooling fix; the acceptance commands above do not
depend on it.

The remaining gated test command exists so that no one can report a green "acceptance" run for a suite
that was never written. Starting three nodes by hand:

```bash
NEXORA_NODE_ID=1 NEXORA_P2P_PORT=4101 NEXORA_P2P_PEERS=ws://127.0.0.1:4102,ws://127.0.0.1:4103 npm run dev:node
NEXORA_NODE_ID=2 NEXORA_P2P_PORT=4102 NEXORA_P2P_PEERS=ws://127.0.0.1:4101,ws://127.0.0.1:4103 npm run dev:node
NEXORA_NODE_ID=3 NEXORA_P2P_PORT=4103 NEXORA_P2P_PEERS=ws://127.0.0.1:4101,ws://127.0.0.1:4102 npm run dev:node
```

### Commands the specification asks for that this repository does not have yet

`reset:dev-data` above is implemented and verified (it refuses to run without `--yes` and renames
rather than deletes). These are deliberately **absent**, because there is nothing to run:

| Command (when it lands)   | Needs                                              | Phase |
| ------------------------- | -------------------------------------------------- | ----- |
| `npm run start:api`       | the versioned REST API                             | 6     |
| `npm run start:explorer`  | the explorer app                                   | 6     |
| `npm run start:dashboard` | the Next.js exchange dashboard                     | 8     |
| `npm run migrate`         | a database — the current store needs no migrations | later |

A stub script that printed "starting node" while starting nothing would be a false claim, so the gap is
documented instead. `dev:node` is no longer in this list: it starts a real node, which is why `smoke`
and `test:network` can claim three of them talked.

## Layout

```
chain-sdk/               canonical Cosmos SDK v0.53.6 + CometBFT v0.38.21 application
  app/                   app wiring, module registration, genesis, config
  cmd/nexorad/           node and client CLI
  x/exchange/            exchange protobuf/wiring scaffold (no matching engine yet)
packages/
  shared-types/          all typed structures (no logic, no dependencies)
  config/                environment validation, token units, protocol limits, genesis parsing
  auth/                  password hashing, access tokens, AuthService, HTTP handlers, SQLite adapter
  blockchain-crypto/     canonical serialization, SHA-256, Merkle, Ed25519, addresses
  blockchain-core/       transaction/block validation, state transitions, chain parameters
  blockchain-storage/    append-only block log, state snapshot, recovery, indexes, write lock
  transaction-engine/    pending pool, block production loop (pure in, no sockets)
  blockchain-network/    ws transport, peer table, sync decisions, NexoraNode
  sdk-js/                33-line client for the Go mock's endpoints — not usable against a real node
apps/dashboard/          Next.js 16 auth screens + /api/auth routes; the trading UI builds but calls
                         endpoints no real node serves
chain/                   abandoned in-memory Go mock; not a Cosmos SDK chain. Read chain/README.md
tests/unit/              Vitest unit tests (aliased to package sources)
tests/integration/       Vitest integration tests: real directories, real sockets
scripts/                 smoke.ts, smoke-persistence.ts, smoke-network.ts, run-node.ts
docs/                    architecture, hashing, persistence, P2P, consensus limitations, Phase 1 audit
infrastructure/scripts/  phase gate, build clean, dev-data reset helpers
```

`packages/wallet-sdk`, `packages/exchange-engine`, `apps/api` and `apps/explorer` are **not**
scaffolded as empty stubs; they are created when a phase actually needs them. `apps/dashboard`,
`packages/sdk-js` and `chain/` came from the abandoned Go/Cosmos direction described in
[`MIGRATION.md`](MIGRATION.md) — they are not part of the build order, and `chain/README.md`
explains why.

## Environment variables

All of them are optional for development and validated by `@nexora/config`; see
[`.env.example`](.env.example) for the annotated list. Notable ones:

- `NEXORA_CHAIN_ID` (`nexora-dev-1`), `NEXORA_NETWORK_ID`, `NEXORA_NODE_ID` — chain and node identity.
- `NEXORA_P2P_BIND_HOST` (`127.0.0.1`), `NEXORA_P2P_PORT` (`4101`) and `NEXORA_P2P_PEERS` — the
  development network's listen address and the peers to dial. Loopback only; there is no `wss://` yet.
- `NEXORA_DATA_DIR` (`.nexora-data`) — root for one `node-<id>/` subdirectory per node.
- `NEXORA_TOKEN_TICKER` (`NEX`, test asset) and `NEXORA_TOKEN_DECIMALS` (8).
- `NEXORA_FEE_MODE` (`burn` | `validator`), `NEXORA_VALIDATOR_ADDRESS`.
- `SESSION_SECRET` / `JWT_SECRET` — must be ≥ 32 characters when a service needs them, never
  committed, never logged, never generated silently. `requireAuthSecrets()` enforces this from
  Phase 7 onward.
- `DATABASE_URL` / `REDIS_URL` — placeholders for later phases; nothing here connects to them.

## Authentication foundation

Reusable password hashing, JWT validation, the `AuthService`, HTTP handlers, and a SQLite user/session adapter live in [`@nexora/auth`](packages/auth/src/index.ts). The Next.js dashboard mounts `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, and `GET /api/auth/me`; `/login` provides sign-in and registration, and the trading dashboard checks the current session. Tokens are set in HttpOnly cookies. Configure `JWT_SECRET` and `NEXORA_AUTH_DB_PATH` in the dashboard process environment. SQLite is for self-hosted, single-instance development only, not serverless/multi-replica deployment. This prototype does not authorize a real trading backend or support real funds. See [`docs/authentication-security.md`](docs/authentication-security.md).

## Security posture

- Amounts are `bigint` base units end to end. Token values are parsed from decimal **strings**, so
  no amount ever passes through a floating-point number.
- Private keys never enter chain state, block data, logs or this repository's storage paths. The
  development accounts in `blockchain-core/dev-accounts.ts` are derived from **publicly known
  labels on purpose** so a local chain needs no key management — they must never hold anything of
  value, and real wallets will sign outside the node process (Phase 2's `wallet-sdk`).
- Sender ownership is proven by signature + derived address, never by the address a caller typed.
- Every inbound block is fully re-validated; peer identity grants no trust. An invalid block from a
  connected peer is rejected and the sender disconnected.
- **On the wire**: messages are size-capped at the socket and again in the codec, each peer is limited
  to 200 messages per second before being dropped, the peer table is capped at 24 connections, and a
  peer's `nodeId` is treated as an unproven claim (there is no node key, so no authentication — and no
  claim of it). `NEXORA_P2P_PEERS` is parsed and validated as a list of `ws://`/`wss://` URLs; nothing
  on the wire can add a peer address this node will dial beyond that shape check. Private keys, seed
  phrases and secrets never enter a network message, a log line or the block log.
- **On disk**: the block log is authoritative and the account snapshot is verified against a full
  replay before it is used, so a tampered `state.json` cannot change the ledger. One writer per data
  directory is enforced with a lock file, and a damaged log stops the node instead of silently
  shortening the chain. Both properties are covered by tests that write the damage on purpose.
- Startup configuration fails fast and names the variable, while secret values are masked in the
  error message.
- `npm run audit` is part of the verification loop and **passes with zero advisories**. It used to be
  red on `apps/dashboard` alone: the Next.js 14 line carried six advisories (including a critical DoS)
  fixed only in Next 16.3+, and Tailwind 3.x pulled in `braces`, which has no patched release. Both
  are gone because the dashboard now runs Next 16 and Tailwind 4 — the gate was not narrowed to
  production dependencies.
- The canonical `chain-sdk/` app delegates consensus to CometBFT and transaction signing to the
  Cosmos SDK. Local test keys created during verification lived only in a disposable `/tmp` home and
  were never committed. No production keys, mnemonics, or genesis files belong in this repository.

## Reading order for a new contributor

1. [`docs/PHASE1_COSMOS_SDK_FOUNDATION_AUDIT.md`](docs/PHASE1_COSMOS_SDK_FOUNDATION_AUDIT.md) — what was
   actually built, started, and tested in the canonical SDK app.
2. [`MIGRATION.md`](MIGRATION.md) — the staged migration gates and current Phase 1 status.
3. [`docs/architecture.md`](docs/architecture.md) — TypeScript prototype module boundaries and phases.
4. [`docs/hashing-and-serialization.md`](docs/hashing-and-serialization.md) — exactly what gets hashed.
5. [`docs/persistence-and-recovery.md`](docs/persistence-and-recovery.md) — what gets stored and how a
   damaged directory is recovered.
6. [`docs/p2p-networking-and-sync.md`](docs/p2p-networking-and-sync.md) — the wire protocol, peer table
   and what synchronization does and refuses to do.
7. [`docs/consensus-limitations.md`](docs/consensus-limitations.md) — what the prototype chain is _not_.
8. `packages/blockchain-core/src/` — the rules themselves.
