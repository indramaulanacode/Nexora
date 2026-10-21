import { describe, expect, it } from 'vitest';
import {
  GENESIS_PREVIOUS_HASH,
  devAccount,
  validateBlock,
  type ChainParams
} from '@nexora/blockchain-core';
import { computeBlockHash } from '@nexora/blockchain-crypto';
import type { Block, BlockHeader } from '@nexora/shared-types';
import { blockContext, makeBlock, makeFixture, makeTransfer } from './helpers.js';

/** Re-seals a header change so the hash check passes and the intended rule is tested. */
function forge(block: Block, changes: Partial<BlockHeader>): Block {
  const header = { ...block.header, ...changes };
  return { header, transactions: block.transactions, hash: computeBlockHash(header) };
}

const fix = makeFixture();
const NOW = fix.params.genesis.timestamp + 60;

interface ValidateOptions {
  readonly parent?: Block | null;
  readonly included?: ReadonlySet<string>;
  readonly params?: ChainParams;
}

function validate(value: unknown, options: ValidateOptions = {}) {
  const parent = options.parent === undefined ? fix.genesisBlock : options.parent;
  return validateBlock(
    value,
    blockContext(
      options.params ?? fix.params,
      parent,
      options.included ?? fix.state.includedTransactionIds,
      NOW
    )
  );
}

