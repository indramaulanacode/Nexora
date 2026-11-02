package rooms

import (
 "cosmossdk.io/core/address"
 "cosmossdk.io/core/appmodule"
 "cosmossdk.io/core/store"
 "cosmossdk.io/depinject"
 "cosmossdk.io/depinject/appconfig"
 "github.com/cosmos/cosmos-sdk/codec"
 "github.com/indramaulanacode/nexora/x/rooms/keeper"
 "github.com/indramaulanacode/nexora/x/rooms/types"
)

var _ depinject.OnePerModuleType = AppModule{}
func (AppModule) IsOnePerModuleType() {}
func init() { appconfig.Register(&types.Module{},appconfig.Provide(ProvideModule)) }

type ModuleInputs struct {
 depinject.In
 Config *types.Module
 StoreService store.KVStoreService
 Cdc codec.Codec
 AddressCodec address.Codec
}
type ModuleOutputs struct {
 depinject.Out
 RoomsKeeper keeper.Keeper
 Module appmodule.AppModule
}
func ProvideModule(in ModuleInputs) ModuleOutputs {
 k:=keeper.NewKeeper(in.StoreService,in.Cdc,in.AddressCodec)
 return ModuleOutputs{RoomsKeeper:k,Module:NewAppModule(in.Cdc,k)}
}
