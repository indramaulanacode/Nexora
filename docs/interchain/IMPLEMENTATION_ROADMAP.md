# Phase 0 — Interchain Implementation Roadmap

**Based on:** Architecture Audit (ARCHITECTURE_AUDIT.md)  
**Date:** 2026-11-16  
**Status:** Planning — Ready for Phase 1 Execution

---

## Overview

This roadmap translates the architecture audit findings into an executable implementation plan for the Nexora Interchain Network. Each phase has clear acceptance criteria, dependencies, and risk mitigation.

---

## Phase Summary

| Phase | Title | Priority | Est. Duration | Dependencies |
|-------|-------|----------|---------------|--------------|
| 0 | Repository Audit | ✅ DONE | Complete | — |
| 1 | Native IBC Connectivity | 🔴 CRITICAL | 2-3 weeks | Phase 0 |
| 2 | ICS-20 Cross-Chain Transfers | 🔴 CRITICAL | 2-3 weeks | Phase 1 |
| 3 | ICS-27 Interchain Accounts | 🟠 HIGH | 2-3 weeks | Phase 1 |
| 4 | Interchain Registry | 🟠 HIGH | 1-2 weeks | Phase 1 |
| 5 | Relayer Infrastructure | 🟠 HIGH | 1-2 weeks | Phase 1 |
| 6 | EVM Interoperability | 🟡 MEDIUM | 3-4 weeks | Phase 1-3 |
| 7 | Solana Interoperability | 🟡 MEDIUM | 3-4 weeks | Phase 1-3 |
| 8 | Bitcoin Interoperability | 🟡 MEDIUM | 3-4 weeks | Phase 1-3 |
| 9 | Dashboard Integration | 🟢 LOW | 1-2 weeks | Phase 4-5 |
| 10 | Security Hardening | 🔴 CRITICAL | Ongoing | All phases |

---

## Phase 1: Native IBC Connectivity (CRITICAL)

### Objective
Establish verified IBC connectivity between Nexora and an independent Cosmos SDK chain.

### Prerequisites (Infrastructure)
- [ ] Second Cosmos SDK test chain (independent binary, genesis, storage)
- [ ] Hermes relayer v1.x installed and configured
- [ ] Isolated data directories for both chains and relayer
- [ ] Automated test scripts for chain startup/handshake

### Implementation Tasks

| Task | Description | Files to Create/Modify | Acceptance Criteria |
|------|-------------|------------------------|---------------------|
| 1.1 | Create local interchain test environment | `scripts/interchain/setup-chains.sh`, `scripts/interchain/start-local.sh`, `scripts/interchain/stop-local.sh` | Two chains start independently, produce blocks |
| 1.2 | Configure Hermes relayer | `relayer/config/hermes.toml`, `relayer/scripts/` | Relayer connects to both chains, submits txs |
| 1.3 | Create IBC client (Tendermint) | `scripts/interchain/create-client.sh` | Client created on both chains, state verified |
| 1.4 | Connection handshake | `scripts/interchain/create-connection.sh` | OPEN connection on both chains |
| 1.5 | Channel handshake | `scripts/interchain/create-channel.sh` | OPEN channel on both chains |
| 1.6 | Packet flow test | `scripts/interchain/test-packet.sh` | Packet sent, verified, acknowledged |
| 1.7 | Timeout/refund test | `scripts/interchain/test-timeout.sh` | Timeout triggers, refund executed |
| 1.8 | Client update test | `scripts/interchain/test-client-update.sh` | Client updates after consensus changes |
| 1.9 | Add integration tests | `tests/integration/ibc/` | All handshake flows tested in CI |

### Success Criteria (Phase 1 Complete)
- [ ] Both chains start independently with separate chain IDs
- [ ] Both chains produce blocks continuously
- [ ] IBC client created successfully on both chains
- [ ] Connection handshake completes (INIT → TRY → ACK → CONFIRM)
- [ ] Channel handshake completes (OPEN → TRY → ACK → CONFIRM)
- [ ] Packet travels from Chain A → Chain B
- [ ] Destination chain verifies packet commitment proof
- [ ] Acknowledgement returns successfully to source
- [ ] Timeout behavior tested and working
- [ ] Client update after validator set change works
- [ ] All integration tests pass in CI

