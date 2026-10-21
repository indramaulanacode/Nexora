import { randomUUID } from 'node:crypto';
import { access, appendFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createDevChainParams,
  createGenesis,
  validateAndApplyBlock,
  type ChainParams
} from '@nexora/blockchain-core';
import { FileChainStore, StorageError } from '@nexora/blockchain-storage';
import type { Block, BlockchainState, Transaction } from '@nexora/shared-types';
import { makeBlock, makeFixture, makeTransfer, type Fixture } from '../unit/helpers.js';

/**
 * Phase 3 integration tests: the store against real temporary directories.
 * Nothing is mocked — every case writes bytes, closes the store, and opens it again.
 */

const fix: Fixture = makeFixture();

/** Asserts an open attempt fails with the expected machine-readable code. */
async function expectOpenFailure(
  directory: string,
  code: string,
  params: ChainParams = fix.params
): Promise<void> {
  try {
    const { store } = await FileChainStore.open({ directory, params });
    await store.close();
  } catch (error) {
    expect(error).toBeInstanceOf(StorageError);
    expect(error).toMatchObject({ code });
    return;
  }
  throw new Error(`expected a StorageError with code "${code}"`);
}

/** Builds, validates, applies and commits one block, exactly as a node would. */
async function commitNext(
  store: FileChainStore,
  transactions: readonly Transaction[],
  params: ChainParams = fix.params
): Promise<{ block: Block; state: BlockchainState }> {
  const parent = store.headBlock;
  const block = makeBlock(params, parent, transactions);
  const applied = validateAndApplyBlock(block, {
    params,
    parent,
    includedTransactionIds: store.currentState.includedTransactionIds,
    nowSeconds: block.header.timestamp,
    state: store.currentState
  });
  if (!applied.valid) {
    throw new Error(`test block was rejected: ${applied.message}`);
  }
  await store.commit(block, applied.state);
  return { block, state: applied.state };
}

function balances(state: BlockchainState): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [address, account] of state.accounts) {
    out[address] = `${account.balance.toString()}/${account.nonce.toString()}`;
  }
  return out;
}

let directory = '';

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'nexora-store-'));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe('creating a store', () => {
  it('seeds the genesis block and writes the block log, snapshot and lock', async () => {
    const { store, recovery } = await FileChainStore.open({ directory, params: fix.params });
    try {
      expect(recovery.created).toBe(true);
      expect(store.height).toBe(0);
      expect(store.genesis.hash).toBe(createGenesis(fix.params).block.hash);
      expect(store.currentState.totalSupplyBaseUnits).toBe(fix.state.totalSupplyBaseUnits);

      const blocksFile = await readFile(join(directory, 'blocks.jsonl'), 'utf8');
      expect(blocksFile.split('\n').filter((line) => line.trim() !== '')).toHaveLength(1);
      const snapshot = JSON.parse(await readFile(join(directory, 'state.json'), 'utf8')) as {
        format: number;
        height: number;
        chainId: string;
      };
      expect(snapshot).toMatchObject({ format: 1, height: 0, chainId: fix.params.chainId });
      await expect(readFile(join(directory, 'nexora.lock'), 'utf8')).resolves.toContain(
        String(process.pid)
      );
    } finally {
      await store.close();
    }
  });

  it('refuses a data directory that tries to escape with ".."', async () => {
    // Deliberately not joined: join() would resolve the ".." away and the store would
    // never see the escape attempt it exists to reject.
    const name = `escape-${randomUUID()}`;
    await expectOpenFailure(`${directory}/../${name}`, 'directory_unavailable');
    await expect(access(join(directory, '..', name))).rejects.toThrow();
  });
});

