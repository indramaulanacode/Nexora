import { mkdir, open, readFile, rename, unlink, type FileHandle } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import {
  applyBlock,
  createGenesis,
  supplyInvariantViolation,
  validateBlock,
  type ChainParams
} from '@nexora/blockchain-core';
import { computeBlockHash, hexEqual, merkleRootForTransactions } from '@nexora/blockchain-crypto';
import { GENESIS_HEIGHT } from '@nexora/config';
import type { Block, BlockchainState } from '@nexora/shared-types';
import {
  decodeBlockLine,
  decodeSnapshot,
  encodeBlockLine,
  encodeSnapshot,
  type DecodedSnapshot
} from './codec.js';
import { StorageError } from './errors.js';

const BLOCKS_FILE = 'blocks.jsonl';
const SNAPSHOT_FILE = 'state.json';
const LOCK_FILE = 'nexora.lock';

/** Where a stored transaction lives, for the future API and explorer. */
export interface TransactionLocation {
  readonly height: number;
  readonly blockHash: string;
  /** Position inside the block, 0-based. */
  readonly index: number;
}

/** What opening a directory actually found, so recovery is never silent. */
export interface RecoveryReport {
  readonly created: boolean;
  /** Incomplete trailing lines dropped after an interrupted append. */
  readonly discardedTrailingLines: number;
  readonly replayedBlocks: number;
  /** False when the snapshot disagreed with replaying the block log. */
  readonly snapshotMatched: boolean;
  readonly snapshotIssue: string | null;
}

export interface FileChainStoreOptions {
  /** Directory holding one node's chain data. Keep it separate per node. */
  readonly directory: string;
  readonly params: ChainParams;
  /**
   * Steal the write lock from a process that died without releasing it. Off by default:
   * two writers on one directory corrupt the store.
   */
  readonly takeOverLock?: boolean;
}

export interface OpenedChain {
  readonly store: FileChainStore;
  readonly recovery: RecoveryReport;
}

/**
 * File-backed chain store: an append-only block log plus an atomic account-state
 * snapshot, with in-memory indexes built during recovery.
 *
 * The **block log is authoritative**. Opening a directory re-validates and re-applies
 * every stored block through the same rules a node uses, so a snapshot that was lost,
 * torn or left behind by a crash cannot smuggle a wrong ledger into the process. The
 * snapshot is a fast path that gets verified and rewritten, never trusted blindly.
 *
 * Durability choices, deliberate for a development store:
 * - each commit appends one line and `fsync`s it before the snapshot is rewritten;
 * - the snapshot is replaced by `rename` from a temp file, never written in place;
 * - no directory sync after that rename, because replay heals it on the next open;
 * - full replay on open is O(chain length) — fine for development, a checkpoint can
 *   be added later without changing this contract;
 * - nothing here can write a private key: blocks carry public keys and signatures only.
 */
export class FileChainStore {
  private constructor(
    private readonly directory: string,
    private readonly params: ChainParams,
    private readonly genesisBlock: Block,
    private state: BlockchainState,
    private readonly blocksByHeight: Map<number, Block>,
    private readonly heightByHash: Map<string, number>,
    private readonly transactionsById: Map<string, TransactionLocation>,
    private readonly blocksHandle: FileHandle
  ) {}

