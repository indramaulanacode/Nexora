/**
 * Primitive aliases. They document intent only; runtime validation lives in the
 * `@nexora/config` and `@nexora/blockchain-*` packages, never in types.
 */

/** Lowercase hex string, e.g. a SHA-256 digest or an Ed25519 key. */
export type HexString = string;

/**
 * Token amount in integer base units (see `NEXORA_TOKEN_DECIMALS`).
 * Floating point is never used for value accounting.
 */
export type BaseUnitAmount = bigint;

/** Transaction sequence number per account. Also an integer. */
export type Nonce = bigint;

/** Unix timestamp in whole seconds. */
export type TimestampSeconds = number;

/** `nex1...` account address derived from an Ed25519 public key. */
export type WalletAddress = string;

/** Stable identifier of a node within the network. */
export type NodeId = string;

/** Address of a peer, e.g. `ws://127.0.0.1:4102`. */
export type PeerAddress = string;
