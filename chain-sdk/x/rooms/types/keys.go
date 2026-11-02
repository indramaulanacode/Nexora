package types

import "cosmossdk.io/collections"

const (
 ModuleName = "rooms"
 StoreKey = ModuleName
)

var (
 RoomsKey = collections.NewPrefix(0)
 AnchorsKey = collections.NewPrefix(1)
)
