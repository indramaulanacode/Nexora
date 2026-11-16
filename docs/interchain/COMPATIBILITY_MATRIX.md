# Phase 0 — Interchain Compatibility Matrix

**Based on:** Architecture Audit (ARCHITECTURE_AUDIT.md)  
**Date:** 2026-11-16  
**Purpose:** Document version compatibility, dependency constraints, and upgrade paths for all interchain components.

---

## 1. Core Dependency Versions

### 1.1 Nexora Chain SDK (Current)

| Component | Version | Source | Status |
|-----------|---------|--------|--------|
| Go Toolchain | 1.26.10 (pinned) | `go.mod` | ✅ Pinned |
| Go Actual | 1.27.3 | Local | ⚠️ Minor mismatch |
| Cosmos SDK | v0.53.6 | `go.mod` | ✅ Current |
| CometBFT | v0.38.21 | `go.mod` | ✅ Current |
| IBC-Go | v10.4.0 | `go.mod` | ✅ Current |
| cosmossdk.io/api | v0.9.2 | `go.mod` | ✅ |
| cosmossdk.io/core | v0.11.3 | `go.mod` | ✅ |
| cosmossdk.io/store | v1.1.2 | `go.mod` | ✅ |
| cosmossdk.io/depinject | v1.2.1 | `go.mod` | ✅ |
| cosmos-proto | v1.0.0-beta.5 | `go.mod` | ✅ |
| gogoproto | v1.7.2 | `go.mod` | ✅ |

### 1.2 IBC Protocol Versions Supported

| IBC Spec | Version | IBC-Go v10 Support | Nexora Status |
|----------|---------|-------------------|---------------|
| ICS-001 (Core) | 1.0 | ✅ Full | ✅ Implemented |
| ICS-002 (Client) | 1.0 | ✅ Full | ✅ Implemented |
| ICS-003 (Connection) | 1.0 | ✅ Full | ✅ Implemented |
| ICS-004 (Channel) | 1.0 | ✅ Full | ✅ Implemented |
| ICS-005 (Port) | 1.0 | ✅ Full | ✅ Implemented |
| ICS-006 (Routing) | 1.0 | ✅ Full | ✅ Implemented |
| ICS-007 (Tendermint Client) | 1.0 | ✅ Full | ✅ Implemented |
| ICS-008 (Solo Machine Client) | 1.0 | ✅ Full | ✅ Implemented |
| ICS-009 (Localhost Client) | 1.0 | ✅ Full | ✅ Available |
| ICS-020 (Fungible Token Transfer) | 1.0 | ✅ Full | ✅ Keeper Registered |
| ICS-027 (Interchain Accounts) | 1.0 | ✅ Full | ✅ Both Keeper Registered |
| ICS-029 (Fee Middleware) | 1.0 | ✅ Partial | ❌ Not Registered |
| IBC v2 | 2.0 | ⚠️ Experimental | ⚠️ Router Only |

---

## 2. Light Client Compatibility Matrix

### 2.1 Supported Light Clients (Registered in `app/ibc.go`)

| Client Type | Module Name | Version | Trust Model | Nexora Status |
|-------------|-------------|---------|-------------|---------------|
| Tendermint | `07-tendermint` | 1.0 | Validator set | ✅ Registered |
| Solo Machine | `06-solomachine` | 1.0 | Single key | ✅ Registered |
| Localhost | `09-localhost` | 1.0 | Testing only | ✅ Available |

### 2.2 Target Chain Light Client Requirements

| Target Chain | Required Client | IBC-Go Support | Notes |
|--------------|-----------------|----------------|-------|
| Cosmos SDK (CometBFT) | Tendermint | ✅ v10.4.0 | Standard |
| Cosmos SDK (Tendermint < v0.34) | Tendermint | ✅ | Legacy versions |
| Custom Tendermint chain | Tendermint | ✅ | Must match consensus |
| Solo Machine (off-chain) | Solo Machine | ✅ | For relayers |
| **Ethereum/EVM** | **EVM Light Client** | ❌ Not in v10 | Requires IBC Eureka |
| **Solana** | **Solana Light Client** | ❌ Not in v10 | Custom implementation |
| **Bitcoin** | **BTC Light Client** | ❌ Not in v10 | Custom implementation |

