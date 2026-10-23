package keeper

import (
	"context"

	errorsmod "cosmossdk.io/errors"
	"github.com/indramaulanacode/nexora/x/exchange/types"
)

func (k msgServer) CancelOrder(ctx context.Context, msg *types.MsgCancelOrder) (*types.MsgCancelOrderResponse, error) {
	if err := types.ValidateCancelOrder(msg); err != nil {
		return nil, err
	}
	if _, err := k.addressCodec.StringToBytes(msg.Creator); err != nil {
		return nil, errorsmod.Wrap(types.ErrInvalidCreator, err.Error())
	}
	return nil, errorsmod.Wrap(types.ErrOrderNotReady, "persistent order ownership and cancellation are not implemented")
}
