# Nexora Cosmos SDK application

This directory contains the Nexora Cosmos SDK application (`nexorad`). It was originally scaffolded with [Ignite CLI](https://ignite.com/cli) and is now developed as a standalone Cosmos SDK app.

## Status

Phase 1 foundation scaffold. The app builds, starts, produces blocks, exports state, and runs multi-validator networks locally. See [the Phase 1 audit](../docs/PHASE1_COSMOS_SDK_FOUNDATION_AUDIT.md) for the verified evidence and gate list. See [MIGRATION.md](../MIGRATION.md) for the overall migration status.

Implemented:

- Cosmos SDK v0.53 application wiring (`app/`) with IBC-Go v10.
- `x/exchange` module with params storage, query, and authority-gated `MsgUpdateParams`.
- `place-order` / `cancel-order` transaction plumbing (validation and routing only).

Not implemented yet:

- Exchange order placement, cancellation, matching, settlement, and escrow. Order messages are rejected with `order processing is not implemented`; only exchange params are stored.
- The `rooms` module. Protos exist under `proto/nexora/rooms/v1/`; no Go module is wired.
- Production tokenomics. `config.yml` uses the development `stake` denom; NEX supply, distribution, and monetary policy are not decided.
- Any production network, validator operations, or audit-ready release.

## Prerequisites

- Go `1.26.10` (pinned by `go.mod` via the `toolchain` directive)
- `make`
- `git`

## Build

From this directory:

```
make install
```

`make install` runs `go mod verify` and installs `nexorad` with version metadata via `go install`. The binary is placed in your Go bin directory (`$(go env GOPATH)/bin` by default).

Alternatively, build without installing:

```
go build -mod=readonly ./...
```

## Test

Run the same gates used by the audit and CI:

```
go mod verify
go build -mod=readonly ./...
go test -mod=readonly ./...
go test -race -mod=readonly ./...
go vet -mod=readonly ./...
```

Note: `go test` may print `WARNING: sonic/ast only supports ...` on some toolchains. This is emitted by the pinned `bytedance/sonic` dependency and does not affect test results.

`make test` runs `govet`, `govulncheck`, and the unit test suite.

## Run a single node locally

```
nexorad init local --chain-id nexora-local-1

nexorad keys add validator --keyring-backend test

nexorad genesis add-genesis-account "$(nexorad keys show validator -a --keyring-backend test)" 100000000stake

nexorad genesis gentx validator 1000000stake --chain-id nexora-local-1 --keyring-backend test

nexorad genesis collect-gentxs
nexorad genesis validate

nexorad start --minimum-gas-prices 0stake
```

Genesis commands are nested under `nexorad genesis` in Cosmos SDK v0.53.

Query the exchange module:

```
nexorad query exchange params
```

Expected result on a fresh chain:

```json
{"params": {}}
```

## Run a multi-validator network locally

Generate a three-validator network:

```
nexorad multi-node --v 3 \
  --output-dir /tmp/nexora-multi \
  --chain-id nexora-multi-1 \
  --validators-stake-amount 1000000,1000000,1000000 \
  --list-ports 26657,26654,26651
```

Then start each validator from a separate terminal:

```
nexorad start --home /tmp/nexora-multi/validator0
nexorad start --home /tmp/nexora-multi/validator1
nexorad start --home /tmp/nexora-multi/validator2
```

Use `--list-ports` to avoid port collisions when running all nodes on one machine. See `nexorad multi-node --help` for the full flag list.

## Documentation

- [Phase 1 Cosmos SDK foundation audit](../docs/PHASE1_COSMOS_SDK_FOUNDATION_AUDIT.md)
- [Migration status](../MIGRATION.md)
- [System architecture](../docs/architecture.md)
- [Cosmos SDK documentation](https://docs.cosmos.network)