---

## 3. Channel & Port Compatibility

### 3.1 Registered Ports (IBC v1 Router)

| Port ID | Module | Version | Ordering | Status |
|---------|--------|---------|----------|--------|
| `transfer` | ICS-20 | 1.0 | ORDERED | ✅ |
| `icacontroller` | ICS-27 Controller | 1.0 | ORDERED | ✅ |
| `icahost` | ICS-27 Host | 1.0 | ORDERED | ✅ |

### 3.2 Registered Ports (IBC v2 Router)

| Port ID | Module | Version | Status |
|---------|--------|---------|--------|
| `transfer` | ICS-20 v2 | 2.0 | ⚠️ Experimental |

### 3.3 Channel Version Negotiation

| Channel Type | Version | Encoding | Nexora Support |
|--------------|---------|----------|----------------|
| ICS-20 Transfer | `ics20-1` | Protobuf | ✅ |
| ICS-27 Controller | `ics27-1` | Protobuf | ✅ |
| ICS-27 Host | `ics27-1` | Protobuf | ✅ |
| Custom App | Negotiated | Protobuf/JSON | 📋 Planned |

---

## 4. Genesis & Configuration Compatibility

### 4.1 Genesis State Requirements

| Module | Genesis Required | Nexora Config | Compatible Chains |
|--------|------------------|---------------|-------------------|
| IBC Core | Client, Connection, Channel | Manual tx | All IBC-Go v10+ |
| ICS-20 | Denom traces, Params | Auto | All IBC-Go v10+ |
| ICS-27 Controller | Params | Auto | All IBC-Go v10+ |
| ICS-27 Host | Params, Allowed messages | Auto | All IBC-Go v10+ |

### 4.2 Critical Genesis Parameters

| Parameter | Module | Nexora Value | Compatibility Notes |
|-----------|--------|--------------|---------------------|
| `trusting_period` | Tendermint Client | Governance | Must be < unbonding period |
| `unbonding_period` | Tendermint Client | Chain-specific | Must match target chain |
| `max_clock_drift` | Tendermint Client | 5s default | Adjust for network latency |
| `allow_messages` | ICA Host | Governance | Security: restrict message types |
| `send_enabled` | Bank | True | Required for ICS-20 |
| `receive_enabled` | Bank | True | Required for ICS-20 |

---

## 5. Relayer Compatibility

### 5.1 Supported Relayers

| Relayer | Version | IBC-Go Compatibility | Nexora Tested |
|---------|---------|---------------------|---------------|
| Hermes | v1.7+ | v10.x | 📋 Planned |
| Go Relayer (rly) | v3.x | v10.x | 📋 Planned |
| Custom Go relayer | Custom | v10.x | 📋 Planned |

### 5.2 Required Relayer Features

| Feature | Required | Implementation |
|---------|----------|----------------|
| Client auto-update | ✅ | Hermes: `auto_update.clients` |
| Connection handshake | ✅ | Built-in |
| Channel handshake | ✅ | Built-in |
| Packet relay | ✅ | Built-in |
| Acknowledgement relay | ✅ | Built-in |
| Timeout relay | ✅ | Built-in |
| Multi-chain config | ✅ | TOML config |
| Key management | ✅ | External KMS/env |
| Health checks | ✅ | HTTP endpoints |
| Metrics (Prometheus) | ✅ | Built-in |
| Structured logging | ✅ | JSON output |

---

## 6. SDK Module Compatibility (App Wiring)

### 6.1 Depinject Modules (Auto-wired)

