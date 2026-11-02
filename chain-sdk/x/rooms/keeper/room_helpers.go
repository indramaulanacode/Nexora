package keeper

import (
 "fmt"
 
 "github.com/indramaulanacode/nexora/x/rooms/types"
)

func anchorKey(roomID string, revision uint64) string { return fmt.Sprintf("%s/%020d", roomID, revision) }

func memberIndex(room types.Room, address string) int {
 for i, member := range room.Members { if member.Address == address { return i } }
 return -1
}
func hasRole(room types.Room, address string, roles ...string) bool {
 i := memberIndex(room, address); if i < 0 { return false }
 for _, role := range roles { if room.Members[i].Role == role { return true } }
 return false
}

func bumpRevision(room *types.Room) error {
 if room.Revision == ^uint64(0) { return types.ErrInvalidRequest }
 room.Revision++
 return nil
}

func (k Keeper) validateAddress(address string) error {
 if _, err := k.addressCodec.StringToBytes(address); err != nil { return fmt.Errorf("%w: invalid address: %v", types.ErrInvalidRequest, err) }
 return nil
}
