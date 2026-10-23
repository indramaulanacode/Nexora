# Nexora Blockchain Migration Plan

**Status as of 2026-10-22: migration in progress; Cosmos SDK cutover is NOT complete.**

This file is the source of truth for migrating the current prototype to a sovereign Cosmos SDK application backed by CometBFT. The previous version of this document said the L1 migration had completed. Repository inspection shows that statement was premature, so it has been replaced with the verified status and staged acceptance gates below.

What actually runs today is the TypeScript monorepo under `packages/`. Its state is recorded in [`README.md`](README.md) and its limits in [`docs/consensus-limitations.md`](docs/consensus-limitations.md); this file is not a status record for that code, only for the migration.

## Current-state assessment

The repository currently contains both the TypeScript development-chain prototype and a Go prototype under `chain/`. The Go implementation is not yet an official Cosmos SDK/CometBFT application. [`chain/README.md`](chain/README.md) carries the per-file evidence for that conclusion.

| Area                 | Observed current state                                                                                                                                                                                                    | Required target                                                                                                            |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| SDK and consensus    | `chain/go.mod` declares only the module and Go version; no Cosmos SDK or CometBFT modules are declared there.                                                                                                             | Pinned Cosmos SDK application using CometBFT through the SDK.                                                              |
| App lifecycle        | `chain/app/app.go` keeps a mempool and block slice in process memory, uses a placeholder previous hash, does not run consensus, and its `App.Run()` and `App.Close()` return `nil` without doing anything.                | SDK `BaseApp`, mounted persistent stores, genesis, transaction decoding and deterministic block execution.                 |
| Exchange state       | `chain/x/exchange/keeper/keeper.go` stores order books in a Go map guarded by a mutex.                                                                                                                                    | SDK KVStore-backed state with deterministic keys and encoding.                                                             |
| Order arithmetic     | `chain/x/exchange/handler.go` uses `float64` for prices and quantities.                                                                                                                                                   | Exact fixed-point/integer representation; no floating-point arithmetic for consensus state or balances.                    |
| Transaction contract | Transactions in the Go prototype are unsigned and carry no sequence or fee, and `chain/proto/nexora/exchange/tx.proto` is not, by itself, evidence that generated SDK-compatible messages and message services are wired. | Versioned protobuf definitions, generated code, signer/authority validation, message and query services.                   |
| Bank and escrow      | The current prototype does not wire the exchange to the official Cosmos SDK bank keeper.                                                                                                                                  | Atomic fund reservation, settlement, cancellation/refund and fee handling through keeper interfaces.                       |
| Networking           | The current in-process app is not a validated multi-validator CometBFT network.                                                                                                                                           | Local single-node SDK app first, then a disposable multi-validator testnet.                                                |
| Build artifact       | `chain/nexorad` was checked in as a prebuilt binary; it is untracked and ignored now, but the blob remains in history.                                                                                                    | Reproducible source-based builds; never treat a committed binary as proof that the current source builds or has consensus. |

No mainnet cutover, live validator network, account-state importer, wallet compatibility, or production exchange security review is claimed.

## Migration rules

1. Keep the current prototype available as reference until the SDK replacement passes acceptance checks. Do not silently mix its custom block format or in-memory state with SDK state.
2. Pin exact Go, Cosmos SDK, CometBFT (where directly needed), Ignite CLI, and protobuf tool versions. Commit the generated dependency lock files. Do not depend on an unpinned `latest`.
3. Use deterministic serialization, stable iteration/order rules, and fixed-point/integer arithmetic for all state transitions. Never use `float32` or `float64` for balances, price comparison, quantity, fees, or matching decisions.
4. Do not write secrets, signing keys, mnemonic phrases, or real user credentials into genesis, test fixtures, logs, or this repository.
5. Run this migration on local/dev data only. No real funds or production keys may be used during migration testing.
6. Make each phase a separate reviewable change. Do not mark a phase complete until its acceptance commands pass on the exact commit being reviewed.

## Phase 0 — Inventory and risk baseline

**Status: initial source inspection complete; baseline tests still required.**

- [x] Identify the in-memory Go app, map-based keeper, and floating-point order-matching implementation.
- [x] Correct the previous inaccurate claim that the SDK/CometBFT migration is already complete.
- [ ] Capture reproducible baseline output for the existing TypeScript tests and Go prototype tests, if any.
- [ ] Record which legacy behavior is retained for reference and which behavior must not be carried into consensus code.

