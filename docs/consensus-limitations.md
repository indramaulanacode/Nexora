# Nexora Core — consensus limitations (read before trusting a chain)

Nexora Core implements **block validation, ledger state transitions and durable development storage**,
plus the small consensus _vocabulary_ those rules need. It does **not** implement a consensus
protocol. Nothing in this repository may be described as Byzantine fault tolerant, production-grade,
or final.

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
| Block production loop                          | Not built                       | Phase 2                                       |
| Peer-to-peer propagation                       | Not built                       | Phase 4                                       |
| Chain selection / reorganization               | Not built                       | Phase 4                                       |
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

## Failure modes that are therefore still open

1. **A compromised validator can halt or rewrite the chain.** With a single authorized producer,
   that key can produce two different valid blocks at the same height. Nothing in Phase 1 detects
   or punishes that; a reorganization rule does not exist yet.
2. **No finality at any depth.** A block that was applied can be displaced by another block that
   also satisfies the validation rules. Consumers must not treat `height` as confirmation.
3. **Persistence is durability, not agreement.** Since Phase 3 a node's chain survives a restart
   (`@nexora/blockchain-storage` replays and re-validates its block log), but a single node can still
   rewrite its own directory and rebuild a self-consistent alternate history, and nothing compares
   heads with anyone else. There is no fork-resolution rule until Phase 4.
4. **No network trust model.** Peer messages are typed (`shared-types/network.ts`) but no socket
   is opened yet. When Phase 4 adds them, `validateBlock` stays the gate — a block from a connected
   peer is validated exactly like a block from a stranger.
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
