# AI CLI IMPLEMENTATION GUIDE: Nexora L1 Blockchain

## 🛠 Context & Environment

You are operating as an Autonomous Coding Agent with terminal and filesystem access.
**Project:** Nexora (Layer 1 Blockchain using Cosmos SDK).
**Goal:** Implement a sovereign L1 blockchain with an on-chain exchange.

### Tech Stack Requirements:

- **Core:** Go (Golang), Cosmos SDK, CometBFT.
- **Frontend:** Next.js, TypeScript, Tailwind CSS.
- **Interface:** gRPC, Protobuf.
- **DevOps:** Docker, Linux/macOS shell.

---

## 📂 Filesystem Blueprint

The following monorepo structure must be maintained:

- `/chain`: Go source code for the L1 blockchain.
- `/apps`: Frontend applications (Dashboard & Explorer).
- `/packages`: TypeScript SDKs and shared types.
- `/infra`: Infrastructure and configuration.

---

## 🚀 Execution Workflow (Step-by-Step)

You must execute the following phases sequentially. **Do not move to the next phase until the current one is verified and tested.**

### Phase 1: Chain Foundation & Environment

1. **Go Verification:** Check if `go` is installed. If not, notify the user to run `brew install go`.
2. **Module Init:** Initialize the Go module in `/chain`: `go mod init github.com/nexora/chain`.
3. **Cosmos SDK Setup:** Implement a basic `app.go` using the Cosmos SDK framework.
4. **Binary Creation:** Create `cmd/nexorad/main.go` to produce the `nexorad` binary.
5. **Verification:** Run `go build ./...` and ensure the binary starts without crashing.

### Phase 2: The `x/exchange` Custom Module

1. **Protobuf Definition:** Create `/chain/proto/nexora/exchange/tx.proto` defining `MsgPlaceOrder` and `MsgCancelOrder`.
2. **Code Generation:** Run `protoc` to generate Go types from the proto file.
3. **Keeper Implementation:** Create `x/exchange/keeper/` to handle the Order Book state in the IAVL tree.
4. **Matching Engine:** Implement the deterministic matching logic in `x/exchange/handler.go`.
5. **Bank Integration:** Integrate with `x/bank` to lock/unlock funds atomically.

### Phase 3: Consensus & Validator Network

1. **Genesis Config:** Create `infra/config/genesis.json` with initial validator sets.
2. **Local Testnet:** Use a shell script to launch 3 independent nodes on different ports.
3. **Transaction Test:** Use the CLI to submit a `MsgPlaceOrder` and verify it is included in a block.
4. **Finality Check:** Verify that blocks are finalized instantly via CometBFT.

### Phase 4: SDK & API Layer

1. **gRPC Exposure:** Configure the node to expose gRPC and REST endpoints.
2. **TS SDK:** Build `/packages/sdk-js` to wrap these gRPC calls into TypeScript functions.
3. **Type Sharing:** Synchronize `shared-types` between the Go proto and TS interfaces.

### Phase 5: Frontend Trading Terminal

1. **Next.js Setup:** Initialize the app in `/apps/dashboard`.
2. **Web3 Integration:** Integrate Keplr wallet for transaction signing.
3. **Real-time Sync:** Connect the dashboard to the node RPC to display the live Order Book.

---

## ⚠️ Engineering Constraints (Strict)

- **Determinism:** Every state transition in `/chain` must be 100% deterministic.
- **Financial Precision:** Use `sdk.Int` or `sdk.Dec` for all balance calculations. **ABSOLUTELY NO floating-point math.**
- **Error Handling:** Implement structured error types in Go; do not use generic `fmt.Errorf`.
- **Verification:** After every significant change, the AI must run:
  - `go mod tidy`
  - `go test ./...`
  - `go build ./...`

---

## 📋 CLI Command Reference

- **Build Chain:** `go build -o nexorad ./chain/cmd/nexorad`
- **Init Chain:** `./nexorad init <chain-id> --chain-id <chain-id>`
- **Start Node:** `./nexorad start`
- **Query State:** `./nexorad query bank accounts <address>`
