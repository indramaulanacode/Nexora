# Nexora Migration Log: Prototype -> L1 Blockchain

> **Status: this migration was never executed. The claims below are false as written.**
>
> `chain/` is an in-memory mock, not a Cosmos SDK chain — `chain/go.mod` has **zero
> dependencies**, so no Cosmos SDK or CometBFT code is present. Blocks have no hash chain
> (`PrevHash` is the literal `"0x0000"` in `chain/app/app.go`), transactions are unsigned,
> there is no consensus, no persistence and no validator set. `App.Run()` and `App.Close()`
> return `nil` without doing anything, and the committed `chain/nexorad` binary is a build of
> that mock.
>
> The implemented product is the TypeScript monorepo (`packages/*`); its real state is in
> [`README.md`](README.md) and its limits are in
> [`docs/consensus-limitations.md`](docs/consensus-limitations.md). A genuine Cosmos SDK
> chain remains an open decision, not a completed migration.

## Summary (as proposed, not as delivered)

On 2026-10-22 the project was described as having transitioned from a TypeScript-based local
simulation to a Layer 1 blockchain built on the Cosmos SDK and CometBFT. That transition did
not happen; only a directory layout was sketched.

## Key changes proposed

- **Core Language:** Shift from TypeScript to Go. _Not done: the Go code is ~350 lines of
  mock and shares no types or data with the TypeScript packages._
- **Architecture:** Sovereign L1 app-chain. _Not done: no app-chain, no module manager, no
  protobuf codegen — `chain/proto/nexora/exchange/tx.proto` is never compiled._
- **Exchange Logic:** On-chain matching engine. _Not done: the order book lives in a Go map
  inside one process and is discarded on restart._
- **Infrastructure:** Monorepo for SDK and dashboard integration. _Layout only:
  `apps/dashboard` is built against the mock's `/api/v1/*` endpoints on port 8080 and does
  not compile against any implemented backend._

## What a real migration would need

1. Decide the target: a Cosmos SDK app-chain (`ignite scaffold chain`, real `go.mod`
   dependencies, `x/exchange` keeper backed by a `store.KVStore`), or continued development
   of the TypeScript core.
2. Replace the in-memory mock rather than extending it.
3. Regenerate `chain/` from the chosen framework, then add protobuf codegen, tests and a CI
   job that builds it.
4. Only then revisit `apps/dashboard`, `apps/explorer` and `packages/sdk-js`, which today
   depend on endpoints that do not exist.
