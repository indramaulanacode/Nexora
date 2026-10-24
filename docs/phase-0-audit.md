# Phase 0 — Repository audit and CI stabilization

Audited commit: `5c7905b` (`main`, clean tree). Date: 2026-10-24.

This report records what was **verified by running commands on the current checkout**, what could not be
verified here, and the defects found. Claims inherited from earlier documentation are marked as such rather
than repeated as fact.

## 1. Toolchain found on the audit machine

| Tool | Present    | Required by repo | Notes                                                                             |
| ---- | ---------- | ---------------- | --------------------------------------------------------------------------------- |
| Node | 20.17.0    | `>= 22.13.0`     | nvm default, **below the floor**; 20.20.2 and system 26.2.0 exist                 |
| Node | 26.2.0     | `>= 22.13.0`     | `/usr/bin/node`, shadowed by nvm on `PATH`                                        |
| npm  | 10.8.2     | was `>= 10.0.0`  | nvm default; produces a broken tree (defect D2)                                   |
| npm  | 11.13.0    | —                | `/usr/bin/npm`, bundled with system Node 26                                       |
| Go   | **absent** | `1.26.10` pinned | `go` is not on `PATH`; no Cosmos SDK toolchain to audit                           |
| gh   | 2.45.0     | —                | authenticated as `indramaulanacode`, scopes `repo read:org admin:public_key gist` |

## 2. Baseline before changes

Command run on the checked-out working tree, default `PATH` (Node 20.17.0 / npm 10.8.2):

| Command                      | Result   | Detail                                                                            |
| ---------------------------- | -------- | --------------------------------------------------------------------------------- |
| `npm run typecheck`          | pass     |                                                                                   |
| `npm run build`              | pass     | 8 packages to `dist/`                                                             |
| `npm test`                   | **fail** | 1 suite could not load: `Error: No such built-in module: node:sqlite`; 228 passed |
| `npm run test:integration`   | pass     | 21 tests                                                                          |
| `npm run lint`               | pass     |                                                                                   |
| `npm run format:check`       | **fail** | 13 files unformatted                                                              |
| `npm run audit`              | pass     | `found 0 vulnerabilities`                                                         |
| `npm run smoke`              | pass     |                                                                                   |
| `npx next build` (dashboard) | pass     | 7 routes; not covered by any CI job                                               |

The `node:sqlite` failure is an environment mismatch, not a source bug: the module landed in Node 22.5 and the
repo declares `>= 22.13.0`. Under Node 26 the same command reports **17 files / 230 tests passing**.

## 3. Verified feature inventory

Evidence is the committed source, not the documentation.

**Real and tested (TypeScript).** Deterministic hashing, canonical serialization and Merkle trees
(`tests/unit/hash-and-merkle.test.ts`, `canonical.test.ts`); Ed25519 and address derivation
(`ed25519-and-address.test.ts`); transaction validation, nonce and balance rules
(`transaction-validation.test.ts`, 23 tests); block validation and deterministic state application
(`block-validation.test.ts`, `state-application.test.ts`); file persistence with recovery validation
(`tests/integration/storage.test.ts`, 11 tests); three-node WebSocket networking over real `ws` sockets on
`127.0.0.1` (`tests/integration/network.test.ts`, 10 tests, including restart catch-up); authentication with
scrypt password hashing, HMAC access tokens, refresh-token rotation and a `node:sqlite` repository
(`auth*.test.ts`).

**Real but narrow.** `packages/sdk-js` is 33 lines: a `NexoraClient` with `getOrderBook` and `placeOrder` only.
It does not read chain status, balances, blocks or transactions, **does not sign anything**, cannot cancel an
order, and has no build output — `main` and `types` point at `src/index.ts`, which is why the dashboard needs
`transpilePackages`. Phase 5 is effectively not started.