describe('validateBlock', () => {
  it('accepts the genesis block when no parent is given', () => {
    const result = validate(fix.genesisBlock, { parent: null });
    expect(result.valid).toBe(true);
  });

  it('accepts a non-empty block on top of genesis', () => {
    const transaction = makeTransfer(fix, fix.treasury, fix.traderA.address);
    const block = makeBlock(fix.params, fix.genesisBlock, [transaction], { timestamp: NOW });
    expect(validate(block)).toEqual({ valid: true, value: block });
  });

  it('rejects values that are not blocks', () => {
    for (const value of [null, undefined, 7, 'block', {}, { ...fix.genesisBlock, header: null }]) {
      expect(validate(value)).toMatchObject({ valid: false, code: 'schema_invalid' });
    }
  });

  it('rejects a block whose hash does not match its header', () => {
    const stale = { ...fix.genesisBlock, header: { ...fix.genesisBlock.header, timestamp: NOW } };
    expect(validate(stale)).toMatchObject({ valid: false, code: 'block_hash_mismatch' });
  });

  it('rejects an unsupported block version', () => {
    expect(validate(forge(fix.genesisBlock, { version: 99 }))).toMatchObject({
      valid: false,
      code: 'block_version_mismatch'
    });
  });

  it('rejects a non-zero header nonce: there is no proof of work in development consensus', () => {
    expect(validate(forge(fix.genesisBlock, { nonce: 7 }))).toMatchObject({
      valid: false,
      code: 'schema_invalid'
    });
  });

  it('rejects a block produced by a validator outside the configured set', () => {
    const block = makeBlock(fix.params, fix.genesisBlock, [], {
      timestamp: NOW,
      validator: devAccount('attacker').address
    });
    expect(validate(block)).toMatchObject({
      valid: false,
      code: 'block_validator_unauthorized'
    });
  });

  it('rejects a block whose merkle root does not match its transactions', () => {
    const transaction = makeTransfer(fix, fix.treasury, fix.traderA.address);
    const block = makeBlock(fix.params, fix.genesisBlock, [transaction], { timestamp: NOW });
    expect(validate(forge(block, { merkleRoot: GENESIS_PREVIOUS_HASH }))).toMatchObject({
      valid: false,
      code: 'block_merkle_root_mismatch'
    });
  });

  it('rejects a genesis block carrying transactions', () => {
    const transaction = makeTransfer(fix, fix.treasury, fix.traderA.address);
    const forged = makeBlock(fix.params, null, [transaction], {
      timestamp: fix.params.genesis.timestamp
    });
    expect(validate(forged, { parent: null })).toMatchObject({
      valid: false,
      code: 'schema_invalid'
    });
  });

  it('rejects a genesis block with a timestamp that is not the configured one', () => {
    expect(validate(forge(fix.genesisBlock, { timestamp: NOW }), { parent: null })).toMatchObject({
      valid: false,
      code: 'block_timestamp_invalid'
    });
  });

  it('rejects a height that is not parent+1', () => {
    const block = makeBlock(fix.params, fix.genesisBlock, [], { timestamp: NOW, height: 42 });
    expect(validate(block)).toMatchObject({ valid: false, code: 'block_height_mismatch' });
  });

  it('rejects a previousHash that does not reference the parent', () => {
    const headerOnly = {
      ...fix.genesisBlock.header,
      height: 1,
      previousHash: GENESIS_PREVIOUS_HASH
    };
    const forged: Block = {
      header: headerOnly,
      transactions: [],
      hash: computeBlockHash(headerOnly)
    };
    expect(validate(forged)).toMatchObject({
      valid: false,
      code: 'block_previous_hash_mismatch'
    });
  });

  it('rejects a timestamp ahead of the node clock beyond tolerance', () => {
    const block = makeBlock(fix.params, fix.genesisBlock, [], { timestamp: NOW + 3_600 });
    expect(validate(block)).toMatchObject({ valid: false, code: 'block_timestamp_invalid' });
  });

  it('rejects a timestamp older than its parent', () => {
    const block = makeBlock(fix.params, fix.genesisBlock, [], {
      timestamp: fix.params.genesis.timestamp - 1
    });
    expect(validate(block)).toMatchObject({ valid: false, code: 'block_timestamp_invalid' });
  });

  it('rejects the same transaction twice inside one block', () => {
    const transaction = makeTransfer(fix, fix.treasury, fix.traderA.address);
    const block = makeBlock(fix.params, fix.genesisBlock, [transaction, transaction], {
      timestamp: NOW
    });
    expect(validate(block)).toMatchObject({ valid: false, code: 'duplicate_transaction' });
  });

  it('rejects a transaction that is already on chain', () => {
    const transaction = makeTransfer(fix, fix.treasury, fix.traderA.address);
    const block = makeBlock(fix.params, fix.genesisBlock, [transaction], { timestamp: NOW });
    expect(validate(block, { included: new Set([transaction.id]) })).toMatchObject({
      valid: false,
      code: 'duplicate_transaction'
    });
  });

  it('rejects a block containing a transaction that fails its own validation', () => {
    const transaction = makeTransfer(fix, fix.treasury, fix.traderA.address);
    const forged = makeBlock(
      fix.params,
      fix.genesisBlock,
      [{ ...transaction, fee: transaction.fee + 1n }],
      { timestamp: NOW }
    );
    expect(validate(forged)).toMatchObject({ valid: false, code: 'signature_invalid' });
  });

  it('rejects a transaction signed for a different chain', () => {
    const transaction = makeTransfer(fix, fix.treasury, fix.traderA.address, {
      chainId: 'nexora-other-chain'
    });
    const block = makeBlock(fix.params, fix.genesisBlock, [transaction], { timestamp: NOW });
    expect(validate(block)).toMatchObject({ valid: false, code: 'chain_id_mismatch' });
  });

  it('rejects a block larger than the transaction limit', () => {
    const transactions = [
      makeTransfer(fix, fix.treasury, fix.traderA.address, { nonce: 0n }),
      makeTransfer(fix, fix.treasury, fix.traderB.address, { nonce: 1n })
    ];
    const block = makeBlock(fix.params, fix.genesisBlock, transactions, { timestamp: NOW });
    const limitedParams = { ...fix.params, maxTransactionsPerBlock: 1 };
    expect(validate(block, { params: limitedParams })).toMatchObject({
      valid: false,
      code: 'block_transaction_limit_exceeded'
    });
  });

  it('names the offending transaction index in the rejection message', () => {
    const transaction = makeTransfer(fix, fix.treasury, fix.traderA.address);
    const block = makeBlock(
      fix.params,
      fix.genesisBlock,
      [transaction, { ...transaction, fee: 99n }],
      { timestamp: NOW }
    );
    const result = validate(block);
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.message).toContain('transaction 1');
  });
});
