package keeper

import (
 "context"
 "fmt"
 "cosmossdk.io/errors"
 sdk "github.com/cosmos/cosmos-sdk/types"
 "github.com/indramaulanacode/nexora/x/rooms/types"
)

func (m msgServer) CreateRoom(ctx context.Context, req *types.MsgCreateRoom) (*types.MsgCreateRoomResponse, error) {
 if req == nil { return nil, types.ErrInvalidRequest }
 if err := types.ValidateRoomID(req.RoomId); err != nil { return nil, err }
 if err := m.validateAddress(req.Creator); err != nil { return nil, err }
 if err := types.ValidateVisibility(req.Visibility, true); err != nil { return nil, err }
 exists, err := m.Rooms.Has(ctx, req.RoomId); if err != nil { return nil, err }; if exists { return nil, types.ErrRoomExists }
 visibility := req.Visibility
 if visibility == "" { visibility = "public" }
 room := types.Room{Id:req.RoomId, Owner:req.Creator, Revision:1, Visibility:visibility, Members:[]types.RoomMember{{Address:req.Creator, Role:"owner", JoinedHeight:uint64(sdk.UnwrapSDKContext(ctx).BlockHeight())}}}
 if err := m.Rooms.Set(ctx, req.RoomId, room); err != nil { return nil, err }
 return &types.MsgCreateRoomResponse{RoomId:req.RoomId}, nil
}

func (m msgServer) UpdateRoom(ctx context.Context, req *types.MsgUpdateRoom) (*types.MsgUpdateRoomResponse, error) {
 if req == nil { return nil, types.ErrInvalidRequest }
 if err := m.validateAddress(req.Creator); err != nil { return nil, err }
 room, err := m.Rooms.Get(ctx, req.RoomId); if err != nil { return nil, errors.Wrap(types.ErrRoomNotFound, req.RoomId) }
 if req.Creator != room.Owner && !hasRole(room, req.Creator, "admin") { return nil, types.ErrUnauthorized }
 room.Archived = req.Archived
 if req.Visibility != "" {
  if err := types.ValidateVisibility(req.Visibility, true); err != nil { return nil, err }
  room.Visibility = req.Visibility
 }
 if err := bumpRevision(&room); err != nil { return nil, err }
 if err := m.Rooms.Set(ctx, room.Id, room); err != nil { return nil, err }
 return &types.MsgUpdateRoomResponse{Revision:room.Revision}, nil
}

func (m msgServer) JoinRoom(ctx context.Context, req *types.MsgJoinRoom) (*types.MsgJoinRoomResponse, error) {
 if req == nil { return nil, types.ErrInvalidRequest }
 if err := m.validateAddress(req.Creator); err != nil { return nil, err }
 room, err := m.Rooms.Get(ctx, req.RoomId); if err != nil { return nil, errors.Wrap(types.ErrRoomNotFound, req.RoomId) }
 if room.Visibility == "private" { return nil, types.ErrUnauthorized }
 if room.Archived { return nil, types.ErrRoomArchived }
 if memberIndex(room, req.Creator) >= 0 { return nil, types.ErrMemberExists }
 room.Members = append(room.Members, types.RoomMember{Address:req.Creator, Role:"viewer", JoinedHeight:uint64(sdk.UnwrapSDKContext(ctx).BlockHeight())})
 if err := bumpRevision(&room); err != nil { return nil, err }
 return &types.MsgJoinRoomResponse{}, m.Rooms.Set(ctx, room.Id, room)
}

func (m msgServer) LeaveRoom(ctx context.Context, req *types.MsgLeaveRoom) (*types.MsgLeaveRoomResponse, error) {
 if req == nil { return nil, types.ErrInvalidRequest }
 if err := m.validateAddress(req.Creator); err != nil { return nil, err }
 room, err := m.Rooms.Get(ctx, req.RoomId); if err != nil { return nil, errors.Wrap(types.ErrRoomNotFound, req.RoomId) }
 i := memberIndex(room, req.Creator); if i < 0 { return nil, types.ErrMemberNotFound }
 if req.Creator == room.Owner { return nil, types.ErrOwnerOperation }
 room.Members = append(room.Members[:i], room.Members[i+1:]...); if err := bumpRevision(&room); err != nil { return nil, err }
 return &types.MsgLeaveRoomResponse{}, m.Rooms.Set(ctx, room.Id, room)
}