The `chain/nexorad` binary must not be used as a substitute for building the source; generated binaries belong in release artifacts, not source control. It has now been untracked. The dependency check that gate required came back empty: no npm script, no test and no workflow reads the file — the only references were documentation and `.gitignore` itself. The blob still sits in history, so shrinking the repository is a separate coordinated change, not this one.

## Phase 1 — Toolchain and initial SDK scaffold

**Status: local scaffold, test, build, and block-production checks passed on 2026-10-24; generated source is exposed for review. Keep Phase 1 open until source review and CI validate the same change.**

### Selected stable toolchain

The repository now includes a reproducible bootstrap entry point in [`infrastructure/scripts/scaffold-cosmos-sdk.sh`](infrastructure/scripts/scaffold-cosmos-sdk.sh) with details in [`docs/cosmos-sdk-scaffold.md`](docs/cosmos-sdk-scaffold.md). It pins the latest published stable Ignite release verified for this change, rather than depending on a nightly CLI:

- Ignite CLI: `v29.10.1`
- Cosmos SDK: `v0.53.6`
- IBC-Go: `v10.4.0`
- CometBFT: `v0.38.21`
- Buf CLI: `v1.75.0`
- CI Go toolchain: `1.26.10`

This version line uses `ignite scaffold chain`. Ignite v30 documentation changes the command namespace to `ignite cosmos scaffold chain`, but that newer toolchain is not selected until its stable tagged release is verified. These components must not be mixed across SDK release lines.

Install the pinned Ignite CLI via its official installer and verify the environment:

```bash
curl -sSf https://get.ignite.com/cli@v29.10.1! | bash
go version
ignite version
```

### Scaffold and acceptance gate

1. Run `bash infrastructure/scripts/scaffold-cosmos-sdk.sh` from inside the Nexora checkout.
2. The script refuses to overwrite an existing `chain-sdk/` directory and generates the SDK app at `chain-sdk/` with the Nexora `nex` address prefix. It preserves the existing TypeScript prototype and the Go simulation under `chain/`. The script also scaffolds `x/exchange` and the initial `MsgPlaceOrder`/`MsgCancelOrder` message servers.
3. Inspect the generated `go.mod`, `go.sum`, app wiring, module registration, protobuf types, genesis initialization and node command. Confirm that the dependencies are the official SDK modules, not local stand-ins.
4. Build the generated node from source and run its test suite.
5. Initialize a fresh local development chain, start the node, and verify that CometBFT produces blocks. Save the exact commands and sanitized output in the PR description.

The dedicated [Cosmos SDK scaffold workflow](.github/workflows/cosmos-sdk-scaffold.yml) runs generation, tests, and build for relevant pull requests and can be manually dispatched. It is designed to upload the generated scaffold as a short-retention artifact for review; this artifact is not a replacement for committing reviewed source code.

**Current validation status:** local dependency resolution, `go test ./...`, `go build ./...`, fresh development genesis initialization, and CometBFT block production have passed. After rebuilding and restarting with the current source, the local node reached height 34 with `catching_up: false`. GitHub Actions runs previously seen for this repository returned `startup_failure` with zero jobs, so CI validation remains outstanding. Phase 1 is not complete until source review and CI pass on the same change. The custom `chain/app` remains a simulation and must not be described as a production L1.

## Phase 2 — Protobuf and transaction API

**Status: stateless message validation is implemented and locally tested; persistent order state and all exchange business logic remain incomplete.**

- The bootstrap scaffolds `x/exchange`, declares `bank` as a module dependency, and generates the `MsgPlaceOrder` and `MsgCancelOrder` message services. The keeper validates creator addresses, canonical `BASE/QUOTE` symbol syntax, exact `buy`/`sell` sides, canonical positive uint256 price/quantity strings, and bounded order IDs. Valid requests return an explicit not-ready error because persistent state, matching, ownership checks, and settlement are not implemented.
- There is no on-chain market registry or denom allowlist yet. Symbol validation currently checks syntax only; configure supported markets, denoms, and market-specific size limits before enabling order placement.
- Review the generated versioned protobuf definitions, SDK message services, CLI commands and signer fields. Commit generated sources only after the scaffold build passes and output has been inspected.
- Implement accepted-market and denom validation, market-specific maximum order sizes, persisted order ID ownership checks, and transaction/body limits.
- Add persistent-order-book query types and deterministic order/trade events.
- Ensure each state-changing message has a verified signer and validates symbol, denom, price, quantity, order ID and size limits.
- Define canonical integer/fixed-point units, quote/base scaling, fee rounding and overflow behavior. Never use floating-point values for consensus state or matching.
- Expand unit tests to cover signer/ownership validation, serialization compatibility and invalid transactions.

