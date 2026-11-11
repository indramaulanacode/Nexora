# Cosmos SDK scaffold bootstrap

This is the Phase 1 toolchain/bootstrap entry point for Nexora's migration from the development-chain prototype to a real Cosmos SDK app.

## Pinned compatibility set

The bootstrap intentionally uses an exact tool version, not `latest`:

| Component  | Version    | Reason                                                         |
| ---------- | ---------- | -------------------------------------------------------------- |
| Ignite CLI | `v29.10.1` | Published stable release pinned for reproducible generation.   |
| Cosmos SDK | `v0.53.6`  | Exact SDK version expected by the scaffold guard.              |
| IBC-Go     | `v10.4.0`  | Dependency version in the Ignite v29.10.1 scaffold template.   |
| CometBFT   | `v0.38.21` | Dependency version in the Ignite v29.10.1 scaffold template.   |
| Buf CLI    | `v1.75.0`  | Version pinned into the generated Go tool dependency lock.     |
| Go         | `1.26.10`  | Exact toolchain pinned for reproducible generation and builds. |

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

An independent local re-verification on 2026-11-11 (commit `0686336`) repeated the acceptance
commands, fresh genesis validation, single-node block production, RPC/gRPC/REST, a signed bank
transaction, graceful shutdown, restart, and state persistence. That run is recorded in
[`PHASE1_COSMOS_SDK_FOUNDATION_AUDIT.md`](PHASE1_COSMOS_SDK_FOUNDATION_AUDIT.md). It also found that
`make test` fails in its invalid `govulncheck` invocation; that is a Phase 6 tooling item.

The verification claimed on 2026-10-24 was re-run and **confirmed against the committed `chain-sdk/` source**
later the same day, on a workstation that now has the pinned toolchain. Results, all from commands that
finished successfully:

| Check                           | Result                                                                                                                          |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `go build ./...` (Go `1.26.10`) | pass                                                                                                                            |
| `go test ./x/... ./app/...`     | pass — 10 test funcs across `exchange/keeper`, `exchange/types`, `app`                                                          |
| `go mod verify`                 | `all modules verified` — the committed `go.sum` matches the resolved modules                                                    |
| `nexorad init`                  | pass — `exchange` is present in `genesis.json` under `app_state` with `{"params": {}}`                                          |
| `nexorad start`                 | pass — CometBFT commits blocks under `timeout_commit = 5s`; observed heights advancing 14 → 17 → 28                             |
| restart recovery                | pass — stopped at height 36, restarted, resumed at 38 with no rollback to genesis                                               |
| transaction pipeline            | pass — signed `MsgPlaceOrder` / `MsgCancelOrder` reach the keeper and are rejected there, with gas charged and no partial state |

The scaffold is therefore a **real Cosmos SDK + CometBFT application that starts and produces blocks**, not a
mock. It is **not** an exchange: `MsgPlaceOrder` and `MsgCancelOrder` validate their input and then return the
`ErrOrderNotReady` stub (`x/exchange/keeper/msg_server_place_order.go:17`,
`msg_server_cancel_order.go:17`). Order validation is live — broadcast `symbol=ATOM` fails with _"symbol must
use canonical BASE/QUOTE format with uppercase ASCII tickers"_ and `side=BUY` with _"side must be exactly buy or
sell"_. Matching, the persistent order book, deterministic price-time priority and bank escrow/settlement are
**not implemented**. Prices and quantities stay canonical `string` uint256; there is no float arithmetic in
`chain-sdk`.

Two acceptance items remain open: CI verification (see "GitHub Actions is not starting runs" below) and review
of the generated source and checksums by a second pair of eyes.

### Required prerequisite that the generated config does not satisfy

`nexorad start` **refuses to boot** with the scaffolded configuration:

```
set min gas price in app.toml or flag or env variable: error in app.toml
```

