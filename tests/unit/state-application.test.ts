import { describe, expect, it } from 'vitest';
import {
  applyBlock,
  blockchainStatus,
  createDevChainParams,
  createGenesis,
  devAccount,
  validateAndApplyBlock,
  type ChainParams
} from '@nexora/blockchain-core';
import type { Block, BlockchainState } from '@nexora/shared-types';
import { makeBlock, makeFixture, makeTransfer, type Fixture } from './helpers.js';

const NOW = () => Math.floor(Date.now() / 1000);

function snapshot(state: BlockchainState): string {
  return JSON.stringify(
    {
      height: state.height,
      latestBlockHash: state.latestBlockHash,
      burned: state.burnedFeesBaseUnits.toString(),
      accounts: [...state.accounts.entries()]
        .sort(([left], [right]) => (left < right ? -1 : 1))
        .map(([address, account]) => [
          address,
          account.balance.toString(),
          account.nonce.toString()
        ])
    },
    null,
    0
  );
}

function balanceOf(state: BlockchainState, address: string): bigint {
  return state.accounts.get(address)?.balance ?? 0n;
}

function nonceOf(state: BlockchainState, address: string): bigint {
  return state.accounts.get(address)?.nonce ?? -1n;
}

function expectInvariant(state: BlockchainState): void {
  const total = [...state.accounts.values()].reduce((sum, account) => sum + account.balance, 0n);
  expect(total + state.burnedFeesBaseUnits).toBe(state.totalSupplyBaseUnits);
}

function apply(
  fixture: Fixture,
  block: Block,
  state: BlockchainState = fixture.state
): ReturnType<typeof applyBlock> {
  return applyBlock(block, state, fixture.params);
}

