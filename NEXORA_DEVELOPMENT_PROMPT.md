# NEXORA CORE + CRYPTO EXCHANGE

## AI Coding Agent Development Prompt

### 1. Project Overview

You are a Senior Blockchain Engineer, Backend Engineer, Security Engineer, and Full-Stack Developer.

Your task is to design, develop, test, and document **Nexora**, an independent blockchain network with a cryptocurrency exchange platform built on top of it.

The project consists of two primary systems:

1. **Nexora Core** — An independent blockchain implementation with peer-to-peer networking, transaction processing, block production, consensus, wallet integration, and a blockchain explorer API.
2. **Nexora Exchange** — A cryptocurrency trading platform with user authentication, wallet management, order books, a trading engine, market data, and a web dashboard.

The objective is to create a modular, maintainable, secure, and development-ready project that can initially run on a local development network.

**Important:** Start with a local development network and simulated assets. Do not handle real customer funds or claim production-grade security until the system has undergone appropriate security audits and operational reviews.

### 2. Primary Goals

Build a working prototype that can:

- Run three independent blockchain nodes locally.
- Connect nodes through a peer-to-peer network.
- Create, sign, broadcast, and validate transactions.
- Produce and validate blocks.
- Maintain a consistent blockchain ledger across nodes.
- Provide a native Nexora development test coin.
- Generate and manage blockchain wallets.
- Expose blockchain data through a REST API.
- Provide a basic blockchain explorer.
- Implement a simulated cryptocurrency exchange.
- Support placing, canceling, and matching buy/sell orders.
- Display market prices, order books, and trade history.
- Provide a responsive web dashboard.
- Include automated tests, documentation, and development scripts.

### 3. Technology Stack

Use the following technologies unless a technical limitation justifies a documented alternative.

**Blockchain Core**

- Node.js
- TypeScript
- Express.js
- Node.js cryptography APIs where appropriate
- SHA-256 hashing
- Ed25519 digital signatures
- WebSocket for peer-to-peer communication
- Persistent blockchain storage
- Deterministic transaction and block serialization

**Exchange Backend**

- Node.js
- TypeScript
- Express.js
- PostgreSQL
- Redis where appropriate
- WebSocket for real-time market data
- Structured request validation

**Frontend**

- Next.js
- React
- TypeScript
- Tailwind CSS
- Reusable UI components
- Responsive desktop, tablet, and mobile layouts
- Light and dark themes

**Development Tools**

- npm
- ESLint
- Prettier
- Vitest or Jest
- Docker Compose
- Environment variables
- Git

Use stable, compatible dependency versions and avoid unnecessary packages.

### 4. System Architecture

Use a modular monorepo structure:

```text
nexora/
├── apps/
│   ├── exchange-web/
│   ├── exchange-api/
│   ├── blockchain-explorer/
│   └── wallet/
├── packages/
│   ├── blockchain-core/
│   ├── blockchain-crypto/
│   ├── blockchain-network/
│   ├── blockchain-storage/
│   ├── transaction-engine/
│   ├── wallet-sdk/
│   ├── exchange-engine/
│   ├── shared-types/
│   └── config/
├── infrastructure/
│   ├── docker/
│   └── scripts/
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
├── docs/
├── .env.example
├── .gitignore
├── package.json
├── tsconfig.json
├── docker-compose.yml
└── README.md
```

Adjust the structure when necessary while maintaining separation between blockchain logic, exchange logic, frontend applications, and infrastructure.

Use npm workspaces if they simplify development.

### 5. Nexora Core Requirements

Implement typed data structures for:

- Block
- Transaction
- BlockHeader
- BlockchainState
- Account
- WalletAddress
- NodeIdentity
- NetworkMessage
- ConsensusState

A block header may contain:

```typescript
interface BlockHeader {
  version: number;
  height: number;
  previousHash: string;
  timestamp: number;
  merkleRoot: string;
  validator: string;
  nonce: number;
}

interface Block {
  header: BlockHeader;
  transactions: Transaction[];
  hash: string;
}
```

Ensure block and transaction hashing use deterministic serialization. Document exactly which fields are included in each hash.

#### Transaction Processing

Implement:

- Transaction IDs
- Sender and recipient addresses
- Amounts and transaction fees
- Account nonces
- Public keys and digital signatures
- Transaction validation
- Signature verification
- Replay protection
- Duplicate transaction rejection
- Balance validation
- Transaction serialization and deserialization

