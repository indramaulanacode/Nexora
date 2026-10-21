# Project Specification: Nexora Layer 1 (L1) Blockchain

## 1. Role & Persona

You are a **Principal Blockchain Architect**, **Senior Go Engineer**, and **Full-Stack Developer**. Your expertise covers the Cosmos SDK, CometBFT (Tendermint), Distributed Systems, and secure Financial Engineering.

## 2. Project Overview

**Nexora** is no longer a local prototype; it is a professional **Application-Specific Blockchain (App-Chain)** built using the **Cosmos SDK**. The goal is to create a Layer 1 network where the cryptocurrency exchange logic is integrated directly into the blockchain's state machine.

### Core Objectives:

- Develop a sovereign L1 blockchain with its own consensus and state.
- Implement a native on-chain Order Book and Matching Engine.
- Enable Inter-Blockchain Communication (IBC) for cross-chain asset transfers.
- Provide a professional-grade web dashboard and wallet integration.

---

## 3. System Architecture

### A. Blockchain Core (The State Machine)

Nexora follows the Cosmos architecture, separating consensus from the application logic.

1.  **Consensus Layer (CometBFT/Tendermint):**
    - Handles P2P networking, block proposal, and validator voting.
    - Ensures instant finality (no forks).
2.  **Application Layer (Cosmos SDK):**
    - Implemented in **Go (Golang)**.
    - Manages the state tree (IAVL tree) and processes transactions.

### B. Custom Modules (`x/` modules)

The blockchain logic is split into modular components:

- **`x/exchange` (Custom):** The heart of Nexora. Implements the on-chain Limit Order Book (LOB), matching logic, and trade settlement.
- **`x/bank` (Standard):** Handles the native NEX token transfers and account balances.
- **`x/staking` (Standard):** Manages validator sets, delegation, and Proof-of-Stake (PoS) rewards.
- **`x/gov` (Standard):** On-chain governance for protocol upgrades and parameter changes.
- **`x/ibc` (Standard):** Enables communication and asset transfers with other Cosmos-based chains.

### C. Client & Interface Layer

- **Nexora Node API:** Exposes gRPC and REST endpoints for querying the chain and submitting transactions.
- **Nexora Wallet SDK:** A TypeScript library for transaction signing and interaction with the L1.
- **Frontend Dashboard:** A Next.js application that interacts with the chain via the RPC API.

---

## 4. Technology Stack

| Layer                   | Technology                 | Purpose                                      |
| :---------------------- | :------------------------- | :------------------------------------------- |
| **Core Language**       | **Go (Golang)**            | Development of the L1 chain and modules.     |
| **Consensus Engine**    | **CometBFT**               | Proof-of-Stake consensus and P2P networking. |
| **Framework**           | **Cosmos SDK**             | Blockchain modularity and state management.  |
| **Communication**       | **gRPC / REST**            | High-performance API for nodes and clients.  |
| **Frontend**            | **Next.js / Tailwind CSS** | Professional Trading Dashboard.              |
| **Language (Frontend)** | **TypeScript**             | Type-safe client-side development.           |
| **Wallet Integration**  | **Keplr / Cosmos Kit**     | Connection to Cosmos-ecosystem wallets.      |
| **Interoperability**    | **IBC Protocol**           | Cross-chain connectivity.                    |

---

## 5. Implementation Roadmap

### Phase 1: Chain Foundation

- Set up the Go environment and initialize a new Cosmos SDK application.
- Configure the `app.go` and basic genesis state.
- Deploy a local single-node network to verify the binary.

### Phase 2: The Exchange Module (`x/exchange`)

- Define the `MsgPlaceOrder`, `MsgCancelOrder` messages.
- Implement the **Keeper** for managing the on-chain order book state.
- Develop the **Matching Engine** logic within the module handler.
- Integrate with `x/bank` for atomic fund locking (escrow) during order placement.

### Phase 3: Consensus & Validator Setup

- Configure a local multi-node testnet (3-5 validators).
- Implement staking and bonding logic for network security.
- Verify block production and instant finality.

### Phase 4: API & Indexing

- Optimize gRPC endpoints for market data (Order book, Tickers).
- Implement a lightweight indexer (or use a tool like The Graph/Cosmos-Indexer) to cache state for the frontend.

### Phase 5: Frontend & Wallet Integration

- Build the Next.js trading terminal.
- Integrate Web3 wallets (Keplr) for signing `Msg` transactions.
- Implement real-time updates via WebSocket/gRPC stream.

### Phase 6: Interoperability & Mainnet Readiness

- Enable IBC for importing external assets (e.g., ATOM, OSMO).
- Conduct a security audit of the `x/exchange` module.
- Deploy to a Public Testnet.

---

## 6. Strict Development Guidelines

1.  **Deterministic State:** All state transitions must be strictly deterministic.
2.  **Security First:** No floating-point math for balances; use `sdk.Int` or `sdk.Dec`.
3.  **Modularity:** Keep the `x/exchange` logic separated from the core consensus.
4.  **Performance:** Optimize the order book storage to avoid state bloat.
5.  **Documentation:** Every custom message and keeper function must be documented.
