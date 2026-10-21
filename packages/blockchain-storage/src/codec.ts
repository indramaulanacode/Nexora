import {
  ED25519_SIGNATURE_BYTES,
  isHex,
  isHexDigest,
  isValidAddress
} from '@nexora/blockchain-crypto';
import type { Account, Block, BlockHeader, FeeMode, Transaction } from '@nexora/shared-types';
import { StorageError } from './errors.js';

/**
 * On-disk format version. Stored in every snapshot so a future layout change can
 * refuse to read old files instead of misinterpreting them.
 */
export const STORAGE_FORMAT_VERSION = 1;

/**
 * Disk shapes. `bigint` is written as a **decimal string**: JSON numbers would go
 * through a double and silently lose precision on token amounts.
 */
interface StoredTransaction {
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

interface StoredHeader {
  readonly version: number;
  readonly height: number;
  readonly timestamp: number;
  readonly nonce: number;
  readonly previousHash: string;
  readonly merkleRoot: string;
  readonly validator: string;
}

interface StoredBlock {
  readonly hash: string;
  readonly header: StoredHeader;
  readonly transactions: readonly StoredTransaction[];
}

interface StoredAccount {
  readonly address: string;
  readonly balance: string;
  readonly nonce: string;
}

export interface StoredSnapshot {
  readonly format: number;
  readonly chainId: string;
  readonly height: number;
  readonly latestBlockHash: string;
  readonly totalSupplyBaseUnits: string;
  readonly burnedFeesBaseUnits: string;
  readonly feeMode: FeeMode;
  readonly feeRecipient: string | null;
  readonly accounts: readonly StoredAccount[];
}

function asRecord(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new StorageError('corrupt_record', `${what} must be a JSON object`);
  }
  return value as Record<string, unknown>;
}

function asString(record: Record<string, unknown>, field: string, what: string): string {
  const value = record[field];
  if (typeof value !== 'string') {
    throw new StorageError('corrupt_record', `${what}.${field} must be a string`);
  }
  return value;
}

function asInteger(record: Record<string, unknown>, field: string, what: string): number {
  const value = record[field];
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new StorageError('corrupt_record', `${what}.${field} must be an integer`);
  }
  return value;
}

function asDigest(record: Record<string, unknown>, field: string, what: string): string {
  const value = asString(record, field, what);
  if (!isHexDigest(value)) {
    throw new StorageError('corrupt_record', `${what}.${field} must be a 64-character hex digest`);
  }
  return value;
}

/** Fixed-width hex that is not a SHA-256 digest — an Ed25519 signature is 64 bytes. */
function asSignature(record: Record<string, unknown>, field: string, what: string): string {
  const value = asString(record, field, what);
  if (value.length !== ED25519_SIGNATURE_BYTES * 2 || !isHex(value)) {
    throw new StorageError(
      'corrupt_record',
      `${what}.${field} must be ${ED25519_SIGNATURE_BYTES} bytes of lowercase hex`
    );
  }
  return value;
}

function asAddress(record: Record<string, unknown>, field: string, what: string): string {
  const value = asString(record, field, what);
  if (!isValidAddress(value)) {
    throw new StorageError('corrupt_record', `${what}.${field} is not a valid address`);
  }
  return value;
}

/** Decimal-string to bigint. Rejects anything a float could have touched. */
function asBaseUnits(record: Record<string, unknown>, field: string, what: string): bigint {
  const value = asString(record, field, what);
  if (!/^-?\d+$/.test(value)) {
    throw new StorageError('corrupt_record', `${what}.${field} must be a decimal integer string`);
  }
  return BigInt(value);
}

export function encodeBlock(block: Block): string {
  const stored: StoredBlock = {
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
    transactions: block.transactions.map((transaction) => ({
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
    }))
  };
  return JSON.stringify(stored);
}

export function decodeBlock(raw: unknown): Block {
  const record = asRecord(raw, 'block record');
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
    throw new StorageError('corrupt_record', 'block.transactions must be an array');
  }
  const transactions: Transaction[] = transactionsValue.map((entry, index) => {
    const what = `transaction ${index}`;
    const item = asRecord(entry, what);
    return {
      id: asDigest(item, 'id', what),
      version: asInteger(item, 'version', what),
      chainId: asString(item, 'chainId', what),
      from: asAddress(item, 'from', what),
      to: asAddress(item, 'to', what),
      amount: asBaseUnits(item, 'amount', what),
      fee: asBaseUnits(item, 'fee', what),
      nonce: asBaseUnits(item, 'nonce', what),
      data: asString(item, 'data', what),
      publicKey: asDigest(item, 'publicKey', what),
      signature: asSignature(item, 'signature', what)
    };
  });
  return { hash, header, transactions };
}

