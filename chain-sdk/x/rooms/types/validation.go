package types

import (
 "fmt"
 "regexp"
 
)

var (
 roomIDPattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$`)
 hashPattern = regexp.MustCompile(`^[0-9a-f]{64}$`)
 allowedRoles = map[string]bool{"owner":true,"admin":true,"editor":true,"viewer":true}
)

func ValidateRoomID(id string) error {
 if !roomIDPattern.MatchString(id) { return fmt.Errorf("%w: room_id must be 3-64 ASCII letters, digits, hyphens or underscores", ErrInvalidRequest) }
 return nil
}
func ValidateRole(role string) error {
 if !allowedRoles[role] || role == "owner" { return fmt.Errorf("%w: role must be admin, editor, or viewer", ErrInvalidRequest) }
 return nil
}
func ValidateAnchor(hash, contentType string) error {
 if !hashPattern.MatchString(hash) { return fmt.Errorf("%w: content_hash must be a lowercase SHA-256 hex digest", ErrInvalidRequest) }
 switch contentType { case "document", "board": default: return fmt.Errorf("%w: content_type must be document or board", ErrInvalidRequest) }
 return nil
}

// ValidateVisibility checks room visibility. When allowEmpty is true, an empty
// value is accepted for legacy state and means "public".
func ValidateVisibility(visibility string, allowEmpty bool) error {
 switch visibility {
 case "public", "private":
  return nil
 case "":
  if allowEmpty { return nil }
 }
 return fmt.Errorf("%w: visibility must be exactly public or private", ErrInvalidRequest)
}
func (gs GenesisState) Validate() error {
 seenRooms := map[string]bool{}
 roomRevisions := map[string]uint64{}
 for _, room := range gs.Rooms {
  if err := ValidateRoomID(room.Id); err != nil { return err }
  if seenRooms[room.Id] { return fmt.Errorf("%w: duplicate room %s", ErrRoomExists, room.Id) }
  seenRooms[room.Id] = true
  roomRevisions[room.Id] = room.Revision
  if room.Revision == 0 { return fmt.Errorf("%w: room %s revision must be positive", ErrInvalidRequest, room.Id) }
  if err := ValidateVisibility(room.Visibility, true); err != nil { return err }
  if room.Owner == "" || len(room.Members) == 0 { return fmt.Errorf("%w: room %s has no owner or members", ErrInvalidRequest, room.Id) }
  owners := 0
  seenMembers := map[string]bool{}
  for _, member := range room.Members {
   if member.Address == "" || seenMembers[member.Address] || !allowedRoles[member.Role] { return fmt.Errorf("%w: invalid member in room %s", ErrInvalidRequest, room.Id) }
   seenMembers[member.Address] = true
   if member.Role == "owner" && member.Address == room.Owner { owners++ } else if member.Role == "owner" { return fmt.Errorf("%w: room %s has a non-owner owner role", ErrInvalidRequest, room.Id) }
  }
  if owners != 1 { return fmt.Errorf("%w: room %s must have exactly one owner member", ErrInvalidRequest, room.Id) }
 }
 seenAnchors := map[string]bool{}
 for _, anchor := range gs.Anchors {
  if !seenRooms[anchor.RoomId] { return fmt.Errorf("%w: anchor references unknown room %s", ErrInvalidRequest, anchor.RoomId) }
  if anchor.Revision == 0 || anchor.Revision > roomRevisions[anchor.RoomId] || anchor.Submitter == "" { return fmt.Errorf("%w: invalid anchor revision or submitter", ErrInvalidRequest) }
  if err := ValidateAnchor(anchor.ContentHash, anchor.ContentType); err != nil { return err }
  key := fmt.Sprintf("%s/%d", anchor.RoomId, anchor.Revision)
  if seenAnchors[key] { return fmt.Errorf("%w: duplicate anchor %s", ErrAnchorExists, key) }
  seenAnchors[key] = true
 }
 return nil
}
