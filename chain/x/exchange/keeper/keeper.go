package keeper

import (
	"sort"
	"sync"

	"github.com/nexora/chain/x/exchange/types"
)

// Keeper manages the state of the exchange module
type Keeper struct {
	mu         sync.RWMutex
	orderBooks map[string]*types.OrderBook
}

// NewKeeper creates a new instance of the exchange keeper
func NewKeeper() *Keeper {
	return &Keeper{
		orderBooks: make(map[string]*types.OrderBook),
	}
}

// GetOrderBook retrieves the order book for a given symbol
func (k *Keeper) GetOrderBook(symbol string) *types.OrderBook {
	k.mu.RLock()
	defer k.mu.RUnlock()

	book, exists := k.orderBooks[symbol]
	if !exists {
		return &types.OrderBook{
			Symbol: symbol,
			Bids:   make([]*types.Order, 0),
			Asks:   make([]*types.Order, 0),
		}
	}
	return book
}

// SetOrderBook saves the order book to the state
func (k *Keeper) SetOrderBook(symbol string, book *types.OrderBook) {
	k.mu.Lock()
	defer k.mu.Unlock()
	k.orderBooks[symbol] = book
}

// AddOrder adds a new order to the order book and sorts it
func (k *Keeper) AddOrder(order *types.Order) {
	k.mu.Lock()
	defer k.mu.Unlock()

	book, exists := k.orderBooks[order.Symbol]
	if !exists {
		book = &types.OrderBook{
			Symbol: order.Symbol,
			Bids:   make([]*types.Order, 0),
			Asks:   make([]*types.Order, 0),
		}
	}

	if order.Type == types.Buy {
		book.Bids = append(book.Bids, order)
		// Sort bids descending (highest price first)
		sort.Slice(book.Bids, func(i, j int) bool {
			return book.Bids[i].Price > book.Bids[j].Price
		})
	} else {
		book.Asks = append(book.Asks, order)
		// Sort asks ascending (lowest price first)
		sort.Slice(book.Asks, func(i, j int) bool {
			return book.Asks[i].Price < book.Asks[j].Price
		})
	}

	k.orderBooks[order.Symbol] = book
}

// RemoveOrder removes an order from the order book
func (k *Keeper) RemoveOrder(symbol, orderID string) {
	k.mu.Lock()
	defer k.mu.Unlock()

	book, exists := k.orderBooks[symbol]
	if !exists {
		return
	}

	// Filter bids
	newBids := make([]*types.Order, 0)
	for _, o := range book.Bids {
		if o.ID != orderID {
			newBids = append(newBids, o)
		}
	}
	book.Bids = newBids

	// Filter asks
	newAsks := make([]*types.Order, 0)
	for _, o := range book.Asks {
		if o.ID != orderID {
			newAsks = append(newAsks, o)
		}
	}
	book.Asks = newAsks

	k.orderBooks[symbol] = book
}
