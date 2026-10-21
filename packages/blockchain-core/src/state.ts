import type {
  Account,
  Block,
  BlockApplyResult,
  BlockchainState,
  BlockchainStatus,
  ChainErrorCode,
  Transaction,
  ValidationResult
} from '@nexora/shared-types';
import { GENESIS_HEIGHT } from '@nexora/config';
import { validateBlock, type BlockValidationContext } from './block.js';
import { supplyInvariantViolation } from './genesis.js';
import type { ChainParams } from './params.js';

function fail(code: ChainErrorCode, message: string): ValidationResult<never> {
  return { valid: false, code, message };
}

/** Reads one account without ever creating it. */
export function findAccount(state: BlockchainState, address: string): Account | null {
  return state.accounts.get(address) ?? null;
}

/** A credit to an unknown address materializes that account with a zero balance. */
function credit(accounts: Map<string, Account>, address: string, amount: bigint): void {
  const existing = accounts.get(address);
  const balance = (existing?.balance ?? 0n) + amount;
  accounts.set(address, {
    address,
    balance,
    nonce: existing?.nonce ?? 0n
  });
}

/**
 * Applies every transaction of an already-validated block to the ledger state.
 *
 * The transition is all-or-nothing: the function works on a copy and returns the new
 * state only when every transaction succeeded and the supply invariant still holds.
 * A rejected block therefore leaves the caller's state byte-for-byte unchanged, which
 * is what makes a replayed or duplicated block harmless.
 */
export function applyBlock(
  block: Block,
  state: BlockchainState,
  params: ChainParams
): ValidationResult<BlockchainState> {
  if (state.chainId !== params.chainId) {
    return fail('schema_invalid', `state belongs to chain "${state.chainId}"`);
  }
  if (block.header.height === GENESIS_HEIGHT) {
    return fail(
      'block_height_mismatch',
      'the genesis block is materialized by createGenesis, never by applyBlock'
    );
  }
  if (block.header.height !== state.height + 1) {
    return fail(
      'block_height_mismatch',
      `expected height ${state.height + 1}, got ${block.header.height}`
    );
  }
  if (block.header.previousHash !== state.latestBlockHash) {
    return fail('block_previous_hash_mismatch', 'block does not extend the state being updated');
  }

  const accounts = new Map(state.accounts);
  const includedTransactionIds = new Set(state.includedTransactionIds);
  let burnedFeesBaseUnits = state.burnedFeesBaseUnits;

  for (const [index, transaction] of block.transactions.entries()) {
    // Checked before anything is applied: replayed transactions must fail on their
    // id, not incidentally on a nonce that the earlier application already advanced.
    if (includedTransactionIds.has(transaction.id)) {
      return fail('duplicate_transaction', `transaction ${transaction.id} is already on chain`);
    }
    const applied = applyTransaction({
      transaction,
      index,
      accounts,
      burnedFeesBaseUnits,
      params
    });
    if (!applied.valid) return fail(applied.code, applied.message);
    burnedFeesBaseUnits = applied.burnedFeesBaseUnits;
    includedTransactionIds.add(transaction.id);
  }

  const next: BlockchainState = {
    chainId: state.chainId,
    height: block.header.height,
    latestBlockHash: block.hash,
    accounts,
    includedTransactionIds,
    totalSupplyBaseUnits: state.totalSupplyBaseUnits,
    burnedFeesBaseUnits,
    feeMode: state.feeMode,
    feeRecipient: state.feeRecipient
  };

  const violation = supplyInvariantViolation(next);
  if (violation !== null) {
    return fail('supply_invariant_violated', violation);
  }
  return { valid: true, value: next };
}

interface ApplyTransactionInput {
  readonly transaction: Transaction;
  readonly index: number;
  readonly accounts: Map<string, Account>;
  readonly burnedFeesBaseUnits: bigint;
  readonly params: ChainParams;
}

type ApplyTransactionResult =
  | { readonly valid: true; readonly burnedFeesBaseUnits: bigint }
  | { readonly valid: false; readonly code: ChainErrorCode; readonly message: string };

/**
 * State-dependent rules for a single transaction, executed in block order. Nonces
 * advance strictly one per transaction, so a block containing the same sender twice is
 * only valid when the second transaction carries the incremented nonce.
 */
function applyTransaction(input: ApplyTransactionInput): ApplyTransactionResult {
  const { transaction, index, accounts, params } = input;
  const at = (message: string) =>
    ({
      valid: false,
      code: 'block_transaction_invalid',
      message: `transaction ${index}: ${message}`
    }) as const;

  const sender = accounts.get(transaction.from);
  if (sender === undefined) {
    return at(`sender ${transaction.from} has no ledger account`);
  }
  if (transaction.nonce !== sender.nonce) {
    return at(`expected nonce ${sender.nonce} for ${transaction.from}, got ${transaction.nonce}`);
  }
  const cost = transaction.amount + transaction.fee;
  if (cost > sender.balance) {
    return at(`${transaction.from} needs ${cost} base units but holds ${sender.balance}`);
  }

  accounts.set(transaction.from, {
    ...sender,
    balance: sender.balance - cost,
    nonce: sender.nonce + 1n
  });
  credit(accounts, transaction.to, transaction.amount);

  if (transaction.fee > 0n) {
    if (params.feeMode === 'burn') {
      return { valid: true, burnedFeesBaseUnits: input.burnedFeesBaseUnits + transaction.fee };
    }
    if (params.feeRecipient === null) {
      return at('feeMode is "validator" but no fee recipient is configured');
    }
    credit(accounts, params.feeRecipient, transaction.fee);
  }
  return { valid: true, burnedFeesBaseUnits: input.burnedFeesBaseUnits };
}

/**
 * The one call a node uses when a candidate block arrives: full independent
 * validation, then an atomic state transition. Invalid blocks are reported with a
 * machine-readable reason and change nothing.
 */
export function validateAndApplyBlock(
  value: unknown,
  context: BlockValidationContext & { readonly state: BlockchainState }
): BlockApplyResult {
  const validated = validateBlock(value, context);
  if (!validated.valid) {
    return { valid: false, reason: validated.code, message: validated.message };
  }
  const applied = applyBlock(validated.value, context.state, context.params);
  if (!applied.valid) {
    return { valid: false, reason: applied.code, message: applied.message };
  }
  return { valid: true, state: applied.value, block: validated.value };
}

/** Summary for the future `/api/v1/blockchain/status` endpoint. */
export function blockchainStatus(state: BlockchainState): BlockchainStatus {
  return {
    chainId: state.chainId,
    height: state.height,
    latestBlockHash: state.latestBlockHash,
    accountCount: state.accounts.size,
    totalSupplyBaseUnits: state.totalSupplyBaseUnits,
    burnedFeesBaseUnits: state.burnedFeesBaseUnits
  };
}
