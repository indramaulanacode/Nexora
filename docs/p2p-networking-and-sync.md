# Nexora Core — P2P networking and synchronization

Describes `packages/blockchain-network/` as it exists and as it was **executed**: three real nodes on
`127.0.0.1:4101/4102/4103`, real WebSocket sockets, real restarts. Where the protocol stops short of
what a public network needs, that is stated rather than glossed over.

## What this package is

A gossip-and-sync layer over the Phase 2 validation rules and the Phase 3 file store. It owns
connections, message framing and the decision of _what to ask a peer for_. It owns **no consensus
rule of its own**: every block a peer sends goes through the same `validateAndApplyBlock` a locally
produced block goes through, and every transaction a peer relays goes through the same pool
validation a locally submitted one does.

```
packages/blockchain-network/src/
  protocol.ts    envelope codec, message types, handshake payload, address advertisement, decode limits
  transport.ts   `ws` server + client, one `WebSocketLink` per socket, size cap, event buffering
  peers.ts       connection table, identification, duplicate resolution, rate limit, dial/backoff state
  sync.ts        pure decisions: what to request, whether a received block may be applied
  node.ts        `NexoraNode` — wiring, message handlers, producer tick, status
  errors.ts      `NetworkError` codes and the protocol close codes
```

Dependency direction is unchanged: `blockchain-network → transaction-engine → blockchain-storage →
blockchain-core → blockchain-crypto → config → shared-types`. `blockchain-core` still performs no I/O.

## Wire format

Envelope: `{ protocolVersion, type, senderId, sentAt, payload }`, UTF-8 JSON in a **text** WebSocket
frame. `PROTOCOL_VERSION = 'nexora-p2p/0.1'`.

| Type            | Payload                                     | Purpose                                                            |
| --------------- | ------------------------------------------- | ------------------------------------------------------------------ |
| `handshake`     | peer identity (nodeId, chainId, host, port) | sent by both sides the moment a socket attaches                    |
| `handshake-ack` | the acking node's **own** identity          | confirms the introduction; never an echo of the peer's payload     |
| `status`        | height + latest block hash + chain id       | announced on connect and after every applied block                 |
| `transactions`  | array of transactions                       | relay of pending transactions                                      |
| `block`         | one full block                              | propagation of a produced or applied block                         |
| `get-blocks`    | `fromHeight`, `toHeight`                    | request for a bounded page of blocks                               |
| `blocks`        | array of blocks, in height order            | the answer to `get-blocks`                                         |
| `peers`         | array of `ws://host:port` strings           | address advertisement, capped at `MAX_NETWORK_PEER_ADVERTISEMENTS` |

Decoding is defensive by construction: `maxPayload` on the socket, a byte cap in the codec, a
strict schema per message type, unknown fields ignored, unknown message types rejected, and a
**binary** frame is reported as an empty string so the codec rejects it (protocol violation, peer
disconnected) instead of producing `[object Object]` garbage.

Limits live in `@nexora/config`: `MAX_NETWORK_MESSAGE_BYTES` (4 MiB),
`MAX_NETWORK_BLOCKS_PER_MESSAGE` (64), `MAX_NETWORK_TRANSACTIONS_PER_MESSAGE` (1 000, the block
limit), `MAX_NETWORK_PEER_ADVERTISEMENTS` (16), `MAX_PEER_CONNECTIONS` (24) and
`MAX_MESSAGES_PER_SECOND_PER_PEER` (200).

## Connection lifecycle

1. **Attach.** Either side of a socket wraps it in a `WebSocketLink` (`in/<remote>:<port>` or
   `out/<address>`) and registers it with the `PeerRegistry`. A link is admitted unless the table is
   full (`tooManyPeers`) — nothing else is known about the peer yet.
2. **Symmetric introduction.** Both sides send `handshake` immediately. Events that arrive before the
   node has attached its handlers are **buffered and replayed** by the link: the peer's handshake can
   land in the same tick as the dial's `open`, and dropping it would deadlock the handshake.
3. **Identify.** A `handshake` or `handshake-ack` naming a node id establishes the peer, after three
   checks: not this node's own id (`self_connection`), the same chain id (`chain_mismatch`), and not a
   second connection to a node id already in the table. One validated introduction per direction is
   the whole confirmation available, because **node identity is not authenticated yet** — see
   _What this is not_.
4. **Acknowledge and announce.** The accepting side answers with its own `handshake-ack`, then a
   `status`, then its `peers` list. The other side answers `status` on the ack.
5. **Resolve duplicates.** When two nodes dial each other simultaneously there are two sockets between
   them, and both ends must keep the _same_ one. The rule is computed from node ids, not from local
   preference: **the node with the smaller id keeps the connection it dialled, the larger one keeps the
   connection it accepted.** The loser is closed with `4002 duplicatePeer`.
6. **Detach.** A close detaches the link. For a dialled link the close code decides the bookkeeping:
   `duplicatePeer` clears the retry backoff (it was not a failure), anything else is recorded as a
   failed dial and backed off. The address itself is never forgotten — while a connection to that peer
   lasts, `candidateAddresses()` excludes it, and once no connection remains the peer is dialable again.

Close codes in use: `4001` protocol/chain mismatch, `1008` policy violation (bad message, rate
flood, invalid block), `1009` message too large, `1001` shutdown, `4002` duplicate connection,
`4003` peer table full.

