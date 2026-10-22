import { describe, expect, it } from 'vitest';
import { validateAndApplyBlock } from '@nexora/blockchain-core';
import {
  DEV_BLOCK_INTERVAL_SECONDS,
  TransactionPool,
  produceBlock
} from '@nexora/transaction-engine';
import type { BlockchainState } from '@nexora/shared-types';
import { makeBlock, makeFixture, makeTransfer } from './helpers.js';

function account(state: BlockchainState, address: string) {
  const found = state.accounts.get(address);
  if (found === undefined) throw new Error(`no account for ${address}`);
  return found;
}

/** Applies a hand-built block so a test can move the ledger forward without the producer. */
function applyOutside(
  fix: ReturnType<typeof makeFixture>,
  transactions: ReturnType<typeof makeTransfer>[]
) {
  const block = makeBlock(fix.params, fix.genesisBlock, transactions);
  const applied = validateAndApplyBlock(block, {
    params: fix.params,
    parent: fix.genesisBlock,
    includedTransactionIds: fix.state.includedTransactionIds,
    nowSeconds: block.header.timestamp,
    state: fix.state
  });
  if (!applied.valid) throw new Error(applied.message);
  return { block: applied.block, state: applied.state };
}

describe('produceBlock', () => {
  it('packs the pool into a valid, applied block', () => {
    const fix = makeFixture();
    const pool = new TransactionPool(fix.params);
    const transfer = makeTransfer(fix, fix.traderA, fix.traderB.address, {
      amount: 1_000n,
      fee: 10n
    });
    expect(pool.submit(transfer, fix.state).accepted).toBe(true);

    const result = produceBlock({
      params: fix.params,
      parent: fix.genesisBlock,
      state: fix.state,
      pool,
      validator: fix.params.genesis.validator,
      nowSeconds: fix.params.genesis.timestamp + 10
    });

    if (!result.produced) throw new Error(`expected a block: ${result.message}`);
    expect(result.block.header.height).toBe(1);
    expect(result.block.header.previousHash).toBe(fix.genesisBlock.hash);
    expect(result.block.transactions.map((tx) => tx.id)).toEqual([transfer.id]);
    expect(result.confirmed).toEqual([transfer.id]);
    expect(pool.size).toBe(0);

    expect(account(result.state, fix.traderA.address).balance).toBe(
      account(fix.state, fix.traderA.address).balance - 1_010n
    );
    expect(account(result.state, fix.traderB.address).balance).toBe(
      account(fix.state, fix.traderB.address).balance + 1_000n
    );
    expect(account(result.state, fix.traderA.address).nonce).toBe(1n);
    expect(result.state.height).toBe(1);
    expect(result.state.latestBlockHash).toBe(result.block.hash);
    expect(result.state.includedTransactionIds.has(transfer.id)).toBe(true);
    // Default fee mode burns the fee; the supply total never moves.
    expect(result.state.burnedFeesBaseUnits).toBe(10n);
    expect(result.state.totalSupplyBaseUnits).toBe(fix.state.totalSupplyBaseUnits);
  });

  it('credits the fee recipient under validator fee mode', () => {
    const fix = makeFixture({ feeMode: 'validator' });
    const pool = new TransactionPool(fix.params);
    expect(
      pool.submit(makeTransfer(fix, fix.traderA, fix.traderB.address, { fee: 40n }), fix.state)
        .accepted
    ).toBe(true);

    const result = produceBlock({
      params: fix.params,
      parent: fix.genesisBlock,
      state: fix.state,
      pool,
      validator: fix.params.genesis.validator,
      nowSeconds: fix.params.genesis.timestamp + 10
    });

    if (!result.produced) throw new Error(`expected a block: ${result.message}`);
    expect(result.state.burnedFeesBaseUnits).toBe(0n);
    expect(account(result.state, fix.validator.address).balance).toBe(
      account(fix.state, fix.validator.address).balance + 40n
    );
  });

  it('refuses to produce an empty block by default', () => {
    const fix = makeFixture();
    const pool = new TransactionPool(fix.params);

    const result = produceBlock({
      params: fix.params,
      parent: fix.genesisBlock,
      state: fix.state,
      pool,
      validator: fix.params.genesis.validator,
      nowSeconds: fix.params.genesis.timestamp + 10
    });

    expect(result.produced).toBe(false);
    if (result.produced) throw new Error('expected no block');
    expect(result.reason).toBe('pool_empty');
    expect(result.message.length).toBeGreaterThan(0);
    expect(DEV_BLOCK_INTERVAL_SECONDS).toBeGreaterThan(0);
  });

  it('emits an empty block when asked to keep the chain ticking', () => {
    const fix = makeFixture();
    const pool = new TransactionPool(fix.params);

    const result = produceBlock({
      params: fix.params,
      parent: fix.genesisBlock,
      state: fix.state,
      pool,
      validator: fix.params.genesis.validator,
      nowSeconds: fix.params.genesis.timestamp + 10,
      includeEmpty: true
    });

    if (!result.produced) throw new Error(`expected a block: ${result.message}`);
    expect(result.block.transactions).toHaveLength(0);
    expect(result.state.height).toBe(1);
  });

  it('dates a block after its parent even when the node clock has not moved', () => {
    const fix = makeFixture();
    const pool = new TransactionPool(fix.params);
    expect(
      pool.submit(makeTransfer(fix, fix.traderA, fix.traderB.address), fix.state).accepted
    ).toBe(true);

    // Equal to the parent timestamp: the producer must still move the clock forward.
    const result = produceBlock({
      params: fix.params,
      parent: fix.genesisBlock,
      state: fix.state,
      pool,
      validator: fix.params.genesis.validator,
      nowSeconds: fix.params.genesis.timestamp
    });

    if (!result.produced) throw new Error(`expected a block: ${result.message}`);
    expect(result.block.header.timestamp).toBe(fix.genesisBlock.header.timestamp + 1);
  });

  it('earns no extra trust for producing: an unauthorized validator is rejected', () => {
    const fix = makeFixture();
    const pool = new TransactionPool(fix.params);
    const transfer = makeTransfer(fix, fix.traderA, fix.traderB.address);
    expect(pool.submit(transfer, fix.state).accepted).toBe(true);

    // trader-2 is funded at genesis but is not in params.validators.
    const result = produceBlock({
      params: fix.params,
      parent: fix.genesisBlock,
      state: fix.state,
      pool,
      validator: fix.traderB.address,
      nowSeconds: fix.params.genesis.timestamp + 10
    });

    expect(result.produced).toBe(false);
    if (result.produced) throw new Error('expected rejection');
    expect(result.reason).toBe('block_validator_unauthorized');
    // Nothing applied: the pool keeps the transaction for the next tick.
    expect(pool.size).toBe(1);
  });

  it('does not pack a transaction the current state no longer accepts', () => {
    const fix = makeFixture();
    const pool = new TransactionPool(fix.params);
    const stale = makeTransfer(fix, fix.traderA, fix.traderB.address, { nonce: 0n });
    expect(pool.submit(stale, fix.state).accepted).toBe(true);

    // A block produced elsewhere confirms a different spend by the same sender first.
    const elsewhere = applyOutside(fix, [
      makeTransfer(fix, fix.traderA, fix.treasury.address, { nonce: 0n })
    ]);

    const result = produceBlock({
      params: fix.params,
      parent: elsewhere.block,
      state: elsewhere.state,
      pool,
      validator: fix.params.genesis.validator,
      nowSeconds: elsewhere.block.header.timestamp + DEV_BLOCK_INTERVAL_SECONDS
    });

    expect(result.produced).toBe(false);
    if (result.produced) throw new Error('expected no block');
    expect(result.reason).toBe('pool_empty');
    // The pool is not a garbage collector: dropping stale entries is an explicit call.
    expect(pool.has(stale.id)).toBe(true);
  });

  it('is deterministic: identical inputs produce the identical block hash', () => {
    const fix = makeFixture();
    const transfer = makeTransfer(fix, fix.traderA, fix.traderB.address);
    const pools = [new TransactionPool(fix.params), new TransactionPool(fix.params)];
    for (const pool of pools) expect(pool.submit(transfer, fix.state).accepted).toBe(true);

    const produced = pools.map((pool) =>
      produceBlock({
        params: fix.params,
        parent: fix.genesisBlock,
        state: fix.state,
        pool,
        validator: fix.params.genesis.validator,
        nowSeconds: fix.params.genesis.timestamp + 10
      })
    );
    const [first, second] = produced;
    if (first === undefined || second === undefined) throw new Error('expected two results');
    if (!first.produced || !second.produced) throw new Error('expected both to produce');
    expect(first.block.hash).toBe(second.block.hash);
    expect(first.state).toEqual(second.state);
  });
});