describe('restart recovery', () => {
  it('reopens a committed chain with identical state and working indexes', async () => {
    const { store } = await FileChainStore.open({ directory, params: fix.params });
    const payout = await commitNext(store, [makeTransfer(fix, fix.traderA, fix.traderB.address)]);
    const second = await commitNext(store, [
      makeTransfer(fix, fix.traderA, fix.traderB.address, { nonce: 1n })
    ]);
    const expectedBalances = balances(store.currentState);
    const expectedHead = store.currentState.latestBlockHash;
    await store.close();

    const reopened = await FileChainStore.open({ directory, params: fix.params });
    try {
      expect(reopened.recovery).toMatchObject({
        created: false,
        discardedTrailingLines: 0,
        replayedBlocks: 2,
        snapshotMatched: true
      });
      expect(reopened.store.height).toBe(2);
      expect(reopened.store.currentState.latestBlockHash).toBe(expectedHead);
      expect(balances(reopened.store.currentState)).toEqual(expectedBalances);
      expect(reopened.store.blockAt(1)?.hash).toBe(payout.block.hash);
      expect(reopened.store.blockByHash(second.block.hash)?.header.height).toBe(2);
      expect(reopened.store.headBlock.hash).toBe(second.block.hash);
      const firstId = payout.block.transactions[0]?.id ?? '';
      expect(reopened.store.findTransaction(firstId)).toMatchObject({
        height: 1,
        blockHash: payout.block.hash,
        index: 0
      });
      expect(reopened.store.storedHeights()).toEqual([0, 1, 2]);
      expect(await reopened.store.diskUsage()).toMatchObject({ blocks: 3 });
    } finally {
      await reopened.store.close();
    }
  });

  it('drops only an interrupted trailing line and keeps the durable chain', async () => {
    const { store } = await FileChainStore.open({ directory, params: fix.params });
    await commitNext(store, [makeTransfer(fix, fix.traderA, fix.traderB.address)]);
    await store.close();

    // A crash mid-append leaves a partial line with no terminating newline.
    await appendFile(join(directory, 'blocks.jsonl'), '{"hash":"deadbeef');

    const reopened = await FileChainStore.open({ directory, params: fix.params });
    expect(reopened.recovery.discardedTrailingLines).toBe(1);
    expect(reopened.store.height).toBe(1);
    expect(reopened.recovery.snapshotMatched).toBe(true);
    await reopened.store.close();

    // The repair is written to disk, so a second open sees a clean log.
    const again = await FileChainStore.open({ directory, params: fix.params });
    expect(again.recovery.discardedTrailingLines).toBe(0);
    await again.store.close();
  });

  it('refuses to open when damage is in the middle of the log', async () => {
    const { store } = await FileChainStore.open({ directory, params: fix.params });
    await commitNext(store, [makeTransfer(fix, fix.traderA, fix.traderB.address)]);
    await store.close();

    const path = join(directory, 'blocks.jsonl');
    const lines = (await readFile(path, 'utf8')).split('\n').filter((line) => line !== '');
    lines[1] = 'not-json';
    await writeFile(path, `${lines.join('\n')}\n`);

    await expectOpenFailure(directory, 'corrupt_record');
  });

  it('repairs a snapshot that disagrees with the block log instead of trusting it', async () => {
    const { store } = await FileChainStore.open({ directory, params: fix.params });
    await commitNext(store, [makeTransfer(fix, fix.traderA, fix.traderB.address)]);
    const truth = balances(store.currentState);
    await store.close();

    const snapshotPath = join(directory, 'state.json');
    const tampered = JSON.parse(await readFile(snapshotPath, 'utf8')) as {
      height: number;
      accounts: { balance: string }[];
    };
    tampered.height = 99;
    if (tampered.accounts[0]) tampered.accounts[0].balance = '999999999999';
    await writeFile(snapshotPath, JSON.stringify(tampered));

    const reopened = await FileChainStore.open({ directory, params: fix.params });
    expect(reopened.recovery.snapshotMatched).toBe(false);
    expect(reopened.recovery.snapshotIssue).toContain('height 99 vs replayed 1');
    // Replay truth wins: the ledger is what the blocks say it is.
    expect(balances(reopened.store.currentState)).toEqual(truth);
    expect(reopened.store.height).toBe(1);
    await reopened.store.close();

    // Rewriting the snapshot healed the file, so the next open is clean.
    const healed = await FileChainStore.open({ directory, params: fix.params });
    expect(healed.recovery.snapshotMatched).toBe(true);
    await healed.store.close();
  });

  it('refuses a directory holding another chain', async () => {
    const { store } = await FileChainStore.open({ directory, params: fix.params });
    await commitNext(store, [makeTransfer(fix, fix.traderA, fix.traderB.address)]);
    await store.close();

    // Same dev allocation and timestamps, different chain id: the stored
    // transactions are signed for the original chain and replay rejects them.
    await expectOpenFailure(
      directory,
      'chain_mismatch',
      createDevChainParams({ chainId: 'nexora-other-1' })
    );
  });
});