  /** Opens an existing store or creates a fresh one seeded with the genesis block. */
  static async open(options: FileChainStoreOptions): Promise<OpenedChain> {
    if (options.directory.split(/[\\/]/).includes('..')) {
      throw new StorageError(
        'directory_unavailable',
        'data directory must not contain ".." segments'
      );
    }
    const directory = resolve(options.directory);
    try {
      await mkdir(directory, { recursive: true });
    } catch (error) {
      throw new StorageError('directory_unavailable', describeIo(error, directory));
    }

    await acquireLock(directory, options.takeOverLock === true);

    try {
      const blocksPath = join(directory, BLOCKS_FILE);
      const existing = await readOptional(blocksPath);

      if (existing === null) {
        const genesis = createGenesis(options.params);
        const handle = await open(blocksPath, 'ax');
        await handle.writeFile(encodeBlockLine(genesis.block));
        await handle.sync();
        const store = new FileChainStore(
          directory,
          options.params,
          genesis.block,
          genesis.state,
          new Map([[GENESIS_HEIGHT, genesis.block]]),
          new Map([[genesis.block.hash, GENESIS_HEIGHT]]),
          new Map<string, TransactionLocation>(),
          handle
        );
        await store.writeSnapshot();
        return {
          store,
          recovery: {
            created: true,
            discardedTrailingLines: 0,
            replayedBlocks: 0,
            snapshotMatched: true,
            snapshotIssue: null
          }
        };
      }

      const { blocks, discardedTrailingLines } = await parseBlockLog(blocksPath, existing);
      const replayed = replayBlocks(blocks, options.params);
      const snapshot = await verifySnapshot(directory, replayed.state, options.params);

      const blocksByHeight = new Map<number, Block>();
      const heightByHash = new Map<string, number>();
      const transactionsById = new Map<string, TransactionLocation>();
      for (const block of blocks) {
        blocksByHeight.set(block.header.height, block);
        heightByHash.set(block.hash, block.header.height);
        block.transactions.forEach((transaction, index) => {
          transactionsById.set(transaction.id, {
            height: block.header.height,
            blockHash: block.hash,
            index
          });
        });
      }

      const handle = await open(blocksPath, 'a');
      const store = new FileChainStore(
        directory,
        options.params,
        replayed.genesisBlock,
        replayed.state,
        blocksByHeight,
        heightByHash,
        transactionsById,
        handle
      );
      // Rewrite the snapshot from replayed truth: self-healing after any crash.
      await store.writeSnapshot();
      return {
        store,
        recovery: {
          created: false,
          discardedTrailingLines,
          replayedBlocks: replayed.applied,
          snapshotMatched: snapshot.snapshotMatched,
          snapshotIssue: snapshot.snapshotIssue
        }
      };
    } catch (error) {
      await releaseLock(directory);
      throw error;
    }
  }

  get chainId(): string {
    return this.params.chainId;
  }

  get height(): number {
    return this.state.height;
  }

  get currentState(): BlockchainState {
    return this.state;
  }

  get genesis(): Block {
    return this.genesisBlock;
  }

  /** The block the stored state was built on. */
  get headBlock(): Block {
    const block = this.blocksByHeight.get(this.state.height);
    if (block === undefined) {
      throw new StorageError('continuity_broken', 'stored state has no block at its own height');
    }
    return block;
  }

  get dataDirectory(): string {
    return this.directory;
  }

  blockAt(height: number): Block | null {
    return this.blocksByHeight.get(height) ?? null;
  }

  blockByHash(hash: string): Block | null {
    const height = this.heightByHash.get(hash);
    return height === undefined ? null : (this.blocksByHeight.get(height) ?? null);
  }

  findTransaction(id: string): TransactionLocation | null {
    return this.transactionsById.get(id) ?? null;
  }

  /** Heights held by this store, ascending. */
  storedHeights(): readonly number[] {
    return [...this.blocksByHeight.keys()].sort((left, right) => left - right);
  }

  /** Total blocks, transactions and bytes held on disk, for status output. */
  async diskUsage(): Promise<{ readonly blocksFileBytes: number; readonly blocks: number }> {
    const text = await readOptional(join(this.directory, BLOCKS_FILE));
    return {
      blocksFileBytes: text === null ? 0 : Buffer.byteLength(text, 'utf8'),
      blocks: this.blocksByHeight.size
    };
  }

  /**
   * Persists one block together with the state it produced.
   *
   * The store re-checks header integrity and continuity, and refuses a state that does
   * not correspond to the block being committed, so a caller cannot persist a ledger it
   * computed elsewhere. Consensus validation still belongs to the caller
   * (`validateAndApplyBlock`); this guard only stops honest-but-wrong writes.
   */
  async commit(block: Block, state: BlockchainState): Promise<void> {
    if (state.chainId !== this.params.chainId) {
      throw new StorageError(
        'commit_rejected',
        `state belongs to chain "${state.chainId}", this store serves "${this.params.chainId}"`
      );
    }
    if (!hexEqual(block.hash, computeBlockHash(block.header))) {
      throw new StorageError('commit_rejected', 'block hash does not match its header');
    }
    if (!hexEqual(block.header.merkleRoot, merkleRootForTransactions(block.transactions))) {
      throw new StorageError(
        'commit_rejected',
        'merkle root does not match the block transactions'
      );
    }
    if (block.header.height !== this.state.height + 1) {
      throw new StorageError(
        'commit_rejected',
        `expected height ${this.state.height + 1}, got ${block.header.height}`
      );
    }
    if (!hexEqual(block.header.previousHash, this.state.latestBlockHash)) {
      throw new StorageError('commit_rejected', 'block does not extend the stored chain head');
    }
    if (state.height !== block.header.height || !hexEqual(state.latestBlockHash, block.hash)) {
      throw new StorageError('commit_rejected', 'state does not match the block being committed');
    }
    const violation = supplyInvariantViolation(state);
    if (violation !== null) {
      throw new StorageError(
        'commit_rejected',
        `state violates the supply invariant: ${violation}`
      );
    }

    await this.blocksHandle.writeFile(encodeBlockLine(block));
    await this.blocksHandle.sync();

    this.state = state;
    this.blocksByHeight.set(block.header.height, block);
    this.heightByHash.set(block.hash, block.header.height);
    block.transactions.forEach((transaction, index) => {
      this.transactionsById.set(transaction.id, {
        height: block.header.height,
        blockHash: block.hash,
        index
      });
    });

    await this.writeSnapshot();
  }

