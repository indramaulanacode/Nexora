# `chain/` — an unimplemented sketch, not a Cosmos SDK chain

Nothing here runs a blockchain. Read this before using, extending or citing any code in this
directory.

## Evidence

| Claim you may have seen                                 | What the code actually does                                                                                                                                |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Cosmos SDK app-chain"                                  | `go.mod` declares **no dependencies**. There is no `cosmos-sdk`, no `cometbft`, no `cosmossdk.io/*`. Nothing here is a Cosmos SDK module.                  |
| "CometBFT consensus, simulated P2P & PoS"               | There is no consensus, no networking layer and no staking. `App.ProduceBlock` is called by whoever holds the process.                                      |
| "On-chain limit order book with deterministic matching" | `x/exchange/keeper` stores orders in a Go map. No balances, no signatures, no fees, no state machine, and everything is lost on restart.                   |
| "Blocks chained by hash"                                | `Block.PrevHash` is the literal string `"0x0000"` for every block (`app/app.go`). Blocks are appended to a slice; nothing links or hashes them.            |
| "`nexorad` binary built and verified"                   | It builds and runs, but `App.Run()` and `App.Close()` return `nil` without doing any work.                                                                 |
| "Protobuf-generated transaction types"                  | `proto/nexora/exchange/tx.proto` is never compiled. `x/exchange/types/types.go` is hand-written Go structs.                                                |
| "IBC cross-chain assets"                                | `x/ibc/ibc.go` is a stub: it `fmt.Printf`s a packet, tracks ids in a map, and carries `Amount` as a `float64`. No counterparty, no commitments, no proofs. |

The only endpoints here are `GET /api/v1/orderbook` and `POST /api/v1/order` on an
unauthenticated `net/http` server with `Access-Control-Allow-Origin: *`. `apps/dashboard` and
`packages/sdk-js` were written against those two endpoints, which is why they do not work
against the real node.

## Relationship to the rest of the repository

This directory shares no types, no wire format, no storage and no code with `packages/*`. The
implemented product is the TypeScript monorepo; see [`../README.md`](../README.md) and
[`../docs/consensus-limitations.md`](../docs/consensus-limitations.md).

## If a real chain is wanted

Start over with `ignite scaffold chain` (or hand-written Cosmos SDK with real dependencies),
and do **not** extend this mock. It should be replaced, then given protobuf codegen, a test
suite and its own CI job. Until then this directory is a design sketch kept for reference.

## Do not commit build output

`chain/nexorad` is a compiled Mach-O binary (8.9 MB) that was committed by mistake. It is now
untracked and listed in `.gitignore`, so a fresh clone will not contain it — build it from source
with `go build -o nexorad ./chain/cmd/nexorad` if you need the mock to run. The blob still exists in
the repository's history; shrinking that history is a separate, coordinated change.
