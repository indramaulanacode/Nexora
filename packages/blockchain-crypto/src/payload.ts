import type { Block, BlockHeader, Transaction, UnsignedTransaction } from '@nexora/shared-types';
import { canonicalEncode } from './canonical.js';
import { sha256Hex } from './hash.js';
import { computeMerkleRoot } from './merkle.js';

/**
 * Domain tags. Every hash preimage starts with one, so a byte sequence that is a
 * valid transaction id can never also be a valid block hash, signature payload or
 * Merkle node. Changing a tag changes the chain format.
 */
export const TRANSACTION_SIGN_DOMAIN = 'nexora-tx-sign-v1';
export const TRANSACTION_ID_DOMAIN = 'nexora-tx-id-v1';
export const BLOCK_HEADER_DOMAIN = 'nexora-block-header-v1';

/**
 * The exact fields a signature covers. Fields are listed explicitly — never spread
 * from input — so an unexpected property cannot sneak into a hash preimage.
 */
export function transactionSignPayload(transaction: UnsignedTransaction): string {
  return canonicalEncode([
    TRANSACTION_SIGN_DOMAIN,
    {
      version: transaction.version,
      chainId: transaction.chainId,
      from: transaction.from,
      to: transaction.to,
      amount: transaction.amount,
      fee: transaction.fee,
      nonce: transaction.nonce,
      data: transaction.data,
      publicKey: transaction.publicKey
    }
  ]);
}

/**
 * The exact fields a transaction id covers: the signed payload plus the signature,
 * and *not* the id itself. Ed25519 signatures are deterministic, so the id is stable
 * and there is no signature malleability that would create a second id for one intent.
 */
export function transactionIdPayload(transaction: Omit<Transaction, 'id'>): string {
  return canonicalEncode([
    TRANSACTION_ID_DOMAIN,
    {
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
    }
  ]);
}

export function computeTransactionId(transaction: Omit<Transaction, 'id'>): string {
  return sha256Hex(transactionIdPayload(transaction));
}

/** Merkle root over the transaction ids, in block order. */
export function merkleRootForTransactions(
  transactions: readonly Pick<Transaction, 'id'>[]
): string {
  return computeMerkleRoot(transactions.map((transaction) => transaction.id));
}

/**
 * The exact fields a block hash covers: the header only, all seven of them.
 * Transactions are authenticated indirectly through `merkleRoot`, which lets a node
 * verify chain continuity without re-hashing the whole block body.
 */
export function blockHeaderHashPayload(header: BlockHeader): string {
  return canonicalEncode([
    BLOCK_HEADER_DOMAIN,
    {
      version: header.version,
      height: header.height,
      previousHash: header.previousHash,
      timestamp: header.timestamp,
      merkleRoot: header.merkleRoot,
      validator: header.validator,
      nonce: header.nonce
    }
  ]);
}

export function computeBlockHash(header: BlockHeader): string {
  return sha256Hex(blockHeaderHashPayload(header));
}

/** Produces the sealed block: recomputes the Merkle root and the header hash. */
export function sealBlock(
  headerWithoutMerkleRoot: Omit<BlockHeader, 'merkleRoot'>,
  transactions: readonly Transaction[]
): Block {
  const header: BlockHeader = {
    ...headerWithoutMerkleRoot,
    merkleRoot: merkleRootForTransactions(transactions)
  };
  return { header, transactions, hash: computeBlockHash(header) };
}
