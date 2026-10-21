# Nexora Development Progress Report

Written against the working tree of this repository. Every statement below was checked by running the
command it refers to; nothing here is a plan described as a result.

## What this repository actually contains

A **TypeScript monorepo** implementing **Nexora Core** — an independent development blockchain network
(Blocks + Transactions + P2P + Wallet + Explorer) and, in later phases, a **simulated** exchange
dashboard. The governing specification is
[`NEXORA_DEVELOPMENT_PROMPT.md`](NEXORA_DEVELOPMENT_PROMPT.md).

There is **no Go code, no Cosmos SDK application, no CometBFT node, no `chain/` directory, no
`x/exchange` module, no gRPC service, no IBC and no Keplr integration in this repository.**

> ### About the other `NEXORA_L1_*.md` / `NEXORA_CLI_IMPLEMENTATION.md` documents
>
> Three files — `NEXORA_L1_SPEC.md`, `NEXORA_L1_ENGINEER_PROMPT.md` and
> `NEXORA_CLI_IMPLEMENTATION.md` — appeared in the repository root during development and describe a
> different project: a Cosmos SDK / CometBFT "sovereign L1" with an on-chain order book, IBC and a
> public testnet. They are **design proposals, not a record of this codebase**, and they contradict the
> stack the approved plan selected (TypeScript, `node:crypto` Ed25519, WebSocket P2P, file-backed
> storage).
>
> The previous version of this file claimed those proposals' "Phase 1: Chain Foundation" and "Phase 2:
> The Exchange Module" were **complete and verified** — including a `nexorad` binary, an IAVL-backed
> order book, a deterministic matching engine and a simulation table of matched orders. **None of that
> exists here**: no such binary, no such module, no such test run. Those claims were removed. Any
> future Go/Cosmos work must start as its own decision, with its own evidence, not as a status report.

## Status against the specification's phases

| Phase | Scope                       | State                                                                                                                                                  |
| ----- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1     | Project Foundation          | **Done** — workspaces, project references, ESM, strict TS, ESLint, Prettier, Vitest, env validation                                                    |
| 2     | Blockchain Core             | **Mostly done** — hashing, serialization, Ed25519, transaction/block validation, state transitions. Missing: mempool service and block-production loop |
| 3     | Persistent Storage          | **Done (development store)** — `@nexora/blockchain-storage`, replay-verified restart recovery                                                          |
| 4     | Three-Node P2P Network      | Not started (only `NetworkMessage` types and P2P limits exist)                                                                                         |
| 5     | Consensus and Test Coin     | Partial — dev genesis allocation, transfers, fee burning/payout; **no consensus protocol**                                                             |
| 6     | Blockchain API and Explorer | Not started (`blockchainStatus()` is the only prepared read model)                                                                                     |
| 7     | Exchange Backend            | Not started                                                                                                                                            |
| 8     | Exchange Frontend           | Not started (no `apps/` directory yet)                                                                                                                 |
| 9     | Integration and Hardening   | Partial — lint/typecheck/test/build/audit in the loop, plus a real integration tier; no security review beyond what is written down                    |
| 10    | Public Testnet Readiness    | Not started                                                                                                                                            |

The specification's "Definition of Done" is **not** met, and no production-grade or Byzantine-fault-
tolerant property is claimed — see [`docs/consensus-limitations.md`](docs/consensus-limitations.md).

## What was built in this session (Phase 3)

`packages/blockchain-storage/` — the only package permitted to touch the filesystem.

- **`blocks.jsonl`** — append-only, one canonical JSON block per line, authoritative.
- **`state.json`** — account snapshot written by temp-file → `fsync` → `rename`; verified against a
  full replay on every open and rewritten from replayed truth. It is a cache, never a source of truth.
- **Recovery on open** re-uses the Phase 2 pipeline (`validateBlock` + `applyBlock`), so a directory
  cannot be recovered into a state the consensus rules would reject.
