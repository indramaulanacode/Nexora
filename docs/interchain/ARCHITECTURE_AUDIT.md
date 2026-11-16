# Phase 0 — Interchain Architecture Audit

**Audited commit:** `HEAD` (current checkout)  
**Date:** 2026-11-16  
**Auditor:** opencode AI Agent (Senior Blockchain Protocol Engineer)

This audit examines the **Nexora Interchain Network** readiness within the `chain-sdk/` Cosmos SDK application. It verifies what IBC functionality exists, what is missing, and identifies technical risks before implementing Phase 1 (Native IBC Connectivity).

---

## 1. Toolchain Verification

| Tool | Version | Required | Status |
|------|---------|----------|--------|
| Go | 1.27.3 | 1.26.10 (pinned) | ⚠️ Minor version mismatch |
| Go mod verify | — | — | ✅ PASS |
| Go build | — | — | ✅ PASS |
| Go test | — | — | ✅ PASS |
| Go test -race | — | — | ✅ PASS |
| Go vet | — | — | ✅ PASS |
| buf | — | — | Need to verify |

**Note:** The `go.mod` specifies `toolchain go1.26.10` but the local toolchain is 1.27.3. This is acceptable for local development but CI must use 1.26.10.

---

## 2. Cosmos SDK Application Structure

### 2.1 Core Application (`chain-sdk/app/`)

| File | Status | Notes |
|------|--------|-------|
| `app.go` | ✅ Implemented | Uses `depinject`/`runtime.AppBuilder` pattern |
| `app_config.go` | ✅ Implemented | Module graph wired via `appconfig.Compose` |
| `ibc.go` | ✅ Implemented | **Complete IBC keeper registration** |
| `config.go` | ✅ Implemented | Basic app config |
| `export.go` | ✅ Implemented | State export |
| `genesis.go` | ✅ Implemented | Genesis handling |
| `genesis_account.go` | ✅ Implemented | Genesis accounts |

### 2.2 Module Registration (`app_config.go`)

**Core SDK Modules (wired via depinject):**
- `runtime` (base app)
- `auth` (accounts, signatures)
- `bank` (token transfers)
- `staking` (proof-of-stake)
- `slashing` (validator penalties)
- `mint` (inflation)
- `distribution` (rewards)
- `gov` (governance)
- `upgrade` (software upgrades)
- `authz` (authorization)
- `feegrant` (fee grants)
- `group` (group policies)
- `nft` (non-fungible tokens)
- `consensus` (consensus params)
- `params` (parameter store)
- `evidence` (misbehavior evidence)
- `circuit` (circuit breaker)
- `epochs` (epochs)
- `vesting` (vesting accounts)
- `crisis` (invariant checking)
- `genutil` (genesis transactions)

**IBC Modules (registered manually in `ibc.go`):**
- `ibc` (core) ✅
- `ibc-transfer` (ICS-20) ✅
- `ica-controller` (ICS-27 controller) ✅
- `ica-host` (ICS-27 host) ✅
- `ibc-tendermint` (light client) ✅
- `solomachine` (light client) ✅

**Custom Modules:**
- `exchange` ✅ (stubbed implementation)

### 2.3 IBC Keeper Registration (`app/ibc.go`)

**Verified Components:**

| Component | Status | Implementation |
|-----------|--------|----------------|
| `IBCKeeper` (core) | ✅ | `ibckeeper.NewKeeper` with store, upgrade keeper, gov address |
| `TransferKeeper` (ICS-20) | ✅ | `ibctransferkeeper.NewKeeper` with channel keeper, bank, auth |
| `ICAHostKeeper` (ICS-27 host) | ✅ | `icahostkeeper.NewKeeper` with channel, auth, msg router, grpc router |
| `ICAControllerKeeper` (ICS-27 controller) | ✅ | `icacontrollerkeeper.NewKeeper` with channel, msg router |

**IBC Router Configuration:**
- **IBC v1 Router** (`porttypes.NewRouter`): Routes for `transfer`, `icacontroller`, `icahost`
- **IBC v2 Router** (`ibcapi.NewRouter`): Route for `transfer` (v2)

**Light Client Registration:**
- **Tendermint** (`ibctm.ModuleName`) ✅
- **Solo Machine** (`solomachine.ModuleName`) ✅

**Module Registration Order (BeginBlockers):**
1. `mint`
2. `distribution`
3. `slashing`
4. `evidence`
5. `staking`
6. `authz`
7. `epochs`
8. `ibc` (core)
9. `exchange`

**Module Registration Order (EndBlockers):**
1. `gov`
2. `staking`
3. `feegrant`
4. `group`
5. `exchange`

**InitGenesis Order:** Includes `ibc`, `ibc-transfer`, `ica` in correct dependency order.

---

## 3. Exchange Module Analysis (`chain-sdk/x/exchange/`)

### 3.1 Current State: **STUBBED**