## Dialling and backoff

Configured peers (`NEXORA_P2P_PEERS`) and advertised ones are held in one "discovered" set. A
maintenance tick (`retryIntervalMs`, default 1 s) dials every address that is

- not this node's own advertised address,
- not the label of a link this node already dialled,
- not the advertised address of any connected peer,
- and not inside its backoff window.

Backoff is `1 s, 2 s, 4 s …` capped at `30 s` (`RETRY_BASE_MS`/`RETRY_MAX_MS`), reset on a successful
dial. A dial is asynchronous, so the target is not in the peer table while the attempt is in flight;
a `dialing` set prevents two passes from opening two sockets to the same peer (this was a real defect:
the log showed the same address dialled twice inside one tick).

The advertised address is `ws://<bindHost>:<p2pPort as observed on the socket>` and is explicitly
**reported, not verified** — it is only used to avoid redundant dials, never as an authority. Nodes
started on port `0` rebuild their identity, handshake payload and registry after `listen()` resolves,
so a peer is never told the port `0`.

## Rate limiting and abuse resistance

Per peer, a fixed one-second window of `MAX_MESSAGES_PER_SECOND_PER_PEER`; exceeding it disconnects
the peer with `1008` (silently throttling would let a flooding peer keep the socket and keep producing
work). Messages that decode but cannot be used are counted per peer and exposed in `status()` as
`rejectedMessages`; oversized frames and undecodable frames terminate the connection. Every handler
runs on **one serialized queue per node**, so a peer cannot interleave itself between a status update
and the block request it triggered.

## Synchronization decisions (`sync.ts`)

All three functions are pure and unit-tested; the node cannot invent a rule at runtime.

- `planPeerSync(local, remote)` → `in-sync` | `behind` (request one bounded page starting at
  `local.height + 1`) | `peer-behind` (this node announces; the peer asks) | **`fork`** when the
  heights match but the head hashes do not.
- `decideIngestion(local, block)` → `apply` only for a block at `local.height + 1` whose
  `previousHash` is the local head hash. `already-have` is benign; `gap` triggers a request for the
  missing range; anything else at the head height is a `fork`.
- `planBlockResponse(local, request)` serves heights in `[1, local.height]`, one bounded page, and
  **never genesis** (both sides are configured with the same genesis).

A refused block never changes ledger state. A block that passes framing but fails validation gets the
sender disconnected (the spec's "reject invalid blocks, even from a connected peer", plus the local
policy that a peer sending one is either misconfigured or trying to make this node diverge).

## What this is not

- **No fork choice rule and no reorganization.** Same height, different hash → the node records
  `syncStalled` with both hashes and applies nothing. There is no "longest chain" or "heaviest chain"
  winner here, because picking between two valid heads is agreement, and agreement is not implemented
  (see `docs/consensus-limitations.md`).
- **No node authentication.** `nodeId` is a claim. `NodeIdentity.nodePublicKey` is `null` and there is
  no signature over the handshake, so any peer can name itself `node-1`. Duplicate resolution and the
  self-connection check therefore depend on that claim being honest.
- **No transport security.** `ws://` on `127.0.0.1` only; no `wss://`, no certificate handling, no
  peer allowlist. This is development-loopback infrastructure, not a public relay.
- **No eclipse or sybil resistance.** A peer table of 24 connections is a cap, not a defence: an
  attacker that can supply many addresses with the same advertised host:port shape can fill it.
- **No peer persistence.** The peer table and the discovered set are memory only; a restart re-reads
  `NEXORA_P2P_PEERS` and re-learns the rest from advertisements.
- **No request/response correlation.** `blocks` answers the outstanding request without a nonce, so a
  misbehaving peer can push blocks that are refused as gaps or forks. They are validated before
  anything is applied, which is the actual protection.

## Running and verifying it

```bash
# three nodes on the documented ports, each with its own data directory
NEXORA_NODE_ID=1 NEXORA_P2P_PORT=4101 NEXORA_P2P_PEERS=ws://127.0.0.1:4102,ws://127.0.0.1:4103 npm run dev:node
NEXORA_NODE_ID=2 NEXORA_P2P_PORT=4102 NEXORA_P2P_PEERS=ws://127.0.0.1:4101,ws://127.0.0.1:4103 npm run dev:node
NEXORA_NODE_ID=3 NEXORA_P2P_PORT=4103 NEXORA_P2P_PEERS=ws://127.0.0.1:4101,ws://127.0.0.1:4102 npm run dev:node

npm run smoke:network   # three nodes on 4101-4103: mesh, relay, produce, apply, restart, catch up
npm run test:network    # protocol/peers/sync unit tests + the three-node integration suite
```

`npm run smoke:network` printed, from a real run: three listeners, "each node has two established
peers", a head shared at height 1, identical balances on all three nodes, `0.0000004 NEX` burned, and
a restarted node-3 that reopened its directory at height 1, was 3 blocks behind and caught up to height
4 with 3 blocks applied from peers. SIGINT closes peers with `1001` and releases the store lock.

The suite that produced those numbers is `tests/integration/network.test.ts`; its refusal cases are
deliberately adversarial (a raw `ws` peer on a different chain id, a handshake naming the node itself,
a forged block relayed by a connected peer, a flooding peer, a re-relayed transaction, a binary frame),
and each asserts the connection is _dropped_ — not that the bad data was politely ignored.