### Risk Mitigation
| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| Version mismatch between chains | Medium | High | Pin identical IBC-Go versions |
| Relayer connection failures | High | Medium | Retry logic, health checks |
| Client expiration during test | Low | High | Short trust periods, auto-update |
| Consensus state verification failure | Low | High | Verify proof specifications match |

---

## Phase 2: ICS-20 Cross-Chain Transfers (CRITICAL)

### Objective
Enable real token transfers between Nexora and connected Cosmos chains.

### Prerequisites
- Phase 1 complete (verified IBC connectivity)
- Exchange module enhanced for IBC denomination handling

### Implementation Tasks

| Task | Description | Files to Create/Modify | Acceptance Criteria |
|------|-------------|------------------------|---------------------|
| 2.1 | Enhance TransferKeeper for Nexora | `x/exchange/keeper/transfer_hooks.go` (new) | Custom send/recv hooks registered |
| 2.2 | Implement denomination trace handling | `x/exchange/types/denom_trace.go` (new) | Trace stored, validated on recv |
| 2.3 | Add escrow accounting | `x/exchange/keeper/escrow.go` (new) | Coins escrowed on send, released on recv |
| 2.4 | Native token transfer (Nexora → Cosmos) | `scripts/interchain/test-transfer-native.sh` | Tokens leave Nexora, appear as voucher |
| 2.5 | Voucher transfer (Cosmos → Nexora) | `scripts/interchain/test-transfer-voucher.sh` | Voucher burns, native tokens minted |
| 2.6 | Round-trip transfer test | `scripts/interchain/test-transfer-roundtrip.sh` | Original denomination restored |
| 2.7 | Transfer history/indexing | `x/exchange/keeper/transfer_history.go` (new) | Query transfers by address, denom, time |
| 2.8 | Failed transfer recovery | `scripts/interchain/test-transfer-failure.sh` | Timeout → refund to original sender |
| 2.9 | Relayer interruption test | `scripts/interchain/test-relayer-down.sh` | Packets processed after relayer restart |

### Success Criteria (Phase 2 Complete)
- [ ] Send native tokens from Nexora to remote chain
- [ ] Verify destination receives correct voucher denomination
- [ ] Return voucher tokens to Nexora
- [ ] Verify original native tokens restored on Nexora
- [ ] Escrow accounting balances at all steps
- [ ] Failed transfers refund correctly
- [ ] Timeout refunds work after relayer downtime
- [ ] No double-spend possible
- [ ] All transfer tests pass in CI

### Security Requirements
- [ ] Denomination trace validation on every receive
- [ ] Packet commitment proof verification (built-in)
- [ ] Timeout enforcement (built-in)
- [ ] Recipient address validation
- [ ] No unauthorized minting (only transfer module)
- [ ] Bank module invariants preserved

---

## Phase 3: ICS-27 Interchain Accounts (HIGH)

### Objective
Enable Nexora to control accounts on remote chains via IBC.

### Prerequisites
- Phase 1 complete
- ICA Controller/Host keepers already registered (verified in audit)

### Implementation Tasks

| Task | Description | Files to Create/Modify | Acceptance Criteria |
|------|-------------|------------------------|---------------------|
| 3.1 | ICA Controller registration flow | `scripts/interchain/test-ica-register.sh` | Register interchain account on remote |
| 3.2 | Remote address discovery | `x/exchange/keeper/ica_address.go` (new) | Query registered ICA address |
| 3.3 | Cross-chain tx submission | `scripts/interchain/test-ica-submit.sh` | Submit tx via ICA, execute on remote |
| 3.4 | Authorization framework | `x/exchange/types/ica_auth.go` (new) | Message allowlist, gas limits |
| 3.5 | Packet acknowledgement handling | `x/exchange/keeper/ica_ack.go` (new) | Process execution results |
| 3.6 | Account sequence management | `x/exchange/keeper/ica_sequence.go` (new) | Track and increment sequences |
| 3.7 | Remote execution status query | `x/exchange/keeper/ica_status.go` (new) | Query tx status on remote chain |
| 3.8 | Failure/timeout handling | `scripts/interchain/test-ica-failure.sh` | Handle remote execution failures |