describe('applyBlock', () => {
  const fix = makeFixture();

  it('moves value, advances nonces and records included transaction ids', () => {
    const toA = makeTransfer(fix, fix.treasury, fix.traderA.address, { amount: 1_000n, fee: 5n });
    const toB = makeTransfer(fix, fix.treasury, fix.traderB.address, {
      amount: 2_000n,
      fee: 5n,
      nonce: 1n
    });
    const block = makeBlock(fix.params, fix.genesisBlock, [toA, toB], { timestamp: NOW() });
    const applied = apply(fix, block);

    expect(applied.valid).toBe(true);
    if (!applied.valid) return;
    const state = applied.value;
    expect(balanceOf(state, fix.traderA.address)).toBe(
      balanceOf(fix.state, fix.traderA.address) + 1_000n
    );
    expect(balanceOf(state, fix.traderB.address)).toBe(
      balanceOf(fix.state, fix.traderB.address) + 2_000n
    );
    expect(balanceOf(state, fix.treasury.address)).toBe(
      balanceOf(fix.state, fix.treasury.address) - 3_010n
    );
    expect(nonceOf(state, fix.treasury.address)).toBe(2n);
    expect(state.height).toBe(1);
    expect(state.latestBlockHash).toBe(block.hash);
    expect(state.includedTransactionIds.has(toA.id)).toBe(true);
    expectInvariant(state);
  });

  it('materializes a recipient account that did not exist before', () => {
    const newcomer = devAccount('fresh-recipient');
    const block = makeBlock(
      fix.params,
      fix.genesisBlock,
      [makeTransfer(fix, fix.treasury, newcomer.address, { amount: 7n })],
      { timestamp: NOW() }
    );
    const applied = apply(fix, block);
    expect(applied.valid).toBe(true);
    if (!applied.valid) return;
    expect(applied.value.accounts.get(newcomer.address)).toEqual({
      address: newcomer.address,
      balance: 7n,
      nonce: 0n
    });
  });

  it('burns fees under feeMode burn without creating or destroying other units', () => {
    const block = makeBlock(
      fix.params,
      fix.genesisBlock,
      [makeTransfer(fix, fix.traderA, fix.traderB.address, { amount: 100n, fee: 4n })],
      { timestamp: NOW() }
    );
    const applied = apply(fix, block);
    expect(applied.valid).toBe(true);
    if (!applied.valid) return;
    expect(applied.value.burnedFeesBaseUnits).toBe(4n);
    expect(balanceOf(applied.value, fix.traderA.address)).toBe(
      balanceOf(fix.state, fix.traderA.address) - 104n
    );
    expectInvariant(applied.value);
  });

  it('credits the configured recipient under feeMode validator', () => {
    const validatorPaid = makeFixture({ feeMode: 'validator' });
    const block = makeBlock(
      validatorPaid.params,
      validatorPaid.genesisBlock,
      [
        makeTransfer(validatorPaid, validatorPaid.traderA, validatorPaid.traderB.address, {
          amount: 100n,
          fee: 4n
        })
      ],
      { timestamp: NOW() }
    );
    const applied = applyBlock(block, validatorPaid.state, validatorPaid.params);
    expect(applied.valid).toBe(true);
    if (!applied.valid) return;
    expect(applied.value.burnedFeesBaseUnits).toBe(0n);
    expect(balanceOf(applied.value, validatorPaid.validator.address)).toBe(
      balanceOf(validatorPaid.state, validatorPaid.validator.address) + 4n
    );
    expectInvariant(applied.value);
  });

  it('is neutral for a self-transfer apart from the fee', () => {
    const before = balanceOf(fix.state, fix.traderA.address);
    const block = makeBlock(
      fix.params,
      fix.genesisBlock,
      [makeTransfer(fix, fix.traderA, fix.traderA.address, { amount: 50n, fee: 3n })],
      { timestamp: NOW() }
    );
    const applied = apply(fix, block);
    expect(applied.valid).toBe(true);
    if (!applied.valid) return;
    expect(balanceOf(applied.value, fix.traderA.address)).toBe(before - 3n);
    expectInvariant(applied.value);
  });

  it('rejects a block that does not extend the state it is applied to', () => {
    const farFuture = makeBlock(fix.params, fix.genesisBlock, [], {
      timestamp: NOW(),
      height: 9
    });
    expect(apply(fix, farFuture)).toMatchObject({ valid: false, code: 'block_height_mismatch' });

    const detached = makeBlock(fix.params, fix.genesisBlock, [], { timestamp: NOW() });
    const orphan: Block = {
      ...detached,
      header: { ...detached.header, previousHash: '11'.repeat(32) }
    };
    expect(apply(fix, orphan)).toMatchObject({
      valid: false,
      code: 'block_previous_hash_mismatch'
    });
  });

  it('refuses to re-apply the genesis block, which createGenesis already materialized', () => {
    expect(apply(fix, fix.genesisBlock)).toMatchObject({
      valid: false,
      code: 'block_height_mismatch'
    });
  });

  it('refuses to apply a block to state belonging to another chain', () => {
    const otherParams: ChainParams = { ...fix.params, chainId: 'nexora-other' };
    expect(
      applyBlock(fix.genesisBlock, { ...fix.state, chainId: 'other' }, otherParams)
    ).toMatchObject({ valid: false, code: 'schema_invalid' });
  });

  it('keeps the state untouched when a later transaction in the block is invalid', () => {
    const first = makeTransfer(fix, fix.treasury, fix.traderA.address, { amount: 1_000n });
    // The second transaction repeats nonce 0, so it is invalid only once state moves.
    const second = makeTransfer(fix, fix.treasury, fix.traderB.address, { amount: 1_000n });
    const block = makeBlock(fix.params, fix.genesisBlock, [first, second], { timestamp: NOW() });

    const before = snapshot(fix.state);
    const applied = apply(fix, block);
    expect(applied).toMatchObject({ valid: false, code: 'block_transaction_invalid' });
    if (!applied.valid) expect(applied.message).toContain('transaction 1');
    expect(snapshot(fix.state)).toBe(before);
  });

  it('rejects a block whose second transaction overspends after the first one moved funds', () => {
    const balance = balanceOf(fix.state, fix.traderA.address);
    const drain = makeTransfer(fix, fix.traderA, fix.traderB.address, {
      amount: balance / 2n,
      fee: 1n
    });
    const greedy = makeTransfer(fix, fix.traderA, fix.traderB.address, {
      amount: balance / 2n,
      fee: 1n,
      nonce: 1n
    });
    const block = makeBlock(fix.params, fix.genesisBlock, [drain, greedy], { timestamp: NOW() });
    expect(apply(fix, block)).toMatchObject({ valid: false, code: 'block_transaction_invalid' });
  });

  it('rejects a transaction that two blocks both include', () => {
    const transaction = makeTransfer(fix, fix.treasury, fix.traderA.address);
    const blockOne = makeBlock(fix.params, fix.genesisBlock, [transaction], { timestamp: NOW() });
    const applied = apply(fix, blockOne);
    expect(applied.valid).toBe(true);
    if (!applied.valid) return;

    const blockTwo = makeBlock(fix.params, blockOne, [transaction], { timestamp: NOW() + 1 });
    expect(apply(fix, blockTwo, applied.value)).toMatchObject({
      valid: false,
      code: 'duplicate_transaction'
    });
  });

  it('applies a full block of sequential nonces and preserves the supply invariant', () => {
    const transactions = Array.from({ length: 100 }, (_unused, index) =>
      makeTransfer(fix, fix.treasury, fix.traderA.address, {
        amount: 10n,
        fee: 2n,
        nonce: BigInt(index)
      })
    );
    const block = makeBlock(fix.params, fix.genesisBlock, transactions, { timestamp: NOW() });
    const applied = apply(fix, block);
    expect(applied.valid).toBe(true);
    if (!applied.valid) return;
    expect(nonceOf(applied.value, fix.treasury.address)).toBe(100n);
    expect(balanceOf(applied.value, fix.treasury.address)).toBe(
      balanceOf(fix.state, fix.treasury.address) - 1_200n
    );
    expect(applied.value.includedTransactionIds.size).toBe(100);
    expectInvariant(applied.value);
  });
});

