# Nexora Audit Report

Date: 2026-11-03  
Branch audited: `main` plus remote feature branches  
Scope: TypeScript monorepo, Go Cosmos SDK chain (`chain` and `chain-sdk`), CI, documentation

## 1. Repository topology

- `chain/` is a legacy hand-rolled Go module containing an older exchange keeper and IBC stub.
- `chain-sdk/` is the active Cosmos SDK v0.53.6 / CometBFT v0.38.21 implementation and is the intended Sovereign Layer 1 path.
- Remote branches contain partially merged Rooms work:
  - `feat/rooms-module-keeper` (PR #8) is 46 commits ahead of `main`.
  - `feat/x-rooms-protobuf-contract` already contains a merge of PR #8.
  - `ci/rooms-module-validation`, `docs/rooms-nexora-integration`, and `migration/cosmos-sdk-phase-1` are feature branches.

## 2. Verification baseline

Commands executed:

- `npm ci` (Node 24.22.1 / npm 11.19.1) succeeded.
- `npm run build` succeeded.
- `npm run typecheck` succeeded.
- `npm run lint` succeeded.
- `npm test` succeeded: 17 files, 231 tests.
- `npm run test:integration` succeeded: 2 files, 21 tests.
- `npm run build --workspace nexora-dashboard` succeeded.
- `npm run format:check` reported formatting drift in `docs/rooms-integration-architecture.md` and `docs/rooms-module.md` (fixed).
- `npm audit --audit-level=high` reported no high/critical vulnerabilities; 10 moderate vulnerabilities remain in the ESLint/TypeScript toolchain.
- Go `chain-sdk`: `go build ./...`, `go vet ./...`, `go test ./...`, and `go tool buf lint` succeeded.
- Protobuf regeneration with Ignite v29.10.1 succeeded and updated committed generated files.

## 3. Critical findings and actions taken

1. **Rooms PR #8 not reconciled with main.**  
   Action: merged `origin/feat/rooms-module-keeper` into `feat/reconcile-rooms-pr8` without force-pushing or rewriting history.

2. **Generated protobuf code was stale.**  
   Action: regenerated Go protobuf/gRPC code with `make proto-gen`; committed the resulting diff.

3. **Room visibility was declared but not enforced.**  
   Action: added `ValidateVisibility`, enforced public/private values in genesis, create, and update paths; private rooms now reject self-join; owner/admin invitation remains the admission path. Added `visibility_test.go`.

4. **Format drift.**  
   Action: ran Prettier on affected documentation.

## 4. Remaining high-priority work

- Exchange module (`chain-sdk/x/exchange`) is still a scaffold: `PlaceOrder` and `CancelOrder` return `ErrOrderNotReady`. Persistent order book, matching, escrow, settlement, cancellation, refunds, and ledger verification still need implementation.
- Node identity is not authenticated: `nodePublicKey` is `null` and P2P authentication is not implemented.
- The TS dashboard demo market uses floating-point prices/amounts; production exchange accounting must use integer base units (`bigint`).
- `chain/` and `chain-sdk/` duplicate implementations should be reconciled or `chain/` marked legacy.
- Node version metadata drift: `.nvmrc` is `24`, while package engines require `>=22.13.0`; CI pins Node 22.
- Moderate npm audit findings in development tooling should be triaged before release.

## 5. Consensus disclosure

The TypeScript node uses a single-validator development consensus mode (`single-validator-dev`) with no Byzantine fault tolerance, no finality, and no slashing. This is a development simulation and must not be described as production consensus. The Cosmos SDK path is the production-oriented Layer 1 implementation and still requires validator set, staking, and governance configuration for mainnet use.
