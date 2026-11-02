package types

func DefaultGenesis() *GenesisState { return &GenesisState{Rooms: []Room{}, Anchors: []ContentAnchor{}} }
