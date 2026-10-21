import type { BaseUnitAmount, WalletAddress } from './primitives.js';

/**
 * Machine-readable rejection codes shared by the core rules, the Phase 6 API and
 * the Phase 7 exchange. Stable strings: changing one is a breaking change.
 */
export type ChainErrorCode =
  | 'schema_invalid'
  | 'chain_id_mismatch'
  | 'address_invalid'
  | 'amount_not_positive'
  | 'fee_negative'
  | 'fee_below_minimum'
  | 'data_too_large'
  | 'public_key_invalid'
  | 'signature_invalid'
  | 'transaction_id_mismatch'
  | 'sender_address_mismatch'
  | 'unknown_sender'
  | 'nonce_mismatch'
  | 'duplicate_transaction'
  | 'insufficient_balance'
  | 'block_version_mismatch'
  | 'block_height_mismatch'
  | 'block_previous_hash_mismatch'
  | 'block_hash_mismatch'
  | 'block_timestamp_invalid'
  | 'block_merkle_root_mismatch'
  | 'block_validator_unauthorized'
  | 'block_transaction_limit_exceeded'
  | 'block_transaction_invalid'
  | 'supply_invariant_violated';

/** Structured failure returned by every validation function (never a thrown string). */
export interface ValidationError {
  readonly code: ChainErrorCode;
  readonly message: string;
}

/** Discriminated validation result. */
export type ValidationResult<T> =
  | { readonly valid: true; readonly value: T }
  | { readonly valid: false; readonly code: ChainErrorCode; readonly message: string };

/** Balance snapshot used by wallet and explorer views. */
export interface AccountBalance {
  readonly address: WalletAddress;
  readonly balance: BaseUnitAmount;
  readonly nonce: bigint;
}
