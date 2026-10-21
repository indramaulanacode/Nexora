import type { Block, BlockHeader, ChainErrorCode, ValidationResult } from '@nexora/shared-types';
import { BLOCK_FORMAT_VERSION } from '@nexora/shared-types';
import {
  EMPTY_MERKLE_ROOT,
  computeBlockHash,
  hexEqual,
  isHexDigest,
  isValidAddress,
  merkleRootForTransactions
} from '@nexora/blockchain-crypto';
import { GENESIS_HEIGHT } from '@nexora/config';
import { GENESIS_PREVIOUS_HASH } from './genesis.js';
import { inspectTransaction, isTransactionShape } from './transaction.js';
import type { ChainParams } from './params.js';

function fail(code: ChainErrorCode, message: string): ValidationResult<never> {
  return { valid: false, code, message };
}

function isIntegerValue(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

function isDigestField(value: unknown): value is string {
  return typeof value === 'string' && isHexDigest(value);
}

function isBlockHeaderShape(value: unknown): value is BlockHeader {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const header = value as Record<string, unknown>;
  return (
    isIntegerValue(header['version']) &&
    isIntegerValue(header['height']) &&
    isIntegerValue(header['timestamp']) &&
    isIntegerValue(header['nonce']) &&
    isDigestField(header['previousHash']) &&
    isDigestField(header['merkleRoot']) &&
    // The producer field is an account address, not a digest.
    typeof header['validator'] === 'string' &&
    isValidAddress(header['validator'])
  );
}

/** Structural check for a block received over the network or read from storage. */
export function isBlockShape(value: unknown): value is Block {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const block = value as Record<string, unknown>;
  if (!isDigestField(block['hash'])) return false;
  if (!isBlockHeaderShape(block['header'])) return false;
  const transactions = block['transactions'];
  return Array.isArray(transactions) && transactions.every(isTransactionShape);
}

export interface BlockValidationContext {
  readonly params: ChainParams;
  /** Parent block, or `null` when validating the genesis block itself. */
  readonly parent: Block | null;
  /** Ids already included in the canonical chain (up to and including `parent`). */
  readonly includedTransactionIds: ReadonlySet<string>;
  /** Node's current wall clock in seconds; injected so tests are deterministic. */
  readonly nowSeconds: number;
}

/**
 * Independent verification of a block, whether it was produced locally or received
 * from a peer. Every rule is re-checked here: authorization comes from the consensus
 * rules, never from the fact that a connected node sent the block.
 */
export function validateBlock(
  value: unknown,
  context: BlockValidationContext
): ValidationResult<Block> {
  if (!isBlockShape(value)) return fail('schema_invalid', 'value is not a well-formed block');

  const block = value;
  const { header, transactions } = block;

  if (header.version !== BLOCK_FORMAT_VERSION) {
    return fail('block_version_mismatch', `unsupported block version ${header.version}`);
  }
  if (!hexEqual(block.hash, computeBlockHash(header))) {
    return fail('block_hash_mismatch', 'block hash does not match the canonical header encoding');
  }
  if (header.nonce !== 0) {
    return fail(
      'schema_invalid',
      'development consensus has no proof of work, so the header nonce must be 0'
    );
  }
  if (!context.params.validators.includes(header.validator)) {
    return fail(
      'block_validator_unauthorized',
      `validator ${header.validator} is not in the configured validator set`
    );
  }
  if (transactions.length > context.params.maxTransactionsPerBlock) {
    return fail(
      'block_transaction_limit_exceeded',
      `${transactions.length} transactions exceeds the limit of ${context.params.maxTransactionsPerBlock}`
    );
  }
  if (!hexEqual(header.merkleRoot, merkleRootForTransactions(transactions))) {
    return fail('block_merkle_root_mismatch', 'merkle root does not match the transaction ids');
  }

  if (context.parent === null) {
    return validateGenesisBlock(block, context.params);
  }
  if (header.height !== context.parent.header.height + 1) {
    return fail(
      'block_height_mismatch',
      `expected height ${context.parent.header.height + 1}, got ${header.height}`
    );
  }
  if (!hexEqual(header.previousHash, context.parent.hash)) {
    return fail('block_previous_hash_mismatch', 'previousHash does not reference the parent block');
  }
  if (header.timestamp < context.parent.header.timestamp) {
    return fail('block_timestamp_invalid', 'block timestamp must not precede its parent');
  }
  if (header.timestamp > context.nowSeconds + context.params.maxFutureBlockSeconds) {
    return fail(
      'block_timestamp_invalid',
      `block is dated ${header.timestamp - context.nowSeconds}s ahead of the node clock (tolerance ${context.params.maxFutureBlockSeconds}s)`
    );
  }

  return validateBlockTransactions(block, context);
}

function validateGenesisBlock(block: Block, params: ChainParams): ValidationResult<Block> {
  const { header } = block;
  if (header.height !== GENESIS_HEIGHT) {
    return fail('block_height_mismatch', `genesis height must be ${GENESIS_HEIGHT}`);
  }
  if (!hexEqual(header.previousHash, GENESIS_PREVIOUS_HASH)) {
    return fail('block_previous_hash_mismatch', 'genesis previousHash must be the zero sentinel');
  }
  if (block.transactions.length !== 0 || !hexEqual(header.merkleRoot, EMPTY_MERKLE_ROOT)) {
    return fail('schema_invalid', 'genesis block must contain no transactions');
  }
  if (header.timestamp !== params.genesis.timestamp) {
    return fail(
      'block_timestamp_invalid',
      `genesis timestamp must equal the configured ${params.genesis.timestamp}`
    );
  }
  if (header.validator !== params.genesis.validator) {
    return fail(
      'block_validator_unauthorized',
      'genesis validator must be the configured validator'
    );
  }
  return { valid: true, value: block };
}

function validateBlockTransactions(
  block: Block,
  context: BlockValidationContext
): ValidationResult<Block> {
  const seen = new Set<string>();
  for (const [index, transaction] of block.transactions.entries()) {
    const inspected = inspectTransaction(transaction, context.params);
    if (!inspected.valid) {
      return fail(
        inspected.code,
        `transaction ${index} of the block at height ${block.header.height}: ${inspected.message}`
      );
    }
    if (seen.has(transaction.id)) {
      return fail(
        'duplicate_transaction',
        `transaction ${transaction.id} appears twice in one block`
      );
    }
    if (context.includedTransactionIds.has(transaction.id)) {
      return fail('duplicate_transaction', `transaction ${transaction.id} is already on chain`);
    }
    seen.add(transaction.id);
  }
  return { valid: true, value: block };
}