describe('validateAndApplyBlock', () => {
  const fix = makeFixture();

  it('returns the new state together with the block it came from', () => {
    const transaction = makeTransfer(fix, fix.treasury, fix.traderA.address);
    const block = makeBlock(fix.params, fix.genesisBlock, [transaction], { timestamp: NOW() });
    const result = validateAndApplyBlock(block, {
      params: fix.params,
      parent: fix.genesisBlock,
      includedTransactionIds: fix.state.includedTransactionIds,
      nowSeconds: NOW() + 1,
      state: fix.state
    });
    expect(result.valid).toBe(true);
    if (!result.valid) return;
    expect(result.block.hash).toBe(block.hash);
    expect(result.state.height).toBe(1);
  });

  it('reports a machine-readable reason and changes nothing for an invalid block', () => {
    const forged = { ...fix.genesisBlock, hash: '22'.repeat(32) };
    const result = validateAndApplyBlock(forged, {
      params: fix.params,
      parent: null,
      includedTransactionIds: fix.state.includedTransactionIds,
      nowSeconds: NOW(),
      state: fix.state
    });
    expect(result).toMatchObject({ valid: false, reason: 'block_hash_mismatch' });
  });
});

describe('two independently created nodes', () => {
  it('reach identical state after applying the same blocks', () => {
    const left = makeFixture();
    const rightParams: ChainParams = createDevChainParams();
    const right = createGenesis(rightParams);

    const transactions = [
      makeTransfer(left, left.treasury, left.traderA.address, { amount: 700n, fee: 3n }),
      makeTransfer(left, left.traderA, left.traderB.address, { amount: 111n, fee: 1n }),
      makeTransfer(left, left.validator, left.treasury.address, { amount: 5n, fee: 1n })
    ];
    const block = makeBlock(left.params, left.genesisBlock, transactions, { timestamp: NOW() });

    const leftApplied = applyBlock(block, left.state, left.params);
    const rightApplied = applyBlock({ ...block }, right.state, rightParams);
    expect(leftApplied.valid).toBe(true);
    expect(rightApplied.valid).toBe(true);
    if (!leftApplied.valid || !rightApplied.valid) return;

    expect(rightApplied.value.latestBlockHash).toBe(leftApplied.value.latestBlockHash);
    expect(snapshot(rightApplied.value)).toBe(snapshot(leftApplied.value));
  });

  it('rejects a peer block whose transaction order differs from the committed root', () => {
    const fix = makeFixture();
    const first = makeTransfer(fix, fix.treasury, fix.traderA.address, { amount: 100n });
    const second = makeTransfer(fix, fix.treasury, fix.traderB.address, {
      amount: 200n,
      nonce: 1n
    });
    const honest = makeBlock(fix.params, fix.genesisBlock, [first, second], { timestamp: NOW() });
    const reordered: Block = { ...honest, transactions: [second, first] };

    const result = validateAndApplyBlock(reordered, {
      params: fix.params,
      parent: fix.genesisBlock,
      includedTransactionIds: fix.state.includedTransactionIds,
      nowSeconds: NOW() + 1,
      state: fix.state
    });
    expect(result).toMatchObject({ valid: false, reason: 'block_merkle_root_mismatch' });
  });

  it('rejects a peer block whose transaction value was altered in transit', () => {
    const fix = makeFixture();
    const honest = makeTransfer(fix, fix.treasury, fix.traderA.address, { amount: 100n });
    const block = makeBlock(fix.params, fix.genesisBlock, [honest], { timestamp: NOW() });
    const inflated: Block = {
      ...block,
      transactions: [{ ...honest, amount: 100_000n }]
    };

    const result = validateAndApplyBlock(inflated, {
      params: fix.params,
      parent: fix.genesisBlock,
      includedTransactionIds: fix.state.includedTransactionIds,
      nowSeconds: NOW() + 1,
      state: fix.state
    });
    expect(result).toMatchObject({ valid: false, reason: 'signature_invalid' });
  });
});

describe('blockchainStatus', () => {
  it('summarizes the ledger for the future API', () => {
    const fix = makeFixture();
    const status = blockchainStatus(fix.state);
    expect(status.chainId).toBe(fix.params.chainId);
    expect(status.height).toBe(0);
    expect(status.latestBlockHash).toBe(fix.genesisBlock.hash);
    expect(status.accountCount).toBe(fix.state.accounts.size);
    expect(status.totalSupplyBaseUnits).toBe(fix.state.totalSupplyBaseUnits);
    expect(status.burnedFeesBaseUnits).toBe(0n);
  });
});
