# Cosmos SDK scaffold bootstrap

This is the Phase 1 toolchain/bootstrap entry point for Nexora's migration from the development-chain prototype to a real Cosmos SDK app.

## Pinned compatibility set

The bootstrap intentionally uses an exact tool version, not `latest`:

| Component  | Version        | Reason                                                                |
| ---------- | -------------- | --------------------------------------------------------------------- |
| Ignite CLI | `v29.10.1`     | Published stable release pinned for reproducible generation.          |
| Cosmos SDK | `v0.53.6`      | Exact SDK version expected by the scaffold guard.                     |
| IBC-Go     | `v10.4.0`      | Dependency version in the Ignite v29.10.1 scaffold template.          |
| CometBFT   | `v0.38.21`     | Dependency version in the Ignite v29.10.1 scaffold template.          |
| Buf CLI    | `v1.75.0`      | Version pinned into the generated Go tool dependency lock.             |
| Go         | `1.26.10`      | Exact toolchain pinned for reproducible generation and builds.        |

The documented Ignite v30 migration currently describes the next SDK line, but v30.0.0 is not used here because the public release list shows v29.10.1 as the latest tagged stable release at the time of this change. References: [Ignite CLI releases](https://github.com/ignite/cli/releases), [v29.10.1 release notes](https://github.com/ignite/cli/releases/tag/v29.10.1), [Cosmos SDK v0.53.6 module](https://pkg.go.dev/github.com/cosmos/cosmos-sdk@v0.53.6).

## Run locally

Prerequisites: Go `1.26.10`, Git, and network access to download Go modules and the Ignite CLI.

Install the pinned Ignite CLI using its official installer:

```bash
curl -sSf https://get.ignite.com/cli@v29.10.1! | bash
ignite version
go version
```

From inside the Nexora checkout, run:

```bash
bash infrastructure/scripts/scaffold-cosmos-sdk.sh
```

The script refuses to overwrite an existing `chain-sdk/` directory, verifies the Ignite version, generates an app with Go module path `github.com/indramaulanacode/nexora` and address prefix `nex`, and checks for SDK `v0.53.6`. It then scaffolds `x/exchange` with a declared `bank` dependency plus protobuf/SDK message boilerplate for `MsgPlaceOrder` and `MsgCancelOrder`. Price and quantity are strings at the wire boundary so the implementation can parse and validate canonical integer units without floating-point conversions. The script verifies the generated message-server files, runs `go mod tidy`, and executes `go test ./...` and `go build ./...`. It uses Ignite's `--skip-git` option and retains a defensive check against nested Git metadata so the generated app remains inside Nexora's monorepo.

The generated source is intentionally separate from `chain/`. Do not replace or delete the existing TypeScript development chain or the Go simulation during Phase 1.

## CI validation

The workflow `.github/workflows/cosmos-sdk-scaffold.yml` runs the bootstrap on pull requests that change the migration bootstrap and can also be run manually. On success, it uploads the generated SDK scaffold as a short-retention artifact for review.

The artifact is a generated Cosmos SDK app with an initial exchange module and transaction-message boilerplate. It is not yet a working exchange: order validation, persistent order book, deterministic matching, bank escrow/settlement, chain-specific genesis review, key management, multi-validator testnet, and production hardening remain later migration phases.

## Acceptance criteria

Phase 1 can be marked complete only when all of these are true on the same commit:

- Ignite reports exactly `v29.10.1`.
- The generated `chain-sdk/go.mod` uses Cosmos SDK `v0.53.6`.
- The generated module registers `x/exchange` and includes the `MsgPlaceOrder` and `MsgCancelOrder` message-server boilerplate.
- `go mod tidy`, `go test ./...`, and `go build ./...` succeed.
- A developer initializes and starts the generated node locally and verifies that CometBFT commits blocks.
- The generated source and dependency checksums are reviewed and committed; the build artifact alone is not the source of record.

Local verification on 2026-10-24 passed `go test ./...` and `go build ./...`. A fresh development node initialized under `/tmp`; after rebuilding and restarting with the current source, it reached height 34 and reported `catching_up: false`. The generated source is available for review; CI and commit review remain outstanding.

No test or build is claimed to have passed until the workflow or local commands actually finish successfully.
