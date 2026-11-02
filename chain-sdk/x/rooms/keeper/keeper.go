package keeper

import (
 "fmt"
 "cosmossdk.io/collections"
 "cosmossdk.io/core/address"
 corestore "cosmossdk.io/core/store"
 "github.com/cosmos/cosmos-sdk/codec"
 "github.com/indramaulanacode/nexora/x/rooms/types"
)

type Keeper struct {
 Schema collections.Schema
 Rooms collections.Map[string, types.Room]
 Anchors collections.Map[string, types.ContentAnchor]
 addressCodec address.Codec
}

func NewKeeper(storeService corestore.KVStoreService, cdc codec.Codec, addressCodec address.Codec) Keeper {
 sb := collections.NewSchemaBuilder(storeService)
 k := Keeper{
  addressCodec: addressCodec,
  Rooms: collections.NewMap(sb, types.RoomsKey, "rooms", collections.StringKey, codec.CollValue[types.Room](cdc)),
  Anchors: collections.NewMap(sb, types.AnchorsKey, "content_anchors", collections.StringKey, codec.CollValue[types.ContentAnchor](cdc)),
 }
 schema, err := sb.Build()
 if err != nil { panic(fmt.Sprintf("failed to build rooms collections schema: %v", err)) }
 k.Schema = schema
 return k
}
