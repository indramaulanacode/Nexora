# Nexora Development Progress Report

Written against the working tree of this repository. Every statement below was checked by running the
command it refers to; nothing here is a plan described as a result.

## What this repository actually contains

A **TypeScript monorepo** implementing **Nexora Core** — an independent development blockchain network.
Blocks, transactions, hashing, signatures, persistent storage and the three-node P2P layer exist and are
tested here; the wallet SDK, REST API and explorer are later phases and are **not** present. In later
phases still, a **simulated** exchange dashboard (**Nexora Exchange**). The governing specification is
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

| Phase | Scope                       | State                                                                                                                                                    |
| ----- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Project Foundation          | **Done** — workspaces, project references, ESM, strict TS, ESLint, Prettier, Vitest, env validation                                                      |
| 2     | Blockchain Core             | **Done** — hashing, serialization, Ed25519, transaction/block validation, state transitions, pending pool, block production                              |
| 3     | Persistent Storage          | **Done (development store)** — `@nexora/blockchain-storage`, replay-verified restart recovery                                                            |
| 4     | Three-Node P2P Network      | **Done (development network)** — `@nexora/blockchain-network` on `ws://127.0.0.1:4101-4103`, gossip, bounded sync, 60 tests in the network tier          |
| 5     | Consensus and Test Coin     | Partial — dev genesis allocation, transfers, fee burning/payout; **no consensus protocol**                                                               |
| 6     | Blockchain API and Explorer | Not started (`blockchainStatus()` and `NexoraNode.account()` are the only prepared read models)                                                          |
| 7     | Exchange Backend            | Not started                                                                                                                                              |
| 8     | Exchange Frontend           | Not started (no `apps/` directory yet)                                                                                                                   |
| 9     | Integration and Hardening   | Partial — lint/typecheck/test/build/audit in the loop, three executed test tiers and three smoke scripts; no security review beyond what is written down |
| 10    | Public Testnet Readiness    | Not started                                                                                                                                              |

The specification's "Definition of Done" is **not** met, and no production-grade or Byzantine-fault-
tolerant property is claimed — see [`docs/consensus-limitations.md`](docs/consensus-limitations.md).

## What was built in this session (Phase 4)

`packages/blockchain-network/` — the only package permitted to open a socket — plus
`packages/transaction-engine/`, the pending pool and producer it drives.

- **Wire protocol `nexora-p2p/0.1`** — one JSON envelope (`protocolVersion`, `type`, `senderId`,
  `sentAt`, payload) over `ws://`, with eight message types (handshake, handshake-ack, status,
  transactions, block, get-blocks, blocks, peers). Every field is checked by hand-rolled decoding;
  unknown types are refused, a 4 MiB cap is enforced at the socket _and_ in the codec, and a binary
  frame is treated as a protocol violation rather than parsed into garbage.
- **Handshake** — both sides introduce themselves the moment a socket attaches, and either
  introduction establishes the peer after three checks: not my own node id, same chain id, not a second
  connection to a node id already in the table. The `handshake-ack` carries the acking node's own
  identity, never an echo. `NexoraNode` refuses to announce port `0`: identity, handshake payload and
  peer table are rebuilt once `listen()` reports the real port.
- **Duplicate sockets resolved deterministically** — when two nodes dial each other at once there are
  two sockets between them, and both ends must keep the same one: the node with the smaller id keeps the
  connection it dialled, the larger keeps the connection it accepted, the loser is closed with `4002`.
  The close code then decides the reconnect bookkeeping (a duplicate owes no retry; any other loss backs
  off 1 s → 30 s), and a dial target is never forgotten while a connection to that peer still lasts.
- **Propagation and synchronization** — transactions and blocks are gossiped to established peers except
  the one that just supplied them; `status` announcements drive a bounded, page-limited `get-blocks`
  catch-up (64 blocks, genesis never served). Ingestion is decided by pure functions: only a block at
  `local.height + 1` whose `previousHash` is the local head hash is applied. **Same height, different
  hash is reported as `syncStalled` and followed by nothing — there is no fork-choice rule.**
- **Refusals that were tested by attacking them** — a raw `ws` peer on another chain id, a handshake
  naming the receiving node itself, a forged block relayed by a connected peer (the block is rejected
  _and_ the sender disconnected), a peer exceeding 200 messages/second, a re-relayed transaction
  (counted as a duplicate, not a second pool entry), a peer that sends undecodable bytes, and a node
  that is asked to connect to itself.
- **`npm run dev:node`** starts a real node from validated environment variables;
  **`npm run smoke:network`** starts three on `127.0.0.1:4101/4102/4103` with separate data directories
  and drives mesh → relay → produce → apply → stop → outrun → restart → catch up.
- Six transport/protocol defects were found by running the suite and reading real socket logs, not by
  inspection: handshakes announcing port `0`, an ack that echoed the peer's own id (and so failed its
  own self-connection rule), a dedupe rule that left simultaneously-dialling pairs with no connection at
  all, an infinite redial loop after a duplicate close, a lost first message (a peer's handshake can
  arrive in the same tick as the dial's `open`, before handlers are attached — the link now buffers and
  replays), and two concurrent maintenance passes dialling the same address twice inside one tick.

Supporting changes: `tests/unit/network-{protocol,peers,sync}.test.ts` (50 cases),
`tests/integration/network.test.ts` (10 cases on real sockets), `docs/p2p-networking-and-sync.md`,
`scripts/run-node.ts`, `scripts/smoke-network.ts`, `ws` + `@types/ws` added as dependencies,
`npm run test:network` **ungated** (it now runs the four network files), `npm run test:acceptance`
reworded to the phases it actually waits for, and a `NexoraNode.account()` read accessor that
`blockchain-core`'s `findAccount` already provided.

