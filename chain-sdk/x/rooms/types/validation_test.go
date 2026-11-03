package types

import (
 "strings"
 "testing"
 "github.com/stretchr/testify/require"
)

func TestValidateRoomID(t *testing.T) {
 require.NoError(t, ValidateRoomID("room_001"))
 require.Error(t, ValidateRoomID("ab"))
 require.Error(t, ValidateRoomID("room/one"))
}
func TestValidateRole(t *testing.T) {
 require.NoError(t, ValidateRole("admin"))
 require.NoError(t, ValidateRole("editor"))
 require.NoError(t, ValidateRole("viewer"))
 require.Error(t, ValidateRole("owner"))
 require.Error(t, ValidateRole("superuser"))
}
func TestValidateAnchor(t *testing.T) {
 hash:=strings.Repeat("a",64)
 require.NoError(t, ValidateAnchor(hash,"document"))
 require.NoError(t, ValidateAnchor(hash,"board"))
 require.Error(t, ValidateAnchor(strings.ToUpper(hash),"document"))
 require.Error(t, ValidateAnchor(hash,"image"))
}
func TestGenesisValidate(t *testing.T) {
 gs:=GenesisState{Rooms:[]Room{{Id:"room_001",Owner:"nex1owner",Revision:1,Members:[]RoomMember{{Address:"nex1owner",Role:"owner"}}}}}
 require.NoError(t,gs.Validate())
 gs.Rooms=append(gs.Rooms,gs.Rooms[0])
 require.ErrorIs(t,gs.Validate(),ErrRoomExists)
}
