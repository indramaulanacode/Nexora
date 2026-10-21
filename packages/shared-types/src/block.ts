import type { HexString, WalletAddress } from './primitives.js';
import type { Transaction } from './transaction.js';

/**
 * Wire/format version of a block. Included in the block-hash preimage.
 */
export const BLOCK_FORMAT_VERSION = 1;

/**
 * Consensus-relevant header fields. `Block.hash` is the SHA-256 digest of the
 * canonical encoding of exactly this object, so the header is hashable without
 * the (potentially large) transaction list.
 *
 * `nonce` is present for format compatibility but is always `0` in the
 * development consensus: there is no proof of work. See docs/consensus-limitations.md.
 */
export interface BlockHeader {
  readonly version: number;
  readonly height: number;
  readonly previousHash: HexString;
  /** Unix seconds at which the validator produced the block. */
  readonly timestamp: number;
  /** Merkle root over the transaction ids of this block. */
  readonly merkleRoot: HexString;
  /** Address of the validator authorized to produce the block. */
  readonly validator: WalletAddress;
  readonly nonce: number;
}

export interface Block {
  readonly header: BlockHeader;
  readonly transactions: readonly Transaction[];
  /** SHA-256 over the canonical `BlockHeader` encoding. */
  readonly hash: HexString;
}

/** Genesis blocks carry no transactions; the allocation is expressed via the state. */
export interface GenesisConfig {
  readonly chainId: string;
  /** Timestamp pinned in the dev genesis so the genesis hash is reproducible. */
  readonly timestamp: number;
  readonly validator: WalletAddress;
  /** Address -> base-unit amount. Total supply is the sum of these values. */
  readonly allocations: readonly GenesisAllocation[];
}

export interface GenesisAllocation {
  readonly address: WalletAddress;
  readonly amount: bigint;
}
