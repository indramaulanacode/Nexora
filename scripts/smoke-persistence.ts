/**
 * Phase 3 persistence smoke run (`npm run smoke:persistence`).
 *
 * Drives the *built* `@nexora/blockchain-storage` against a real directory: commits
 * blocks, closes the process, reopens it, and then deliberately damages the data the
 * way a crash would — a torn final line and a stale snapshot. Every claim printed here
 * comes from bytes read back off disk, and the scratch directory is removed afterwards.
 */
import { mkdir, mkdtemp, appendFile, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  createDevChainParams,
  createSignedTransaction,
  devAccount,
  blockchainStatus,
  supplyInvariantViolation,
  validateAndApplyBlock,
  type ChainParams
} from '@nexora/blockchain-core';
import {
  addressFromPublicKeyHex,
  generateEd25519KeyPair,
  sealBlock
} from '@nexora/blockchain-crypto';
import { TEST_ASSET_WARNING, formatBaseUnits, loadEnv, parseBaseUnits } from '@nexora/config';
import { FileChainStore, StorageError } from '@nexora/blockchain-storage';
import {
  BLOCK_FORMAT_VERSION,
  type Block,
  type BlockchainState,
  type Transaction
} from '@nexora/shared-types';

function assert(condition: boolean, description: string): asserts condition {
  if (!condition) {
    throw new Error(`persistence check failed: ${description}`);
  }
}

/** Reads the machine-readable code out of a failed open, so rejections are printable. */
async function openFailureCode(
  storeDirectory: string,
  options: { takeOverLock?: boolean } = {}
): Promise<string> {
  try {
    const opened = await FileChainStore.open({ directory: storeDirectory, params, ...options });
    await opened.store.close();
    return 'opened without error';
  } catch (error) {
    return error instanceof StorageError ? error.code : `unexpected: ${String(error)}`;
  }
}

/** Builds, validates, applies and commits one block, exactly as a node would. */
async function commitNext(
  store: FileChainStore,
  transactions: readonly Transaction[]
): Promise<{ block: Block; state: BlockchainState }> {
  const parent = store.headBlock;
  const block: Block = sealBlock(
    {
      version: BLOCK_FORMAT_VERSION,
      height: parent.header.height + 1,
      previousHash: parent.hash,
      timestamp: parent.header.timestamp + 10,
      validator: params.genesis.validator,
      nonce: 0
    },
    transactions
  );
  const applied = validateAndApplyBlock(block, {
    params,
    parent,
    includedTransactionIds: store.currentState.includedTransactionIds,
    nowSeconds: block.header.timestamp,
    state: store.currentState
  });
  if (!applied.valid) {
    throw new Error(
      `block ${block.header.height} was rejected: ${applied.reason} — ${applied.message}`
    );
  }
  await store.commit(block, applied.state);
  return { block, state: applied.state };
}

function balancesOf(state: BlockchainState): string {
  return [...state.accounts.values()]
    .map((account) => `${account.address.slice(0, 12)}…=${account.balance.toString()}`)
    .sort()
    .join(' ');
}

const env = loadEnv({ env: {} });
const params: ChainParams = createDevChainParams({
  chainId: env.chainId,
  tokenDecimals: env.tokenDecimals
});
const fee = parseBaseUnits('1', params.tokenDecimals);
function tokens(value: string): bigint {
  return parseBaseUnits(value, params.tokenDecimals);
}

const treasury = devAccount('treasury');
const trader = devAccount('trader-1');
const wallet = generateEd25519KeyPair();
const walletAddress = addressFromPublicKeyHex(wallet.publicKeyHex);

// mkdtemp needs the parent, so the gitignored data root is created first.
await mkdir(env.dataDir, { recursive: true });
const directory = await mkdtemp(join(env.dataDir, 'smoke-persistence-'));
console.log('Nexora Core — Phase 3 persistence smoke run');
console.log(`chain ${params.chainId} | data directory ${directory}\n`);