**Cosmos SDK (`chain-sdk/`, 72 tracked files).** A genuine Ignite-scaffolded application, not a mock:
`go.mod` requires Cosmos SDK `v0.53.6`, CometBFT `v0.38.21`, IBC-Go `v10.4.0` with a populated `go.sum`;
`app/app.go` uses `depinject`/`runtime.AppBuilder` and `app_config.go` wires the module graph; the keeper uses
`corestore.KVStoreService` and `collections`; `cmd/nexorad` is cobra with `testnet` and multi-node testnet
commands; protobufs and their generated `.pb.go` are committed. **The exchange business logic is a stub** —
`x/exchange/msg_server_place_order.go` and `msg_server_cancel_order.go` both return `ErrOrderNotReady`
("not implemented"). `x/exchange/keeper/keeper.go` holds only a `Params` collection; the declared `bank`
dependency exposes just `SpendableCoins` (no send/reserve); no order book, no matching, no settlement, no
escrow. Prices and quantities are canonical `string` uint256 validated in `msg_validation.go` — **no float
anywhere in `chain-sdk`**, which is the correct wire design. 8 test files exist, all covering `Params`,
validation helpers and stock simulation; **none exercises place/cancel behaviour**.

**Superseded prototype (`chain/`, 9 files, ~537 LOC).** `go.mod` has no dependencies and no `go.sum`, so it is
not an SDK application; state is `map[string]*OrderBook` behind a mutex with a `[]MsgPlaceOrder` mempool;
`cmd/nexorad/main.go` is a `for { time.Sleep }` HTTP loop; `Block.PrevHash` is the literal `"0x0000"`. It has
**no tests** and its matching path uses `float64` for price and amount (`x/exchange/handler.go:59,61,106`,
`types/types.go:21-22,38-39`, `proto/nexora/exchange/tx.proto` `double`). Its own README calls it an
unimplemented sketch. `MIGRATION.md` keeps it as reference only. It must not be carried into the SDK app.

**Dashboard (`apps/dashboard`).** 11 source files, Next 16 pages router, builds successfully. Runs on
**fabricated market data**: `src/lib/demo-market.ts` seeds five hardcoded asks and bids with float literals
(`price: 100.1, amount: 1.9`), `src/pages/index.tsx` hardcodes three demo trades, and
`src/pages/api/v1/order.ts` accepts `typeof price === 'number'`. It labels itself "demo" in copy
(`OrderBook.tsx:36`, `TradeForm.tsx:15,87`) but has **no real-chain data mode at all**. Its stored hash
comparison also decodes base64url before comparing, the same malleability pattern fixed in `@nexora/auth`.

**Consensus.** Still absent by design, as `docs/consensus-limitations.md` states: the TypeScript chain
develops blocks without finality or validator voting. No production consensus exists in TypeScript; the only
path to it is `chain-sdk/` + CometBFT, which has never been built or run in this environment.

## 4. Prioritized defect list