func (m msgServer) GrantRole(ctx context.Context, req *types.MsgGrantRole) (*types.MsgGrantRoleResponse, error) {
 if req == nil { return nil, types.ErrInvalidRequest }
 if err := m.validateAddress(req.Creator); err != nil { return nil, err }
 if err := types.ValidateRole(req.Role); err != nil { return nil, err }
 room, err := m.Rooms.Get(ctx, req.RoomId); if err != nil { return nil, errors.Wrap(types.ErrRoomNotFound, req.RoomId) }
 actorIsOwner := req.Creator == room.Owner
 actorIsAdmin := hasRole(room, req.Creator, "admin")
 if !actorIsOwner && !actorIsAdmin { return nil, types.ErrUnauthorized }
 if actorIsAdmin && req.Role == "admin" { return nil, types.ErrUnauthorized }
 if _, err := m.addressCodec.StringToBytes(req.Member); err != nil { return nil, errors.Wrap(types.ErrInvalidRequest, "invalid member address") }
 if req.Member == room.Owner { return nil, types.ErrOwnerOperation }
 i := memberIndex(room, req.Member)
 if i < 0 {
  room.Members = append(room.Members, types.RoomMember{Address:req.Member, Role:req.Role, JoinedHeight:uint64(sdk.UnwrapSDKContext(ctx).BlockHeight())})
 } else {
  if actorIsAdmin && room.Members[i].Role == "admin" { return nil, types.ErrUnauthorized }
  room.Members[i].Role = req.Role
 }
 if err := bumpRevision(&room); err != nil { return nil, err }
 return &types.MsgGrantRoleResponse{}, m.Rooms.Set(ctx, room.Id, room)
}

func (m msgServer) RevokeMember(ctx context.Context, req *types.MsgRevokeMember) (*types.MsgRevokeMemberResponse, error) {
 if req == nil { return nil, types.ErrInvalidRequest }
 if err := m.validateAddress(req.Creator); err != nil { return nil, err }
 if err := m.validateAddress(req.Member); err != nil { return nil, err }
 room, err := m.Rooms.Get(ctx, req.RoomId); if err != nil { return nil, errors.Wrap(types.ErrRoomNotFound, req.RoomId) }
 actorIsOwner := req.Creator == room.Owner
 actorIsAdmin := hasRole(room, req.Creator, "admin")
 if !actorIsOwner && !actorIsAdmin { return nil, types.ErrUnauthorized }
 if req.Member == room.Owner { return nil, types.ErrOwnerOperation }
 i := memberIndex(room, req.Member); if i < 0 { return nil, types.ErrMemberNotFound }
 if actorIsAdmin && room.Members[i].Role == "admin" { return nil, types.ErrUnauthorized }
 room.Members = append(room.Members[:i], room.Members[i+1:]...); if err := bumpRevision(&room); err != nil { return nil, err }
 return &types.MsgRevokeMemberResponse{}, m.Rooms.Set(ctx, room.Id, room)
}

func (m msgServer) AnchorContent(ctx context.Context, req *types.MsgAnchorContent) (*types.MsgAnchorContentResponse, error) {
 if req == nil { return nil, types.ErrInvalidRequest }
 if err := m.validateAddress(req.Creator); err != nil { return nil, err }
 if err := types.ValidateAnchor(req.ContentHash, req.ContentType); err != nil { return nil, err }
 room, err := m.Rooms.Get(ctx, req.RoomId); if err != nil { return nil, errors.Wrap(types.ErrRoomNotFound, req.RoomId) }
 if room.Archived { return nil, types.ErrRoomArchived }
 if !hasRole(room, req.Creator, "owner", "admin", "editor") { return nil, types.ErrUnauthorized }
 if room.Revision == ^uint64(0) { return nil, types.ErrInvalidRequest }
 if req.Revision != room.Revision+1 { return nil, fmt.Errorf("%w: expected revision %d", types.ErrInvalidRequest, room.Revision+1) }
 key := anchorKey(req.RoomId, req.Revision)
 exists, err := m.Anchors.Has(ctx, key); if err != nil { return nil, err }; if exists { return nil, types.ErrAnchorExists }
 height := uint64(sdk.UnwrapSDKContext(ctx).BlockHeight())
 anchor := types.ContentAnchor{RoomId:req.RoomId, Revision:req.Revision, ContentHash:req.ContentHash, ContentType:req.ContentType, Submitter:req.Creator, Height:height}
 if err := m.Anchors.Set(ctx, key, anchor); err != nil { return nil, err }
 room.Revision = req.Revision
 if err := m.Rooms.Set(ctx, room.Id, room); err != nil { return nil, err }
 return &types.MsgAnchorContentResponse{Height:height}, nil
}
