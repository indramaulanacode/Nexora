# Phase 1 — Cosmos SDK Foundation Audit

**Repository:** `indramaulanacode/Nexora`  
**Base commit inspected:** `102d4916e2235425fac4c8048f12d7fc17491794` (`main`)  
**Audit branch:** `chore/phase-1-sdk-ci-docs-reconcile`  
**Audit type:** Static source and repository metadata inspection, plus local disposable runtime verification  
**Runtime verification in this audit:** Performed locally on disposable data at commit `55a3b02`; see §8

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

## 8. Local runtime verification (disposable)

### 8.1 Environment and revision

| Item | Value |
| --- | --- |
| Date | 2026-11-15 |
| Host | macOS, Darwin arm64 |
| Go | `go1.27.3 darwin/arm64` |
| `GOTOOLCHAIN` | `auto` |
| `GOFLAGS` | empty |
| Module Go directive / toolchain | `go 1.26.7` / `go1.26.10` |
| Branch | `feature/nexora-local-development` |
| Commit under test | `55a3b0284da53787a66f73883456bfe0b4538bbb` |
| Static base commit | `102d4916e2235425fac4c8048f12d7fc17491794` (`main`) |

Deviation: the gates in §5 specify Go `1.26.10`; this runtime pass used the locally installed Go `1.27.3`. The module still pins `toolchain go1.26.10`. Reproduce the static gates in CI on Go `1.26.10` before relying on this evidence.

All commands were run from `chain-sdk/`. Each binary invocation printed a `WARNING: sonic/ast only supports (go1.17~1.26 and amd64 CPU) or (go1.20~1.26 and arm64 CPU)` line on Go 1.27.3. It is a toolchain-compatibility warning from a dependency tool, not an application failure.

### 8.2 Static gates

| # | Command | Result |
| --- | --- | --- |
| 1 | `go version` | `go1.27.3 darwin/arm64`, exit 0 |
| 2 | `go mod verify` | `all modules verified`, exit 0 |
| 3 | `go test -mod=readonly -timeout 30m ./...` | exit 0 (`app` 3.881s, `x/exchange/keeper` 4.233s, `x/exchange/types` 4.503s) |
| 4 | `go test -mod=readonly -race -timeout 30m ./...` | exit 0 (`app` 2.857s, `x/exchange/keeper` 1.589s, `x/exchange/types` 1.884s) |
| 5 | `go vet -mod=readonly ./...` | exit 0 |
| 6 | `go build -mod=readonly ./...` | exit 0 |

### 8.3 Single-node acceptance (gates 7–9)

Fresh home under `/tmp/nexora-audit/`, chain ID `nexora-audit-1`:

1. `nexorad init audit --chain-id nexora-audit-1` succeeded.
2. A `test` keyring account was funded with `100000000stake`.
3. `nexorad genesis gentx` bonded `1000000stake`; `genesis collect-gentxs` and `genesis validate` succeeded.
4. `nexorad start --minimum-gas-prices 0stake` produced blocks (heights 2 → 5 → 16 → 22) with `catching_up=false`.
5. `nexorad query exchange params` returned `{"params": {}}`.
6. `place-order` and `cancel-order` were rejected on-chain with `order processing is not implemented` (CheckTx, no transaction committed), confirming the exchange remains a scaffold. (Mechanism correction: the §8.7 re-run shows these errors surface in DeliverTx, not CheckTx; the transaction is included in a block.)
7. The node was stopped and restarted, advancing height 22 → 23 and confirming state persistence.
8. `nexorad export` exited 0 and produced valid JSON (`chain_id` `nexora-audit-1`, `initial_height` 34, `app_state.exchange` `{"params": {}}`).

### 8.4 Multi-validator acceptance (gate 10)

Created with `nexorad multi-node --v 3 --chain-id nexora-audit-multi-1 --validators-stake-amount 1000000,1000000,1000000 --list-ports 26657,26654,26651` (output `/tmp/nexora-audit/multinet`). All three nodes were started against distinct homes and RPC ports.

- At roughly 12 seconds all three nodes reported height 8 with the same app hash prefix `32636E512D52640F199F`.
- `/validators` listed 3 validators with power 1 each; the commit at height 7 had 3/3 precommits.
- Each node log contained 10 committed states; the final entry on all three was `height=10 block_app_hash=DF7F00DCF735494D03A31C4D3DD6571046A0D3C6D3B77E8C8C96012DD88AAFD0`.
- On `SIGTERM`, all three stopped within 6 seconds; the only errors logged were shutdown artifacts (stopped blocksync, closed network connection, peer EOF), not consensus faults.

