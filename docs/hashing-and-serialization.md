# Nexora Core — hashing and serialization

This is the normative reference for what gets hashed. Any change to these rules changes the chain
format and invalidates every existing block, so each preimage carries a versioned domain tag.

Everything below is implemented in `@nexora/blockchain-crypto` and exercised by
`tests/unit/canonical.test.ts` and `tests/unit/hash-and-merkle.test.ts`.

## Canonical encoding (`canonicalEncode`)

Every hash preimage is the UTF-8 bytes of `canonicalEncode(value)` — a self-describing textual
encoding, not `JSON.stringify`.

| Value            | Encoding                                           |
| ---------------- | -------------------------------------------------- |
| `null`           | `null`                                             |
| `true` / `false` | `true` / `false`                                   |
| `string`         | `s:` + `JSON.stringify` of the string              |
| `bigint`         | `i:` + decimal digits (never a double)             |
| integer `number` | `n:` + the number's decimal form                   |
| `Uint8Array`     | `b:` + lowercase hex                               |
| `Array`          | `a:[element,element,…]`                            |
| `Map`            | `m:{key=>value,…}`, entries sorted by encoded key  |
| `Set`            | `t:[element,…]`, elements sorted                   |
| plain object     | `o:{key:value,…}`, keys sorted by UTF-16 code unit |

Rules that exist for security reasons:

- **Type tags.** `1` and `"1"` encode differently, so an attacker cannot craft a second payload
  with the same hash by changing a value's type.
- **Key order is normalized at every depth**, so object insertion order can never change a hash.
- **Ambiguous values are rejected, not coerced**: fractional numbers, `NaN`, `Infinity`,
  `undefined`, functions, symbols, and class instances with unexpected prototypes throw. Use
  `bigint` for value data and `null` for an absent field.

## SHA-256

`sha256Hex(input)` hashes the UTF-8 bytes of a string (or the raw bytes of a `Uint8Array`) and
returns 64 lowercase hex characters. It is provided by `node:crypto`; there is no hand-written
hash function in this repository.

## Domain separation

Four tags prefix the four preimage families. They are part of the encoded bytes, so a valid
transaction id can never also be a valid block hash.

| Tag                      | Used for                  |
| ------------------------ | ------------------------- |
| `nexora-tx-sign-v1`      | Ed25519 signature payload |
| `nexora-tx-id-v1`        | transaction id            |
| `nexora-block-header-v1` | block hash                |
| `nexora-merkle-node-v1`  | internal Merkle node      |

Changing a tag's string changes the chain format; the `-v1` suffix exists so a future Phase can
add `-v2` instead of silently mutating `-v1`.

## Exactly which fields are hashed

### `Transaction.signature` — `transactionSignPayload`

```
[nexora-tx-sign-v1, { version, chainId, from, to, amount, fee, nonce, data, publicKey }]
```

Nine fields, listed explicitly in code (never spread from input). `signature` and `id` are
excluded by definition.

### `Transaction.id` — `transactionIdPayload`

```
[nexora-tx-id-v1, { version, chainId, from, to, amount, fee, nonce, data, publicKey, signature }]
```

The signed payload **plus** the signature, and **not** the `id` field itself. Ed25519 is
deterministic (RFC 8032): one key, one message, one signature, so there is no signature
malleability that could produce a second id for the same intent.

### `BlockHeader.merkleRoot` — `merkleRootForTransactions`

Leaves are `Transaction.id` values **in block order**. See the tree rules below.

### `Block.hash` — `blockHeaderHashPayload`

```
[nexora-block-header-v1, { version, height, previousHash, timestamp, merkleRoot, validator, nonce }]
```

All seven header fields, and nothing else. `Block.hash` covers the header only; transactions are
authenticated indirectly through `merkleRoot`. That is what lets a node verify chain continuity by
re-hashing 7 fields instead of the whole block body. `Block.hash` is recomputed and compared on
every inbound block (`validateBlock`, `block.ts`).

## Merkle tree

- **Zero transactions** → `EMPTY_MERKLE_ROOT = sha256(canonicalEncode([]))`, a real digest rather
  than a magic constant.
- **One transaction** → the root _is_ that transaction id. No synthetic pairing round is applied.
- **Odd number of nodes at a level** → the last node is duplicated (Bitcoin-style), which makes
  the tree shape a function of the leaf count alone. The classic second-preimage weakness of
  duplication does not apply here: internal nodes carry the `nexora-merkle-node-v1` tag while
  leaves are bare transaction ids, so the two are distinguishable.

### What the Merkle root authenticates — and what it does not

`merkleRootForTransactions` hashes the `id` strings **as they appear in the block**. It therefore
proves _which ids the producer committed to_, not that a transaction body really hashes to the id
listed beside it. A peer that edits an amount in place leaves the stored id — and so the merkle
root — untouched.

That gap is closed by `validateBlock` re-inspecting **every** transaction in the block
(`transaction.ts`), which recomputes the id from the contents and re-verifies the signature over the
fields the id covers. The two checks catch different attacks, and both are required:

| Attack on a block                                   | Caught by                     | Reason code                                      |
| --------------------------------------------------- | ----------------------------- | ------------------------------------------------ |
| one transaction replaced by a different valid one   | merkle root recomputation     | `block_merkle_root_mismatch`                     |
| a transaction's `amount`/`fee`/`to` edited in place | per-transaction re-inspection | `signature_invalid` or `transaction_id_mismatch` |
| header field edited                                 | block hash recomputation      | `block_hash_mismatch`                            |

Both paths are exercised by `npm run smoke` (steps 5 and 6) and by
`tests/unit/block-validation.test.ts`.

## Addresses

`nex1` + the first 20 bytes of `sha256(raw 32-byte Ed25519 public key)`, lowercase hex. The full
public key still travels in every transaction and is what verification actually uses, so
truncation is a display-size decision, not a security margin.

**Known limitation:** there is no checksum (no bech32/CRC). `isValidAddress` checks syntax only —
it cannot detect a mistyped address and cannot prove that anyone controls it. Ownership is proved
by the signature, never by the address string.

## Genesis

`createGenesis` seals a height-0 block with `previousHash = "0".repeat(64)`, the pinned
`GENESIS_TIMESTAMP` (1735689600), an empty transaction list, and the configured validator. Its hash
is a pure function of the chain parameters, so two nodes with the same configuration produce a
byte-identical genesis block — verified in `tests/unit/genesis-and-params.test.ts` and by
`npm run smoke`.
