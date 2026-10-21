import type {
  Account,
  Block,
  BlockHeader,
  BlockchainState,
  GenesisAllocation,
  GenesisConfig
} from '@nexora/shared-types';
import { BLOCK_FORMAT_VERSION } from '@nexora/shared-types';
import { EMPTY_MERKLE_ROOT, isValidAddress, sealBlock } from '@nexora/blockchain-crypto';
import { GENESIS_HEIGHT, GENESIS_TIMESTAMP } from '@nexora/config';
import {
  DEV_ACCOUNT_LABELS,
  DEV_GENESIS_TOKENS,
  devAccount,
  tokensToBaseUnits
} from './dev-accounts.js';
import { createChainParams, type ChainParams } from './params.js';

/** The genesis block has no parent; this sentinel stands in for one. */
export const GENESIS_PREVIOUS_HASH = '0'.repeat(64);

export class GenesisError extends Error {
  constructor(reason: string) {
    super(`invalid genesis configuration: ${reason}`);
    this.name = 'GenesisError';
  }
}

/** Validates a genesis allocation list before any state is built from it. */
export function assertGenesisConfigValid(genesis: GenesisConfig): void {
  if (genesis.chainId.trim() === '') throw new GenesisError('chainId must not be empty');
  if (!Number.isInteger(genesis.timestamp) || genesis.timestamp <= 0) {
    throw new GenesisError('timestamp must be a positive integer number of seconds');
  }
  if (!isValidAddress(genesis.validator)) {
    throw new GenesisError(`validator "${genesis.validator}" is not a valid address`);
  }
  if (genesis.allocations.length === 0)
    throw new GenesisError('at least one allocation is required');

  const seen = new Set<string>();
  for (const allocation of genesis.allocations) {
    if (!isValidAddress(allocation.address)) {
      throw new GenesisError(`allocation address "${allocation.address}" is not valid`);
    }
    if (seen.has(allocation.address))
      throw new GenesisError(`duplicate address ${allocation.address}`);
    seen.add(allocation.address);
    if (allocation.amount <= 0n) {
      throw new GenesisError(`allocation for ${allocation.address} must be a positive amount`);
    }
  }
}

export function genesisTotalSupplyBaseUnits(allocations: readonly GenesisAllocation[]): bigint {
  return allocations.reduce((total, allocation) => total + allocation.amount, 0n);
}

/**
 * Builds the genesis block *and* the matching ledger state in one step, so the
 * genesis hash and the genesis balances cannot drift apart. Transfers never mint:
 * this is the only place base units enter the system.
 */
export function createGenesis(params: ChainParams): {
  readonly block: Block;
  readonly state: BlockchainState;
} {
  assertGenesisConfigValid(params.genesis);

  const header: BlockHeader = {
    version: BLOCK_FORMAT_VERSION,
    height: GENESIS_HEIGHT,
    previousHash: GENESIS_PREVIOUS_HASH,
    timestamp: params.genesis.timestamp,
    merkleRoot: EMPTY_MERKLE_ROOT,
    validator: params.genesis.validator,
    nonce: 0
  };
  const block = sealBlock(header, []);

  const accounts = new Map<string, Account>();
  for (const allocation of params.genesis.allocations) {
    accounts.set(allocation.address, {
      address: allocation.address,
      balance: allocation.amount,
      nonce: 0n
    });
  }

  if (params.feeMode === 'validator' && params.feeRecipient !== null) {
    // A validator-fee chain needs the recipient to exist, otherwise fees would
    // silently create accounts during block application.
    if (!accounts.has(params.feeRecipient)) {
      accounts.set(params.feeRecipient, { address: params.feeRecipient, balance: 0n, nonce: 0n });
    }
  }

  const state: BlockchainState = {
    chainId: params.chainId,
    height: GENESIS_HEIGHT,
    latestBlockHash: block.hash,
    accounts,
    includedTransactionIds: new Set<string>(),
    totalSupplyBaseUnits: genesisTotalSupplyBaseUnits(params.genesis.allocations),
    burnedFeesBaseUnits: 0n,
    feeMode: params.feeMode,
    feeRecipient: params.feeRecipient
  };

  assertSupplyInvariant(state);
  return { block, state };
}

/**
 * Supply invariant: base units are neither created nor destroyed by transfers.
 * With `feeMode: 'burn'` the difference is recorded as burned; with
 * `feeMode: 'validator'` every unit stays inside the account set.
 *
 * Returns `null` when the invariant holds, otherwise a diagnostic message.
 */
export function supplyInvariantViolation(state: BlockchainState): string | null {
  const balanceTotal = [...state.accounts.values()].reduce(
    (total, account) => total + account.balance,
    0n
  );
  if (balanceTotal + state.burnedFeesBaseUnits === state.totalSupplyBaseUnits) return null;
  return `balances ${balanceTotal} + burned ${state.burnedFeesBaseUnits} !== supply ${state.totalSupplyBaseUnits}`;
}

export function assertSupplyInvariant(state: BlockchainState): void {
  const violation = supplyInvariantViolation(state);
  if (violation !== null) {
    throw new GenesisError(`supply invariant violated: ${violation}`);
  }
}

export interface DevChainParamsOptions {
  readonly chainId?: string;
  readonly tokenDecimals?: number;
  readonly genesisTimestamp?: number;
  /** Fee destination. `burn` (default) keeps the dev ledger simple. */
  readonly feeMode?: 'burn' | 'validator';
  readonly feeRecipient?: string | null;
  readonly allocations?: readonly GenesisAllocation[];
}

/**
 * Default development chain parameters: deterministic accounts, pinned genesis
 * timestamp, single authorized validator, fee burning.
 *
 * This is a *simulation*, not consensus: see docs/consensus-limitations.md.
 */
export function createDevChainParams(options: DevChainParamsOptions = {}): ChainParams {
  const decimals = options.tokenDecimals ?? 8;
  const validator = devAccount(DEV_ACCOUNT_LABELS.validator);
  const allocations: readonly GenesisAllocation[] =
    options.allocations ??
    (Object.entries(DEV_GENESIS_TOKENS) as [keyof typeof DEV_GENESIS_TOKENS, number][]).map(
      ([label, tokens]) => ({
        address: devAccount(label).address,
        amount: tokensToBaseUnits(tokens, decimals)
      })
    );

  const genesis: GenesisConfig = {
    chainId: options.chainId ?? 'nexora-dev-1',
    timestamp: options.genesisTimestamp ?? GENESIS_TIMESTAMP,
    validator: validator.address,
    allocations
  };

  return createChainParams({
    chainId: genesis.chainId,
    validators: [validator.address],
    tokenDecimals: decimals,
    feeMode: options.feeMode ?? 'burn',
    feeRecipient: options.feeRecipient ?? null,
    genesis
  });
}
