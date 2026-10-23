# Nexora Development Progress Report — SUPERSEDED

> **This report is inaccurate and is kept only as a record of what was claimed.** Do not use
> it for status. Authoritative sources:
>
> - [`README.md`](README.md) — what actually works.
> - [`docs/consensus-limitations.md`](docs/consensus-limitations.md) — what cannot be trusted.

| Claim in the original report                                                         | Actual state                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Functional Full-Stack Layer 1 Blockchain Prototype"                                 | A TypeScript blockchain core (Phases 1–4) plus an in-memory Go mock. Not full-stack: the exchange, REST API and explorer are unbuilt.                                                                                                 |
| "Custom Go-based Blockchain (Cosmos SDK pattern)"                                    | `chain/go.mod` has zero dependencies. No Cosmos SDK code exists. See [`MIGRATION.md`](MIGRATION.md).                                                                                                                                  |
| "`nexorad` binary built and verified"                                                | It builds, and does nothing: `App.Run()` and `App.Close()` return `nil`, and the committed binary is a build of the mock.                                                                                                             |
| "Consensus: CometBFT/Tendermint (Simulated P2P & PoS)"                               | No consensus protocol, no CometBFT, no PoS, no staking, no slashing. One authorized validator address, checked by string comparison.                                                                                                  |
| "On-chain Limit Order Book with a deterministic matching engine"                     | `chain/x/exchange` matches orders in a Go map in one process, with no balances, signatures or persistence. The TypeScript side has no exchange module at all.                                                                         |
| "RPC API Server (HTTP) implemented" / "RPC API Gateway → TS SDK → Next.js Dashboard" | The only HTTP server is the mock's. `apps/dashboard` does not compile: it imports `@nexora/sdk-js`, which exports only `NexoraClient`, and calls `/api/v1/orderbook` on port 8080 — an endpoint of the mock, not of the running node. |
| "`@nexora/sdk-js` library built for frontend integration"                            | 31 lines pointing at endpoints that do not exist; its types come from `packages/shared-types/index.ts`, a stray file outside that package's build.                                                                                    |
| "Shared TS types synchronized with Go prototypes"                                    | The two sides share no generated code and no wire format.                                                                                                                                                                             |
| "IBC simulation for cross-chain assets"                                              | `chain/x/ibc/ibc.go` is a stub; nothing connects to another chain.                                                                                                                                                                    |
| "Security Audit: full review of `x/exchange`"                                        | `SECURITY_AUDIT.md`, listed as an artifact below, does not exist in the repository.                                                                                                                                                   |
| "100% feature-complete / Ready for Production Migration"                             | Not true on any measure.                                                                                                                                                                                                              |

The artifact table listed `NEXORA_L1_SPEC.md`, `NEXORA_CLI_IMPLEMENTATION.md`,
`SECURITY_AUDIT.md` and this file. The first two remain valid as **design proposals**
(`README.md` says so explicitly); the third was never written.

## What is genuinely complete (Phases 1–4, TypeScript)

- Monorepo: npm workspaces, TypeScript project references, ESM, strict compiler flags,
  type-aware ESLint, Prettier, Vitest, CI workflow.
- Canonical serialization, type-tagged encoding, SHA-256, Merkle roots, domain separation.
- Ed25519 keys, signatures and addresses via `node:crypto` only — no custom cryptography.
- Transaction validation: signature against the embedded public key, sender address derived
  from that key, nonce and id replay protection, balance and fee checks.
- Block validation: recomputed hash, `previousHash` and height continuity, timestamp bounds,
  Merkle root recomputation, per-transaction re-validation, producer authorization.
- State transitions: all-or-nothing application, fee burn or payout, and the supply invariant
  `sum(balances) + burnedFees === totalSupply` re-checked after every block.
- Persistent development storage: append-only block log, atomic account snapshot, replay and
  re-validation on open, torn-line repair, single-writer directory lock.
- Pending pool and development block production.
- Three-node WebSocket P2P network: `nexora-p2p/0.1` gossip, paged height-based catch-up,
  per-peer rate limits, message-size caps, peer eviction on invalid blocks. **No fork-choice
  rule** — a same-height divergence is reported as `syncStalled` and never followed.
- Authentication (`@nexora/auth`): scrypt password hashing, HS256 access tokens, refresh
  rotation with atomic replay prevention, SQLite adapter, framework-neutral HTTP handlers.
- 230 unit tests and 21 integration tests pass; `npm run smoke`, `smoke:persistence` and
  `smoke:network` exercise the compiled packages end to end on real sockets and real files.

## Not built

Consensus beyond the documented single-validator rule, the REST API, the explorer, every part
of the exchange, and a usable SDK client.

## Verdict

Prototype in progress — not complete, not production-ready, not final. `NEX` is a test asset
with no monetary value.
