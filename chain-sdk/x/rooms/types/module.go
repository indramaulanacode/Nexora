package types

import (
 "github.com/cosmos/gogoproto/proto"
)

// Module is the empty depinject configuration for x/rooms.
type Module struct{}
func (*Module) Reset() {}
func (*Module) String() string { return "{}" }
func (*Module) ProtoMessage() {}
func init() { proto.RegisterType((*Module)(nil), "nexora.rooms.module.v1.Module") }