### 8.5 Limitations

- All data is disposable under `/tmp/nexora-audit/`; no persistent state, tokenomics or production configuration was changed.
- Runtime gates ran on Go `1.27.3`, not the pinned `1.26.10`; CI reproduction on `1.26.10` is still required.
- No GitHub Actions run for the Cosmos SDK workflow could be inspected (the API returned 404 for that workflow on the default branch), so this section is local evidence only.
- The exchange module exposes params only; order book, matching, settlement and escrow remain unimplemented. The `rooms` module has protos but no Go implementation.
- Nothing here claims mainnet readiness, real-value NEX, a production validator network or an independent security audit; §7 still applies.

### 8.6 Conclusion

Acceptance gates 1–10 passed locally on disposable data at commit `55a3b02`. This evidence does not by itself close Phase 1: CI must reproduce the static gates on the pinned Go `1.26.10`, and the documentation reconciliation in §6 must land alongside this evidence.

### 8.7 Re-verification with the pinned toolchain (2026-11-16)

Re-ran the static gates and the fresh single-node acceptance flow from a clean tree at `7536afa`. The diff from the audited commit (`55a3b02..7536afa`) touches only `chain-sdk/readme.md` and this audit document, so the Go code exercised here is unchanged from `55a3b02`.

| Item | Value |
| --- | --- |
| Date | 2026-11-16 |
| `GOTOOLCHAIN` | `go1.26.10` |
| `go version` | `go version go1.26.10 darwin/arm64` |
| `GOFLAGS` | empty |
| Branch | `feature/nexora-local-development` |
| Commit under test | `7536afa` (Go code unchanged from `55a3b02`) |

| # | Command | Result |
| --- | --- | --- |
| 1 | `go mod verify` | `all modules verified`, exit 0 |
| 2 | `go test -mod=readonly -timeout 30m ./...` | exit 0 (`app` 6.261s, `x/exchange/keeper` 8.012s, `x/exchange/types` 3.316s) |
| 3 | `go test -mod=readonly -race -timeout 30m ./...` | exit 0 (`app` 7.979s, `x/exchange/keeper` 4.271s, `x/exchange/types` 10.065s) |
| 4 | `go vet -mod=readonly ./...` | exit 0 |
| 5 | `go build -mod=readonly ./...` | exit 0 |

Fresh single-node pass in a new disposable home (`/tmp/nexora-phase1-fresh/`, chain ID `nexora-phase1-1`):

- `nexorad init`, funding of `100000000stake`, `genesis gentx` with `1000000stake`, `genesis collect-gentxs` and `genesis validate` succeeded.
- `nexorad start --minimum-gas-prices 0stake` produced blocks (heights 3 → 5 → 25) with `catching_up=false`.
- `nexorad query exchange params` returned `{"params": {}}`.
- `place-order BTC/USDT buy 100 1` and `cancel-order order-1` were included in blocks but failed in DeliverTx with code `1103` (`exchange`) and `order processing is not implemented` (txhashes `249C1753…` and `31B978AD…`). On Cosmos SDK v0.53, CheckTx runs the ante handler only by default, so stub errors in the message server surface during block execution.
- After a stop/restart the node resumed at height 27 and reached height 83, confirming state persistence.
- `nexorad export` exited 0 and produced valid JSON (`chain_id` `nexora-phase1-1`, `initial_height` 84, 7 accounts including the funded `dev` account, `app_state.exchange` `{"params": {}}`).

Corrected interpretation:

- §8.3 item 6 described both messages as rejected in CheckTx with no transaction committed. The fresh run shows they are delivered in DeliverTx: the transaction is included in a block and fails with code `1103`. The exchange is still a scaffold; only the failure mechanism is corrected.
- §8.1 and §8.2 recorded gates on Go `1.27.3`; this section supersedes those results with the pinned Go `1.26.10`. CI reproduction is still outstanding (§8.5).

Limits:

- All re-verification data is disposable under `/tmp/nexora-phase1-fresh/`; the earlier `/tmp/nexora-audit/` evidence was left untouched.
- No tokenomics, production configuration, persistent chain state or CI workflow was changed.
