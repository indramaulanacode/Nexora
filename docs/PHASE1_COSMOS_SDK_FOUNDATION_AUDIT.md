# Phase 1 — Cosmos SDK Foundation Audit

**Branch:** `chore/phase-1-sdk-foundation-audit`  
**Base:** `main`  
**Audit type:** static source inspection plus local runtime verification
**Verification date:** 2026-11-11
**Verified source commit:** `068633618dc9cfc2178be9607604044430b34885` (before this document was updated)

This document records what was actually executed. It is not a claim that CI, a multi-validator
network, or an exchange has passed.

## 1. Environment

| Item                             | Observed value                                                |
| -------------------------------- | ------------------------------------------------------------- |
| Host kernel / platform           | Linux (WSL2), `linux/amd64`                                   |
| Host `go` binary                 | `go1.22.2 linux/amd64`                                        |
| Project `go` directive           | `go 1.26.7`                                                   |
| Project `toolchain` directive    | `go1.26.10`                                                   |
| Active toolchain in `chain-sdk/` | `go1.26.10 linux/amd64` (auto-selected by `GOTOOLCHAIN=auto`) |
| Cosmos SDK                       | `v0.53.6`                                                     |
| CometBFT                         | `v0.38.21`                                                    |
| IBC-Go                           | `v10.4.0`                                                     |
| Installed binary                 | `$(go env GOPATH)/bin/nexorad` from `make install`            |

The host Go installation is older than the module requirement. `GOTOOLCHAIN=auto` therefore
downloads and uses the pinned `go1.26.10` toolchain. CI must pin the same toolchain; relying on
a host Go version would not be reproducible.

CometBFT's `/status` and `node_info` endpoints report `0.38.19` even though the binary embeds
`github.com/cometbft/cometbft v0.38.21`. This is the upstream fallback constant in
`cometbft@v0.38.21/version/version.go` (`TMCoreSemVer = "0.38.19"`), not a different dependency
being linked. `go version -m $(go env GOPATH)/bin/nexorad` confirms `v0.38.21`.

## 2. Findings

The repository contains a real Cosmos SDK application under `chain-sdk/`, including:

- `chain-sdk/go.mod` and `chain-sdk/go.sum`
- `chain-sdk/app/app.go` and `chain-sdk/app/app_config.go`
- standard module wiring for auth, bank, staking, distribution, slashing, governance, mint,
  consensus, evidence, authz, feegrant, group, NFT, upgrade, circuit, params, epochs, and IBC
- `chain-sdk/cmd/nexorad/` node and client commands
- `chain-sdk/x/exchange/` as a protobuf/wiring scaffold backed by a collections KVStore

`chain/` remains a separate in-memory simulation with no SDK dependencies. It is not the
canonical implementation and was not used for this verification.

### Pinned dependencies observed

| Component    |     Version in `chain-sdk/go.mod` |
| ------------ | --------------------------------: |
| Go directive |                            1.26.7 |
| Go toolchain |                           1.26.10 |
| Cosmos SDK   |                            0.53.6 |
| CometBFT     |                           0.38.21 |
| IBC-Go       |                            10.4.0 |
| Buf          | 1.75.0 (tool/indirect dependency) |

Do not upgrade these versions as part of an unrelated feature change. Establish compatibility
and a reproducible build first.

## 3. Acceptance command results

All commands below were run from `chain-sdk/` on the environment above.

| Command                                      | Exit | Result                                                                |
| -------------------------------------------- | ---: | --------------------------------------------------------------------- |
| `go version`                                 |    0 | `go version go1.26.10 linux/amd64`                                    |
| `go mod verify`                              |    0 | `all modules verified`                                                |
| `go test -mod=readonly ./...`                |    0 | all packages passed (cached result on first run)                      |
| `go test -mod=readonly -count=1 ./...`       |    0 | uncached rerun; `app`, `x/exchange/keeper`, `x/exchange/types` passed |
| `go test -mod=readonly -race ./...`          |    0 | race-enabled acceptance run; all test packages passed                 |
| `go test -mod=readonly -race -count=1 ./...` |    0 | uncached race-enabled rerun; all test packages passed                 |
| `go vet ./...`                               |    0 | no findings                                                           |
| `make install`                               |    0 | `go mod verify` ran again; `nexorad` installed                        |
| `nexorad version`                            |    0 | `chore/phase-1-sdk-foundation-audit-0686336…`                         |

No Go source or `go.mod` change was required to make these commands pass.

### Additional check that failed

| Command     | Exit | Result                                                        |
| ----------- | ---: | ------------------------------------------------------------- |
| `make test` |    2 | `go: no such tool "golang.org/x/vuln/cmd/govulncheck@latest"` |

The failure is in `Makefile`'s `govulncheck` target, which uses an invalid `go tool …@latest`
invocation and then calls a bare `govulncheck` binary. This is a CI/security-tooling defect
(Phase 6), not a compile, test, vet, or build failure of the chain. It is recorded here rather
than silently worked around.

## 4. Single-node lifecycle evidence

A disposable home was created at `/tmp/opencode/nexora-phase1`. It is not in the repository and
was never committed.

