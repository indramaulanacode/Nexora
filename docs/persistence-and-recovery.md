# Nexora — persistence and restart recovery (Phase 3)

Everything a node keeps on disk lives in **one directory per node** (`NEXORA_DATA_DIR/node-<id>/`,
default `.nexora-data/node-1/`) and is written only by `@nexora/blockchain-storage`. No other package
touches the filesystem.

## Files

| File           | Role                                                                   | Written by                          |
| -------------- | ---------------------------------------------------------------------- | ----------------------------------- |
| `blocks.jsonl` | **authoritative** append-only log: one JSON object per block, per line | `open()` (genesis), `commit()`      |
| `state.json`   | account-state snapshot — a verifiable cache, never a source of truth   | every `commit()` and every `open()` |
| `nexora.lock`  | exclusive-create write lock holding `{pid, takenAt}`                   | `open()`, released by `close()`     |

`blocks.jsonl` is the chain. `state.json` is a fast path that is checked against the replayed chain on
every open, and rewritten from replayed truth — so a snapshot that is missing, half-written or stale
costs work, never correctness.

### Record format

Both files are versioned. `state.json` carries `format: STORAGE_FORMAT_VERSION` (currently `1`) and
refuses to decode any other value rather than misreading it. Every `bigint` (amounts, fees, nonces,
supply) is stored as a **decimal string**: JSON numbers round-trip through a double and would silently
corrupt token amounts.

Decoding is strict field by field: digests must be 64 lowercase hex characters, an Ed25519 signature
must be 128, addresses must satisfy the `nex1` rule, integers must be integers, decimal strings must be
`^-?\d+$`. Anything else raises `StorageError('corrupt_record', …)`. Accounts are sorted by address so
the same state always produces the same bytes.

Secrets are structurally absent: a block stores public keys and signatures, an account stores address,
balance and nonce. Integration and smoke runs grep every stored byte for the private keys of the
accounts that signed the test blocks and fail if any appear.

## Opening a directory

```
lock the directory  →  read blocks.jsonl  →  repair a torn *final* line (recorded, not silent)
                    →  re-validate and re-apply every block with the Phase 2 rules
                    →  compare state.json with the replayed result (reported, never trusted)
                    →  rewrite state.json from replayed truth
                    →  build indexes: height→block, hash→height, txId→{height, blockHash, index}
```

Replay uses `validateBlock` / `applyBlock` — the same code path a peer-supplied block goes through. A
store cannot therefore recover a chain the consensus rules would reject.

`open()` reports what it found as a `RecoveryReport` (`created`, `discardedTrailingLines`,
`replayedBlocks`, `snapshotMatched`, `snapshotIssue`) so nothing is repaired quietly.

Replay passes `nowSeconds = block.header.timestamp` instead of the wall clock: the "block is dated in
the future" rule protects against a peer offering next week's block and must not reject our own
durable history. Live validation (Phase 4/5) uses the real clock.

### Which damage is repaired, and which stops the node

| Situation                                       | Behaviour                                                                 |
| ----------------------------------------------- | ------------------------------------------------------------------------- |
| final line cut off by a crash mid-append        | that line is removed, `discardedTrailingLines: 1`, chain intact           |
| corrupt record anywhere else in the log         | `corrupt_record` — refuses to start                                       |
| height gap, wrong `previousHash`, bad hash/root | `continuity_broken` — refuses to start                                    |
| stored genesis ≠ genesis for these params       | `chain_mismatch` — refuses to start                                       |
| a transaction belongs to another chain id       | `chain_mismatch` — refuses to start                                       |
| snapshot disagrees with replay                  | reported in `snapshotIssue`, then **overwritten by replayed truth**       |
| another process holds the lock                  | `lock_held` — refuses to start, unless the operator passes `takeOverLock` |

Only the trailing line is ever discarded, because that is the only shape an interrupted append can
produce. Deleting chain history to make a node boot would be worse than refusing to boot, so the
operator has to see the error and decide.

## Committing

`commit(block, state)` is the only write path, and it refuses an honest-but-wrong caller before
touching the disk: the state must belong to this chain id, the header hash and Merkle root must
recompute, the height must be `stored height + 1`, `previousHash` must equal the stored head, the
state must be the state _of that block_ (`height` and `latestBlockHash`), and the supply invariant must
hold. Then:

1. append one line to `blocks.jsonl` and `fsync` it;
2. rewrite `state.json` to a temp file, `fsync`, `close`, `rename` over the target.

The order matters. A crash after step 1 and before step 2 leaves a valid chain with an older snapshot,
which replay heals. The reverse order would leave a snapshot claiming a block that is not on disk.
`commit()` never validates consensus rules for a peer-supplied block — a node calls
`validateAndApplyBlock` first, then commits.

Not done, deliberately: no `fsync` of the _directory_ after the rename, so on some filesystems the
renamed snapshot can theoretically be lost after a power cut. Replaying the block log fixes that on the
next open, which is why the snapshot is a cache. A full write-ahead-log or checkpoint design belongs to
a later phase; full replay is O(chain length) and acceptable for development.

## Resetting development data

`npm run reset:dev-data -- --node=1 --yes` renames `node-1/` to `node-1.deleted-<timestamp>` instead of
deleting it, and refuses to run without `--yes`. Only directories named `node-<id>` under the configured
data root are eligible; anything else is skipped with a warning.

## What this store does _not_ provide

- No consensus, no block production, no network: Phases 4 and 5.
- No compaction, checkpoints or pruning: replay is the recovery mechanism today.
- No transaction _receipts_ or per-tx status index beyond block location; the API layer (Phase 6)
  will derive those.
- No key storage. Wallet keys belong to `@nexora/wallet-sdk` and must never be written here.
