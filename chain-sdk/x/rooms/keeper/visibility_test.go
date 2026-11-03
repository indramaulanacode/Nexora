package keeper_test

import (
	"testing"

	"github.com/indramaulanacode/nexora/x/rooms/keeper"
	"github.com/indramaulanacode/nexora/x/rooms/types"
	"github.com/stretchr/testify/require"
)

func TestRoomVisibilityAndPrivateInvitations(t *testing.T) {
	ctx, k, owner, member := setup(t)
	msg := keeper.NewMsgServerImpl(k)

	resp, err := msg.CreateRoom(ctx, &types.MsgCreateRoom{
		Creator:    owner,
		RoomId:     "room_private",
		Visibility: "private",
	})
	require.NoError(t, err)
	require.Equal(t, "room_private", resp.RoomId)

	room, err := k.Rooms.Get(ctx, "room_private")
	require.NoError(t, err)
	require.Equal(t, "private", room.Visibility)

	// Public self-join is not allowed on private rooms.
	_, err = msg.JoinRoom(ctx, &types.MsgJoinRoom{Creator: member, RoomId: "room_private"})
	require.ErrorIs(t, err, types.ErrUnauthorized)

	// Owner/admin invitation is the admission path for private rooms.
	_, err = msg.GrantRole(ctx, &types.MsgGrantRole{
		Creator: owner,
		RoomId:  "room_private",
		Member:  member,
		Role:    "editor",
	})
	require.NoError(t, err)

	got, err := k.Rooms.Get(ctx, "room_private")
	require.NoError(t, err)
	require.True(t, hasMemberRole(got, member, "editor"))

	// Invalid visibility is rejected.
	_, err = msg.CreateRoom(ctx, &types.MsgCreateRoom{
		Creator:    owner,
		RoomId:     "room_bad_visibility",
		Visibility: "secret",
	})
	require.Error(t, err)

	// Empty visibility defaults to public.
	_, err = msg.CreateRoom(ctx, &types.MsgCreateRoom{
		Creator: owner,
		RoomId: "room_public",
	})
	require.NoError(t, err)
	publicRoom, err := k.Rooms.Get(ctx, "room_public")
	require.NoError(t, err)
	require.Equal(t, "public", publicRoom.Visibility)

	// UpdateRoom can change visibility.
	_, err = msg.UpdateRoom(ctx, &types.MsgUpdateRoom{
		Creator:    owner,
		RoomId:     "room_public",
		Archived:   false,
		Visibility: "private",
	})
	require.NoError(t, err)
	updated, err := k.Rooms.Get(ctx, "room_public")
	require.NoError(t, err)
	require.Equal(t, "private", updated.Visibility)
}

func hasMemberRole(room types.Room, address, role string) bool {
	for _, m := range room.Members {
		if m.Address == address && m.Role == role {
			return true
		}
	}
	return false
}