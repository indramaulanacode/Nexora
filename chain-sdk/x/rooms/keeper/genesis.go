package keeper

import (
 "context"
 "fmt"
 "github.com/indramaulanacode/nexora/x/rooms/types"
)

func (k Keeper) InitGenesis(ctx context.Context, gs types.GenesisState) error {
 if err := gs.Validate(); err != nil { return err }
 for _, room := range gs.Rooms {
  if err := k.validateAddress(room.Owner); err != nil { return err }
  for _, member := range room.Members { if err := k.validateAddress(member.Address); err != nil { return err } }
  if room.Visibility == "" { room.Visibility = "public" }
  if err := k.Rooms.Set(ctx, room.Id, room); err != nil { return err }
 }
 for _, anchor := range gs.Anchors {
  if err := k.validateAddress(anchor.Submitter); err != nil { return err }
  key := anchorKey(anchor.RoomId, anchor.Revision)
  if err := k.Anchors.Set(ctx, key, anchor); err != nil { return err }
 }
 return nil
}

func (k Keeper) ExportGenesis(ctx context.Context) (*types.GenesisState, error) {
 gs := types.DefaultGenesis()
 if err := k.Rooms.Walk(ctx, nil, func(id string, room types.Room) (bool, error) {
  gs.Rooms = append(gs.Rooms, room); return false, nil
 }); err != nil { return nil, fmt.Errorf("export rooms: %w", err) }
 if err := k.Anchors.Walk(ctx, nil, func(_ string, anchor types.ContentAnchor) (bool, error) {
  gs.Anchors = append(gs.Anchors, anchor); return false, nil
 }); err != nil { return nil, fmt.Errorf("export room anchors: %w", err) }
 return gs, nil
}