Use integer base units instead of floating-point arithmetic for token balances. Never accept a sender address as proof of ownership without verifying the corresponding signature.

#### Block Validation

Every node must independently verify:

- Block structure and hash
- Previous block hash and height
- Transaction signatures
- Duplicate transactions
- Account balances and nonces
- Fees and state transitions
- Block producer authorization
- Consensus rules

Reject invalid blocks, even when received from a connected peer.

#### Consensus

Create a clearly defined consensus interface. Begin with a development-only consensus mechanism or a documented single-validator simulation.

Document its limitations. Do not claim Byzantine fault tolerance or production-grade finality unless those properties are actually implemented and tested.

Do not enable real-value transfers on the development consensus.

#### P2P Networking

Implement:

- Configurable node ports
- Configurable peer addresses
- WebSocket connections
- Node identity and protocol-version exchange
- Transaction broadcasting
- Block announcements
- Missing-block requests
- Chain synchronization
- Duplicate-message detection
- Reconnection handling
- Message validation
- Message-size and connection-rate limits

Support three independent local nodes:

```text
Node 1: 127.0.0.1:4101
Node 2: 127.0.0.1:4102
Node 3: 127.0.0.1:4103
```

These are local development nodes, not public production infrastructure.

#### Storage

Persist blocks, transactions, account state, transaction indexes, and relevant network metadata.

Support node restarts, atomic state transitions where possible, database migrations, corruption checks, and a documented development-chain reset procedure.

Never store private keys in the blockchain database or application logs.

### 6. Native Nexora Test Coin

Create a native development asset with the provisional ticker **NEX**.

Keep the ticker, genesis allocation, total supply, and token economics configurable. Verify symbol availability and potential naming conflicts before any public launch.

Implement:

- Genesis allocation
- Supply configuration
- Balance queries
- Transfer transactions
- Transaction fees
- Optional block rewards if supported by the selected consensus
- Supply accounting and invariants

Do not create new coins implicitly during transaction processing. Document the genesis configuration and supply rules.

The development coin must be clearly labeled as a test asset with no implied monetary value. The ticker NEX is provisional and does not establish a public token identity.

### 7. Wallet SDK

Implement a wallet SDK that supports:

- Key-pair generation
- Public-address derivation
- Transaction construction
- Transaction signing
- Signature verification
- Balance queries
- Transaction history
- Signed transaction broadcasting

Never transmit private keys to the exchange API or log private keys, seed phrases, or other secret material.

Keep wallet signing separate from transaction broadcasting. Use established cryptographic algorithms and libraries rather than inventing custom cryptography.

Initially support local development wallets. Document secure key-storage options for future browser and mobile wallets.

### 8. Blockchain API

Create a versioned REST API:

```text
GET  /api/v1/health
GET  /api/v1/blockchain/status
GET  /api/v1/blocks
GET  /api/v1/blocks/:height
GET  /api/v1/blocks/hash/:hash
GET  /api/v1/transactions/:txId
GET  /api/v1/accounts/:address
GET  /api/v1/accounts/:address/transactions
POST /api/v1/transactions
GET  /api/v1/network/peers
GET  /api/v1/network/status
```

Validate every request, return consistent JSON responses, apply rate limits, document endpoints, implement pagination, and handle errors without exposing secrets.

Clearly distinguish pending, confirmed, and failed transactions. Do not report a transaction as confirmed before the implemented consensus rules establish confirmation.

### 9. Blockchain Explorer

Build a Nexora Explorer that displays:

- Network status
- Current block height
- Latest blocks
- Recent transactions
- Block details
- Transaction details
- Account balances
- Transaction status
- Peer information

The explorer must use the Nexora blockchain API and clearly label development-network information.

### 10. Nexora Exchange

Build a simulated cryptocurrency exchange with a separate exchange database and blockchain ledger.

#### User Accounts

Implement registration, login, logout, session management, password hashing, account security settings, rate limiting, and role-based access control.

Use established authentication libraries. Never store passwords in plaintext or hardcode credentials.

#### Trading Engine

Implement a deterministic order-matching engine supporting:

- Market orders
- Limit orders
- Buy and sell orders
- Order cancellation
- Order-book management
- Trade execution
- Trade history
- Order status tracking
- Price-time priority
- Partial fills
- Configurable trading pairs

Example pairs:

```text
NEX/USDT
BTC/USDT
ETH/USDT
```

These are example symbols only. Do not imply that external assets or real USDT balances are available. Begin with simulated assets and balances.

