import type { BaseUnitAmount, HexString, Nonce, WalletAddress } from './primitives.js';
import type { ChainErrorCode } from './errors.js';
import type { Block } from './block.js';

/**
 * Ledger account. `nonce` is the sequence number the *next* transaction must use;
 * a transaction with `nonce !== account.nonce` is rejected.
 */
export interface Account {
  readonly address: WalletAddress;
  readonly balance: BaseUnitAmount;
  readonly nonce: Nonce;
}

/**
 * How fees leave circulation.
 * - `burn`: fees are removed from supply and tracked in `burnedFeesBaseUnits`.
 * - `validator`: fees are credited to `feeRecipient`.
 */
export type FeeMode = 'burn' | 'validator';

/**
 * Full ledger state derived by applying blocks in order.
 *
 * `includedTransactionIds` exists so duplicate transactions are rejected even across
 * blocks. The storage layer keeps it in memory and rebuilds it by replaying the
 * append-only block log, rather than writing out every id it can already derive.
 */
export interface BlockchainState {
  readonly chainId: string;
  /** Height of the last applied block (0 for the genesis block). */
  readonly height: number;
  readonly latestBlockHash: HexString;
  readonly accounts: ReadonlyMap<WalletAddress, Account>;
  readonly includedTransactionIds: ReadonlySet<HexString>;
  /** Fixed at genesis. Transfers never mint. */
  readonly totalSupplyBaseUnits: BaseUnitAmount;
  readonly burnedFeesBaseUnits: BaseUnitAmount;
  readonly feeMode: FeeMode;
  readonly feeRecipient: WalletAddress | null;
}

/** Summary used by `/api/v1/blockchain/status` in Phase 6. */
export interface BlockchainStatus {
  readonly chainId: string;
  readonly height: number;
  readonly latestBlockHash: HexString;
  readonly accountCount: number;
  readonly totalSupplyBaseUnits: BaseUnitAmount;
  readonly burnedFeesBaseUnits: BaseUnitAmount;
}

/** Result of the `validateBlock` + `applyBlock` pair. */
export type BlockApplyResult =
  | { readonly valid: true; readonly state: BlockchainState; readonly block: Block }
  | { readonly valid: false; readonly reason: ChainErrorCode; readonly message: string };