`init` writes `minimum-gas-prices = ""`, which Cosmos SDK v0.53.6 rejects. Any node must therefore be started
as:

```
nexorad start --home <dir> --minimum-gas-prices 0stake
```

This is the single command that was missing from the documented local startup, and it is why "start the node"
was previously not reproducible from the checked-in instructions. Every command above was run against a
throwaway `--home` under `/tmp`; the repository's own `.nexora-data/` and `.data/` were not touched.

One further mismatch remains: this document pins Go `1.26.10`, while `chain-sdk/go.mod` declares `go 1.26.7`
with `toolchain go1.26.10`. `GOTOOLCHAIN=go1.26.10` satisfies both; an older local `go` (1.22.x) cannot even
parse `go.mod`, because it predates the `tool (...)` block.

No test or build is claimed to have passed until the workflow or local commands actually finish successfully.

## GitHub Actions is not starting runs

As of the 2026-10-24 re-check, this repository has **never had a successful workflow run**: 142 of 144 runs
report `conclusion: startup_failure`, 2 are permanently `queued`, and zero have produced a job. Every failing run
has `name: ""`, `run_started_at` set, 0s duration, `jobs: []` and no `error` field; the two `queued` runs resolve
their workflow name correctly and then sit with `total_count: 0` jobs for over 26 hours.

Repository-side causes were tested and ruled out, not assumed:

- both workflow files parse as valid YAML, with resolvable `name` and job keys;
- the SHA-pinned actions resolve to real commits (`actions/checkout@11d5960a…` → _"backport fixes to
  releases-v4"_, `actions/setup-node@49933ea5…` → real commit; `actions/setup-go@v6` exists);
- Actions is enabled on the repository: `GET /actions/permissions` returns
  `{"enabled":true,"allowed_actions":"all"}`;
- it is not one bad commit — failures span five or more branches and several workflow files that no longer
  exist, and current `HEAD` fails identically to the first run ever recorded.

The plan layer is the common factor and is now measured directly rather than inferred: the repository is
**private**, owned by a **user** account, and `GET /branches/main/protection` returns

```
Upgrade to GitHub Pro or make this repository public to enable this feature.
```

which establishes a **GitHub Free** plan on a private repository — the tier that ships no included Linux
Actions minutes. There are 0 self-hosted runners, so no hosted runner has ever been allocated here. That fully
explains "job never created, run ends in 0 seconds" and "workflow_dispatch stays queued".

Direct confirmation is still not readable from the API with the configured token scopes (`repo`, `read:org`,
`admin:public_key`, `gist`; `GET /user` returns `plan: null` and GraphQL has no `plan` field on `User`).
A human must check <https://github.com/settings/billing>. **No repository change can fix this**, and no CI edit
should be treated as a fix for it.

Note that `format:check` regressed after this section was first written: commit `a9a3c23` added dashboard source
containing single lines up to 3269 characters, which `printWidth: 100` rejects. It was restored by running the
repository's own Prettier config over those files, so the gate below is green again on content — but it will
stay green only if formatted before commit.

The equivalent check sequence runs clean locally from a clean checkout, so the workflow _content_ is verified
even though its _execution_ is blocked. Re-run 2026-10-24 on Node `24.22.1` / npm `11.19.1` after the formatting
fix: `npm ci`, `npm run build`, `npm run typecheck`, `npm test` (17 files, **231 tests**),
`npm run test:integration` (**21 tests**), `npm run lint`, `npm run format:check`, `npm run audit`
(0 vulnerabilities) and `npm run build --workspace nexora-dashboard` all pass. `npm run smoke`,
`npm run smoke:persistence` and `npm run smoke:network` also pass. The Go side is verified with
`go build ./...`, `go test ./x/... ./app/...` and `go mod verify` under `GOTOOLCHAIN=go1.26.10`.

Nothing here is on `main`'s CI yet: no workflow on `main` builds or tests `chain-sdk`, so the Go results above
exist only as local evidence.