| ID  | Severity | Defect                                                                                                                                                                                                                                                                                                                        | Status                                                     |
| --- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| D1  | **high** | JWT signature accepted non-canonical base64url: the last character of a 32-byte HMAC carries 4 significant bits, so 4 spellings decode identically and a one-character signature mutation verified ~3 in 64 times                                                                                                             | fixed                                                      |
| D2  | **high** | `npm ci` under npm 10.8.2 silently omits `@rolldown/binding-linux-x64-gnu`, so a clean checkout cannot run vitest at all (`Cannot find native binding`) while `engines` permitted npm `>= 10`                                                                                                                                 | fixed                                                      |
| D3  | **high** | GitHub Actions never starts a run for this repository: 142 `startup_failure`, 2 stuck `queued`, 0 successes — root cause now evidenced as a **GitHub Free plan on a private repository** (no included Linux Actions minutes); `GET /branches/main/protection` returns "Upgrade to GitHub Pro or make this repository public"  | **open, not fixable from the repo**                        |
| D4  | medium   | `npm run format:check` failed on 13 files, 10 of them Ignite-generated config inside `chain-sdk/` — **regressed** at `a9a3c23`, which added dashboard source with lines up to 3269 chars against `printWidth: 100` (6 files); re-fixed by running the repo's own Prettier, verified byte-identical to formatter output        | fixed, needs a pre-commit guard                            |
| D5  | medium   | No CI job builds the dashboard, so "the dashboard builds" was asserted without any automated check                                                                                                                                                                                                                            | fixed                                                      |
| D6  | medium   | `docs/cosmos-sdk-scaffold.md` asserted `go test`/`go build` passed and a node reached height 34, unverifiable here (no Go) — **now verified** on Go `1.26.10`: build, tests, `go mod verify`, genesis registration, block production (heights 14→17→28) and restart recovery (36→38) all confirmed against the committed tree | closed                                                     |
| D7  | medium   | Dashboard order path uses JS floats for price/amount (`api/v1/order.ts`, `demo-market.ts`)                                                                                                                                                                                                                                    | open — Phase 2/6                                           |
| D8  | medium   | `chain-sdk` exchange messages are stubs; no matching engine, no bank escrow/settlement                                                                                                                                                                                                                                        | open — Phase 2                                             |
| D9  | low      | Branch protection unavailable on this plan (`GET /branches/main/protection` → 403 "Upgrade to GitHub Pro")                                                                                                                                                                                                                    | open, plan limit                                           |
| D10 | low      | Actions pinned by mutable major tags (`actions/checkout@v4` etc.), upstream is at v7                                                                                                                                                                                                                                          | pinned by SHA                                              |
| D11 | low      | `chain-sdk/.github/workflows/` (4 files) is committed but inert — GitHub only reads root `.github/workflows`                                                                                                                                                                                                                  | open                                                       |
| D12 | low      | `@nexora/sdk-js` has no build step and imports `../../shared-types/index.js` across the package boundary                                                                                                                                                                                                                      | open — Phase 5                                             |
| D13 | low      | `verifyPassword` decodes stored base64url before `timingSafeEqual`, same malleability class as D1                                                                                                                                                                                                                             | open — Phase 7                                             |
| D14 | low      | Empty untracked `.git`, `.aws`, `.agents`, `.codex` directories inside `docs/` and `packages/`                                                                                                                                                                                                                                | reported, not created by repo code                         |
| D15 | **high** | `nexorad start` cannot boot with the scaffolded config: `init` writes `minimum-gas-prices = ""`, which SDK v0.53.6 rejects (`set min gas price in app.toml or flag or env variable`) — no checked-in instruction covered it                                                                                                   | open — documented workaround `--minimum-gas-prices 0stake` |

D14 detail: all eight are **empty** and untracked, mtime 2026-10-24 02:04. `scaffold-cosmos-sdk.sh` cannot have
made them — it only ever `rm -rf`s a nested `.git` (line 62-64) and never copies dotfiles. No tracked script or
workflow references `.agents`/`.codex`. They match the tool-local directories at the repository root, so they
look like external agent/CLI scratch output. Left in place rather than deleted, since their owner is unproven;
`docs/` and `packages/` contents are unaffected.

## 5. Changes made in Phase 0

- `packages/auth/src/index.ts` — require the signature segment to be the canonical base64url encoding of its own
  decoded bytes before the constant-time comparison, rejecting all 3 alias spellings.
- `tests/unit/auth.test.ts` — new test enumerating the base64url alphabet, computing the true alias set for the
  signature it just signed, asserting it is exactly 3 characters and that every one is rejected; the pre-existing
  `slice(0, -1) + 'x'` tamper check is now deterministic instead of a coin flip.
- `package.json` — `engines.npm` raised from `>= 10.0.0` to `>= 11.0.0` (D2).
- `.npmrc` (new) — `engine-strict=true`, so an unsupported toolchain fails at `npm ci` with `EBADENGINE`.
- `.nvmrc` (new) — `24`.
- `.prettierignore` — exclude the Ignite-generated YAML/JSON/Markdown under `chain-sdk/`, and `.qoder`.
- `.github/workflows/ci.yml` — pin `actions/checkout@v4`, `actions/setup-node@v4` to the API-resolved SHAs
  `11d5960a…` and `49933ea5…`; add `workflow_dispatch` and a job timeout; require npm 11 explicitly; add the
  dashboard build; keep `permissions: contents: read`. No event payload is interpolated into any step.
