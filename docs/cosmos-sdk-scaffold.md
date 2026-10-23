# Cosmos SDK scaffold bootstrap

This is the Phase 1 toolchain/bootstrap entry point for Nexora's migration from the development-chain prototype to a real Cosmos SDK app.

## Pinned compatibility set

The bootstrap intentionally uses an exact tool version, not `latest`:

| Component | Version | Reason |
|---|---|---|
| Ignite CLI | `v30.0.0` | Its v30 chain template targets the Cosmos SDK v0.55 release line. |
| Cosmos SDK | `v0.55.0` | Exact SDK version expected by the scaffold guard. |
| IBC-Go | `v11.2.0` | Version paired by Ignite v30 with SDK v0.55. |
| CometBFT | `v0.40.0` | Version paired by Ignite v30 with SDK v0.55. |
| Go | `1.27.3` in CI | Newer than the scaffold template's Go `1.26.5` baseline. |

Official compatibility details: [Ignite CLI v30 migration guide](https://docs.ignite.com/migration/v30.0.0), [Ignite CLI releases](https://github.com/ignite/cli/releases), and [Cosmos SDK releases](https://github.com/cosmos/cosmos-sdk/releases).

## Run locally

Prerequisites: a current Go installation compatible with the pinned scaffold, Git, and network access to download Go modules and the Ignite CLI.

Install the pinned Ignite CLI using its official installer:

```bash
curl -sSf https://get.ignite.com/cli@v30.0.0! | bash
ignite version
go version
```

From inside the Nexora checkout, run:

```bash
bash infrastructure/scripts/scaffold-cosmos-sdk.sh
```

The script refuses to overwrite an existing `chain-sdk/` directory, verifies the Ignite version, generates a new app with address prefix `nex`, checks for SDK `v0.55.0`, runs `go mod tidy`, and executes `go test ./...` and `go build ./...`. It removes only the generated app's nested `.git` metadata so the app remains inside Nexora's monorepo.

The generated source is intentionally separate from `chain/`. Do not replace or delete the existing TypeScript development chain or the Go simulation during Phase 1.

## CI validation

The workflow `.github/workflows/cosmos-sdk-scaffold.yml` runs the bootstrap on pull requests that change the migration bootstrap and can also be run manually. On success, it uploads the generated SDK scaffold as a short-retention artifact for review.

The artifact is a freshly generated clean SDK application, not yet the Nexora exchange chain. The exchange module, bank escrow, deterministic order matching, chain-specific genesis, key management, testnet, and production hardening are later migration phases.

## Acceptance criteria

Phase 1 can be marked complete only when all of these are true on the same commit:

- Ignite reports exactly `v30.0.0`.
- The generated `chain-sdk/go.mod` uses Cosmos SDK `v0.55.0`.
- `go mod tidy`, `go test ./...`, and `go build ./...` succeed.
- A developer initializes and starts the generated node locally and verifies that CometBFT commits blocks.
- The generated source and dependency checksums are reviewed and committed; the build artifact alone is not the source of record.

No test or build is claimed to have passed until the workflow or local commands actually finish successfully.