### Success Criteria (Phase 3 Complete)
- [ ] Nexora registers ICA on compatible remote chain
- [ ] Remote account address discovered correctly
- [ ] Cross-chain transaction submitted and executed
- [ ] Transaction authorization enforced (allowlist)
- [ ] Packet acknowledgement processed
- [ ] Account sequences managed correctly
- [ ] Remote execution status queryable
- [ ] Failure modes handled gracefully

---

## Phase 4: Interchain Registry Module (HIGH)

### Objective
Implement a dedicated module for discovering and managing connected networks.

### New Module: `x/interchain/`

### Implementation Tasks

| Task | Description | Files to Create | Acceptance Criteria |
|------|-------------|-----------------|---------------------|
| 4.1 | Module scaffolding | `x/interchain/types/`, `x/interchain/keeper/`, `x/interchain/module/` | Module compiles, registers in app |
| 4.2 | Chain registry types | `x/interchain/types/chain.go` | ChainID, name, type, endpoints, features |
| 4.3 | Registry keeper | `x/interchain/keeper/registry.go` | CRUD operations, state persistence |
| 4.4 | Client management | `x/interchain/client/` | Light client config per chain |
| 4.5 | Route management | `x/interchain/routes/` | Enable/disable IBC routes |
| 4.6 | Events/indexing | `x/interchain/events/` | Deterministic state events |
| 4.7 | Governance integration | `x/interchain/keeper/gov.go` | Proposals for chain add/remove |
| 4.8 | Health monitoring | `x/interchain/keeper/health.go` | Track connection status |
| 4.9 | Query API | `x/interchain/keeper/query.go` | gRPC/REST queries |

### Registry Fields (Per Chain)
```go
type ChainInfo struct {
    ChainId          string
    ChainName        string
    NetworkType      string  // "cosmos", "evm", "solana", "bitcoin"
    AddressPrefix    string
    NativeDenom      string
    RpcEndpoint      string
    GrpcEndpoint     string
    IbcVersion       string
    SupportedChannels []string
    SupportedFeatures []string // "transfer", "ica", "wasm"
    ConnectionState  string   // "connected", "disconnected", "error"
    LightClientType  string   // "tendermint", "solomachine", "evm-light-client"
    TrustPeriod      time.Duration
    UnbondingPeriod  time.Duration
}
```

### Success Criteria (Phase 4 Complete)
- [ ] Register supported networks via governance
- [ ] Query networks with filters
- [ ] Update network metadata
- [ ] Enable/disable routes
- [ ] Validate chain identifiers
- [ ] Track connection health
- [ ] Emit deterministic events
- [ ] Governance controls registry changes

---

## Phase 5: Relayer Infrastructure (HIGH)

### Objective
Production-ready relayer deployment and monitoring.

### Implementation Tasks

| Task | Description | Files to Create | Acceptance Criteria |
|------|-------------|-----------------|---------------------|
| 5.1 | Relayer config templates | `relayer/config/hermes.toml.template` | Multi-chain config generation |
| 5.2 | Key management | `relayer/scripts/keys/` | Secure key storage, rotation |
| 5.3 | Auto client updates | `relayer/scripts/auto-update.sh` | Scheduled client refresh |
| 5.4 | Packet monitoring | `relayer/scripts/monitor.sh` | Pending/failed packet alerts |
| 5.5 | Retry/recovery logic | `relayer/scripts/retry.go` | Exponential backoff, dedup |
| 5.6 | Health endpoints | `relayer/scripts/health.go` | `/health`, `/ready` endpoints |
| 5.7 | Metrics export | `relayer/scripts/metrics.go` | Prometheus metrics |
| 5.8 | Multi-relayer support | `relayer/scripts/ha.go` | Leader election, failover |
| 5.9 | Logging/observability | `relayer/scripts/logging.go` | Structured logs, correlation IDs |
| 5.10 | Deployment automation | `relayer/scripts/deploy.sh` | Docker/k8s deployment |

### Success Criteria (Phase 5 Complete)
- [ ] Relayer starts with generated config
- [ ] Keys secured (no plaintext in config)
- [ ] Client updates automatic
- [ ] Packet monitoring alerts on failures
- [ ] Retry logic handles transient failures
- [ ] Health endpoints respond correctly
- [ ] Metrics exported to Prometheus
- [ ] Multiple relayers can run HA
- [ ] Structured logging for debugging
- [ ] Deployable via Docker/Kubernetes