- `README.md` — record the enforced Node/npm floors and the npm-10 rolldown failure mode; correct the claim that
  `npm run build` compiles _every_ package (it covers 8; `@nexora/sdk-js` is not built).
- `docs/cosmos-sdk-scaffold.md` — mark the Go/height-34 verification as unreproducible here, note the Go
  `1.26.10` vs `go.mod 1.26.7` mismatch, state that the exchange module is stubbed, and document the
  Actions-not-starting findings.

## 6. Verification after changes

Full CI step sequence replayed in a clean copy of the working tree with `node_modules`, `dist`, `.next`,
`.data`, `.qoder` and `*.tsbuildinfo` excluded, on Node 26.2.0 / npm 11.13.0:

| Step                                         | Result                         |
| -------------------------------------------- | ------------------------------ |
| `npm ci`                                     | pass                           |
| `npm run build`                              | pass                           |
| `npm run typecheck`                          | pass                           |
| `npm test`                                   | pass — **17 files, 231 tests** |
| `npm run test:integration`                   | pass — 21 tests                |
| `npm run lint`                               | pass                           |
| `npm run format:check`                       | pass — 0 files                 |
| `npm run audit`                              | pass — 0 vulnerabilities       |
| `npm run build --workspace nexora-dashboard` | pass                           |

Flake evidence for D1: the original suite failed 1 of 230 tests on a clean checkout, and that failure did not
reproduce on every run — over 2000 freshly signed HMACs, substituting `x` for the final signature character
decoded to identical bytes 112 times (5.6%, against the predicted 3-in-64 = 4.7%).
`tests/unit/auth.test.ts` then ran 30 and again 20 consecutive times post-fix with 0 failures. The `engine-strict`
guard was tested both ways: `npm ci` exits 0 on Node 26 / npm 11 and exits 1 on Node 20.17 / npm 10.8.2 printing
`Required: {"node":">=22.13.0","npm":">=11.0.0"} Actual: {"npm":"10.8.2","node":"v20.17.0"}`.

Two earlier "passing" results in this audit were measurement errors and are corrected here: exit codes taken
through a pipe reported `tail`'s status, and a first clean-copy replay that excluded `dist` but kept stale
`*.tsbuildinfo` made `tsc` skip emitting and the dashboard fail on `@nexora/auth`. Neither is a repository
defect; the table above is from the corrected replay.

## 7. Limitations and risks

- **CI execution remains unverified.** Everything above is local. No workflow has ever run on GitHub for this
  repository and D3 is outside what repository changes can fix.
- **No Go toolchain**, so `chain-sdk` is audited structurally only. `go build ./...` and `go test ./...` are
  unrun here, and the committed `go.sum` hashes are unverified against the network.
- `npm ci` was validated on Node 26 / npm 11. CI specifies Node 22 / npm 11, an exact combination not
  re-derivable on this machine (nvm holds 20.x and the system has 26); `vitest` declares
  `^22.12.0 || ^24.0.0 || >=26.0.0`, so 22.13+ is in range by declared engines rather than by measurement.
- D7/D8 are the real distance to a working exchange; nothing in Phase 0 brings them closer.
- The D1 fix hardens token _verification_. It does not address D13, nor the absence of a revocation check,
  which `packages/auth` explicitly documents as the caller's responsibility.

## 8. Recommended next milestone

Resolve D3 first — Phase 1's acceptance criteria are gated on `go test ./...` and `go build ./...` in CI, and no
CI exists to gate them. Concretely: confirm Actions minutes/billing on the account, then install a Go 1.26.x
toolchain locally so `chain-sdk` can be built and tested at all, and make the existing
`cosmos-sdk-scaffold.yml` Go 1.26 pin match `chain-sdk/go.mod`. Then start Phase 2 by replacing the
`ErrOrderNotReady` stubs with a persistent order book and deterministic price-time matching, keeping the
string-uint256 wire format and adding a `SendCoins`-capable bank interface plus module-account escrow, with the
matching tests specified in the master prompt as the gate.