#### Exchange Accounting

Maintain an auditable ledger with:

- Available balances
- Reserved balances
- Pending balances
- Simulated deposits and withdrawals
- Trading fees

Reserve sufficient funds when orders are accepted. Process trades and balance updates atomically. Prevent negative balances and duplicate processing. Use integer base units or an appropriate decimal representation.

Keep immutable financial ledger entries, idempotent transaction processing, reconciliation reports, and an audit trail for administrative actions.

An exchange database balance is not proof that funds exist on-chain.

#### Deposits and Withdrawals

Initially support simulated deposits and withdrawals only.

Design future interfaces for deposit monitoring, confirmation thresholds, reconciliation, withdrawal authorization, limits, risk checks, and transaction tracking.

Do not enable real-money deposits, withdrawals, or private-key custody until the necessary security, operational, and legal reviews are completed.

#### Exchange API

```text
POST /api/v1/auth/register
POST /api/v1/auth/login
POST /api/v1/auth/logout

GET  /api/v1/markets
GET  /api/v1/markets/:symbol/ticker
GET  /api/v1/markets/:symbol/orderbook
GET  /api/v1/markets/:symbol/trades

GET  /api/v1/orders
GET  /api/v1/orders/:id
POST /api/v1/orders
POST /api/v1/orders/:id/cancel

GET  /api/v1/wallet/balances
GET  /api/v1/wallet/transactions

GET  /api/v1/health
```

Apply authentication and authorization to private endpoints. Never expose another user's private account or order information.

### 11. Exchange Dashboard UI

Create a modern fintech interface with responsive layouts, accessible typography, reusable components, light and dark themes, and clear loading, empty, error, and success states.

Required pages:

1. Landing page
2. Registration
3. Login
4. Exchange dashboard
5. Trading terminal
6. Market list
7. Order book
8. Recent trades
9. Open orders
10. Order history
11. Wallet balances
12. Transaction history
13. Account settings
14. Blockchain explorer

The trading terminal must show the trading pair, current price, price change, buy and sell forms, order book, recent trades, open orders, and available simulated balances.

Use actual development API data wherever available. Label mock data clearly.

### 12. Security Requirements

Implement and document input validation, output encoding, authentication, authorization, password hashing, rate limiting, secure sessions, replay protection, signature verification, idempotency, database transaction boundaries, audit logging, secrets management, safe error handling, dependency checks, P2P resource limits, request-size limits, and WebSocket message validation.

Never commit secrets, log private keys, trust unverified peer messages, use floating-point token accounting, permit unauthenticated withdrawals, or expose unprotected administrative endpoints.

Do not claim production security without independent verification.

### 13. Testing Requirements

Create automated unit, integration, and end-to-end tests.

**Unit tests**

- Hash generation
- Block creation and validation
- Transaction signing and verification
- Invalid transaction rejection
- Balance updates and nonce validation
- Order matching and partial fills
- Order cancellation
- Fee calculations

**Integration tests**

- API and database integration
- Transaction broadcasting
- Block propagation
- Chain synchronization
- Persistence after restart
- Order placement
- Atomic balance reservations
- Trade settlement
- Authentication and authorization

**Three-node acceptance test**

1. Start three local nodes.
2. Connect them over P2P.
3. Create a development wallet.
4. Submit a signed transaction.
5. Broadcast the transaction.
6. Produce a block according to the documented development consensus.
7. Validate the block on connected nodes.
8. Verify chain agreement within the limits of that consensus.
9. Restart one node.
10. Verify that persisted state is restored.

**Exchange acceptance test**

1. Create two test users.
2. Credit simulated balances.
3. Place a limit buy order.
4. Place a matching limit sell order.
5. Verify the resulting trade.
6. Verify both users' balances.
7. Verify ledger entries.
8. Test duplicate requests.
9. Test cancellation of an unmatched order.

All tests must be reproducible on a developer's machine.

### 14. Development Workflow

Work incrementally instead of generating the entire project in one unverified code dump.

**Phase 1 — Project Foundation**

- Inspect the repository.
- Configure the monorepo and TypeScript.
- Set up linting, formatting, environment configuration, README, and initial tests.

**Phase 2 — Blockchain Core**

- Implement data structures, deterministic hashing, signature verification, transaction validation, block validation, and state transitions.

**Phase 3 — Persistent Storage**

- Persist blocks, transactions, indexes, and account state.
- Test restart and recovery.