- **Damage policy**: an interrupted final line is discarded and _reported_; corruption anywhere else in
  the log, a height gap, a broken `previousHash`, a genesis/chain-id mismatch or a violated supply
  invariant stops the node with a machine-readable `StorageErrorCode`. Nothing is repaired silently.
- **Single writer per directory** via an exclusive-create `nexora.lock`, with an explicit
  `takeOverLock` opt-in for a lock left behind by a killed process.
- **Indexes** rebuilt during replay: height → block, hash → height, transaction id →
  `{height, blockHash, index}`.
- **Secrets are structurally absent** — blocks carry public keys and signatures only; tests grep every
  stored byte for the signers' private keys.

Supporting changes: `tests/integration/storage.test.ts` (11 cases against real temp directories),
`scripts/smoke-persistence.ts`, `docs/persistence-and-recovery.md`, `npm run test:integration`
ungated, `@nexora/blockchain-storage` added to the build order, and the `README.md` / architecture
status updated.

## Commands actually executed

Run in this repository, with the exit codes observed:

| Command                     | Result                                                                |
| --------------------------- | --------------------------------------------------------------------- |
| `npm install`               | 0 — lockfile respected, `found 0 vulnerabilities`                     |
| `npm run typecheck`         | 0 — no errors                                                         |
| `npm run lint`              | 0 — no errors or warnings                                             |
| `npm run format:check`      | 0 — "All matched files use Prettier code style!"                      |
| `npm run build`             | 0 — five packages emit `dist/` + declaration files                    |
| `npm test`                  | 0 — **144 unit tests passed across 8 files**                          |
| `npm run test:integration`  | 0 — **11 integration tests passed** (real directories)                |
| `npm run smoke`             | 0 — genesis reproduced, 2 blocks applied, 3 dishonest blocks rejected |
| `npm run smoke:persistence` | 0 — restart, torn log, lying snapshot and contested lock all handled  |
| `npm run audit`             | 0 — `found 0 vulnerabilities` at `--audit-level=high`                 |
| `npm run test:network`      | **1 by design** — phase gate: "not implemented until Phase 4"         |
| `npm run test:acceptance`   | **1 by design** — phase gate: Phases 4 and 7                          |

Two numbers from real runs, worth keeping in mind: the block log after two committed blocks is 2148
bytes over 3 blocks, and the recovered ledger reports `supply 1000000000 NEX | burned fees 2 |
accounts 5`.

## Known issues and limitations

- **No consensus protocol.** A single configured dev validator produces blocks; this is not BFT, not
  finality, not a public network. Documented in `docs/consensus-limitations.md`.
- **Development account keys are publicly derivable** (`sha256("nexora-dev-account-v1/<label>")`), by
  design so a local chain needs no key management. They must never hold anything of value.
- **Addresses carry no checksum** (`nex1` + first 20 bytes of SHA-256 over the public key). A mistyped
  address is undetectable until signing fails.
- **`chainId` is not part of the block header**, so a foreign chain's directory is normally detected
  while re-inspecting its transactions; a chain whose genesis allocation differs is caught by the
  stored-genesis comparison. Header-level domain separation is a Phase 4 change.
- **Full replay on open is O(chain length)** and there is no pruning, checkpointing or compaction.
- **No `fsync` of the directory entry after the snapshot rename**, so a power cut can lose the
  snapshot itself — replay rebuilds it, which is precisely why the snapshot is not trusted.
- `docker-compose.yml`, `DATABASE_URL` and `REDIS_URL` are committed **unverified** spec artifacts; this
  machine has no Docker, no Redis and no running Postgres, so nothing that needs them was executed.
- The specification's §20 "Definition of Done" is not met and is not claimed.

## Next step

**Phase 4 — Three-Node P2P Network** (`packages/blockchain-network/`: WebSocket peers on
127.0.0.1:4101/4102/4103, handshake, transaction/block propagation, height-based sync, and an
integration test that starts three in-process nodes against three storage directories). The Phase 3
store is the dependency it needed: a node now has somewhere durable to put what it receives.