  /** Flushes and closes the block log, then releases the write lock. */
  async close(): Promise<void> {
    await this.blocksHandle.sync();
    await this.blocksHandle.close();
    await releaseLock(this.directory);
  }

  private async writeSnapshot(): Promise<void> {
    const target = join(this.directory, SNAPSHOT_FILE);
    const temporary = `${target}.tmp-${process.pid}`;
    const handle = await open(temporary, 'w');
    try {
      await handle.writeFile(encodeSnapshot(this.state));
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temporary, target);
  }
}

interface ParsedBlockLog {
  readonly blocks: readonly Block[];
  readonly discardedTrailingLines: number;
}

/**
 * Reads the block log, dropping only an incomplete **final** line — the signature of a
 * crash during append. Damage anywhere else is a hard error: quietly deleting chain
 * history to make a node start would be worse than refusing to start.
 */
async function parseBlockLog(path: string, text: string): Promise<ParsedBlockLog> {
  const chunks = text.split('\n');
  const tail = chunks.pop();
  let discarded = 0;
  if (tail !== undefined && tail.trim() !== '') {
    discarded = 1;
    const handle = await open(path, 'w');
    try {
      await handle.writeFile(`${chunks.join('\n')}\n`);
      await handle.sync();
    } finally {
      await handle.close();
    }
  }

  const blocks: Block[] = [];
  for (const [index, line] of chunks.entries()) {
    if (line.trim() === '') continue;
    try {
      blocks.push(decodeBlockLine(line));
    } catch (error) {
      throw new StorageError(
        'corrupt_record',
        `block log line ${index + 1}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }
  if (blocks.length === 0) {
    throw new StorageError('corrupt_record', 'block log holds no blocks');
  }
  return { blocks, discardedTrailingLines: discarded };
}

interface ReplayedChain {
  readonly genesisBlock: Block;
  readonly state: BlockchainState;
  readonly applied: number;
}

/**
 * Re-validates and re-applies the stored chain from scratch.
 *
 * `nowSeconds` is each block's own timestamp: the future-clock rule protects against a
 * peer offering a block dated next week and must not reject our own durable history.
 */
function replayBlocks(blocks: readonly Block[], params: ChainParams): ReplayedChain {
  const first = blocks.at(0);
  if (first === undefined) {
    throw new StorageError('corrupt_record', 'block log holds no blocks');
  }
  if (first.header.height !== GENESIS_HEIGHT) {
    throw new StorageError('continuity_broken', 'block log does not start at the genesis height');
  }
  const genesis = createGenesis(params);
  if (!hexEqual(first.hash, genesis.block.hash)) {
    throw new StorageError(
      'chain_mismatch',
      'stored genesis block differs from the configured chain parameters'
    );
  }

  let state = genesis.state;
  let parent = first;
  let applied = 0;
  for (const [index, block] of blocks.slice(1).entries()) {
    const position = `block log entry ${index + 2} (height ${block.header.height})`;
    const validated = validateBlock(block, {
      params,
      parent,
      includedTransactionIds: state.includedTransactionIds,
      nowSeconds: block.header.timestamp
    });
    if (!validated.valid) {
      // A chain id mismatch means this directory holds another network's blocks, not a
      // broken chain. The chain id lives in transactions and genesis allocation, not in
      // the header, so it can surface here instead of at the stored-genesis comparison.
      const code = validated.code === 'chain_id_mismatch' ? 'chain_mismatch' : 'continuity_broken';
      throw new StorageError(code, `${position} failed validation: ${validated.message}`);
    }
    const next = applyBlock(validated.value, state, params);
    if (!next.valid) {
      throw new StorageError(
        'continuity_broken',
        `${position} failed application: ${next.message}`
      );
    }
    state = next.value;
    parent = block;
    applied += 1;
  }

  const violation = supplyInvariantViolation(state);
  if (violation !== null) {
    throw new StorageError(
      'continuity_broken',
      `replayed chain violates the supply invariant: ${violation}`
    );
  }
  return { genesisBlock: first, state, applied };
}

/** Compares the snapshot with replay truth without throwing: replay wins either way. */
async function verifySnapshot(
  directory: string,
  replayed: BlockchainState,
  params: ChainParams
): Promise<{ snapshotMatched: boolean; snapshotIssue: string | null }> {
  const text = await readOptional(join(directory, SNAPSHOT_FILE));
  if (text === null) {
    return { snapshotMatched: false, snapshotIssue: 'no snapshot file was present' };
  }
  let snapshot: DecodedSnapshot;
  try {
    snapshot = decodeSnapshot(text);
  } catch (error) {
    return {
      snapshotMatched: false,
      snapshotIssue: `snapshot unreadable: ${error instanceof Error ? error.message : String(error)}`
    };
  }
  if (snapshot.chainId !== params.chainId) {
    return {
      snapshotMatched: false,
      snapshotIssue: `snapshot belongs to chain "${snapshot.chainId}"`
    };
  }

  const issues: string[] = [];
  if (snapshot.height !== replayed.height) {
    issues.push(`height ${snapshot.height} vs replayed ${replayed.height}`);
  }
  if (!hexEqual(snapshot.latestBlockHash, replayed.latestBlockHash)) {
    issues.push('latestBlockHash differs from the replayed chain head');
  }
  if (snapshot.totalSupplyBaseUnits !== replayed.totalSupplyBaseUnits) {
    issues.push('totalSupplyBaseUnits differs');
  }
  if (snapshot.burnedFeesBaseUnits !== replayed.burnedFeesBaseUnits) {
    issues.push('burnedFeesBaseUnits differs');
  }
  for (const [address, account] of replayed.accounts) {
    const stored = snapshot.accounts.get(address);
    if (stored === undefined) {
      issues.push(`account ${address} missing from snapshot`);
    } else if (stored.balance !== account.balance || stored.nonce !== account.nonce) {
      issues.push(`account ${address} has a different balance or nonce`);
    }
  }
  for (const address of snapshot.accounts.keys()) {
    if (!replayed.accounts.has(address)) {
      issues.push(`snapshot holds unknown account ${address}`);
    }
  }
  return issues.length === 0
    ? { snapshotMatched: true, snapshotIssue: null }
    : { snapshotMatched: false, snapshotIssue: issues.join('; ') };
}

async function readOptional(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw new StorageError('directory_unavailable', describeIo(error, path));
  }
}

/**
 * One writer per data directory, enforced with an exclusive-create lock file. A hard
 * kill leaves the file behind; restarting with `takeOverLock` is the operator stating
 * that no other process is alive.
 */
async function acquireLock(directory: string, takeOver: boolean): Promise<void> {
  const path = join(directory, LOCK_FILE);
  const payload = `${JSON.stringify({ pid: process.pid, takenAt: new Date().toISOString() })}\n`;
  try {
    const handle = await open(path, 'wx');
    try {
      await handle.writeFile(payload);
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
      throw new StorageError('directory_unavailable', describeIo(error, path));
    }
    if (takeOver) {
      const handle = await open(path, 'w');
      try {
        await handle.writeFile(payload);
        await handle.sync();
      } finally {
        await handle.close();
      }
      return;
    }
    const holder = ((await readOptional(path)) ?? 'unknown').trim();
    throw new StorageError(
      'lock_held',
      `${path} is locked by another writer (${holder}); reopen with takeOverLock only if that process is gone`
    );
  }
}

async function releaseLock(directory: string): Promise<void> {
  try {
    await unlink(join(directory, LOCK_FILE));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw new StorageError('directory_unavailable', describeIo(error, directory));
    }
  }
}

function describeIo(error: unknown, path: string): string {
  const reason = error instanceof Error ? error.message : String(error);
  return `cannot use ${path}: ${reason}`;
}