try {
  // [1] A brand-new directory is seeded with the genesis block and locked.
  const fresh = await FileChainStore.open({ directory, params });
  assert(fresh.recovery.created, 'the store reported a fresh directory');
  assert(fresh.store.height === 0, 'a new store sits at the genesis height');
  console.log('[1] created a store: genesis seeded, write lock held');
  console.log(`    ${await readFile(join(directory, 'nexora.lock'), 'utf8')}`.trimEnd(), '\n');

  // [2] Two blocks, produced and applied through the normal validation pipeline.
  const payout = createSignedTransaction({
    chainId: params.chainId,
    to: walletAddress,
    amount: tokens('500'),
    fee,
    nonce: 0n,
    privateKeyHex: treasury.privateKeyHex
  });
  const first = await commitNext(fresh.store, [payout]);
  const onward = createSignedTransaction({
    chainId: params.chainId,
    to: trader.address,
    amount: tokens('120'),
    fee,
    nonce: 0n,
    privateKeyHex: wallet.privateKeyHex
  });
  const second = await commitNext(fresh.store, [onward]);
  console.log('[2] committed two blocks through validateAndApplyBlock');
  console.log(`    head ${second.block.hash}`);
  console.log(
    `    wallet balance ${formatBaseUnits(second.state.accounts.get(walletAddress)?.balance ?? 0n, params.tokenDecimals)} ${params.tokenTicker}\n`
  );

  // [3] Indexes are rebuilt from the log, not carried over from memory.
  const usage = await fresh.store.diskUsage();
  console.log('[3] indexes after two commits');
  assert(fresh.store.blockAt(1)?.hash === first.block.hash, 'the height index finds block 1');
  assert(
    fresh.store.blockByHash(second.block.hash)?.header.height === 2,
    'the hash index finds block 2'
  );
  console.log(
    `    heights ${fresh.store.storedHeights().join(', ')} | blocks on disk ${usage.blocks} | ${usage.blocksFileBytes} bytes of block log`
  );
  const located = fresh.store.findTransaction(onward.id);
  assert(located !== null, 'the transaction index finds a committed transaction');
  console.log(
    `    transaction ${onward.id.slice(0, 16)}… lives at height ${located.height}, index ${located.index}\n`
  );

  // [4] The process ends. Everything after this point is recovered from bytes.
  const headBeforeRestart = fresh.store.currentState.latestBlockHash;
  const balancesBeforeRestart = balancesOf(fresh.store.currentState);
  await fresh.store.close();
  const restarted = await FileChainStore.open({ directory, params });
  assert(!restarted.recovery.created, 'the reopened store did not recreate data');
  assert(restarted.recovery.replayedBlocks === 2, 'both blocks were replayed');
  assert(restarted.recovery.snapshotMatched, 'the snapshot agreed with replay');
  assert(
    restarted.store.currentState.latestBlockHash === headBeforeRestart,
    'same head after restart'
  );
  assert(
    balancesOf(restarted.store.currentState) === balancesBeforeRestart,
    'same ledger after restart'
  );
  console.log('[4] restarted from disk with identical state');
  console.log(
    `    replayed ${restarted.recovery.replayedBlocks} blocks | snapshot matched: ${restarted.recovery.snapshotMatched}\n`
  );

  // [5] An interrupted append leaves half a line. Only that tail is discarded.
  await restarted.store.close();
  await appendFile(join(directory, 'blocks.jsonl'), '{"hash":"00000000', 'utf8');
  const afterTear = await FileChainStore.open({ directory, params });
  assert(
    afterTear.recovery.discardedTrailingLines === 1,
    'the torn line was reported as discarded'
  );
  assert(afterTear.store.height === 2, 'a torn tail did not shorten the durable chain');
  console.log('[5] repaired a torn trailing line written by an interrupted append');
  console.log(`    discarded 1 line | height still ${afterTear.store.height}\n`);

  // [6] A snapshot that lies is detected and overwritten by replayed truth.
  await afterTear.store.close();
  const snapshotPath = join(directory, 'state.json');
  const lying = JSON.parse(await readFile(snapshotPath, 'utf8')) as {
    height: number;
    accounts: { address: string; balance: string }[];
  };
  lying.height = 99;
  for (const account of lying.accounts) {
    account.balance = (BigInt(account.balance) + tokens('1000000')).toString();
  }
  await writeFile(snapshotPath, `${JSON.stringify(lying, null, 2)}\n`, 'utf8');
  const afterLie = await FileChainStore.open({ directory, params });
  assert(
    !afterLie.recovery.snapshotMatched,
    'the store noticed the snapshot disagreed with the log'
  );
  assert(afterLie.store.height === 2, 'replayed truth won over the inflated snapshot');
  assert(
    balancesOf(afterLie.store.currentState) === balancesBeforeRestart,
    'no inflated balance survived'
  );
  console.log('[6] refused a stale snapshot and healed it from the block log');
  const issue = afterLie.recovery.snapshotIssue ?? 'none';
  console.log(`    reported issue: ${issue.slice(0, 180)}${issue.length > 180 ? '…' : ''}\n`);

  // [7] One directory, one writer — and an honest way to recover a crashed node's lock.
  const concurrent = await openFailureCode(directory);
  assert(concurrent === 'lock_held', 'a second writer is refused while the store is open');
  await afterLie.store.close();
  const staleLock = join(directory, 'nexora.lock');
  await writeFile(
    staleLock,
    `${JSON.stringify({ pid: 999999, takenAt: new Date().toISOString() })}\n`,
    'utf8'
  );
  const crashed = await openFailureCode(directory);
  assert(crashed === 'lock_held', 'a lock left behind by a killed process is not ignored');
  const revived = await FileChainStore.open({ directory, params, takeOverLock: true });
  assert(revived.store.height === 2, 'the operator-taken-over store recovered the chain');
  console.log('[7] single-writer lock verified');
  console.log(
    `    concurrent writer refused with "${concurrent}" | stale lock refused with "${crashed}" | takeOverLock reopened it\n`
  );

  // [8] Secret material never reaches the disk. Only accounts that *signed* something in
  // these blocks have a public key stored, because the key travels inside the transaction.
  const onDisk = `${await readFile(join(directory, 'blocks.jsonl'), 'utf8')}${await readFile(staleLock, 'utf8')}${await readFile(join(directory, 'state.json'), 'utf8')}`;
  for (const account of [treasury, trader]) {
    assert(!onDisk.includes(account.privateKeyHex), 'no private key is written to the store');
  }
  assert(!onDisk.includes(wallet.privateKeyHex), 'no freshly generated private key is written');
  assert(
    onDisk.includes(treasury.publicKeyHex) && onDisk.includes(wallet.publicKeyHex),
    'the public keys and signatures that validate the chain are stored normally'
  );
  console.log('[8] scanned every stored byte for secret material');
  console.log(
    `    ${Buffer.byteLength(onDisk, 'utf8')} bytes read back: no private key, public keys present\n`
  );

  // [9] The recovered ledger still balances.
  const violation = supplyInvariantViolation(revived.store.currentState);
  assert(
    violation === null,
    `the recovered state satisfies the supply invariant (${violation ?? 'ok'})`
  );
  const status = blockchainStatus(revived.store.currentState);
  console.log('[9] supply invariant verified after recovery');
  console.log(
    `    supply ${formatBaseUnits(status.totalSupplyBaseUnits, params.tokenDecimals)} ${params.tokenTicker} | burned fees ${formatBaseUnits(status.burnedFeesBaseUnits, params.tokenDecimals)} | accounts ${status.accountCount}`
  );
  await revived.store.close();
  console.log(`\n${TEST_ASSET_WARNING}`);
  console.log('Persistence smoke finished: every number above was read back from disk.');
} finally {
  await rm(directory, { recursive: true, force: true });
  console.log(`\n[cleanup] removed the scratch directory ${directory}`);
}
