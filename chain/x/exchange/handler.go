package exchange

import (
	"fmt"
	"time"

	"github.com/nexora/chain/x/exchange/keeper"
	"github.com/nexora/chain/x/exchange/types"
)

// Handler manages the processing of exchange transactions
type Handler struct {
	keeper *keeper.Keeper
}

// NewHandler creates a new instance of the exchange handler
func NewHandler(k *keeper.Keeper) *Handler {
	return &Handler{
		keeper: k,
	}
}

// PlaceOrder processes a MsgPlaceOrder and attempts to match it
func (h *Handler) PlaceOrder(msg types.MsgPlaceOrder) (types.OrderResponse, error) {
	fmt.Printf("Processing Order: %s %s %.2f x %.2f (Buy: %v)\n", msg.Creator, msg.Symbol, msg.Price, msg.Amount, msg.IsBuy)

	order := &types.Order{
		ID:        types.GenerateID(),
		Creator:   msg.Creator,
		Symbol:    msg.Symbol,
		Price:     msg.Price,
		Amount:    msg.Amount,
		Type:      types.Buy,
		Timestamp: time.Now(),
	}
	if !msg.IsBuy {
		order.Type = types.Sell
	}

	// 1. Try to match the order first
	filledAmount := h.matchOrder(order)

	// 2. If not fully filled, add the remainder to the order book
	if filledAmount < order.Amount {
		fmt.Printf("Partial fill: %.2f/%.2f. Adding remainder to book.\n", filledAmount, order.Amount)
		order.Amount -= filledAmount
		h.keeper.AddOrder(order)
	} else {
		fmt.Println("Order fully filled instantly!")
	}

	return types.OrderResponse{
		OrderID: order.ID,
		Status:  "processed",
	}, nil
}

// matchOrder attempts to match the order against the opposite side of the book
func (h *Handler) matchOrder(order *types.Order) float64 {
	book := h.keeper.GetOrderBook(order.Symbol)
	var totalFilled float64 = 0

	if order.Type == types.Buy {
		// Match with ASKS (Sellers)
		for len(book.Asks) > 0 && order.Amount > 0 {
			bestAsk := book.Asks[0]
			if order.Price < bestAsk.Price {
				break // Price too low to match
			}

			matchAmount := min(order.Amount, bestAsk.Amount)
			fmt.Printf("MATCHED: Buy %s <-> Sell %s | Price: %.2f | Amount: %.2f\n", order.Creator, bestAsk.Creator, bestAsk.Price, matchAmount)

			order.Amount -= matchAmount
			bestAsk.Amount -= matchAmount
			totalFilled += matchAmount

			if bestAsk.Amount <= 0 {
				h.keeper.RemoveOrder(order.Symbol, bestAsk.ID)
			}
		}
	} else {
		// Match with BIDS (Buyers)
		for len(book.Bids) > 0 && order.Amount > 0 {
			bestBid := book.Bids[0]
			if order.Price > bestBid.Price {
				break // Price too high to match
			}

			matchAmount := min(order.Amount, bestBid.Amount)
			fmt.Printf("MATCHED: Sell %s <-> Buy %s | Price: %.2f | Amount: %.2f\n", order.Creator, bestBid.Creator, bestBid.Price, matchAmount)

			order.Amount -= matchAmount
			bestBid.Amount -= matchAmount
			totalFilled += matchAmount

			if bestBid.Amount <= 0 {
				h.keeper.RemoveOrder(order.Symbol, bestBid.ID)
			}
		}
	}

	return totalFilled
}

func min(a, b float64) float64 {
	if a < b {
		return a
	}
	return b
}
