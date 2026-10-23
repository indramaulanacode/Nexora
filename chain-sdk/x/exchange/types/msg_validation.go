package types

import (
	"fmt"
	"regexp"
	"strings"
)

const (
	maxCreatorBytes = 128
	maxOrderIDBytes = 64
	maxUint256Text  = "115792089237316195423570985008687907853269984665640564039457584007913129639935"
)

var (
	marketSymbolPattern = regexp.MustCompile(`^[A-Z][A-Z0-9]{0,15}/[A-Z][A-Z0-9]{0,15}$`)
	orderIDPattern      = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`)
)

// ValidatePlaceOrder checks the stable, stateless shape of a place-order
// message. Symbols are syntax-checked only; an on-chain market registry and
// denom allowlist must be added before this message can place orders.
func ValidatePlaceOrder(msg *MsgPlaceOrder) error {
	if msg == nil {
		return invalidOrder("message is nil")
	}
	if len(msg.Creator) == 0 || len(msg.Creator) > maxCreatorBytes {
		return invalidOrder("creator length must be between 1 and %d bytes", maxCreatorBytes)
	}
	if !marketSymbolPattern.MatchString(msg.Symbol) {
		return invalidOrder("symbol must use canonical BASE/QUOTE format with uppercase ASCII tickers")
	}
	if msg.Side != "buy" && msg.Side != "sell" {
		return invalidOrder("side must be exactly buy or sell")
	}
	if err := validateUint256("price", msg.Price); err != nil {
		return err
	}
	if err := validateUint256("quantity", msg.Quantity); err != nil {
		return err
	}
	return nil
}

// ValidateCancelOrder checks that a cancellation identifies a bounded,
// printable order ID. Ownership and existence checks require persistent order
// state and are performed when the order book is implemented.
func ValidateCancelOrder(msg *MsgCancelOrder) error {
	if msg == nil {
		return invalidOrder("message is nil")
	}
	if len(msg.Creator) == 0 || len(msg.Creator) > maxCreatorBytes {
		return invalidOrder("creator length must be between 1 and %d bytes", maxCreatorBytes)
	}
	if !orderIDPattern.MatchString(msg.OrderId) {
		return invalidOrder("order_id must be 1-64 ASCII letters, digits, hyphens or underscores")
	}
	return nil
}

func validateUint256(field, value string) error {
	if value == "" || value[0] < '1' || value[0] > '9' {
		return invalidOrder("%s must be a canonical positive base-10 integer", field)
	}
	for i := 1; i < len(value); i++ {
		if value[i] < '0' || value[i] > '9' {
			return invalidOrder("%s must be a canonical positive base-10 integer", field)
		}
	}
	if len(value) > len(maxUint256Text) || (len(value) == len(maxUint256Text) && value > maxUint256Text) {
		return invalidOrder("%s exceeds the uint256 maximum", field)
	}
	return nil
}

func invalidOrder(format string, args ...any) error {
	return fmt.Errorf("%w: %s", ErrInvalidOrder, strings.TrimSpace(fmt.Sprintf(format, args...)))
}
