package types

import "cosmossdk.io/errors"

var (
 ErrRoomNotFound = errors.Register(ModuleName, 1, "room not found")
 ErrRoomExists = errors.Register(ModuleName, 2, "room already exists")
 ErrUnauthorized = errors.Register(ModuleName, 3, "unauthorized room operation")
 ErrInvalidRequest = errors.Register(ModuleName, 4, "invalid rooms request")
 ErrMemberExists = errors.Register(ModuleName, 5, "member already exists")
 ErrMemberNotFound = errors.Register(ModuleName, 6, "room member not found")
 ErrRoomArchived = errors.Register(ModuleName, 7, "room is archived")
 ErrOwnerOperation = errors.Register(ModuleName, 8, "operation is not allowed for the room owner")
 ErrAnchorExists = errors.Register(ModuleName, 9, "content revision already anchored")
)
