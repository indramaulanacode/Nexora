import type { FeeMode, GenesisConfig, WalletAddress } from '@nexora/shared-types';
import { isValidAddress } from '@nexora/blockchain-crypto';
import {
  MAX_FUTURE_BLOCK_SECONDS,
  MAX_TRANSACTIONS_PER_BLOCK,
  MIN_FEE_BASE_UNITS
} from '@nexora/config';

/**
 * The complete set of rules a node needs to validate this chain. Everything a
 * consensus decision depends on is here and explicit: no hidden globals, so two
 * nodes configured identically will always reach identical conclusions.
 */
export interface ChainParams {
  readonly chainId: string;
  readonly tokenTicker: string;
  readonly tokenDecimals: number;
  /** Addresses authorized to produce blocks. Must contain at least one entry. */
  readonly validators: readonly WalletAddress[];
  readonly feeMode: FeeMode;
  /** Required when `feeMode` is `validator`; must be `null` for `burn`. */
  readonly feeRecipient: WalletAddress | null;
  readonly minFeeBaseUnits: bigint;
  readonly maxTransactionsPerBlock: number;
  readonly maxFutureBlockSeconds: number;
  readonly maxTransactionDataBytes: number;
  readonly genesis: GenesisConfig;
}

/** Minimum shape callers must provide; the rest falls back to documented defaults. */
export interface ChainParamsInput {
  readonly chainId: string;
  readonly validators: readonly WalletAddress[];
  readonly genesis: GenesisConfig;
  readonly tokenTicker?: string;
  readonly tokenDecimals?: number;
  readonly feeMode?: FeeMode;
  readonly feeRecipient?: WalletAddress | null;
  readonly minFeeBaseUnits?: bigint;
  readonly maxTransactionsPerBlock?: number;
  readonly maxFutureBlockSeconds?: number;
  readonly maxTransactionDataBytes?: number;
}

export class ChainParamsError extends Error {
  constructor(reason: string) {
    super(`invalid chain parameters: ${reason}`);
    this.name = 'ChainParamsError';
  }
}

export function createChainParams(input: ChainParamsInput): ChainParams {
  if (input.chainId.trim() === '') throw new ChainParamsError('chainId must not be empty');
  if (input.validators.length === 0)
    throw new ChainParamsError('at least one validator is required');
  for (const validator of input.validators) {
    if (!isValidAddress(validator))
      throw new ChainParamsError(`validator "${validator}" is not a valid address`);
  }
  const feeMode = input.feeMode ?? 'burn';
  const feeRecipient = input.feeRecipient ?? null;
  if (feeMode === 'validator' && feeRecipient === null) {
    throw new ChainParamsError('feeMode "validator" requires a feeRecipient');
  }
  if (feeMode === 'burn' && feeRecipient !== null) {
    throw new ChainParamsError('feeMode "burn" requires feeRecipient to be null');
  }
  if (feeRecipient !== null && !isValidAddress(feeRecipient)) {
    throw new ChainParamsError(`fee recipient "${feeRecipient}" is not a valid address`);
  }
  const minFee = input.minFeeBaseUnits ?? MIN_FEE_BASE_UNITS;
  if (minFee < 0n) throw new ChainParamsError('minFeeBaseUnits must not be negative');
  if (input.genesis.allocations.length === 0) {
    throw new ChainParamsError('genesis must allocate at least one account');
  }

  return {
    chainId: input.chainId,
    tokenTicker: input.tokenTicker ?? 'NEX',
    tokenDecimals: input.tokenDecimals ?? 8,
    validators: [...new Set(input.validators)],
    feeMode,
    feeRecipient,
    minFeeBaseUnits: minFee,
    maxTransactionsPerBlock: input.maxTransactionsPerBlock ?? MAX_TRANSACTIONS_PER_BLOCK,
    maxFutureBlockSeconds: input.maxFutureBlockSeconds ?? MAX_FUTURE_BLOCK_SECONDS,
    maxTransactionDataBytes: input.maxTransactionDataBytes ?? 256,
    genesis: input.genesis
  };
}
