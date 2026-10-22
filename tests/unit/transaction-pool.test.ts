import { describe, expect, it } from 'vitest';
import { validateAndApplyBlock } from '@nexora/blockchain-core';
import { DEFAULT_POOL_CAPACITY, TransactionPool } from '@nexora/transaction-engine';
import type { BlockchainState } from '@nexora/shared-types';
import { makeBlock, makeFixture, makeTransfer } from './helpers.js';

function balance(state: BlockchainState, address: string): bigint {
  return state.accounts.get(address)?.balance ?? 0n;
}

describe('TransactionPool.submit', () => {
  it('accepts a valid transfer and keeps arrival order', () => {
    const fix = makeFixture();
    const pool = new TransactionPool(fix.params);

    const first = pool.submit(makeTransfer(fix, fix.traderA, fix.traderB.address), fix.state);
    const second = pool.submit(makeTransfer(fix, fix.traderB, fix.traderA.address), fix.state);
    const third = pool.submit(makeTransfer(fix, fix.treasury, fix.traderA.address), fix.state);

    expect(first.accepted).toBe(true);
    expect(second.accepted).toBe(true);
    expect(third.accepted).toBe(true);
    expect(pool.size).toBe(3);
    expect(pool.pending().map((tx) => tx.amount)).toEqual([1_000n, 1_000n, 1_000n]);
    expect(DEFAULT_POOL_CAPACITY).toBeGreaterThan(0);
  });

  it('suppresses a re-relayed pending transaction instead of rejecting it', () => {
    const fix = makeFixture();
    const pool = new TransactionPool(fix.params);
    const transaction = makeTransfer(fix, fix.traderA, fix.traderB.address);

    const fresh = pool.submit(transaction, fix.state, 'peer');
    const relayed = pool.submit(transaction, fix.state, 'peer');

    expect(fresh).toMatchObject({ accepted: true, duplicate: false });
    expect(relayed).toMatchObject({ accepted: true, duplicate: true });
    if (!fresh.accepted || !relayed.accepted)
      throw new Error('expected both submissions to be accepted');
    // The duplicate is the stored object, not the one the peer handed over.
    expect(relayed.transaction).toBe(fresh.transaction);
    expect(pool.size).toBe(1);
  });

  it('rejects a transaction that is already in the chain', () => {
    const fix = makeFixture();
    const pool = new TransactionPool(fix.params);
    const transaction = makeTransfer(fix, fix.traderA, fix.traderB.address);

    const block = makeBlock(fix.params, fix.genesisBlock, [transaction]);
    const applied = validateAndApplyBlock(block, {
      params: fix.params,
      parent: fix.genesisBlock,
      includedTransactionIds: fix.state.includedTransactionIds,
      nowSeconds: block.header.timestamp,
      state: fix.state
    });
    if (!applied.valid) throw new Error(applied.message);

    const replay = pool.submit(transaction, applied.state, 'peer');
    expect(replay).toMatchObject({ accepted: false, code: 'duplicate_transaction' });
    expect(pool.size).toBe(0);
  });

  it('rejects a tampered amount because the signature no longer covers it', () => {
    const fix = makeFixture();
    const pool = new TransactionPool(fix.params);
    const tampered = {
      ...makeTransfer(fix, fix.traderA, fix.traderB.address),
      amount: 9_999_999n
    };

    expect(pool.submit(tampered, fix.state)).toMatchObject({
      accepted: false,
      code: 'signature_invalid'
    });
    expect(pool.size).toBe(0);
  });

  it('rejects a stale nonce', () => {
    const fix = makeFixture();
    const pool = new TransactionPool(fix.params);

    expect(
      pool.submit(makeTransfer(fix, fix.traderA, fix.traderB.address, { nonce: 4n }), fix.state)
    ).toMatchObject({ accepted: false, code: 'nonce_mismatch' });
  });

  it('rejects a transfer the sender cannot afford', () => {
    const fix = makeFixture();
    const pool = new TransactionPool(fix.params);

    expect(
      pool.submit(
        makeTransfer(fix, fix.traderA, fix.traderB.address, {
          amount: balance(fix.state, fix.traderA.address)
        }),
        fix.state
      )
    ).toMatchObject({ accepted: false, code: 'insufficient_balance' });
  });

  it('refuses to exceed its capacity and names the traffic origin', () => {
    const fix = makeFixture();
    const pool = new TransactionPool(fix.params, 2);

    expect(
      pool.submit(makeTransfer(fix, fix.traderA, fix.traderB.address), fix.state).accepted
    ).toBe(true);
    expect(
      pool.submit(makeTransfer(fix, fix.traderB, fix.traderA.address), fix.state).accepted
    ).toBe(true);

    const overflow = pool.submit(
      makeTransfer(fix, fix.treasury, fix.traderA.address),
      fix.state,
      'peer'
    );
    expect(overflow).toMatchObject({ accepted: false, code: 'pool_full' });
    if (!overflow.accepted) {
      expect(overflow.message).toContain('peer');
      expect(overflow.message).toContain('2-transaction capacity');
    }
    expect(pool.size).toBe(2);
  });
});

