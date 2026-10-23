package types

import "testing"

func TestValidatePlaceOrder(t *testing.T) {
	tests := []struct {
		name string
		msg  *MsgPlaceOrder
		want bool
	}{
		{
			name: "valid canonical order",
			msg:  &MsgPlaceOrder{Creator: "nex1address", Symbol: "NEX/USDT", Side: "buy", Price: "100000000", Quantity: "2"},
			want: true,
		},
		{
			name: "nil message",
			msg:  nil,
		},
		{
			name: "symbol must be uppercase pair",
			msg:  &MsgPlaceOrder{Creator: "nex1address", Symbol: "nex/usdt", Side: "buy", Price: "1", Quantity: "1"},
		},
		{
			name: "side must be exact",
			msg:  &MsgPlaceOrder{Creator: "nex1address", Symbol: "NEX/USDT", Side: "BUY", Price: "1", Quantity: "1"},
		},
		{
			name: "price must be positive",
			msg:  &MsgPlaceOrder{Creator: "nex1address", Symbol: "NEX/USDT", Side: "buy", Price: "0", Quantity: "1"},
		},
		{
			name: "quantity must be canonical integer",
			msg:  &MsgPlaceOrder{Creator: "nex1address", Symbol: "NEX/USDT", Side: "sell", Price: "1", Quantity: "01"},
		},
		{
			name: "decimal values are rejected",
			msg:  &MsgPlaceOrder{Creator: "nex1address", Symbol: "NEX/USDT", Side: "sell", Price: "1.5", Quantity: "1"},
		},
		{
			name: "uint256 maximum is accepted",
			msg:  &MsgPlaceOrder{Creator: "nex1address", Symbol: "NEX/USDT", Side: "buy", Price: maxUint256Text, Quantity: "1"},
			want: true,
		},
		{
			name: "value over uint256 is rejected",
			msg:  &MsgPlaceOrder{Creator: "nex1address", Symbol: "NEX/USDT", Side: "buy", Price: maxUint256Text + "0", Quantity: "1"},
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := ValidatePlaceOrder(tc.msg)
			if tc.want && err != nil {
				t.Fatalf("expected valid order, got error: %v", err)
			}
			if !tc.want && err == nil {
				t.Fatal("expected validation error")
			}
		})
	}
}

func TestValidateCancelOrder(t *testing.T) {
	tests := []struct {
		name string
		msg  *MsgCancelOrder
		want bool
	}{
		{name: "valid order ID", msg: &MsgCancelOrder{Creator: "nex1address", OrderId: "order-123_abc"}, want: true},
		{name: "nil message", msg: nil},
		{name: "empty order ID", msg: &MsgCancelOrder{Creator: "nex1address"}},
		{name: "spaces are rejected", msg: &MsgCancelOrder{Creator: "nex1address", OrderId: "order 123"}},
		{name: "oversized order ID", msg: &MsgCancelOrder{Creator: "nex1address", OrderId: "12345678901234567890123456789012345678901234567890123456789012345"}},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := ValidateCancelOrder(tc.msg)
			if tc.want && err != nil {
				t.Fatalf("expected valid cancellation, got error: %v", err)
			}
			if !tc.want && err == nil {
				t.Fatal("expected validation error")
			}
		})
	}
}
