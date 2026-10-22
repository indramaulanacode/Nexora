# Nexora Core — consensus limitations (read before trusting a chain)

Nexora Core implements **block validation, ledger state transitions, durable development storage and a
three-node development network**, plus the small consensus _vocabulary_ those rules need. It does
**not** implement a consensus protocol. Nothing in this repository may be described as Byzantine fault
tolerant, production-grade, or final.

## What is actually implemented

| Capability                                     | Status                          | Where                                         |
| ---------------------------------------------- | ------------------------------- | --------------------------------------------- |
| Deterministic block validation                 | Implemented                     | `packages/blockchain-core/src/block.ts`       |
| Deterministic ledger state transition          | Implemented                     | `packages/blockchain-core/src/state.ts`       |
| Signature-based ownership enforcement          | Implemented                     | `packages/blockchain-core/src/transaction.ts` |
| Replay protection (nonce + tx id)              | Implemented                     | `transaction.ts`, `state.ts`                  |
| Supply invariant enforcement                   | Implemented                     | `genesis.ts` (`supplyInvariantViolation`)     |
| Producer authorization against a validator set | Implemented                     | `consensus.ts` (`isAuthorizedValidator`)      |
| Consensus state _reporting_                    | Implemented                     | `consensus.ts` (`createConsensusState`)       |
| Block production loop                          | Implemented (dev loop)          | `transaction-engine/src/producer.ts`          |
| Peer-to-peer propagation                       | Implemented (dev network)       | `blockchain-network/`                         |
| Chain selection / reorganization               | **Not built**                   | divergence is reported as `syncStalled`       |
| Finality                                       | Not built                       | no phase promises finality                    |
| Persistence / restart recovery                 | Implemented (development store) | `packages/blockchain-storage/`                |

`createConsensusState` returns a plain data structure that reports
`mode: 'single-validator-dev'` and `finality: 'none-dev'`. Those strings are the honest label, not
a placeholder for something stronger.

## The development consensus rule

One authorized validator — the address in `ChainParams.validators` — is expected to produce blocks,
and `validateBlock` accepts a block from a producer **only** if that producer is in the configured
validator set (`block_validator_unauthorized`). That is the whole rule. There is no voting, no
rounds, no checkpoints, no proof of work (the header `nonce` must be `0`), no staking and no
slashing.

Producing therefore requires **no key material at all**: a node started with
`NEXORA_VALIDATOR_ADDRESS` set to the authorized address will emit blocks, because authorization is a
string comparison against the configured set. That is a development convenience, not an
authentication mechanism, and it is why `npm run dev:node` refuses to produce when the address is not
in the set (`node.start()` throws rather than silently running as an observer).

## Failure modes that are therefore still open

1. **A compromised validator can halt or rewrite the chain.** With a single authorized producer,
   that key can produce two different valid blocks at the same height. Nothing in Phase 1 detects
   or punishes that; a reorganization rule does not exist yet.
2. **No finality at any depth.** A block that was applied can be displaced by another block that
   also satisfies the validation rules. Consumers must not treat `height` as confirmation.
3. **Persistence and networking are not agreement.** A node's chain survives a restart
   (`@nexora/blockchain-storage` replays and re-validates its block log) and catches up when it rejoins
   (`blockchain-network` requests the missing heights from its peers), but a single node can still
   rewrite its own directory and rebuild a self-consistent alternate history. Since Phase 4 nodes
   _compare_ heads, they do not _choose_ between them: same height with a different hash is written to
   `status().syncStalled` with both hashes and nothing is applied. There is no fork-choice rule and no
   reorganization, deliberately — see `packages/blockchain-network/src/sync.ts`.
4. **The network trusts nothing it receives, and authenticates nothing it is told.** Every block from
   a peer goes through full validation and every transaction through pool validation against real
   ledger state; an invalid block gets the sender disconnected. But a peer's `nodeId` is a self-declared
   string (`NodeIdentity.nodePublicKey` is `null`, the handshake is unsigned), so naming yourself
   `node-1` is possible today and duplicate-connection resolution relies on that claim being honest.
   Traffic is `ws://` on loopback with no TLS, no peer allowlist and no eclipse resistance; see
   `docs/p2p-networking-and-sync.md`.
5. **Dev genesis keys are public.** `createDevChainParams` funds accounts derived as
   `sha256("nexora-dev-account-v1/<label>")`. Those seeds are derivable by anyone reading this
   repository, by design, so that a local chain needs no key management. **They must never be used
   for anything holding value**, and a real genesis must be produced by a ceremony with keys that
   are not derived from a public label.
6. **Addresses have no checksum.** A mistyped `nex1…` address is syntactically valid and its funds
   are unrecoverable. See `docs/hashing-and-serialization.md`.

## The asset is a test asset

`NEX` in this prototype has no monetary value, no issuance schedule, no mining and no
distribution mechanism. `@nexora/config` exports `TEST_ASSET_WARNING` and every user-facing entry
point prints it. Fees are burned or paid to a configured recipient — never minted. Total supply is
fixed by the genesis allocation and re-checked after every block:
`sum(balances) + burnedFees === totalSupplyBaseUnits`.

## What a real consensus engine would replace

`ChainParams` (rules), `validateBlock` (verification) and `applyBlock` (transition) are the only
three surfaces a consensus engine touches. They are deliberately free of I/O, so Phase 5+ can swap
`single-validator-dev` for a committee protocol without changing transaction or block validation.
Any claim of BFT or finality must come with the tests that demonstrate it, at that point — not here.