| Module | Version | Depinject Support | Nexora Config |
|--------|---------|-------------------|---------------|
| auth | v0.53.6 | ✅ | `app_config.go` |
| bank | v0.53.6 | ✅ | `app_config.go` |
| staking | v0.53.6 | ✅ | `app_config.go` |
| slashing | v0.53.6 | ✅ | `app_config.go` |
| mint | v0.53.6 | ✅ | `app_config.go` |
| distribution | v0.53.6 | ✅ | `app_config.go` |
| gov | v0.53.6 | ✅ | `app_config.go` |
| upgrade | v0.2.0 | ✅ | `app_config.go` |
| authz | v0.53.6 | ✅ | `app_config.go` |
| feegrant | v0.1.1 | ✅ | `app_config.go` |
| group | v0.53.6 | ✅ | `app_config.go` |
| nft | v0.1.0 | ✅ | `app_config.go` |
| consensus | v0.53.6 | ✅ | `app_config.go` |
| params | v0.53.6 | ✅ | `app_config.go` |
| evidence | v0.1.1 | ✅ | `app_config.go` |
| circuit | v0.1.1 | ✅ | `app_config.go` |
| epochs | v0.53.6 | ✅ | `app_config.go` |
| vesting | v0.53.6 | ✅ | `app_config.go` |
| crisis | v0.53.6 | ✅ | `app_config.go` |
| genutil | v0.53.6 | ✅ | `app_config.go` |

### 6.2 Manual Registration Required (IBC)

| Module | Reason | Nexora Status |
|--------|--------|---------------|
| IBC Core | No depinject support | ✅ `ibc.go` |
| ICS-20 Transfer | No depinject support | ✅ `ibc.go` |
| ICA Controller | No depinject support | ✅ `ibc.go` |
| ICA Host | No depinject support | ✅ `ibc.go` |
| Tendermint Client | No depinject support | ✅ `ibc.go` |
| Solo Machine Client | No depinject support | ✅ `ibc.go` |

**Note:** IBC-Go v10+ is working on depinject support. Remove manual registration when available.

---

## 7. Protobuf & Code Generation

### 7.1 Buf Configuration

| File | Purpose | Version |
|------|---------|---------|
| `buf.yaml` | Workspace config | v1 |
| `buf.gen.gogo.yaml` | gogo protobuf | v1 |
| `buf.gen.sta.yaml` | Stargate protobuf | v1 |
| `buf.gen.swagger.yaml` | OpenAPI/Swagger | v1 |
| `buf.gen.ts.yaml` | TypeScript client | v1 |
| `buf.lock` | Dependency lock | Current |

### 7.2 Protobuf Compatibility

| Proto Package | Version | Go Package | Status |
|---------------|---------|------------|--------|
| `cosmos.msg.v1` | 1.0 | `cosmos/cosmos-sdk/types/msg` | ✅ |
| `cosmos.base.v1beta1` | 1.0 | `cosmos/cosmos-sdk/types` | ✅ |
| `ibc.core.client.v1` | 1.0 | `cosmos/ibc-go/v10/modules/core/02-client` | ✅ |
| `ibc.core.connection.v1` | 1.0 | `cosmos/ibc-go/v10/modules/core/03-connection` | ✅ |
| `ibc.core.channel.v1` | 1.0 | `cosmos/ibc-go/v10/modules/core/04-channel` | ✅ |
| `ibc.applications.transfer.v1` | 1.0 | `cosmos/ibc-go/v10/modules/apps/transfer` | ✅ |
| `ibc.applications.interchain_accounts.v1` | 1.0 | `cosmos/ibc-go/v10/modules/apps/27-interchain-accounts` | ✅ |
| `nexora.exchange.v1` | 1.0 | `github.com/indramaulanacode/nexora/x/exchange/types` | ✅ |

---

## 8. Upgrade Path Compatibility

### 8.1 Cosmos SDK Upgrade Matrix

| Current | Target | Breaking Changes | Effort |
|---------|--------|------------------|--------|
| v0.53.6 | v0.53.x | None (patch) | Low |
| v0.53.6 | v0.54.x | Possible | Medium |
| v0.53.6 | v1.0.0 | Major | High |

