# Nexora Rooms SDK Module

The x/rooms module stores a minimal on-chain room registry. It does not store room titles, descriptions, document bytes, board data, email addresses, or other private content.

## On-chain data

- Room ID, owner address, revision, archive flag, and member addresses/roles.
- Content anchors containing a SHA-256 digest, content type, submitter address, and block height.
- Content bytes remain off-chain. Clients must verify the digest against the content they retrieve from their own storage.

## Transactions

| Message       | Authorization      | Effect                                                                  |
| ------------- | ------------------ | ----------------------------------------------------------------------- |
| CreateRoom    | Creator            | Creates a room; creator becomes owner                                   |
| UpdateRoom    | Owner              | Archives or unarchives the room                                         |
| JoinRoom      | Creator            | Joins an active room as viewer                                          |
| LeaveRoom     | Creator            | Leaves unless creator is the owner                                      |
| GrantRole     | Owner              | Adds a member or assigns admin, editor, or viewer to an existing member |
| RevokeMember  | Owner              | Removes a member other than the owner                                   |
| AnchorContent | Owner/admin/editor | Anchors a document or board digest at the next room revision            |

The owner role cannot be granted through GrantRole or removed through RevokeMember.

## Queries

- Room: room record and member list.
- Members: paginated members.
- Member: one member record.
- ContentAnchors: paginated content digests for a room.

## Determinism and privacy

All state transitions are deterministic and use Cosmos SDK context/store APIs. The module does not use wall-clock time, random values, network calls, or floating-point arithmetic. Content is never uploaded to chain storage by this module.

Room IDs are restricted to 3–64 ASCII letters, digits, underscores, and hyphens. Content hashes must be lowercase 64-character SHA-256 hex strings. Content types are limited to document and board.

## Development checks

From chain-sdk/:

```bash
go test ./x/rooms/...
go test ./app/...
go test ./...
```

Before merging, verify protobuf generation is reproducible, the full Go test suite passes, and a fresh-genesis/restart test confirms room and anchor state export/import. This module implementation is not a mainnet security review.

## Known contract integration gate

The current protobuf contract branch has public/private visibility fields in the .proto schema, but the committed generated Go structs have not yet been regenerated to include those fields. Consequently this implementation does not enforce private-room visibility. Run the pinned protobuf generation workflow, commit the generated files, and add visibility validation plus private-room admission checks before treating the module as complete.
