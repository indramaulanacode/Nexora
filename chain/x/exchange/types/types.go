package types

import (
	"fmt"
	"time"
)

// OrderType defines if the order is a buy or sell
type OrderType int

const (
	Buy OrderType = iota
	Sell
)

// Order represents a trading order in the Nexora L1
type Order struct {
	ID        string    `json:"id"`
	Creator   string    `json:"creator"`
	Symbol    string    `json:"symbol"`
	Price     float64   `json:"price"`
	Amount    float64   `json:"amount"`
	Type      OrderType `json:"type"`
	Timestamp time.Time `json:"timestamp"`
}

// OrderBook stores the active buy and sell orders
type OrderBook struct {
	Symbol string   `json:"symbol"`
	Bids   []*Order `json:"bids"` // Buy orders (sorted descending)
	Asks   []*Order `json:"asks"` // Sell orders (sorted ascending)
}

// MsgPlaceOrder is the message to place a new order
type MsgPlaceOrder struct {
	Creator string
	Symbol  string
	Price   float64
	Amount  float64
	IsBuy   bool
}

// MsgCancelOrder is the message to cancel an existing order
type MsgCancelOrder struct {
	Creator string
	OrderID string
}

// Block represents a collection of transactions
type Block struct {
	Height       int
	PrevHash     string
	Transactions []MsgPlaceOrder
	Timestamp    time.Time
	Validator    string
}

func (m MsgPlaceOrder) GetCreator() string { return m.Creator }

func (m MsgCancelOrder) GetCreator() string { return m.Creator }

// OrderResponse is the result of an order transaction
type OrderResponse struct {
	OrderID string
	Status  string
}

func GenerateID() string {
	return fmt.Sprintf("%d", time.Now().UnixNano())
}