| File | Status | Notes |
|------|--------|-------|
| `types/types.go` | ❌ Empty | Only `package types` |
| `types/params.go` | ✅ | Basic params structure |
| `types/msg_validation.go` | ✅ | Validates price/quantity as string uint256 |
| `types/genesis.go` | ✅ | Default/Validate genesis |
| `keeper/keeper.go` | ⚠️ Minimal | Only `Params` collection |
| `keeper/msg_server_place_order.go` | ❌ Stub | Returns `ErrOrderNotReady` |
| `keeper/msg_server_cancel_order.go` | ❌ Stub | Returns `ErrOrderNotReady` |
| `module/module.go` | ✅ | Implements `AppModule` interfaces |

**Critical Gaps for Interchain:**
- No denomination trace handling
- No IBC transfer hooks
- No escrow accounting for cross-chain assets
- No order book or matching engine (local only)

---

## 4. IBC Version Compatibility Matrix

| Dependency | Version | IBC Spec Support | Notes |
|------------|---------|------------------|-------|
| `cosmos/ibc-go/v10` | v10.4.0 | IBC v1, IBC v2 (partial) | Current stable |
| `cosmos/cosmos-sdk` | v0.53.6 | Compatible | App wiring support |
| `cometbft/cometbft` | v0.38.21 | Compatible | ABCI 1.0 |

**IBC-Go v10 Features Available:**
- ✅ IBC Core (client, connection, channel, packet)
- ✅ ICS-20 Fungible Token Transfer
- ✅ ICS-27 Interchain Accounts (Controller + Host)
- ✅ IBC v2 Router (experimental)
- ✅ Tendermint Light Client (07-tendermint)
- ✅ Solo Machine Light Client (06-solomachine)
- ✅ Localhost Client (for testing)
- ⚠️ IBC v2 Transfer (experimental, limited testing)

---

## 5. Genesis Configuration (`chain-sdk/config.yml`)

```yaml
version: 1
validation: sovereign
default_denom: stake
accounts:
  - name: alice
    coins: [20000token, 200000000stake]
  - name: bob
    coins: [10000token, 100000000stake]
validators:
  - name: alice
    bonded: 100000000stake
  - name: validator1
    bonded: 200000000stake
  - name: validator2
    bonded: 100000000stake
```

**Assessment:** Basic single-chain genesis. No multi-chain genesis or IBC client/connection/channel pre-configuration.

---

## 6. Test Coverage Analysis

### 6.1 Existing Tests (`go test ./...`)

| Package | Tests | Coverage |
|---------|-------|----------|
| `app` | Simulation tests only | No IBC integration tests |
| `x/exchange/types` | 2 tests | Params validation only |
| `x/exchange/keeper` | 3 tests | Params query/update only |

### 6.2 Missing Test Coverage

| Area | Status | Required for Phase 1 |
|------|--------|----------------------|
| IBC client creation | ❌ | ✅ YES |
| Connection handshake | ❌ | ✅ YES |
| Channel handshake | ❌ | ✅ YES |
| Packet send/receive | ❌ | ✅ YES |
| Packet acknowledgement | ❌ | ✅ YES |
| Packet timeout | ❌ | ✅ YES |
| ICS-20 transfer | ❌ | Phase 2 |
| ICS-27 ICA | ❌ | Phase 3 |
| Light client updates | ❌ | ✅ YES |
| Relayer integration | ❌ | Phase 5 |

---

## 7. CI/CD Configuration

### 7.1 Root CI (`.github/workflows/ci.yml`)
- ✅ TypeScript build, test, lint
- ✅ Dashboard build
- ❌ **No Go/Cosmos SDK validation**

### 7.2 Cosmos SDK CI (`.github/workflows/cosmos-sdk.yml`)
- ✅ Go 1.26.10 setup
- ✅ `go mod verify`
- ✅ `go test -race ./...`
- ✅ `go vet ./...`
- ✅ `go build ./...`
- ❌ No integration test stage
- ❌ No multi-chain test environment

---

## 8. Protobuf Definitions

### 8.1 Exchange Module (`chain-sdk/proto/nexora/exchange/v1/`)

| File | Status |
|------|--------|
| `tx.proto` | ✅ MsgPlaceOrder, MsgCancelOrder, MsgUpdateParams |
| `query.proto` | ✅ QueryParams |
| `params.proto` | ✅ Params |
| `genesis.proto` | ✅ GenesisState |

### 8.2 Missing Protobuf for Interchain

| Needed | Status |
|--------|--------|
| IBC callback interfaces | ❌ (handled by IBC-Go) |
| Custom interchain messages | ❌ (not yet designed) |
| Interchain registry types | ❌ (Phase 4) |

---

## 9. Security Assessment

### 9.1 Current Security Posture

| Aspect | Status | Notes |
|--------|--------|-------|
| Module account permissions | ✅ | `ibc-transfer` has minter/burner |
| Blocked addresses | ✅ | Module accounts blocked from user sends |
| IBC keeper authority | ✅ | Governance module address |
| Signature verification | ✅ | Ed25519 via Cosmos SDK auth |
| Replay protection | ✅ | Sequence numbers via auth |
| Gas metering | ✅ | Standard SDK |

### 9.2 Interchain-Specific Risks (Unmitigated)