| Step                   | Command summary                                                                       |                                          Exit / result |
| ---------------------- | ------------------------------------------------------------------------------------- | -----------------------------------------------------: |
| Initialize             | `nexorad init phase1-test --chain-id nexora-phase1-1 --home …`                        |                                    0 — genesis created |
| Add account            | `nexorad genesis add-genesis-account <addr> 1000000000stake …`                        |                                                      0 |
| Create validator tx    | `nexorad genesis gentx validator 500000000stake --chain-id nexora-phase1-1 …`         |                                                      0 |
| Collect gentxs         | `nexorad genesis collect-gentxs --home …`                                             |                                                      0 |
| Validate genesis       | `nexorad genesis validate --home …`                                                   |                          0 — "is a valid genesis file" |
| Start                  | `nexorad start --home … --minimum-gas-prices 0stake --api.enable --grpc.enable`       |                                      block 1 committed |
| RPC                    | `GET http://127.0.0.1:26657/status`                                                   |                 `catching_up: false`, height advancing |
| gRPC                   | `nexorad query bank total --grpc-addr 127.0.0.1:9090 --grpc-insecure`                 |                                                      0 |
| REST                   | `GET http://127.0.0.1:1317/cosmos/bank/v1beta1/supply`                                |                           200, `stake` supply returned |
| Transaction            | `nexorad tx bank send validator <recipient> 12345stake --fees 0stake --gas 200000 -y` |                               0; included at height 13 |
| Post-transaction state | `GET /cosmos/bank/v1beta1/balances/<recipient>`                                       |                                           `12345stake` |
| Graceful stop          | `SIGTERM`                                                                             |                 process exited after 2 s; ports closed |
| Restart                | same home and flags                                                                   |          state loaded; height 15 → 16 without rollback |
| Post-restart state     | balance and validator queries                                                         | `12345stake` preserved; validator `BOND_STATUS_BONDED` |
| Final stop             | `SIGTERM` at height 86                                                                |                               process exited after 2 s |

Observed chain parameters during this run:

- Chain ID: `nexora-phase1-1`
- Bond denom: `stake`
- Validator stake: `500000000stake`
- Minimum gas price used for the disposable node: `0stake`
- Exchange genesis params: `{}`

### REST route note

The exchange query is registered at the generated route:

```text
/indramaulanacode/nexora/exchange/v1/params
```

not `/nexora/exchange/v1/params`. The former returned `200 {"params":{}}`; the latter returned
`501 Not Implemented`. The route comes from the HTTP annotation in
`proto/nexora/exchange/v1/query.proto` and should be normalized deliberately in a later API
change, not by hand-editing generated files.

## 5. Documentation reconciliation

The previous `README.md` and `MIGRATION.md` wording said the Cosmos SDK application was not
implemented and that no generated chain existed. That was true before `chain-sdk/` landed and is
now false. The documents have been updated to:

- identify `chain-sdk/` as the canonical Go implementation;
- keep `packages/` and `chain/` labelled as prototype/reference code;
- keep `stake` labelled as a development denomination, not final NEX tokenomics;
- keep the exchange labelled as a scaffold;
- record this Phase 1 evidence without claiming CI or multi-validator success.

## 6. Configuration risks carried into Phase 2

`chain-sdk/config.yml` and the SDK defaults still use:

- `default_denom: stake`
- development accounts funded with `token` and `stake`
- validator allocations in `stake`
- an empty exchange `Params` message

This is a development configuration, not an approved NEX tokenomics specification. Before a
testnet is finalized, explicitly decide and document the native base denomination, display
denomination, decimal exponent, genesis supply, staking denomination, fee policy, faucet policy,
and chain ID. Do not silently rename `stake` to `nex`.

## 7. Exchange module status

The exchange is still a scaffold:

- `MsgPlaceOrder` and `MsgCancelOrder` validate their inputs and signer address, then return
  `ErrOrderNotReady`.
- There is no persistent order book, ownership check, matching engine, escrow, settlement,
  refund, or fee logic.
- `x/exchange/types/params.go` defines empty default params with a no-op validator.

No part of this document should be read as evidence that the exchange works.

## 8. Remaining acceptance gaps

1. **CI has not been executed from this environment.** The evidence above is local. A pull
   request must run the Go checks on the same commit before Phase 1 can be called complete under
   `MIGRATION.md`.
2. **No multi-validator testnet has been run.** Only a single validator was verified.
3. **The `make test` vulnerability-scan target is broken** as described in section 3.
4. **The exchange remains unimplemented** and must not be presented as a working exchange.
5. **Token parameters are provisional** and must be resolved in Phase 2.

## 9. Next sequence

- [x] Verify the actual build and test status of `chain-sdk/`.
- [x] Reconcile README, MIGRATION, architecture, and consensus documentation with the tree.
- [x] Record single-node genesis, block production, RPC/gRPC/REST, shutdown, restart, and state
      persistence evidence.
- [ ] Run the same checks in CI on a pull request.
- [ ] Define and document the NEX denomination and testnet-only token parameters (Phase 2).
- [ ] Verify multi-validator staking, distribution, slashing, and governance flows (Phase 3).
- [ ] Implement exchange message/query services only after the chain foundation passes.

## 10. Safety boundary

This branch is an audit baseline. No mainnet launch, real-value NEX asset, production validator
network, production exchange, or security audit is claimed. All validation above used
disposable local data under `/tmp`.
