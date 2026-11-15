# Phase 1 — Cosmos SDK Foundation Audit

**Repository:** `indramaulanacode/Nexora`  
**Base commit inspected:** `102d4916e2235425fac4c8048f12d7fc17491794` (`main`)  
**Audit branch:** `chore/phase-1-sdk-ci-docs-reconcile`  
**Audit type:** Static source and repository metadata inspection  
**Runtime verification in this audit:** Not performed

## 1. Executive finding

The repository now contains a committed Cosmos SDK application under `chain-sdk/`. The root README and the previous migration status text incorrectly said that no generated SDK chain had been committed. This audit corrects that documentation mismatch.

The presence of SDK imports and application wiring proves that an SDK application source tree exists. It does **not** prove that the current commit builds, passes tests, initializes genesis, starts a node, persists state across restart, or reaches multi-validator consensus.

## 2. Source evidence

Observed files include:

- `chain-sdk/go.mod` and `chain-sdk/go.sum`
- `chain-sdk/app/app.go` and `chain-sdk/app/app_config.go`
- `chain-sdk/x/exchange/keeper/`
- `chain-sdk/x/exchange/types/`
- `chain-sdk/config.yml`
- `chain-sdk/Makefile`

The app source imports Cosmos SDK runtime, baseapp, standard keepers and IBC-Go modules, and wires the exchange module into the application configuration.

## 3. Pinned dependencies observed

| Component | Version |
| --- | ---: |
| Go directive | `1.26.7` |
| Go toolchain | `1.26.10` |
| Cosmos SDK | `v0.53.6` |
| CometBFT | `v0.38.21` |
| IBC-Go | `v10.4.0` |
| Buf | `v1.75.0` (indirect dependency) |

Do not upgrade these versions as part of an unrelated repair. First establish a reproducible build and check the official compatibility/release guidance. Cosmos SDK v0.53.6's release notes identify CometBFT v0.38.21 as its dependency update. <https://github.com/cosmos/cosmos-sdk/blob/main/CHANGELOG.md>

## 4. Findings and boundaries

### Documentation

- Root `README.md` previously said the SDK application was not implemented and no generated chain had been committed.
- `MIGRATION.md` described the older `chain/` simulation as the only Go implementation.
- Both statements were stale because `chain-sdk/` is present on `main`.

### Configuration

The current `chain-sdk/config.yml` uses `default_denom: stake` and development allocations. This is not an approved NEX tokenomics specification. Before testnet or mainnet configuration is finalized, decide the base denomination, display denomination, decimal exponent, genesis supply, validator allocation, faucet policy, and chain ID. Do not silently rename `stake` to `nex` without checking genesis, CLI, wallet, fee and test dependencies.

### Exchange

The inspected exchange keeper has a collections-backed params item and a bank keeper interface. The inspected message-server wrapper does not implement order placement, cancellation, matching or settlement. Keep the exchange classified as a scaffold until its message/query contracts, state transitions, escrow behavior and tests are verified.

### CI

The root TypeScript workflow does not test `chain-sdk/`. A separate Cosmos SDK scaffold workflow exists, but it runs the generator script for selected paths rather than testing the already-committed SDK source on every `chain-sdk/**` change. The latest observed repository Actions runs ended with `startup_failure` and no allocated jobs. This audit cannot attribute that infrastructure failure to a source-code defect or fix GitHub-hosted runner entitlement through a code change.

## 5. Acceptance gates

Run from `chain-sdk/` on Go `1.26.10` and record exact commit SHA, environment, command and result:

1. `go version`
2. `go mod verify`
3. `go test -mod=readonly -timeout 30m ./...`
4. `go test -mod=readonly -race -timeout 30m ./...`
5. `go vet -mod=readonly ./...`
6. `go build -mod=readonly ./...`
7. Initialize a fresh disposable development node.
8. Start the node and verify block production and RPC/gRPC endpoints as applicable.
9. Stop and restart the node; verify state persistence.
10. Only after single-node acceptance, run a disposable multi-validator test and verify state convergence.

A workflow definition is not evidence that these commands passed. A static source review is not a substitute for runtime acceptance.

## 6. Scope of this repair

- Reconcile the README and migration status with the committed `chain-sdk/` source.
- Add a dedicated GitHub Actions workflow to test and build `chain-sdk/` on relevant changes.
- Preserve the TypeScript prototype and legacy Go simulation.
- Do not change chain state, database contents, tokenomics, consensus parameters, or exchange behavior.
- Do not merge or claim Phase 1 complete until the acceptance gates pass.

## 7. Safety boundary

No mainnet launch, real-value NEX asset, production validator network, production exchange, or independent security audit is claimed. Keep all initial validation on disposable local development data.
