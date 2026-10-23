package keeper

import (
	"context"

	errorsmod "cosmossdk.io/errors"
	"github.com/indramaulanacode/nexora/x/exchange/types"
)

func (k msgServer) PlaceOrder(ctx context.Context, msg *types.MsgPlaceOrder) (*types.MsgPlaceOrderResponse, error) {
	if err := types.ValidatePlaceOrder(msg); err != nil {
		return nil, err
	}
	if _, err := k.addressCodec.StringToBytes(msg.Creator); err != nil {
		return nil, errorsmod.Wrap(types.ErrInvalidCreator, err.Error())
	}
	return nil, errorsmod.Wrap(types.ErrOrderNotReady, "persistent order book, matching and settlement are not implemented")
}
