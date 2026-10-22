import { GENESIS_HEIGHT, MAX_NETWORK_BLOCKS_PER_MESSAGE } from '@nexora/config';
import type { Block, NetworkGetBlocksPayload } from '@nexora/shared-types';

/** What this node knows about its own chain, as reported to peers. */
export interface ChainView {
  readonly height: number;
  readonly latestBlockHash: string;
}

export type PeerSyncPlan =
  /** Same height and same head hash: nothing to do. */
  | { readonly kind: 'in-sync' }
  /** This node is behind and should ask for `request`. */
  | { readonly kind: 'behind'; readonly request: NetworkGetBlocksPayload }
  /** The peer is behind; it will ask, because this node announced its status. */
  | { readonly kind: 'peer-behind' }
  /**
   * Same height, different head hash. There is **no** fork choice rule in this
   * prototype, so this is reported and nothing is applied (docs/consensus-limitations.md).
   */
  | { readonly kind: 'fork'; readonly localHash: string; readonly remoteHash: string };

/**
 * Decides what to do with a peer's status. Pure: no I/O, no state, so the decision is
 * testable and the node cannot invent a rule at runtime.
 */
export function planPeerSync(local: ChainView, remote: ChainView): PeerSyncPlan {
  if (remote.height === local.height) {
    return remote.latestBlockHash === local.latestBlockHash
      ? { kind: 'in-sync' }
      : { kind: 'fork', localHash: local.latestBlockHash, remoteHash: remote.latestBlockHash };
  }
  if (remote.height < local.height) return { kind: 'peer-behind' };
  return {
    kind: 'behind',
    request: {
      fromHeight: local.height + 1,
      // One bounded page: a peer that is far ahead is caught up over several round trips
      // rather than in one message the transport may refuse to deliver.
      toHeight: Math.min(remote.height, local.height + MAX_NETWORK_BLOCKS_PER_MESSAGE)
    }
  };
}

export type IngestDecision =
  /** Extends the local head exactly: validate and apply it. */
  | { readonly kind: 'apply' }
  /** The local chain already covers this height: a benign duplicate announcement. */
  | { readonly kind: 'already-have'; readonly reason: string }
  /** Occupies the head height with a different hash: no reorg rule exists, so it stops. */
  | { readonly kind: 'fork'; readonly reason: string }
  /** Skips heights this node does not have yet: request the missing range instead. */
  | { readonly kind: 'gap'; readonly reason: string };

/**
 * Whether one received block may be applied to the local chain.
 *
 * Only a block at `local.height + 1` whose `previousHash` is the local head hash extends
 * the chain. Anything else is refused: this node never reorganizes, because choosing
 * between two valid heads is agreement, and agreement is not implemented here.
 */
export function decideIngestion(local: ChainView, block: Block): IngestDecision {
  const { height, previousHash } = block.header;
  if (height <= local.height) {
    return {
      kind: 'already-have',
      reason: `block at height ${height} is at or below the local height ${local.height}`
    };
  }
  if (height > local.height + 1) {
    return {
      kind: 'gap',
      reason: `block is at height ${height} but this node needs height ${local.height + 1} first`
    };
  }
  if (previousHash !== local.latestBlockHash) {
    return {
      kind: 'fork',
      reason: `block at height ${height} builds on ${previousHash}, not on the local head ${local.latestBlockHash}`
    };
  }
  return { kind: 'apply' };
}

/**
 * Heights a `get-blocks` request can actually be served from this node's store:
 * within `[1, localHeight]` (genesis is never sent, it is configured identically on both
 * sides) and at most one bounded page.
 */
export function planBlockResponse(local: ChainView, request: NetworkGetBlocksPayload): number[] {
  const fromHeight = Math.max(request.fromHeight, GENESIS_HEIGHT + 1);
  const toHeight = Math.min(request.toHeight, local.height);
  const heights: number[] = [];
  for (
    let height = fromHeight;
    height <= toHeight && heights.length < MAX_NETWORK_BLOCKS_PER_MESSAGE;
    height += 1
  ) {
    heights.push(height);
  }
  return heights;
}