---

## Phase 6: EVM Interoperability (MEDIUM)

### Objective
Connect Nexora to EVM chains (Ethereum, Arbitrum, Optimism, Base, Polygon).

### Prerequisites
- Phase 1-3 complete
- IBC Eureka compatibility assessment

### Research Required (Before Implementation)
- [ ] IBC Eureka specification status
- [ ] Compatibility with IBC-Go v10.4.0
- [ ] Light client implementation for EVM
- [ ] Trust assumptions for each EVM chain

### Implementation Tasks (Conditional)

| Task | Description | Files to Create | Acceptance Criteria |
|------|-------------|-----------------|---------------------|
| 6.1 | EVM adapter interface | `x/interchain/evm/adapter.go` | Common interface for all EVM chains |
| 6.2 | RPC connectivity | `x/interchain/evm/rpc.go` | JSON-RPC client with failover |
| 6.3 | Chain ID verification | `x/interchain/evm/chainid.go` | Verify chain ID matches config |
| 6.4 | Block header monitoring | `x/interchain/evm/headers.go` | Track finality, reorgs |
| 6.5 | Finality policy | `x/interchain/evm/finality.go` | Configurable confirmation depth |
| 6.6 | Transaction receipt verification | `x/interchain/evm/receipts.go` | Merkle proof verification |
| 6.7 | Event verification | `x/interchain/evm/events.go` | Log proof verification |
| 6.8 | Asset mapping | `x/interchain/evm/assets.go` | ERC20 ↔ IBC denom mapping |
| 6.9 | Message routing | `x/interchain/evm/routing.go` | Cross-chain message delivery |

### Trust Assumption Documentation (MANDATORY)
If IBC Eureka not available, document:
- [ ] Custodial bridge design
- [ ] Multisig committee design
- [ ] External validator committee design
- [ ] **Explicit statement: NOT trustless**

### Success Criteria (Phase 6 Complete)
- [ ] EVM chain discovery working
- [ ] RPC connectivity with failover
- [ ] Chain ID verification enforced
- [ ] Block headers monitored
- [ ] Finality policy configurable
- [ ] Receipt/event verification working
- [ ] Asset mapping functional
- [ ] Message routing operational
- [ ] Trust assumptions documented

---

## Phase 7: Solana Interoperability (MEDIUM)

### Objective
Connect Nexora to Solana.

### Prerequisites
- Phase 1-3 complete
- Solana interoperability protocol research

### Implementation Tasks

| Task | Description | Files to Create | Acceptance Criteria |
|------|-------------|-----------------|---------------------|
| 7.1 | Solana adapter interface | `x/interchain/solana/adapter.go` | Common interface |
| 7.2 | RPC connectivity | `x/interchain/solana/rpc.go` | Solana RPC client |
| 7.3 | Slot/block finality | `x/interchain/solana/finality.go` | Commitment level handling |
| 7.4 | Transaction confirmation | `x/interchain/solana/confirm.go` | Confirmation polling |
| 7.5 | SPL token model | `x/interchain/solana/spl.go` | SPL token ↔ IBC denom |
| 7.6 | Cross-chain proof verification | `x/interchain/solana/proofs.go` | Verify Solana proofs |
| 7.7 | Relayer security | `x/interchain/solana/security.go` | Key management, signing |
| 7.8 | Deposit/withdrawal | `x/interchain/solana/bridge.go` | SOL/SPL deposit/withdraw |

### Success Criteria (Phase 7 Complete)
- [ ] Solana RPC connectivity
- [ ] Slot finality understood
- [ ] Transaction confirmation working
- [ ] SPL token mapping
- [ ] Proof verification implemented (or trust assumptions documented)
- [ ] Deposit/withdrawal flows tested

---

## Phase 8: Bitcoin Interoperability (MEDIUM)

### Objective
Connect Nexora to Bitcoin.

### Prerequisites
- Phase 1-3 complete
- Bitcoin interoperability protocol research

### Implementation Tasks

