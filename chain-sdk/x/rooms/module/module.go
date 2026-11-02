package rooms

import (
 "context"
 "encoding/json"
 "fmt"

 "cosmossdk.io/core/appmodule"
 "github.com/cosmos/cosmos-sdk/client"
 "github.com/cosmos/cosmos-sdk/codec"
 codectypes "github.com/cosmos/cosmos-sdk/codec/types"
 sdk "github.com/cosmos/cosmos-sdk/types"
 "github.com/cosmos/cosmos-sdk/types/module"
 "github.com/grpc-ecosystem/grpc-gateway/runtime"
 "google.golang.org/grpc"

 "github.com/indramaulanacode/nexora/x/rooms/keeper"
 "github.com/indramaulanacode/nexora/x/rooms/types"
)

var (
 _ module.AppModuleBasic = (*AppModule)(nil)
 _ module.AppModule = (*AppModule)(nil)
 _ module.HasGenesis = (*AppModule)(nil)
 _ appmodule.AppModule = (*AppModule)(nil)
 _ appmodule.HasBeginBlocker = (*AppModule)(nil)
 _ appmodule.HasEndBlocker = (*AppModule)(nil)
)

type AppModule struct { cdc codec.Codec; keeper keeper.Keeper }
func NewAppModule(cdc codec.Codec, k keeper.Keeper) AppModule { return AppModule{cdc:cdc,keeper:k} }
func (AppModule) IsAppModule() {}
func (AppModule) Name() string { return types.ModuleName }
func (AppModule) RegisterLegacyAminoCodec(*codec.LegacyAmino) {}
func (AppModule) RegisterInterfaces(reg codectypes.InterfaceRegistry) { types.RegisterInterfaces(reg) }
func (AppModule) RegisterGRPCGatewayRoutes(clientCtx client.Context, mux *runtime.ServeMux) {
 if err:=types.RegisterQueryHandlerClient(clientCtx.CmdContext,mux,types.NewQueryClient(clientCtx)); err!=nil { panic(err) }
}
func (am AppModule) RegisterServices(reg grpc.ServiceRegistrar) error {
 types.RegisterMsgServer(reg,keeper.NewMsgServerImpl(am.keeper))
 types.RegisterQueryServer(reg,keeper.NewQueryServerImpl(am.keeper))
 return nil
}
func (am AppModule) DefaultGenesis(codec.JSONCodec) json.RawMessage { return am.cdc.MustMarshalJSON(types.DefaultGenesis()) }
func (am AppModule) ValidateGenesis(_ codec.JSONCodec,_ client.TxEncodingConfig,bz json.RawMessage) error {
 var gs types.GenesisState
 if err:=am.cdc.UnmarshalJSON(bz,&gs); err!=nil { return fmt.Errorf("unmarshal rooms genesis: %w",err) }
 return gs.Validate()
}
func (am AppModule) InitGenesis(ctx sdk.Context,_ codec.JSONCodec,bz json.RawMessage) {
 var gs types.GenesisState
 if err:=am.cdc.UnmarshalJSON(bz,&gs); err!=nil { panic(fmt.Errorf("unmarshal rooms genesis: %w",err)) }
 if err:=am.keeper.InitGenesis(ctx,gs); err!=nil { panic(fmt.Errorf("initialize rooms genesis: %w",err)) }
}
func (am AppModule) ExportGenesis(ctx sdk.Context,_ codec.JSONCodec) json.RawMessage {
 gs,err:=am.keeper.ExportGenesis(ctx); if err!=nil { panic(err) }
 bz,err:=am.cdc.MarshalJSON(gs); if err!=nil { panic(err) }; return bz
}
func (AppModule) ConsensusVersion() uint64 { return 1 }
func (AppModule) BeginBlock(context.Context) error { return nil }
func (AppModule) EndBlock(context.Context) error { return nil }
