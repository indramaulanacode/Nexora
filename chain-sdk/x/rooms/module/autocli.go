package rooms

import (
 autocliv1 "cosmossdk.io/api/cosmos/autocli/v1"
 "github.com/indramaulanacode/nexora/x/rooms/types"
)

func (am AppModule) AutoCLIOptions() *autocliv1.ModuleOptions {
 return &autocliv1.ModuleOptions{
  Query:&autocliv1.ServiceCommandDescriptor{Service:types.Query_serviceDesc.ServiceName,RpcCommandOptions:[]*autocliv1.RpcCommandOptions{
   {RpcMethod:"Room",Use:"room [room-id]",Short:"Show a room"},
   {RpcMethod:"Members",Use:"members [room-id]",Short:"List room members"},
   {RpcMethod:"Member",Use:"member [room-id] [address]",Short:"Show a room member"},
   {RpcMethod:"ContentAnchors",Use:"content-anchors [room-id]",Short:"List content anchors"},
  }},
  Tx:&autocliv1.ServiceCommandDescriptor{Service:types.Msg_serviceDesc.ServiceName,EnhanceCustomCommand:true,RpcCommandOptions:[]*autocliv1.RpcCommandOptions{
   {RpcMethod:"CreateRoom",Use:"create-room [room-id]",Short:"Create a room",PositionalArgs:[]*autocliv1.PositionalArgDescriptor{{ProtoField:"room_id"}}},
   {RpcMethod:"UpdateRoom",Use:"update-room [room-id] [archived]",Short:"Archive or unarchive a room",PositionalArgs:[]*autocliv1.PositionalArgDescriptor{{ProtoField:"room_id"},{ProtoField:"archived"}}},
   {RpcMethod:"JoinRoom",Use:"join-room [room-id]",Short:"Join a room",PositionalArgs:[]*autocliv1.PositionalArgDescriptor{{ProtoField:"room_id"}}},
   {RpcMethod:"LeaveRoom",Use:"leave-room [room-id]",Short:"Leave a room",PositionalArgs:[]*autocliv1.PositionalArgDescriptor{{ProtoField:"room_id"}}},
   {RpcMethod:"GrantRole",Use:"grant-role [room-id] [member] [role]",Short:"Grant a room role",PositionalArgs:[]*autocliv1.PositionalArgDescriptor{{ProtoField:"room_id"},{ProtoField:"member"},{ProtoField:"role"}}},
   {RpcMethod:"RevokeMember",Use:"revoke-member [room-id] [member]",Short:"Revoke a room member",PositionalArgs:[]*autocliv1.PositionalArgDescriptor{{ProtoField:"room_id"},{ProtoField:"member"}}},
   {RpcMethod:"AnchorContent",Use:"anchor-content [room-id] [revision] [content-hash] [content-type]",Short:"Anchor a content digest",PositionalArgs:[]*autocliv1.PositionalArgDescriptor{{ProtoField:"room_id"},{ProtoField:"revision"},{ProtoField:"content_hash"},{ProtoField:"content_type"}}},
  }},
 }
}
