import { validateAndApplyBlock, type ChainParams } from '@nexora/blockchain-core';
import { sealBlock } from '@nexora/blockchain-crypto';
import {
  BLOCK_FORMAT_VERSION,
  type Block,
  type BlockchainState,
  type ChainErrorCode
} from '@nexora/shared-types';
import type { TransactionPool } from './pool.js';

/** Seconds between producer ticks in the development network. */
export const DEV_BLOCK_INTERVAL_SECONDS = 2;

export interface ProduceOptions {
  readonly params: ChainParams;
  readonly parent: Block;
  readonly state: BlockchainState;
  readonly pool: TransactionPool;
  /** Must be one of `params.validators`; block authorization is checked by `validateBlock`. */
  readonly validator: string;
  /** Node wall clock in seconds. */
  readonly nowSeconds: number;
  /**
   * Emit a block even when nothing is pending. Off by default: an idle development chain
   * that grows empty blocks every tick would make "blocks produced" meaningless.
   */
  readonly includeEmpty?: boolean;
}

export type ProduceResult =
  | {
      readonly produced: true;
      readonly block: Block;
      readonly state: BlockchainState;
      /** Pool entries this block confirmed. */
      readonly confirmed: readonly string[];
    }
  | {
      readonly produced: false;
      /** `pool_empty` when nothing was packable, otherwise the failing validation rule. */
      readonly reason: ChainErrorCode | 'pool_empty';
      readonly message: string;
    };

/**
 * Packs the pending pool into one block and applies it.
 *
 * The result goes through the **same** `validateAndApplyBlock` a peer-supplied block uses:
 * producing a block earns no extra trust. If any rule rejects it, nothing is applied and
 * the pool keeps its contents.
 */
export function produceBlock(options: ProduceOptions): ProduceResult {
  const { params, parent, state, pool, validator } = options;
  const transactions = pool.selectForBlock(state, params.maxTransactionsPerBlock);
  if (transactions.length === 0 && options.includeEmpty !== true) {
    return { produced: false, reason: 'pool_empty', message: 'nothing pending; no block produced' };
  }

  const block: Block = sealBlock(
    {
      version: BLOCK_FORMAT_VERSION,
      height: parent.header.height + 1,
      previousHash: parent.hash,
      // Blocks must be dated after their parent, so an idle producer that ticks early
      // still emits strictly increasing timestamps.
      timestamp: Math.max(options.nowSeconds, parent.header.timestamp + 1),
      validator,
      nonce: 0
    },
    transactions
  );

  const applied = validateAndApplyBlock(block, {
    params,
    parent,
    includedTransactionIds: state.includedTransactionIds,
    nowSeconds: options.nowSeconds,
    state
  });
  if (!applied.valid) {
    return { produced: false, reason: applied.reason, message: applied.message };
  }
  return {
    produced: true,
    block: applied.block,
    state: applied.state,
    confirmed: pool.retainUnincluded(applied.state.includedTransactionIds)
  };
}
