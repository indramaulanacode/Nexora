# Phase 1 — Cosmos SDK Foundation Audit

**Branch:** `chore/phase-1-sdk-foundation-audit`  
**Base:** `main`  
**Audit type:** Static source inspection only  
**Runtime verification:** Not performed in this audit

## 1. Findings

The repository contains a Go application under `chain-sdk/`, including:

- `chain-sdk/go.mod`
- `chain-sdk/app/app.go`
- `chain-sdk/app/app_config.go`
- `chain-sdk/x/exchange/keeper/`
- `chain-sdk/x/exchange/types/`
- `chain-sdk/config.yml`

The app source imports Cosmos SDK runtime and keeper packages and configures standard modules including auth, bank, staking, distribution, slashing, governance, mint, and IBC. This is evidence of an SDK application codebase, but static inspection alone does not prove that it builds, initializes genesis, starts a node, or reaches multi-validator consensus.

### Pinned dependencies observed

| Component | Version in `chain-sdk/go.mod` |
|---|---:|
| Go directive | 1.26.7 |
| Go toolchain | 1.26.10 |
| Cosmos SDK | 0.53.6 |
| CometBFT | 0.38.21 |
| IBC-Go | 10.4.0 |
| Buf | 1.75.0 (indirect dependency) |

Do not upgrade these versions as part of an unrelated feature change. First establish a reproducible build and check the official compatibility/release guidance.

## 2. Documentation reconciliation required

The root `README.md` currently says the Cosmos SDK application is not implemented and that no generated chain has been committed. `MIGRATION.md` also describes the older `chain/` prototype as the only Go implementation and says it is not an SDK app.

However, the current `main` tree contains a separate `chain-sdk/` directory with SDK imports, application wiring, and an exchange module scaffold.

These statements are not aligned. Do not mark the migration complete yet. Update the status documents only after the build, genesis, local-node, and test acceptance gates below have been run against the exact commit.

## 3. Configuration risks

The current `chain-sdk/config.yml` uses:

- `default_denom: stake`
- development accounts funded with `token` and `stake`
- development validator allocations using `stake`

This is a development configuration, not an approved NEX tokenomics specification. Before testnet or mainnet configuration is finalized, explicitly decide the native base denomination, display denomination, decimal exponent, genesis supply, validator allocation, faucet policy, and chain ID. Do not silently rename `stake` to `nex` without checking all genesis, CLI, wallet, fee, and test dependencies.

## 4. Exchange module status

Static inspection of `chain-sdk/x/exchange/keeper/keeper.go` shows a collections-backed params item and a bank keeper interface. The inspected `msg_server.go` contains only the message-server wrapper and interface assertion; no order placement, cancellation, matching, or settlement handlers were present in that file.

Therefore the exchange must still be treated as a scaffold until its message/query contracts, state transitions, escrow behavior, and tests are verified.

## 5. Required acceptance gates

Run from `chain-sdk/` on the target Go toolchain:

1. `go version`
2. `go mod verify`
3. `go test -mod=readonly ./...`
4. `go test -mod=readonly -race ./...`
5. `go vet ./...`
6. `make install`
7. Initialize a fresh development node using the repository's documented CLI/configuration.
8. Start the node and verify block production, RPC, REST, and gRPC endpoints as applicable.
9. Stop and restart the node; verify state persistence.
10. Run a disposable multi-validator test only after single-node acceptance succeeds.

Record the exact commit SHA, command, environment, and result. A static source review is not a substitute for these checks.

## 6. Next implementation sequence

- [ ] Verify the actual build and test status of `chain-sdk/`.
- [ ] Reconcile README and migration documentation with the current tree.
- [ ] Define and document NEX denomination and testnet-only token parameters.
- [ ] Verify genesis and single-node lifecycle.
- [ ] Add integration coverage for staking and bank transactions.
- [ ] Implement exchange message/query services only after the chain foundation passes.

## 7. Safety boundary

This branch is an audit baseline. No mainnet launch, real-value NEX asset, production validator network, production exchange, or security audit is claimed. Keep all initial validation on disposable local development data.
