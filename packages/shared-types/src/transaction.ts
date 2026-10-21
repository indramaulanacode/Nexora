import type {
  BaseUnitAmount,
  HexString,
  Nonce,
  TimestampSeconds,
  WalletAddress
} from './primitives.js';

/**
 * Wire/format version of a transaction. Included in the transaction-id hash so a
 * future format change cannot silently reinterpret old transactions.
 */
export const TRANSACTION_FORMAT_VERSION = 1;

/**
 * Maximum length of the optional `data` memo field, in UTF-8 bytes.
 * Enforced by validation, not by the type.
 */
export const MAX_TRANSACTION_DATA_BYTES = 256;

/**
 * A signed Nexora transfer of `NEX` base units.
 *
 * `from` is *not* proof of ownership: a node only accepts the sender once the
 * signature verifies against `publicKey` and `publicKey` hashes to `from`.
 */
export interface Transaction {
  /** Deterministic id: SHA-256 over the canonical, unsigned payload. */
  readonly id: HexString;
  /** Format version, see `TRANSACTION_FORMAT_VERSION`. */
  readonly version: number;
  /** Chains are replay-isolated by this field: a tx signed for chain A is invalid on chain B. */
  readonly chainId: string;
  readonly from: WalletAddress;
  readonly to: WalletAddress;
  /** Transferred value in integer base units. Must be positive. */
  readonly amount: BaseUnitAmount;
  /** Fee in integer base units, paid by the sender. */
  readonly fee: BaseUnitAmount;
  /** Strict per-account sequence number (equal to the account nonce at execution time). */
  readonly nonce: Nonce;
  /** Optional memo, `''` when absent. Capped by `MAX_TRANSACTION_DATA_BYTES`. */
  readonly data: string;
  /** Hex-encoded 32-byte Ed25519 public key of the sender. */
  readonly publicKey: HexString;
  /** Hex-encoded 64-byte Ed25519 signature over the canonical unsigned payload. */
  readonly signature: HexString;
}

/** Fields a wallet signs. Derived from `Transaction` so the two cannot drift apart. */
export type UnsignedTransaction = Omit<Transaction, 'id' | 'signature'>;

/** What a client may submit to the network: an unsigned transaction awaiting a signature. */
export type TransactionInput = Omit<Transaction, 'id' | 'signature' | 'version'> & {
  readonly version?: number;
};

/** Lifecycle states reported by the API and explorer. */
export type TransactionStatus = 'pending' | 'confirmed' | 'failed';

/**
 * Stored view of a transaction for indexes, the API and the explorer.
 * `confirmations` is only meaningful once the block is part of the canonical chain.
 */
export interface TransactionRecord {
  readonly transaction: Transaction;
  readonly status: TransactionStatus;
  /** Block height that included the transaction, or `null` while pending/failed. */
  readonly blockHeight: number | null;
  readonly blockHash: HexString | null;
  readonly includedAt: TimestampSeconds | null;
  /** Present when `status === 'failed'`: machine-readable rejection code. */
  readonly failureReason: string | null;
}
