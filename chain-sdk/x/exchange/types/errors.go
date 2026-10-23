package types

// DONTCOVER

import (
	"cosmossdk.io/errors"
)

// x/exchange module sentinel errors
var (
	ErrInvalidSigner  = errors.Register(ModuleName, 1100, "expected gov account as only signer for proposal message")
	ErrInvalidCreator = errors.Register(ModuleName, 1101, "invalid creator address")
	ErrInvalidOrder   = errors.Register(ModuleName, 1102, "invalid order message")
	ErrOrderNotReady  = errors.Register(ModuleName, 1103, "order processing is not implemented")
)
