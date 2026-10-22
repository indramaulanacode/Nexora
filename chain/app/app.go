package app

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sync"
	"time"

	"github.com/nexora/chain/x/exchange"
	"github.com/nexora/chain/x/exchange/keeper"
	"github.com/nexora/chain/x/exchange/types"
)

// App represents the Nexora L1 Application
type App struct {
	NodeID         string
	Port           int
	ChainID        string
	ExchangeKeeper *keeper.Keeper
	ExchangeHandler *exchange.Handler
	
	mu            sync.Mutex
	mempool       []types.MsgPlaceOrder
	blockchain    []*types.Block
}

func NewApp(nodeID string, port int, chainID string) *App {
	k := keeper.NewKeeper()
	return &App{
		NodeID:          nodeID,
		Port:            port,
		ChainID:         chainID,
		ExchangeKeeper:  k,
		ExchangeHandler: exchange.NewHandler(k),
		mempool:         make([]types.MsgPlaceOrder, 0),
		blockchain:      make([]*types.Block, 0),
	}
}

func (a *App) Init() error {
	fmt.Printf("Initializing Node %s on port %d (Chain: %s)\n", a.NodeID, a.Port, a.ChainID)
	return nil
}

func (a *App) BroadcastTransaction(msg types.MsgPlaceOrder) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.mempool = append(a.mempool, msg)
}

func (a *App) ProduceBlock(validator string) {
	a.mu.Lock()
	defer a.mu.Unlock()

	if len(a.mempool) == 0 {
		return
	}

	block := &types.Block{
		Height:       len(a.blockchain) + 1,
		PrevHash:     "0x0000",
		Transactions: a.mempool,
		Timestamp:    time.Now(),
		Validator:    validator,
	}

	for _, tx := range a.mempool {
		a.ExchangeHandler.PlaceOrder(tx)
	}

	a.blockchain = append(a.blockchain, block)
	a.mempool = make([]types.MsgPlaceOrder, 0)
}

// --- API Layer with CORS Support ---

func (a *App) StartAPIServer(port int) {
	mux := http.NewServeMux()
	
	// Wrap handlers with CORS middleware
	mux.HandleFunc("/api/v1/orderbook", a.corsMiddleware(a.handleGetOrderBook))
	mux.HandleFunc("/api/v1/order", a.corsMiddleware(a.handlePlaceOrder))

	fmt.Printf("🚀 Nexora RPC API Server started on :%d\n", port)
	go http.ListenAndServe(fmt.Sprintf(":%d", port), mux)
}

func (a *App) corsMiddleware(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")

		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusOK)
			return
		}

		next(w, r)
	}
}

func (a *App) handleGetOrderBook(w http.ResponseWriter, r *http.Request) {
	symbol := r.URL.Query().Get("symbol")
	if symbol == "" {
		http.Error(w, "Missing symbol parameter", http.StatusBadRequest)
		return
	}

	book := a.ExchangeKeeper.GetOrderBook(symbol)
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(book)
}

func (a *App) handlePlaceOrder(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var msg types.MsgPlaceOrder
	if err := json.NewDecoder(r.Body).Decode(&msg); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	a.BroadcastTransaction(msg)
	
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"status": "broadcasted", "message": "Transaction added to mempool"})
}

func (a *App) Run() error {
	return nil
}

func (a *App) Close() error {
	return nil
}