### Carried over from the previous session (Phase 3)

`packages/blockchain-storage/` — append-only `blocks.jsonl`, an atomic `state.json` snapshot that is
verified against a full replay rather than trusted, replay-verified recovery that re-uses the Phase 2
validation pipeline, a damage policy that discards only a torn final line and reports it, an exclusive
`nexora.lock` for one writer per directory, and indexes rebuilt during replay. Tests grep every stored
byte for the signers' private keys. See `docs/persistence-and-recovery.md`.

## Commands actually executed

Run in this repository, with the exit codes observed:

| Command                     | Result                                                                         |
| --------------------------- | ------------------------------------------------------------------------------ |
| `npm install`               | 0 — lockfile respected, `found 0 vulnerabilities`                              |
| `npm run format`            | 0 — Prettier wrote the tree; `format:check` clean afterwards                   |
| `npm run typecheck`         | 0 — no errors                                                                  |
| `npm run lint`              | 0 — no errors or warnings                                                      |
| `npm run build`             | 0 — seven packages emit `dist/` + declaration files                            |
| `npm test`                  | 0 — **216 unit tests passed across 13 files**                                  |
| `npm run test:integration`  | 0 — **21 integration tests passed** (real directories + real sockets)          |
| `npm run test:network`      | 0 — **60 network tests passed across 4 files** (no longer a phase gate)        |
| `npm run smoke`             | 0 — genesis reproduced, 2 blocks applied, 3 dishonest blocks rejected          |
| `npm run smoke:persistence` | 0 — restart, torn log, lying snapshot and contested lock all handled           |
| `npm run smoke:network`     | 0 — three nodes on 4101/4102/4103, one shared head, restart caught up 3 blocks |
| `npm run dev:node` × 3      | 0 — three processes meshed on real ports; SIGINT closed peers with `1001`      |
| `npm run audit`             | 0 — `found 0 vulnerabilities` at `--audit-level=high`                          |
| `npm run test:acceptance`   | **1 by design** — phase gate: Phases 6, 7 and 9                                |

Numbers from the real `smoke:network` run: three listeners on 4101/4102/4103, "each node has two
established peers", head `ea62f943a283b8ec…` at height 1 shared by all three, identical balances on all
three nodes (`49999999.9999746` / `50000000.000025 NEX`), `0.0000004 NEX` burned against a
`1000000000 NEX` supply, node-3 reopened its directory at height 1, was **3 blocks behind**, and caught
up to height 4 applying 3 blocks from peers.

## Known issues and limitations

- **No consensus protocol.** A single configured dev validator produces blocks; this is not BFT, not
  finality, not a public network. Documented in `docs/consensus-limitations.md`.
- **Development account keys are publicly derivable** (`sha256("nexora-dev-account-v1/<label>")`), by
  design so a local chain needs no key management. They must never hold anything of value.
- **Addresses carry no checksum** (`nex1` + first 20 bytes of SHA-256 over the public key). A mistyped
  address is undetectable until signing fails.
- **`chainId` is not part of the block header**, so a foreign chain's directory is normally detected
  while re-inspecting its transactions; a chain whose genesis allocation differs is caught by the
  stored-genesis comparison. Header-level domain separation was **not** done in Phase 4 and is still
  open.
- **No fork choice and no reorganization.** Nodes compare heads; when a peer is at the same height with
  a different hash the node records `syncStalled` with both hashes and applies nothing. Choosing between
  two valid heads is agreement, and agreement is not implemented.
- **Node identity is unauthenticated.** A peer's `nodeId` is a self-declared string, the handshake is
  unsigned and `NodeIdentity.nodePublicKey` is `null`, so duplicate-connection resolution and the
  self-connection check assume an honest claim.
- **Loopback only, no TLS.** `ws://127.0.0.1` with no `wss://`, no certificate handling and no peer
  allowlist; the peer table cap (24) is a limit, not eclipse protection. `docker-compose.yml` describes
  a four-service layout that has never been run here.
- **The peer table and discovered addresses are memory only** — a restart re-reads `NEXORA_P2P_PEERS` and
  re-learns the rest from advertisements.
- **No status heartbeat.** A peer that goes quiet is noticed when its socket closes, not when it stalls;
  synchronization is driven by announcements made on connect and after each applied block.
- **Full replay on open is O(chain length)** and there is no pruning, checkpointing or compaction.
- **No `fsync` of the directory entry after the snapshot rename**, so a power cut can lose the
  snapshot itself — replay rebuilds it, which is precisely why the snapshot is not trusted.
- `docker-compose.yml`, `DATABASE_URL` and `REDIS_URL` are committed **unverified** spec artifacts; this
  machine has no Docker, no Redis and no running Postgres, so nothing that needs them was executed.
- The specification's §20 "Definition of Done" is not met and is not claimed.

## Next step

**Phase 6 — Blockchain API and Explorer.** The node now has everything a read API needs and no way to
expose it: `NexoraNode.status()`, `NexoraNode.account()`, `pendingTransactions()`,
`submitTransaction()` and the store's height / hash / transaction indexes are the endpoints' building
blocks. A versioned REST layer on top of them is the smallest increment that adds real capability
without pretending to a property this code does not have.

Phase 5 ("Consensus and Test Coin") is deliberately **not** the next step as written: the test-coin half
of it (genesis allocation, transfers, fees, the supply invariant) already exists and is tested, while a
real consensus protocol is a separate decision — the current single-validator simulation cannot be
upgraded into BFT by adding code to Phase 4, and this report will not describe it as though it had been.
The honest Phase 5 leftovers are recorded in `docs/consensus-limitations.md`: node identity keys, header
`chainId` domain separation, and a fork-choice rule with the tests that would justify the name.
