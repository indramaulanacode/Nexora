# Nexora x/rooms protobuf contract

**Milestone: schema definition only.** The protobuf files under `chain-sdk/proto/nexora/rooms/v1/` define the intended transaction, query, and genesis API. They do not yet constitute a registered or executable Cosmos SDK module.

## State model

- `Room`: opaque room ID, owner chain address, revision, archived flag, and members.
- `RoomMember`: public Cosmos address, bounded role, and join height.
- `ContentAnchor`: room ID, revision, SHA-256 digest, non-sensitive content type, submitter, and block height.

The module must reject room IDs that are not canonical opaque identifiers, invalid bech32 addresses, duplicate members, unsupported roles, malformed hashes, zero revisions, and unauthorized state transitions.

## Transactions

- `MsgCreateRoom`: creator becomes owner.
- `MsgUpdateRoom`: owner/admin may update the archived state; increment room revision.
- `MsgJoinRoom` / `MsgLeaveRoom`: self-service membership changes subject to room status.
- `MsgGrantRole`: owner/admin may grant only roles they are allowed to grant.
- `MsgRevokeMember`: owner/admin may revoke a member; owner cannot revoke themself or transfer ownership through this method.
- `MsgAnchorContent`: authorized editor/admin/owner records a digest for a strictly increasing revision.

All authorization checks must run in the deterministic keeper/message server, not only in Rooms' HTTP backend. The message signer is the transaction creator; keeper logic must compare that signer against the room owner/member state.

## Queries

- `Room`: read a single room.
- `Members`: paginated room membership.
- `Member`: read one member.
- `ContentAnchors`: paginated content digest history.

## Privacy and cost constraints

Only opaque room IDs, public wallet addresses, role IDs, status/revision metadata, and content digests belong on-chain. Never add room names, user profile data, emails, chat messages, document/board bodies, media, file bytes, or secrets to these messages or events. Public membership metadata is still visible; private Rooms content must remain off-chain.

## Remaining implementation work

1. Generate Go code from these proto definitions using the pinned Ignite/Buf toolchain.
2. Implement collections-backed keeper state, message server, query server, genesis import/export, module wiring, and events.
3. Add validation and authorization tests, including unauthorized role changes, owner protections, duplicate/replay behavior, malformed hashes, and pagination.
4. Register the module in `chain-sdk/app/app_config.go` and test app initialization.
5. Run `go test ./...`, `go build ./...`, local node genesis/start, and multi-validator tests before claiming it is usable.

Until those steps are complete, Rooms must not use this schema as a production authorization source.