**Phase 4 — Three-Node P2P Network**

- Implement peer connections, transaction and block broadcasting, synchronization, validation, and network tests.

**Phase 5 — Consensus and Test Coin**

- Implement development consensus, genesis configuration, NEX test balances, transfers, and fees.

**Phase 6 — Blockchain API and Explorer**

- Implement REST endpoints and connect the explorer to development-network data.

**Phase 7 — Exchange Backend**

- Implement authentication, simulated assets, exchange accounting, order books, matching, settlement, and real-time market updates.

**Phase 8 — Exchange Frontend**

- Build the dashboard, trading terminal, wallet, and order-history pages.

**Phase 9 — Integration and Hardening**

- Run tests, resolve type and lint errors, review security controls, and document limitations.

**Phase 10 — Testnet Readiness Assessment**

- Review consensus, networking, key management, accounting, recovery, monitoring, incident response, and independent security-audit requirements.

Do not interpret testnet readiness as permission to launch a mainnet or production exchange.

### 15. Developer Commands

Create suitable scripts for:

```bash
npm install
npm run dev
npm run build
npm run lint
npm run typecheck
npm test
npm run test:integration
npm run test:network
```

Also provide documented commands for starting each node, resetting development data, running migrations, starting the exchange API, starting the frontend, and running acceptance tests.

Never silently delete user data.

### 16. Environment Configuration

Create `.env.example` with safe placeholders for application environment, network identifier, node identifier, node ports, peer addresses, API port, database connection, Redis connection, frontend URL, authentication secrets, and logging level.

Never include actual production credentials. Validate required variables at startup and keep each node's data directory separate.

### 17. Documentation

Maintain documentation for architecture, modules, blockchain structures, transaction lifecycle, block validation, consensus limitations, P2P networking, local setup, genesis configuration, wallet security, order matching, accounting, API endpoints, environment variables, tests, troubleshooting, security, and the future roadmap.

Documentation must reflect implemented features, not planned features presented as complete.

### 18. Coding Standards

- Use strict TypeScript.
- Avoid `any` unless justified.
- Keep modules small and testable.
- Keep consensus rules independent of HTTP controllers.
- Keep exchange matching independent of frontend code.
- Use consistent error handling and structured logging.
- Document important security decisions.
- Avoid duplicated business logic.
- Never suppress compiler errors merely to pass a build.
- Label mock implementations clearly.
- Never claim tests passed unless they were actually executed.
- Inspect existing files before replacing them.

### 19. AI Coding Agent Instructions

Before coding:

1. Inspect the repository and its directory structure.
2. Read existing package configuration and documentation.
3. Identify the operating system and Node.js/npm versions.
4. Check existing dependencies and implementations.
5. Prepare a concise implementation plan.
6. State assumptions and technical limitations.

During implementation:

1. Work on one phase at a time.
2. Create complete, usable files.
3. Use actual project paths.
4. Install only necessary dependencies.
5. Run tests after meaningful changes.
6. Fix errors before continuing.
7. Update documentation alongside code.
8. Do not conceal failed tests.
9. Avoid destructive commands.
10. Ask before irreversible actions or use of real credentials.

After each phase, report features implemented, files changed, dependencies added, commands executed, test results, known issues, security considerations, and the recommended next step.

If a tool or environment limitation prevents implementation, explain it and provide the exact next action required.

### 20. Definition of Done

The initial prototype is complete only when:

- Installation and TypeScript compilation succeed.
- Linting and automated tests pass.
- Three local nodes communicate.
- Nodes validate transactions and blocks.
- A development transaction is processed according to documented consensus rules.
- Blockchain state survives a restart.
- The blockchain API and explorer work.
- Users can trade simulated assets.
- The order-matching engine supports partial fills.
- Exchange balances remain consistent with ledger entries.
- Duplicate financial requests are handled safely.
- The frontend communicates with the backend.
- Documentation reflects the actual implementation.
- Security and consensus limitations are documented.

Do not declare the project complete merely because source files were generated. Run the application and verify the tests.

### 21. Final Instruction

Start with **Phase 1 — Project Foundation**.

Inspect the current repository before modifying anything. Then implement the smallest complete, testable increment of **Nexora Core**.

Prioritize correctness, deterministic behavior, testability, security, and clear documentation over feature quantity.

Do not launch a production exchange prematurely.

Build a reliable local prototype, validate it with three independent local nodes, and integrate the simulated exchange step by step.