**Recommendation:** Stay on v0.53.x for interchain implementation. Upgrade after Phase 3.

### 8.2 IBC-Go Upgrade Matrix

| Current | Target | Breaking Changes | Effort |
|---------|--------|------------------|--------|
| v10.4.0 | v10.x | None (patch) | Low |
| v10.4.0 | v11.0 | Possible (IBC v2) | Medium |

**Recommendation:** Stay on v10.x for interchain implementation. v11 introduces IBC v2 changes.

### 8.3 CometBFT Upgrade Matrix

| Current | Target | Breaking Changes | Effort |
|---------|--------|------------------|--------|
| v0.38.21 | v0.38.x | None (patch) | Low |
| v0.38.21 | v0.39.x | Possible (ABCI) | Medium |
| v0.38.21 | v1.0.0 | Major | High |

**Recommendation:** Stay on v0.38.x.

---

## 9. Cross-Chain Version Compatibility

### 9.1 Minimum Versions for IBC Connectivity

| Component | Minimum Version | Recommended | Notes |
|-----------|-----------------|-------------|-------|
| Counterparty Cosmos SDK | v0.50.0 | v0.53.x | IBC-Go v8+ |
| Counterparty IBC-Go | v8.0.0 | v10.4.0 | Matching major version |
| Counterparty CometBFT | v0.37.0 | v0.38.x | ABCI compatibility |
| Counterparty Hermes | v1.0.0 | v1.7+ | Relayer features |

### 9.2 Version Negotiation Strategy

```
Nexora (v0.53.6, IBC-Go v10.4.0, CometBFT v0.38.21)
    │
    ├── Connects to: Any chain with IBC-Go v8+ (v1 core)
    ├── Prefers: IBC-Go v10.x (matching features)
    └── Requires: Matching ICS versions (20, 27)
```

---

## 10. Feature Flag Compatibility

### 10.1 Experimental Features (Disabled by Default)

| Feature | Module | Status | Enable Via |
|---------|--------|--------|------------|
| IBC v2 Router | Core | Experimental | `app.SetRouterV2()` |
| ICS-20 v2 | Transfer | Experimental | `ibctransferv2.NewIBCModule()` |
| ICS-29 Fee Middleware | Transfer | Partial | Not registered |
| WASM over IBC | WASM | Not available | Requires wasmd |

### 10.2 Production Features (Enabled)

| Feature | Module | Status |
|---------|--------|--------|
| IBC v1 Core | Core | ✅ Production |
| ICS-20 Transfer | Transfer | ✅ Production |
| ICS-27 ICA Controller | ICA | ✅ Production |
| ICS-27 ICA Host | ICA | ✅ Production |
| Tendermint Light Client | Client | ✅ Production |
| Solo Machine Light Client | Client | ✅ Production |

---

## 11. Testing Environment Compatibility

### 11.1 Local Testnet Requirements

| Component | Specification |
|-----------|---------------|
| Chain A (Nexora) | `chain-sdk` build, `nexora-1` chain ID |
| Chain B (Counterparty) | `simd` or scaffolded chain, `testchain-1` chain ID |
| Relayer | Hermes v1.7+, separate data dir |
| Ports | Chain A: 26657/26656, Chain B: 26658/26657, Relayer: 3000 |
| Data dirs | Isolated: `~/.nexora`, `~/.testchain`, `~/.hermes` |

### 11.2 CI Environment Requirements

| Requirement | Specification |
|-------------|---------------|
| Go version | 1.26.10 (exact) |
| Memory | 4GB+ |
| CPU | 2+ cores |
| Disk | 10GB+ |
| Network | Localhost only |
| Timeout | 30 min per job |

---

## 12. Known Incompatibilities & Workarounds

