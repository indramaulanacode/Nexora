package keeper

import (
 "context"
 "sort"
 "strconv"

 "cosmossdk.io/errors"
 sdkquery "github.com/cosmos/cosmos-sdk/types/query"
 "github.com/indramaulanacode/nexora/x/rooms/types"
)

type queryServer struct { k Keeper }
func NewQueryServerImpl(k Keeper) types.QueryServer { return queryServer{k:k} }
var _ types.QueryServer = queryServer{}

func (q queryServer) Room(ctx context.Context, req *types.QueryRoomRequest) (*types.QueryRoomResponse, error) {
 if req == nil { return nil, types.ErrInvalidRequest }
 room, err := q.k.Rooms.Get(ctx, req.RoomId)
 if err != nil { return nil, errors.Wrap(types.ErrRoomNotFound, req.RoomId) }
 return &types.QueryRoomResponse{Room:&room}, nil
}
func (q queryServer) Member(ctx context.Context, req *types.QueryMemberRequest) (*types.QueryMemberResponse, error) {
 if req == nil { return nil, types.ErrInvalidRequest }
 room, err := q.k.Rooms.Get(ctx, req.RoomId)
 if err != nil { return nil, errors.Wrap(types.ErrRoomNotFound, req.RoomId) }
 i := memberIndex(room, req.Address)
 if i < 0 { return nil, types.ErrMemberNotFound }
 member := room.Members[i]
 return &types.QueryMemberResponse{Member:&member}, nil
}
func pageBounds(total int, page *sdkquery.PageRequest) (int,int,*sdkquery.PageResponse) {
 offset, limit := uint64(0), uint64(100)
 if page != nil {
  offset = page.Offset
  if len(page.Key) > 0 { if parsed, err := strconv.ParseUint(string(page.Key),10,64); err == nil { offset = parsed } }
  if page.Limit > 0 { limit = page.Limit }
 }
 if limit > 200 { limit = 200 }
 start := int(offset); if start > total { start = total }
 end := start + int(limit); if end > total { end = total }
 return start,end,&sdkquery.PageResponse{NextKey:[]byte(nil), Total:uint64(total)}
}
func (q queryServer) Members(ctx context.Context, req *types.QueryMembersRequest) (*types.QueryMembersResponse, error) {
 if req == nil { return nil, types.ErrInvalidRequest }
 room, err := q.k.Rooms.Get(ctx, req.RoomId)
 if err != nil { return nil, errors.Wrap(types.ErrRoomNotFound, req.RoomId) }
 members := append([]types.RoomMember(nil), room.Members...)
 sort.Slice(members, func(i,j int) bool { return members[i].Address < members[j].Address })
 start,end,resp := pageBounds(len(members), req.Pagination)
 out := make([]*types.RoomMember,0,end-start)
 for i:=start;i<end;i++ { member:=members[i]; out=append(out,&member) }
 resp.NextKey = nil
 if end < len(members) { resp.NextKey = []byte(strconv.Itoa(end)) }
 return &types.QueryMembersResponse{Members:out, Pagination:resp}, nil
}
func (q queryServer) ContentAnchors(ctx context.Context, req *types.QueryContentAnchorsRequest) (*types.QueryContentAnchorsResponse, error) {
 if req == nil { return nil, types.ErrInvalidRequest }
 if _, err := q.k.Rooms.Get(ctx, req.RoomId); err != nil { return nil, errors.Wrap(types.ErrRoomNotFound, req.RoomId) }
 anchors := make([]types.ContentAnchor,0)
 if err := q.k.Anchors.Walk(ctx, nil, func(_ string, anchor types.ContentAnchor) (bool,error) {
  if anchor.RoomId == req.RoomId { anchors=append(anchors,anchor) }; return false,nil
 }); err != nil { return nil, err }
 sort.Slice(anchors,func(i,j int) bool { return anchors[i].Revision < anchors[j].Revision })
 start,end,resp := pageBounds(len(anchors), req.Pagination)
 out:=make([]*types.ContentAnchor,0,end-start)
 for i:=start;i<end;i++ { anchor:=anchors[i]; out=append(out,&anchor) }
 if end < len(anchors) { resp.NextKey=[]byte(strconv.Itoa(end)) }
 return &types.QueryContentAnchorsResponse{Anchors:out,Pagination:resp},nil
}