describe('TransactionPool.selectForBlock', () => {
  it('packs in arrival order up to the requested limit', () => {
    const fix = makeFixture();
    const pool = new TransactionPool(fix.params);
    const a = makeTransfer(fix, fix.traderA, fix.traderB.address, { amount: 11n });
    const b = makeTransfer(fix, fix.traderB, fix.traderA.address, { amount: 22n });
    const c = makeTransfer(fix, fix.treasury, fix.traderA.address, { amount: 33n });
    for (const tx of [a, b, c]) expect(pool.submit(tx, fix.state).accepted).toBe(true);

    const packed = pool.selectForBlock(fix.state, 2);
    expect(packed.map((tx) => tx.id)).toEqual([a.id, b.id]);
  });

  it('never packs two spends of the same nonce', () => {
    const fix = makeFixture();
    const pool = new TransactionPool(fix.params);
    const first = makeTransfer(fix, fix.traderA, fix.traderB.address, { amount: 1_000n });
    const competing = makeTransfer(fix, fix.traderA, fix.treasury.address, { amount: 2_000n });

    // Both are individually valid against the ledger, so the pool holds both.
    expect(pool.submit(first, fix.state).accepted).toBe(true);
    expect(pool.submit(competing, fix.state).accepted).toBe(true);

    const packed = pool.selectForBlock(fix.state);
    expect(packed.map((tx) => tx.id)).toEqual([first.id]);
  });

  it('packing the whole pool never over-spends an account', () => {
    const fix = makeFixture();
    const pool = new TransactionPool(fix.params);
    const senderBalance = balance(fix.state, fix.traderA.address);
    // Three competing transfers, all affordable *individually*, all at the sender's current nonce.
    const competing = [fix.traderB.address, fix.treasury.address, fix.validator.address].map(
      (recipient, index) =>
        makeTransfer(fix, fix.traderA, recipient, {
          amount: senderBalance - 10n - BigInt(index),
          nonce: 0n
        })
    );
    const otherSender = makeTransfer(fix, fix.traderB, fix.traderA.address, { amount: 1_000n });
    for (const tx of [...competing, otherSender])
      expect(pool.submit(tx, fix.state).accepted).toBe(true);

    const packed = pool.selectForBlock(fix.state);

    expect(packed.map((tx) => tx.from)).toEqual([fix.traderA.address, fix.traderB.address]);
    const spentByTraderA = packed
      .filter((tx) => tx.from === fix.traderA.address)
      .reduce((total, tx) => total + tx.amount + tx.fee, 0n);
    expect(spentByTraderA).toBeLessThanOrEqual(senderBalance);
  });

  it('skips transactions the current state already includes', () => {
    const fix = makeFixture();
    const pool = new TransactionPool(fix.params);
    const confirmed = makeTransfer(fix, fix.traderA, fix.traderB.address, { amount: 1_000n });
    const pending = makeTransfer(fix, fix.traderB, fix.traderA.address, { amount: 500n });

    const block = makeBlock(fix.params, fix.genesisBlock, [confirmed]);
    const applied = validateAndApplyBlock(block, {
      params: fix.params,
      parent: fix.genesisBlock,
      includedTransactionIds: fix.state.includedTransactionIds,
      nowSeconds: block.header.timestamp,
      state: fix.state
    });
    if (!applied.valid) throw new Error(applied.message);

    // Submitted before the block existed, so the pool still holds the confirmed one.
    expect(pool.submit(confirmed, fix.state).accepted).toBe(true);
    expect(pool.submit(pending, fix.state).accepted).toBe(true);

    const packed = pool.selectForBlock(applied.state);
    expect(packed.map((tx) => tx.id)).toEqual([pending.id]);
  });
});

describe('TransactionPool bookkeeping', () => {
  it('retainUnincluded drops confirmed transactions and returns their ids', () => {
    const fix = makeFixture();
    const pool = new TransactionPool(fix.params);
    const confirmed = makeTransfer(fix, fix.traderA, fix.traderB.address);
    const kept = makeTransfer(fix, fix.traderB, fix.traderA.address);
    for (const tx of [confirmed, kept]) expect(pool.submit(tx, fix.state).accepted).toBe(true);

    const removed = pool.retainUnincluded(new Set([confirmed.id]));

    expect(removed).toEqual([confirmed.id]);
    expect(pool.has(confirmed.id)).toBe(false);
    expect(pool.has(kept.id)).toBe(true);
    expect(pool.size).toBe(1);
  });

  it('revalidate drops entries the current ledger no longer accepts', () => {
    const fix = makeFixture();
    const pool = new TransactionPool(fix.params);
    const spent = makeTransfer(fix, fix.traderA, fix.traderB.address, { amount: 1_000n });
    const stale = makeTransfer(fix, fix.traderA, fix.treasury.address, { amount: 1_000n });
    const untouched = makeTransfer(fix, fix.traderB, fix.traderA.address, { amount: 1_000n });
    for (const tx of [spent, stale, untouched])
      expect(pool.submit(tx, fix.state).accepted).toBe(true);

    const block = makeBlock(fix.params, fix.genesisBlock, [spent]);
    const applied = validateAndApplyBlock(block, {
      params: fix.params,
      parent: fix.genesisBlock,
      includedTransactionIds: fix.state.includedTransactionIds,
      nowSeconds: block.header.timestamp,
      state: fix.state
    });
    if (!applied.valid) throw new Error(applied.message);

    const removed = pool.revalidate(applied.state);

    // `spent` is now a replay and `stale` repeats a used nonce; `untouched` still validates.
    expect([...removed].sort()).toEqual([spent.id, stale.id].sort());
    expect(pool.pending().map((tx) => tx.id)).toEqual([untouched.id]);
  });

  it('clear empties the pool', () => {
    const fix = makeFixture();
    const pool = new TransactionPool(fix.params);
    expect(
      pool.submit(makeTransfer(fix, fix.traderA, fix.traderB.address), fix.state).accepted
    ).toBe(true);

    pool.clear();

    expect(pool.size).toBe(0);
    expect(pool.pending()).toHaveLength(0);
  });
});