| Issue | Affected Component | Workaround | Fix Target |
|-------|-------------------|------------|------------|
| Go 1.27.3 vs 1.26.10 pinned | Toolchain | Use `toolchain go1.26.10` in go.mod | CI uses 1.26.10 |
| IBC v2 experimental | Transfer v2 | Don't use in production | v11 stable |
| No depinject for IBC | Manual registration | Keep `ibc.go` registration | IBC-Go v11+ |
| EVM light client missing | EVM chains | Wait for IBC Eureka | Phase 6 |
| Solana light client missing | Solana | Custom implementation | Phase 7 |
| Bitcoin light client missing | Bitcoin | Custom implementation | Phase 8 |

---

## 13. Security Compatibility

### 13.1 Cryptographic Primitives

| Primitive | Algorithm | Library | Version |
|-----------|-----------|---------|---------|
| Signatures | Ed25519 | `cosmos/cosmos-sdk/crypto` | SDK v0.53.6 |
| Hashing | SHA-256 | `golang.org/x/crypto` | v0.58.0 |
| Merkle | ICS-23 | `cosmos/ics23/go` | v0.11.0 |
| Key Derivation | BIP39/BIP44 | `cosmos/go-bip39` | v1.0.0 |

### 13.2 Supported Key Types

| Key Type | Curve | Cosmos SDK Support | IBC Support |
|----------|-------|-------------------|-------------|
| secp256k1 | secp256k1 | ✅ | ✅ (Ethereum compat) |
| ed25519 | Ed25519 | ✅ | ✅ (Native) |
| sr25519 | Schnorrkel | ❌ | ❌ |

---

## 14. Monitoring & Observability Compatibility

### 14.1 Metrics Endpoints

| Endpoint | Format | Port | Enabled |
|----------|--------|------|---------|
| Prometheus | `/metrics` | 26660 | 📋 Planned |
| Health | `/health` | 26660 | 📋 Planned |
| Readiness | `/ready` | 26660 | 📋 Planned |

### 14.2 Logging Compatibility

| Component | Format | Level | Structured |
|-----------|--------|-------|------------|
| CometBFT | JSON | Info | ✅ |
| Cosmos SDK | JSON | Info | ✅ |
| IBC-Go | JSON | Info | ✅ |
| Application | JSON | Info | ✅ |
| Relayer (Hermes) | JSON | Info | ✅ |

---

## 15. Compatibility Checklist for Phase 1

Before starting Phase 1, verify:

- [ ] Go toolchain 1.26.10 in CI
- [ ] Cosmos SDK v0.53.6 locked
- [ ] IBC-Go v10.4.0 locked
- [ ] CometBFT v0.38.21 locked
- [ ] All `go mod verify` passes
- [ ] `go build ./...` passes
- [ ] `go test -race ./...` passes
- [ ] `go vet ./...` passes
- [ ] buf generate works
- [ ] Protobuf compilation works
- [ ] Second chain scaffolded with compatible versions
- [ ] Hermes relayer v1.7+ installed
- [ ] Isolated data directories configured
- [ ] Port allocation documented
- [ ] Genesis files for both chains created

---

## 16. Appendix: Version Lock Files

### 16.1 go.mod (Key Dependencies)
```go
require (
    cosmossdk.io/api v0.9.2
    cosmossdk.io/client/v2 v2.0.0-beta.11
    cosmossdk.io/core v0.11.3
    cosmossdk.io/depinject v1.2.1
    cosmossdk.io/store v1.1.2
    github.com/cometbft/cometbft v0.38.21
    github.com/cosmos/cosmos-sdk v0.53.6
    github.com/cosmos/ibc-go/v10 v10.4.0
    github.com/cosmos/gogoproto v1.7.2
    github.com/cosmos/cosmos-proto v1.0.0-beta.5
)
```

### 16.2 buf.lock (Key Dependencies)
```
deps:
  - buf.build/cosmos/cosmos-sdk (v0.53.6)
  - buf.build/ibc-go/ibc-go (v10.4.0)
  - buf.build/cosmos/cosmos-proto (v1.0.0-beta.5)
  - buf.build/gogo/protobuf (v1.7.2)
```

---

**Document Status:** ✅ Complete — Ready for Phase 1 Execution  
**Next Update:** After Phase 1 integration testing