/** One JSON line of the append-only block log. */
export function encodeBlockLine(block: Block): string {
  return `${encodeBlock(block)}\n`;
}

export function decodeBlockLine(line: string): Block {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    throw new StorageError('corrupt_record', 'block line is not valid JSON');
  }
  return decodeBlock(parsed);
}

export function encodeSnapshot(state: {
  readonly chainId: string;
  readonly height: number;
  readonly latestBlockHash: string;
  readonly totalSupplyBaseUnits: bigint;
  readonly burnedFeesBaseUnits: bigint;
  readonly feeMode: FeeMode;
  readonly feeRecipient: string | null;
  readonly accounts: ReadonlyMap<string, Account>;
}): string {
  const accounts = [...state.accounts.values()]
    .map((account) => ({
      address: account.address,
      balance: account.balance.toString(),
      nonce: account.nonce.toString()
    }))
    .sort((left, right) =>
      left.address < right.address ? -1 : left.address > right.address ? 1 : 0
    );
  const snapshot: StoredSnapshot = {
    format: STORAGE_FORMAT_VERSION,
    chainId: state.chainId,
    height: state.height,
    latestBlockHash: state.latestBlockHash,
    totalSupplyBaseUnits: state.totalSupplyBaseUnits.toString(),
    burnedFeesBaseUnits: state.burnedFeesBaseUnits.toString(),
    feeMode: state.feeMode,
    feeRecipient: state.feeRecipient,
    accounts
  };
  // Sorted account list keeps the snapshot byte-stable for the same state.
  return `${JSON.stringify(snapshot, null, 2)}\n`;
}

export interface DecodedSnapshot {
  readonly chainId: string;
  readonly height: number;
  readonly latestBlockHash: string;
  readonly totalSupplyBaseUnits: bigint;
  readonly burnedFeesBaseUnits: bigint;
  readonly feeMode: FeeMode;
  readonly feeRecipient: string | null;
  readonly accounts: ReadonlyMap<string, Account>;
}

export function decodeSnapshot(text: string): DecodedSnapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new StorageError('corrupt_record', 'state snapshot is not valid JSON');
  }
  const record = asRecord(parsed, 'state snapshot');
  const format = asInteger(record, 'format', 'state snapshot');
  if (format !== STORAGE_FORMAT_VERSION) {
    throw new StorageError('corrupt_record', `unsupported snapshot format ${format}`);
  }
  const feeMode = asString(record, 'feeMode', 'state snapshot');
  if (feeMode !== 'burn' && feeMode !== 'validator') {
    throw new StorageError('corrupt_record', `unknown feeMode "${feeMode}"`);
  }
  const feeRecipientValue = record['feeRecipient'];
  if (typeof feeRecipientValue !== 'string' && feeRecipientValue !== null) {
    throw new StorageError(
      'corrupt_record',
      'state snapshot.feeRecipient must be a string or null'
    );
  }
  const accountsValue = record['accounts'];
  if (!Array.isArray(accountsValue)) {
    throw new StorageError('corrupt_record', 'state snapshot.accounts must be an array');
  }
  const accounts = new Map<string, Account>();
  for (const entry of accountsValue) {
    const account = decodeAccount(entry);
    if (accounts.has(account.address)) {
      throw new StorageError('corrupt_record', `duplicate account ${account.address} in snapshot`);
    }
    accounts.set(account.address, account);
  }
  return {
    chainId: asString(record, 'chainId', 'state snapshot'),
    height: asInteger(record, 'height', 'state snapshot'),
    latestBlockHash: asDigest(record, 'latestBlockHash', 'state snapshot'),
    totalSupplyBaseUnits: asBaseUnits(record, 'totalSupplyBaseUnits', 'state snapshot'),
    burnedFeesBaseUnits: asBaseUnits(record, 'burnedFeesBaseUnits', 'state snapshot'),
    feeMode,
    feeRecipient: feeRecipientValue,
    accounts
  };
}

function decodeAccount(entry: unknown): Account {
  const record = asRecord(entry, 'account');
  return {
    address: asAddress(record, 'address', 'account'),
    balance: asBaseUnits(record, 'balance', 'account'),
    nonce: asBaseUnits(record, 'nonce', 'account')
  };
}
