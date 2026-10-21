import type {
  Account,
  ChainErrorCode,
  Transaction,
  UnsignedTransaction,
  ValidationResult
} from '@nexora/shared-types';
import { MAX_TRANSACTION_DATA_BYTES, TRANSACTION_FORMAT_VERSION } from '@nexora/shared-types';
import {
  addressFromPublicKeyHex,
  computeTransactionId,
  isHexDigest,
  isValidAddress,
  publicKeyFromSeedHex,
  signPayload,
  transactionSignPayload,
  verifySignature
} from '@nexora/blockchain-crypto';
import type { ChainParams } from './params.js';

/** Anything that is not one of the accepted shapes fails with this code. */
const SCHEMA = 'schema_invalid' as const;

function fail(code: ChainErrorCode, message: string): ValidationResult<never> {
  return { valid: false, code, message };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Structural check for a transaction received from an API or a peer.
 *
 * Amounts and nonces must arrive as `bigint`: the wire format encodes them as decimal
 * strings and the transport layer converts them here, never through `Number`.
 */
export function isTransactionShape(value: unknown): value is Transaction {
  if (!isRecord(value)) return false;
  const record = value;
  const strings = ['id', 'chainId', 'from', 'to', 'data', 'publicKey', 'signature'] as const;
  for (const field of strings) {
    if (typeof record[field] !== 'string') return false;
  }
  const bigints = ['amount', 'fee', 'nonce'] as const;
  for (const field of bigints) {
    if (typeof record[field] !== 'bigint') return false;
  }
  return typeof record['version'] === 'number' && Number.isInteger(record['version']);
}

/**
 * Checks everything that is decidable from the transaction alone: format, domain
 * separation, signature ownership and id integrity. No ledger state is consulted.
 */
export function inspectTransaction(
  value: unknown,
  params: ChainParams
): ValidationResult<Transaction> {
  if (!isTransactionShape(value)) return fail(SCHEMA, 'value is not a transaction');

  const transaction = value;
  if (transaction.version !== TRANSACTION_FORMAT_VERSION) {
    return fail(SCHEMA, `unsupported transaction version ${transaction.version}`);
  }
  if (transaction.chainId !== params.chainId) {
    return fail(
      'chain_id_mismatch',
      `transaction is signed for chain "${transaction.chainId}", this node validates "${params.chainId}"`
    );
  }
  if (!isValidAddress(transaction.from))
    return fail('address_invalid', 'sender address is malformed');
  if (!isValidAddress(transaction.to))
    return fail('address_invalid', 'recipient address is malformed');
  if (transaction.amount <= 0n) return fail('amount_not_positive', 'amount must be positive');
  if (transaction.fee < 0n) return fail('fee_negative', 'fee must not be negative');
  if (transaction.fee < params.minFeeBaseUnits) {
    return fail(
      'fee_below_minimum',
      `fee ${transaction.fee} is below the minimum ${params.minFeeBaseUnits}`
    );
  }
  if (transaction.nonce < 0n) return fail(SCHEMA, 'nonce must not be negative');
  if (Buffer.byteLength(transaction.data, 'utf8') > MAX_TRANSACTION_DATA_BYTES) {
    return fail('data_too_large', `data exceeds ${MAX_TRANSACTION_DATA_BYTES} bytes`);
  }
  if (!isHexDigest(transaction.publicKey)) {
    return fail('public_key_invalid', 'public key must be 32 bytes of lowercase hex');
  }
  if (!/^[0-9a-f]{128}$/.test(transaction.signature)) {
    return fail('signature_invalid', 'signature must be 64 bytes of lowercase hex');
  }
  if (!addressMatchesSender(transaction)) {
    return fail(
      'sender_address_mismatch',
      'the sender address does not derive from the embedded public key'
    );
  }

  const unsigned: UnsignedTransaction = {
    version: transaction.version,
    chainId: transaction.chainId,
    from: transaction.from,
    to: transaction.to,
    amount: transaction.amount,
    fee: transaction.fee,
    nonce: transaction.nonce,
    data: transaction.data,
    publicKey: transaction.publicKey
  };
  if (
    !verifySignature(transactionSignPayload(unsigned), transaction.signature, transaction.publicKey)
  ) {
    return fail('signature_invalid', 'signature does not verify against the embedded public key');
  }
  if (computeTransactionId(unsignedAndSignature(transaction)) !== transaction.id) {
    return fail(
      'transaction_id_mismatch',
      'transaction id does not match the canonical encoding of its contents'
    );
  }
  return { valid: true, value: transaction };
}

function addressMatchesSender(transaction: Transaction): boolean {
  try {
    return addressFromPublicKeyHex(transaction.publicKey) === transaction.from.toLowerCase();
  } catch {
    return false;
  }
}

function unsignedAndSignature(transaction: Transaction): Omit<Transaction, 'id'> {
  return {
    version: transaction.version,
    chainId: transaction.chainId,
    from: transaction.from,
    to: transaction.to,
    amount: transaction.amount,
    fee: transaction.fee,
    nonce: transaction.nonce,
    data: transaction.data,
    publicKey: transaction.publicKey,
    signature: transaction.signature
  };
}

/** Context for the state-dependent part of validation. */
export interface TransactionValidationContext {
  readonly params: ChainParams;
  /** Ids already included in the canonical chain. */
  readonly includedTransactionIds: ReadonlySet<string>;
  /** Ids currently waiting in the mempool, so a duplicate is not accepted twice. */
  readonly pendingTransactionIds: ReadonlySet<string>;
  /** Returns the account for an address, or `null` when it has never been touched. */
  readonly findAccount: (address: string) => Account | null;
}

/**
 * Full admission check for a transaction: format and signature first, then replay
 * protection and affordability against current ledger state.
 */
export function validateTransaction(
  value: unknown,
  context: TransactionValidationContext
): ValidationResult<Transaction> {
  const inspected = inspectTransaction(value, context.params);
  if (!inspected.valid) return inspected;
  const transaction = inspected.value;

  if (
    context.includedTransactionIds.has(transaction.id) ||
    context.pendingTransactionIds.has(transaction.id)
  ) {
    return fail('duplicate_transaction', `transaction ${transaction.id} is already known`);
  }
  const sender = context.findAccount(transaction.from);
  if (sender === null) {
    return fail(
      'unknown_sender',
      'sender has no ledger account; only a credited account can spend'
    );
  }
  if (transaction.nonce !== sender.nonce) {
    return fail(
      'nonce_mismatch',
      `expected nonce ${sender.nonce} for ${transaction.from}, got ${transaction.nonce}`
    );
  }
  const cost = transaction.amount + transaction.fee;
  if (cost > sender.balance) {
    return fail(
      'insufficient_balance',
      `${transaction.from} needs ${cost} base units (amount + fee) but holds ${sender.balance}`
    );
  }
  return { valid: true, value: transaction };
}

export interface SignTransactionOptions {
  readonly chainId: string;
  readonly to: string;
  readonly amount: bigint;
  readonly fee: bigint;
  readonly nonce: bigint;
  readonly data?: string;
  /** Development keys only; production wallets sign outside the node process. */
  readonly privateKeyHex: string;
}

/**
 * Builds and signs a transaction. `from` is derived from the key rather than
 * supplied, so a signed transaction can never claim a sender the key does not own.
 *
 * The Phase 7 wallet-sdk wraps this call; broadcasting stays separate from signing.
 */
export function createSignedTransaction(options: SignTransactionOptions): Transaction {
  const publicKey = publicKeyFromSeedHex(options.privateKeyHex);
  const unsigned: UnsignedTransaction = {
    version: TRANSACTION_FORMAT_VERSION,
    chainId: options.chainId,
    from: addressFromPublicKeyHex(publicKey),
    to: options.to,
    amount: options.amount,
    fee: options.fee,
    nonce: options.nonce,
    data: options.data ?? '',
    publicKey
  };
  const signature = signPayload(transactionSignPayload(unsigned), options.privateKeyHex);
  const withSignature = { ...unsigned, signature };
  return { ...withSignature, id: computeTransactionId(withSignature) };
}
