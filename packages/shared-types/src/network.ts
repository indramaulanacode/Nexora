import type { NodeId, PeerAddress, TimestampSeconds, WalletAddress } from './primitives.js';

/**
 * P2P protocol version. Peers with a different value are disconnected during the
 * handshake (implemented in Phase 4).
 */
export const PROTOCOL_VERSION = 'nexora-p2p/0.1';

/**
 * Message kinds exchanged between nodes.
 * Phase 1 defines the envelope only; the payload schemas are validated in Phase 4.
 */
export type NetworkMessageType =
  | 'handshake'
  | 'handshake-ack'
  | 'status'
  | 'transactions'
  | 'block'
  | 'get-blocks'
  | 'blocks'
  | 'peers';

export interface NodeIdentity {
  readonly nodeId: NodeId;
  readonly chainId: string;
  readonly protocolVersion: string;
  readonly bindHost: string;
  readonly p2pPort: number;
  readonly peers: readonly PeerAddress[];
  /** Reserved for the Phase 4 node key; `null` until node authentication exists. */
  readonly nodePublicKey: string | null;
}

/** Envelope for every P2P message. `payload` is validated per `type` before use. */
export interface NetworkMessage<Payload = unknown> {
  readonly protocolVersion: string;
  readonly type: NetworkMessageType;
  readonly senderId: NodeId;
  readonly sentAt: TimestampSeconds;
  readonly payload: Payload;
}

/** Payload of `status`: lets a peer decide whether the chain is behind. */
export interface NetworkStatusPayload {
  readonly height: number;
  readonly latestBlockHash: string;
  readonly chainId: string;
}

/** Payload of `get-blocks`: inclusive height range request. */
export interface NetworkGetBlocksPayload {
  readonly fromHeight: number;
  readonly toHeight: number;
}

/**
 * Consensus state as observed by a node.
 *
 * `mode` and `finality` are deliberately narrow: the prototype uses a single
 * authorized validator and provides no Byzantine fault tolerance and no
 * probabilistic or economic finality. Do not extend these literals without
 * implementing and testing the corresponding properties.
 */
export interface ConsensusState {
  readonly mode: 'single-validator-dev';
  readonly finality: 'none-dev';
  readonly chainId: string;
  readonly protocolVersion: string;
  /** Addresses allowed to produce blocks. Empty or multi-entry sets are unsupported today. */
  readonly validators: readonly WalletAddress[];
  readonly height: number;
  readonly round: number;
}