describe('commit guards', () => {
  it('rejects a block that does not extend the stored head', async () => {
    const { store } = await FileChainStore.open({ directory, params: fix.params });
    const block = makeBlock(fix.params, store.headBlock, []);
    const applied = validateAndApplyBlock(block, {
      params: fix.params,
      parent: store.headBlock,
      includedTransactionIds: store.currentState.includedTransactionIds,
      nowSeconds: block.header.timestamp,
      state: store.currentState
    });
    if (!applied.valid) throw new Error(applied.message);

    await store.commit(block, applied.state);
    // Committing the same block twice: its height is no longer the next one.
    await expect(store.commit(block, applied.state)).rejects.toMatchObject({
      code: 'commit_rejected'
    });
    expect(store.height).toBe(1);
    await store.close();
  });

  it('rejects a state that does not match the block being committed', async () => {
    const { store } = await FileChainStore.open({ directory, params: fix.params });
    const block = makeBlock(fix.params, store.headBlock, [
      makeTransfer(fix, fix.traderA, fix.traderB.address)
    ]);
    const applied = validateAndApplyBlock(block, {
      params: fix.params,
      parent: store.headBlock,
      includedTransactionIds: store.currentState.includedTransactionIds,
      nowSeconds: block.header.timestamp,
      state: store.currentState
    });
    if (!applied.valid) throw new Error(applied.message);

    await expect(
      store.commit(block, { ...applied.state, latestBlockHash: 'ff'.repeat(32) })
    ).rejects.toMatchObject({ code: 'commit_rejected' });

    const onDisk = await readFile(join(directory, 'blocks.jsonl'), 'utf8');
    expect(onDisk.split('\n').filter((line) => line.trim() !== '')).toHaveLength(1);
    await store.close();
  });

  it('keeps secret material off the disk', async () => {
    const { store } = await FileChainStore.open({ directory, params: fix.params });
    await commitNext(store, [makeTransfer(fix, fix.traderA, fix.traderB.address)]);
    await store.close();

    const onDisk = [
      await readFile(join(directory, 'blocks.jsonl'), 'utf8'),
      await readFile(join(directory, 'state.json'), 'utf8')
    ].join('');
    for (const account of [fix.traderA, fix.traderB, fix.treasury, fix.validator]) {
      expect(onDisk).not.toContain(account.privateKeyHex);
    }
    // Public keys are on disk by design; private seeds must never appear.
    expect(onDisk).toContain(fix.traderA.publicKeyHex);
  });
});

describe('single writer per directory', () => {
  it('refuses a second writer unless the operator takes over the lock', async () => {
    const { store } = await FileChainStore.open({ directory, params: fix.params });

    await expect(FileChainStore.open({ directory, params: fix.params })).rejects.toMatchObject({
      code: 'lock_held'
    });

    // Explicit takeover models "the previous node was killed hard".
    const taken = await FileChainStore.open({ directory, params: fix.params, takeOverLock: true });
    expect(taken.store.height).toBe(0);
    await taken.store.close();

    await store.close();
  });
});
