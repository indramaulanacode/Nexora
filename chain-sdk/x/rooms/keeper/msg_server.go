package keeper

import "github.com/indramaulanacode/nexora/x/rooms/types"

type msgServer struct { Keeper }
func NewMsgServerImpl(k Keeper) types.MsgServer { return &msgServer{Keeper:k} }
var _ types.MsgServer = (*msgServer)(nil)