| Task | Description | Files to Create | Acceptance Criteria |
|------|-------------|-----------------|---------------------|
| 8.1 | Bitcoin adapter interface | `x/interchain/bitcoin/adapter.go` | Common interface |
| 8.2 | Block header verification | `x/interchain/bitcoin/headers.go` | PoW verification |
| 8.3 | Transaction inclusion proofs | `x/interchain/bitcoin/proofs.go` | Merkle proof verification |
| 8.4 | Confirmation policy | `x/interchain/bitcoin/confirm.go` | Configurable confirmations |
| 8.5 | UTXO tracking | `x/interchain/bitcoin/utxo.go` | Track deposits |
| 8.6 | Deposit monitoring | `x/interchain/bitcoin/monitor.go` | Watch for deposits |
| 8.7 | Withdrawal requests | `x/interchain/bitcoin/withdraw.go` | Create withdrawal txs |
| 8.8 | Asset representation | `x/interchain/bitcoin/assets.go` | BTC backing documentation |

### Trust Model Documentation (MANDATORY)
Clearly distinguish:
- [ ] A. Native Bitcoin verification (trustless)
- [ ] B. Custodial bridge (trusted custodian)
- [ ] C. Federated multisig (trusted committee)
- [ ] D. External protocol (e.g., Babylon, trust assumptions)

**Never represent wrapped BTC as native BTC.**

### Success Criteria (Phase 8 Complete)
- [ ] Bitcoin block headers verified
- [ ] Transaction inclusion proofs verified
- [ ] Confirmation policy enforced
- [ ] UTXO tracking functional
- [ ] Deposit monitoring operational
- [ ] Withdrawal requests processed
- [ ] Trust model explicitly documented

---

## Phase 9: Dashboard Integration (LOW)

### Objective
Integrate interchain information into existing Nexora dashboard.

### Implementation Tasks

| Task | Description | Files to Create/Modify | Acceptance Criteria |
|------|-------------|------------------------|---------------------|
| 9.1 | Interchain Overview page | `apps/dashboard/src/pages/interchain/` | Connected networks, connections, channels, relayer health |
| 9.2 | Network Explorer | `apps/dashboard/src/components/NetworkExplorer.tsx` | Chain details, status, features |
| 9.3 | Transfer Interface | `apps/dashboard/src/components/TransferForm.tsx` | Source/dest chain, asset, amount, recipient |
| 9.4 | Relayer Monitor | `apps/dashboard/src/components/RelayerMonitor.tsx` | Status, last update, pending packets |
| 9.5 | API integration | `apps/dashboard/src/lib/api/interchain.ts` | Type-safe API client |
| 9.6 | Real data integration | Replace demo data with chain queries | No hardcoded demo data |
| 9.7 | Theme support | Dark/light theme for new components | Consistent with existing design |
| 9.8 | Responsive layout | Mobile/desktop layouts | Works on all screen sizes |

### Success Criteria (Phase 9 Complete)
- [ ] Interchain Overview shows real data
- [ ] Network Explorer displays chain metadata
- [ ] Transfer Interface submits real transfers
- [ ] Relayer Monitor shows live status
- [ ] No demo/hardcoded data in production
- [ ] Dark/light themes work
- [ ] Responsive on all devices

---

## Phase 10: Security Hardening & Release Prep (CRITICAL)

### Objective
Production-ready security posture.

### Implementation Tasks

| Task | Description | Acceptance Criteria |
|------|-------------|---------------------|
| 10.1 | Invalid proof tests | All proof types tested |
| 10.2 | Expired client tests | Client expiration handled |
| 10.3 | Misconfigured trust period tests | Trust period validation |
| 10.4 | Invalid packet sequence tests | Sequence enforcement |
| 10.5 | Duplicate packet tests | Deduplication working |
| 10.6 | Invalid acknowledgement tests | Ack validation |
| 10.7 | Timeout handling tests | All timeout paths |
| 10.8 | Relayer downtime tests | Recovery after outage |
| 10.9 | RPC outage tests | Failover behavior |
| 10.10 | Chain restart tests | State persistence |
| 10.11 | Validator change tests | Consensus updates |
| 10.12 | Malicious packet tests | Input sanitization |
| 10.13 | Unauthorized ICA execution tests | Permission enforcement |
| 10.14 | Incorrect denom trace tests | Trace validation |
| 10.15 | Asset accounting inconsistency tests | Invariant checking |
| 10.16 | Property-based testing | QuickCheck-style tests |
| 10.17 | Go race detection | All tests pass with -race |
| 10.18 | Deterministic integration env | Reproducible test runs |
| 10.19 | Security audit | External review completed |
| 10.20 | Upgrade testing | State migration verified |