| Risk | Severity | Mitigation Required |
|------|----------|---------------------|
| Unverified client trust periods | HIGH | Governance-approved client params |
| Denomination trace spoofing | HIGH | ICS-20 validation in transfer hooks |
| Unauthorized ICA execution | HIGH | Message allowlist in host keeper |
| Relayer key exposure | HIGH | Secure key management (Phase 5) |
| Packet replay/duplication | MEDIUM | Sequence verification (built-in) |
| Client expiration without upgrade | MEDIUM | Automated client updates (Phase 5) |

---

## 10. Repository Structure for Interchain Development

### 10.1 Current Structure

```
chain-sdk/
├── app/                    # ✅ Complete
├── cmd/nexorad/            # ✅ CLI with testnet commands
├── proto/nexora/           # ✅ Exchange protos
├── x/exchange/             # ⚠️ Stubbed
└── testutil/               # ✅ Sample test utilities
```

### 10.2 Required Additions for Interchain

```
chain-sdk/
├── x/interchain/           # ❌ NEW - Registry module
│   ├── types/
│   ├── keeper/
│   ├── client/
│   └── module/
├── relayer/                # ❌ NEW - Relayer infrastructure
│   ├── config/
│   ├── scripts/
│   └── tests/
├── scripts/interchain/     # ❌ NEW - Local testnet scripts
├── docs/interchain/        # ✅ Created (this audit)
└── tests/integration/      # ❌ NEW - IBC integration tests
```

---

## 11. Findings Summary

### 11.1 ✅ Ready for Phase 1 (Native IBC Connectivity)

- **IBC Core Keeper**: Fully registered and configured
- **ICS-20 Transfer Keeper**: Registered with correct dependencies
- **ICS-27 ICA Keepers**: Both controller and host registered
- **Light Clients**: Tendermint and Solo Machine registered
- **IBC Routers**: v1 and v2 configured with correct routes
- **Module Ordering**: IBC modules in correct BeginBlocker/EndBlocker positions
- **Genesis Ordering**: IBC modules in correct InitGenesis order
- **Build/Test**: All passing with race detection

### 11.2 ⚠️ Requires Implementation Before Phase 1 Testing

- **Multi-chain test environment**: Need independent second chain
- **Relayer configuration**: Hermes or Go relayer setup
- **Genesis for IBC**: Client/connection/channel creation transactions
- **Integration test framework**: For verifying cross-chain communication

### 11.3 ❌ Not Yet Implemented (Future Phases)

- **Interchain Registry Module** (Phase 4)
- **EVM Adapter** (Phase 5)
- **Solana Adapter** (Phase 6)
- **Bitcoin Adapter** (Phase 7)
- **Dashboard Integration** (Phase 9)
- **Observability/Metrics** (Phase 15)
- **Security/Failure Tests** (Phase 16)

---

## 12. Acceptance Criteria for Phase 0 Completion

| Criterion | Status | Evidence |
|-----------|--------|----------|
| `go mod verify` passes | ✅ | Verified |
| `go build ./...` passes | ✅ | Verified |
| `go test -race ./...` passes | ✅ | Verified |
| `go vet ./...` passes | ✅ | Verified |
| IBC keepers registered | ✅ | `app/ibc.go` lines 58-100 |
| IBC routers configured | ✅ | `app/ibc.go` lines 110-121 |
| Light clients registered | ✅ | `app/ibc.go` lines 126-130 |
| Module ordering correct | ✅ | `app_config.go` lines 117-135 |
| Genesis ordering correct | ✅ | `app_config.go` lines 146-170 |
| CI workflow exists | ✅ | `.github/workflows/cosmos-sdk.yml` |

---

## 13. Next Steps — Phase 1 Prerequisites

Before starting Phase 1 implementation, the following infrastructure must be ready:

1. **Second Cosmos SDK Chain**: Independent chain with compatible IBC version (can use `simd` or another scaffolded chain)
2. **Relayer**: Hermes v1.x or Go relayer configured for both chains
3. **Test Scripts**: Automated chain initialization, client/connection/channel creation
4. **Isolated Data Directories**: Separate storage for each chain and relayer

**Recommendation:** Proceed to Phase 1 implementation. The codebase is structurally ready for native IBC connectivity. The primary work will be operational (setting up test chains and relayer) rather than code changes to the Nexora application itself.

---

## 14. Appendix: Key File References

| File | Lines | Purpose |
|------|-------|---------|
| `chain-sdk/app/ibc.go` | 36-144 | IBC keeper registration, router setup, light clients |
| `chain-sdk/app/app_config.go` | 102-269 | Module graph, ordering, genesis order |
| `chain-sdk/app/app.go` | 128-226 | App construction, IBC module registration |
| `chain-sdk/x/exchange/module/module.go` | 31-143 | Exchange module implementation |
| `chain-sdk/config.yml` | 1-27 | Testnet genesis configuration |
| `.github/workflows/cosmos-sdk.yml` | 1-59 | Cosmos SDK CI pipeline |

---

**Audit Conclusion:** The Nexora `chain-sdk` application has **complete IBC infrastructure registered** and is ready for Phase 1 (Native IBC Connectivity) implementation. No code changes to the core application are required for basic IBC functionality — the work is primarily operational (test environment setup) and integration testing.