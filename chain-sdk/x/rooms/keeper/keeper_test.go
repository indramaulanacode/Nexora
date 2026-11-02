package keeper_test

import (
 "testing"
 "bytes"

 storetypes "cosmossdk.io/store/types"
 addresscodec "github.com/cosmos/cosmos-sdk/codec/address"
 "github.com/cosmos/cosmos-sdk/runtime"
 "github.com/cosmos/cosmos-sdk/testutil"
 sdk "github.com/cosmos/cosmos-sdk/types"
 moduletestutil "github.com/cosmos/cosmos-sdk/types/module/testutil"
 "github.com/indramaulanacode/nexora/x/rooms/keeper"
 roomsmod "github.com/indramaulanacode/nexora/x/rooms/module"
 "github.com/indramaulanacode/nexora/x/rooms/types"
 "github.com/stretchr/testify/require"
)

func setup(t *testing.T) (sdk.Context, keeper.Keeper, string, string) {
 t.Helper()
 encCfg:=moduletestutil.MakeTestEncodingConfig(roomsmod.AppModule{})
 addrCodec:=addresscodec.NewBech32Codec(sdk.GetConfig().GetBech32AccountAddrPrefix())
 key:=storetypes.NewKVStoreKey(types.StoreKey)
 ctx:=testutil.DefaultContextWithDB(t,key,storetypes.NewTransientStoreKey("rooms_test")).Ctx
 k:=keeper.NewKeeper(runtime.NewKVStoreService(key),encCfg.Codec,addrCodec)
 owner:=sdk.AccAddress(bytes.Repeat([]byte{1},20)).String()
 member:=sdk.AccAddress(bytes.Repeat([]byte{2},20)).String()
 return ctx,k,owner,member
}

func TestRoomLifecycleAndAnchor(t *testing.T) {
 ctx,k,owner,member:=setup(t)
 msg:=keeper.NewMsgServerImpl(k)
 created,err:=msg.CreateRoom(ctx,&types.MsgCreateRoom{Creator:owner,RoomId:"room_001"})
 require.NoError(t,err); require.Equal(t,"room_001",created.RoomId)
 _,err=msg.JoinRoom(ctx,&types.MsgJoinRoom{Creator:member,RoomId:"room_001"})
 require.NoError(t,err)
 _,err=msg.GrantRole(ctx,&types.MsgGrantRole{Creator:owner,RoomId:"room_001",Member:member,Role:"editor"})
 require.NoError(t,err)
 invited:=sdk.AccAddress(bytes.Repeat([]byte{3},20)).String()
 _,err=msg.GrantRole(ctx,&types.MsgGrantRole{Creator:owner,RoomId:"room_001",Member:invited,Role:"viewer"})
 require.NoError(t,err)
 _,err=msg.AnchorContent(ctx,&types.MsgAnchorContent{Creator:member,RoomId:"room_001",Revision:5,ContentHash:"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",ContentType:"document"})
 require.NoError(t,err)
 room,err:=k.Rooms.Get(ctx,"room_001")
 require.NoError(t,err); require.Equal(t,uint64(5),room.Revision)
 anchors,err:=k.Anchors.Get(ctx,"room_001/00000000000000000005")
 require.NoError(t,err); require.Equal(t,member,anchors.Submitter)
}

func TestOwnerCannotLeaveOrLoseOwnerRole(t *testing.T) {
 ctx,k,owner,member:=setup(t)
 msg:=keeper.NewMsgServerImpl(k)
 _,err:=msg.CreateRoom(ctx,&types.MsgCreateRoom{Creator:owner,RoomId:"room_002"}); require.NoError(t,err)
 _,err=msg.LeaveRoom(ctx,&types.MsgLeaveRoom{Creator:owner,RoomId:"room_002"}); require.ErrorIs(t,err,types.ErrOwnerOperation)
 _,err=msg.GrantRole(ctx,&types.MsgGrantRole{Creator:owner,RoomId:"room_002",Member:owner,Role:"editor"}); require.ErrorIs(t,err,types.ErrOwnerOperation)
 _,err=msg.JoinRoom(ctx,&types.MsgJoinRoom{Creator:member,RoomId:"room_002"}); require.NoError(t,err)
}