---

## Dependency Graph

```
Phase 0 (Audit) ✅
    │
    ▼
Phase 1 (Native IBC) ◄──────────────────┐
    │                                    │
    ▼                                    │
Phase 2 (ICS-20) ────────────────────────┤
    │                                    │
    ▼                                    │
Phase 3 (ICS-27) ────────────────────────┤
    │                                    │
    ▼                                    │
Phase 4 (Registry) ──────────────────────┤
    │                                    │
    ▼                                    │
Phase 5 (Relayer) ───────────────────────┤
    │                                    │
    ├──── Phase 6 (EVM) ◄────────────────┤
    │         │                          │
    ├──── Phase 7 (Solana) ◄─────────────┤
    │         │                          │
    ├──── Phase 8 (Bitcoin) ◄────────────┤
    │         │                          │
    ▼         ▼                          │
Phase 9 (Dashboard) ─────────────────────┘
    │
    ▼
Phase 10 (Security) ◄────────────────────┘
```

---

## Milestone Gates

| Gate | Criteria | Blocking Phase |
|------|----------|----------------|
| Gate 1 | Phase 1 integration tests pass | Phase 2 |
| Gate 2 | Phase 2 transfer tests pass | Phase 3 |
| Gate 3 | Phase 3 ICA tests pass | Phase 4, 5 |
| Gate 4 | Phase 4-5 registry + relayer operational | Phase 6, 7, 8 |
| Gate 5 | Phase 9 dashboard shows real data | Phase 10 |
| Gate 6 | Phase 10 all security tests pass | RELEASE |

---

## Resource Requirements

| Resource | Phase 1-3 | Phase 4-5 | Phase 6-8 | Phase 9-10 |
|----------|-----------|-----------|-----------|------------|
| Cosmos SDK chains | 2+ | 2+ | 2+ | 2+ |
| EVM RPC access | — | — | Required | — |
| Solana RPC access | — | — | Required | — |
| Bitcoin RPC access | — | — | Required | — |
| Relayer instances | 1 | 2+ (HA) | 2+ | 2+ |
| CI runners | Standard | Standard | Extended | Extended |
| External audit | — | — | — | Required |

---

## Timeline Estimate

| Phase | Weeks | Cumulative |
|-------|-------|------------|
| Phase 1 | 2-3 | 2-3 |
| Phase 2 | 2-3 | 4-6 |
| Phase 3 | 2-3 | 6-9 |
| Phase 4 | 1-2 | 7-11 |
| Phase 5 | 1-2 | 8-13 |
| Phase 6 | 3-4 | 11-17 |
| Phase 7 | 3-4 | 14-21 |
| Phase 8 | 3-4 | 17-25 |
| Phase 9 | 1-2 | 18-27 |
| Phase 10 | 2-4 | 20-31 |

**Total: ~5-8 months for full implementation**

---

## Next Immediate Actions

1. **Set up local interchain test environment** (Phase 1.1)
   - Create `scripts/interchain/setup-chains.sh`
   - Scaffold second Cosmos SDK chain (can use `simd` or `ignite` scaffold)
   - Configure separate data directories

2. **Install and configure Hermes relayer** (Phase 1.2)
   - Download Hermes v1.x
   - Create `relayer/config/hermes.toml` template
   - Test connectivity to both chains

3. **Execute first IBC handshake** (Phase 1.3-1.5)
   - Create client on both chains
   - Run connection handshake
   - Run channel handshake

4. **Verify packet flow** (Phase 1.6)
   - Send test packet
   - Verify acknowledgement
   - Test timeout

---

## Status Tracking

Use the following status classifications for each task:

| Status | Definition |
|--------|------------|
| 📋 PLANNED | Task defined, not started |
| 🔄 IN_PROGRESS | Actively working |
| ✅ IMPLEMENTED | Code exists |
| 🧪 UNIT_TESTED | Unit tests pass |
| 🔗 INTEGRATION_TESTED | Real components communicated |
| 🌐 TESTNET_VERIFIED | Verified against external testnet |
| 🚀 PRODUCTION_READY | Security, ops, upgrade reviewed |

**Current Phase 0 Status:** ✅ COMPLETE — Ready for Phase 1