**Gate:** generated code is reproducible, the SDK recognizes the messages, invalid messages are rejected, and the tests pass. Message scaffolding alone does not implement order matching or fund settlement.

## Phase 3 — Deterministic exchange keeper and matching engine

- Replace the map-based keeper with the SDK's persistent KVStore abstractions.
- Define stable key prefixes and versioned encoding for orders, price levels, sequence numbers and market parameters.
- Implement deterministic price/time priority without floating-point comparisons, local wall-clock timestamps, random values, or map iteration affecting the outcome.
- Make order placement, matching, cancellation and settlement all-or-nothing within the SDK transaction cache.
- Emit deterministic events and bound work per transaction to limit gas/DoS risk.
- Test replay determinism, partial fills, exact fills, price-time priority, cancellation races, overflow, and state recovery across app restarts.

**Gate:** the same ordered transaction sequence must produce identical committed state and events on repeated test runs.

## Phase 4 — Bank integration and fund safety

- Wire the exchange keeper to the official bank keeper through narrow keeper interfaces.
- Implement escrow/reservation before an order can rest on the book. Ensure a failed match or transaction reverts both order-book and bank changes.
- Define and test cancellation refunds, partial-fill accounting, fee recipients, dust/rounding rules and insufficient-balance behavior.
- Use a module account with explicit permissions where appropriate; never allow arbitrary user-controlled module-account access.
- Do not accept real deposits or connect to external assets during this phase.

**Gate:** property/integration tests prove conservation of funds across placement, fills, cancellation, fees and failures.

## Phase 5 — SDK modules and application wiring

- Configure the required official `auth`, `bank`, `staking` and `gov` modules and their keepers, permissions, store keys and lifecycle ordering.
- Define genesis parameters and validation; define an explicit upgrade plan for future state schema changes.
- Expose SDK gRPC/query endpoints and only the REST gateway routes supported by the selected SDK scaffold.
- Add explicit authorization and parameter bounds. A dashboard/UI session is not chain transaction authorization.

**Gate:** fresh genesis and restart/recovery work, module invariants hold, and query/transaction integration tests pass.

## Phase 6 — Local network and testnet

- Run a single local node first; then run at least three disposable validators with a shared chain ID and correctly generated validator keys/genesis.
- Test peer connectivity, transaction propagation, restart/recovery, validator failure and state convergence.
- Configure appropriate RPC exposure, node firewalling, rate limits, metrics, logs and secret handling.
- Treat the testnet as disposable; rotate all test keys and never reuse them for production.

**Gate:** documented multi-validator tests pass and all nodes converge on the same committed state. This is not a mainnet-readiness certificate.

## Phase 7 — Client cutover and legacy data

- Keep the TypeScript dashboard and client language independent from consensus; they should submit signed SDK transactions and query the SDK API.
- Add wallet signing and chain ID/network checks before enabling order submission.
- If existing prototype data must be retained, write a separate, deterministic export/import tool with schema versioning, checksums, validation and a dry-run report. Do not import in-memory balances or order books as authoritative financial state.
- Plan a fresh chain ID and genesis for testnet. Any future mainnet launch requires an explicit genesis allocation review, key ceremony, economic/security review, and coordinated release.

**Gate:** end-to-end tests cover wallet signing, wrong-chain rejection, order placement, settlement, cancellation and read-after-write consistency on testnet.

## Final release gate

Do not claim “production-ready”, “mainnet-ready”, “instant finality verified”, or “funds secured” until there is evidence for all applicable gates above plus an independent security review. The current repository status does not meet those conditions.

## Official references

- Cosmos SDK releases and upgrade notes: https://github.com/cosmos/cosmos-sdk/releases
- Cosmos SDK application anatomy: https://docs.cosmos.network/
- Ignite CLI documentation: https://docs.ignite.com/
- Protocol Buffers: https://protobuf.dev/

Record exact versions, commands, test results and commit SHAs in each phase's pull request. Never document a test as passing unless it was actually executed.
