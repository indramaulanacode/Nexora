import {
  ED25519_SIGNATURE_BYTES,
  isHex,
  isHexDigest,
  isValidAddress
} from '@nexora/blockchain-crypto';
import type { Block, BlockHeader, FeeMode, Transaction } from '@nexora/shared-types';

/**
 * JSON representation of blocks and transactions.
 *
 * The same encoding is used **on disk** (`@nexora/blockchain-storage`) and **on the wire**
 * (`@nexora/blockchain-network`), so a block cannot mean one thing to a peer and another to
 * the block log. `bigint` amounts, fees and nonces are written as decimal strings: JSON
 * numbers would pass through a double and silently change a token amount.
 *
 * Decoding is strict. Anything that is not exactly the documented shape throws rather than
 * producing a half-valid object, because a lenient parser turns corrupt data into accepted
 * consensus input.
 */
export class JsonCodecError extends Error {
  constructor(message: string) {
    super(`malformed block or transaction: ${message}`);
    this.name = 'JsonCodecError';
  }
}

function asRecord(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new JsonCodecError(`${what} must be a JSON object`);
  }
  return value as Record<string, unknown>;
}

function asString(record: Record<string, unknown>, field: string, what: string): string {
  const value = record[field];
  if (typeof value !== 'string') {
    throw new JsonCodecError(`${what}.${field} must be a string`);
  }
  return value;
}

function asInteger(record: Record<string, unknown>, field: string, what: string): number {
  const value = record[field];
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new JsonCodecError(`${what}.${field} must be an integer`);
  }
  return value;
}

function asDigest(record: Record<string, unknown>, field: string, what: string): string {
  const value = asString(record, field, what);
  if (!isHexDigest(value)) {
    throw new JsonCodecError(`${what}.${field} must be a 64-character hex digest`);
  }
  return value;
}

function asAddress(record: Record<string, unknown>, field: string, what: string): string {
  const value = asString(record, field, what);
  if (!isValidAddress(value)) {
    throw new JsonCodecError(`${what}.${field} is not a valid address`);
  }
  return value;
}

/** A 64-byte Ed25519 signature is 128 hex characters, not a 32-byte digest. */
function asSignature(record: Record<string, unknown>, field: string, what: string): string {
  const value = asString(record, field, what);
  if (value.length !== ED25519_SIGNATURE_BYTES * 2 || !isHex(value)) {
    throw new JsonCodecError(
      `${what}.${field} must be ${ED25519_SIGNATURE_BYTES} bytes of lowercase hex`
    );
  }
  return value;
}

/** Decimal-string to bigint. Rejects anything a float could have touched. */
function asBaseUnits(record: Record<string, unknown>, field: string, what: string): bigint {
  const value = asString(record, field, what);
  if (!/^-?\d+$/.test(value)) {
    throw new JsonCodecError(`${what}.${field} must be a decimal integer string`);
  }
  return BigInt(value);
}

export interface TransactionJson {
  readonly id: string;
  readonly version: number;
  readonly chainId: string;
  readonly from: string;
  readonly to: string;
  readonly amount: string;
  readonly fee: string;
  readonly nonce: string;
  readonly data: string;
  readonly publicKey: string;
  readonly signature: string;
}

export interface BlockHeaderJson {
  readonly version: number;
  readonly height: number;
  readonly timestamp: number;
  readonly nonce: number;
  readonly previousHash: string;
  readonly merkleRoot: string;
  readonly validator: string;
}

export interface BlockJson {
  readonly hash: string;
  readonly header: BlockHeaderJson;
  readonly transactions: readonly TransactionJson[];
}

export function encodeTransactionJson(transaction: Transaction): TransactionJson {
  return {
    id: transaction.id,
    version: transaction.version,
    chainId: transaction.chainId,
    from: transaction.from,
    to: transaction.to,
    amount: transaction.amount.toString(),
    fee: transaction.fee.toString(),
    nonce: transaction.nonce.toString(),
    data: transaction.data,
    publicKey: transaction.publicKey,
    signature: transaction.signature
  };
}

export function decodeTransactionJson(value: unknown): Transaction {
  const record = asRecord(value, 'transaction');
  return {
    id: asDigest(record, 'id', 'transaction'),
    version: asInteger(record, 'version', 'transaction'),
    chainId: asString(record, 'chainId', 'transaction'),
    from: asAddress(record, 'from', 'transaction'),
    to: asAddress(record, 'to', 'transaction'),
    amount: asBaseUnits(record, 'amount', 'transaction'),
    fee: asBaseUnits(record, 'fee', 'transaction'),
    nonce: asBaseUnits(record, 'nonce', 'transaction'),
    data: asString(record, 'data', 'transaction'),
    publicKey: asDigest(record, 'publicKey', 'transaction'),
    signature: asSignature(record, 'signature', 'transaction')
  };
}

export function encodeBlockJson(block: Block): BlockJson {
  return {
    hash: block.hash,
    header: {
      version: block.header.version,
      height: block.header.height,
      timestamp: block.header.timestamp,
      nonce: block.header.nonce,
      previousHash: block.header.previousHash,
      merkleRoot: block.header.merkleRoot,
      validator: block.header.validator
    },
    transactions: block.transactions.map(encodeTransactionJson)
  };
}

export function decodeBlockJson(value: unknown): Block {
  const record = asRecord(value, 'block');
  const hash = asDigest(record, 'hash', 'block');
  const headerRecord = asRecord(record['header'], 'block.header');
  const header: BlockHeader = {
    version: asInteger(headerRecord, 'version', 'block.header'),
    height: asInteger(headerRecord, 'height', 'block.header'),
    timestamp: asInteger(headerRecord, 'timestamp', 'block.header'),
    nonce: asInteger(headerRecord, 'nonce', 'block.header'),
    previousHash: asDigest(headerRecord, 'previousHash', 'block.header'),
    merkleRoot: asDigest(headerRecord, 'merkleRoot', 'block.header'),
    validator: asAddress(headerRecord, 'validator', 'block.header')
  };
  const transactionsValue = record['transactions'];
  if (!Array.isArray(transactionsValue)) {
    throw new JsonCodecError('block.transactions must be an array');
  }
  return {
    hash,
    header,
    transactions: transactionsValue.map((entry) => decodeTransactionJson(entry))
  };
}

/** One JSON line for the append-only block log. */
export function encodeBlockLine(block: Block): string {
  return `${JSON.stringify(encodeBlockJson(block))}\n`;
}

export function decodeBlockLine(line: string): Block {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    throw new JsonCodecError('block line is not valid JSON');
  }
  return decodeBlockJson(parsed);
}

/** Snapshot-side helper: the fee mode is a closed set on disk and on the wire alike. */
export function decodeFeeMode(value: unknown): FeeMode {
  if (value !== 'burn' && value !== 'validator') {
    throw new JsonCodecError(`unknown feeMode ${JSON.stringify(value)}`);
  }
  return value;
}
