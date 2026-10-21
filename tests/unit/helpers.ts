import {
  createDevChainParams,
  createGenesis,
  createSignedTransaction,
  devAccount,
  findAccount,
  type DevAccount
} from '@nexora/blockchain-core';
import { sealBlock } from '@nexora/blockchain-crypto';
import { BLOCK_FORMAT_VERSION, TRANSACTION_FORMAT_VERSION } from '@nexora/shared-types';
import type { Block, BlockchainState, Transaction } from '@nexora/shared-types';
import type {
  BlockValidationContext,
  ChainParams,
  TransactionValidationContext
} from '@nexora/blockchain-core';

/** Shared fixtures: one deterministic development chain, its genesis block and state. */
export interface Fixture {
  readonly params: ChainParams;
  readonly genesisBlock: Block;
  readonly state: BlockchainState;
  readonly treasury: DevAccount;
  readonly validator: DevAccount;
  readonly traderA: DevAccount;
  readonly traderB: DevAccount;
}

export function makeFixture(
  options: { feeMode?: 'burn' | 'validator'; feeRecipient?: string | null } = {}
): Fixture {
  const feeMode = options.feeMode ?? 'burn';
  // Under validator fee mode the fee destination defaults to the dev validator,
  // which is already funded at genesis.
  const feeRecipient =
    options.feeRecipient ?? (feeMode === 'validator' ? devAccount('validator-1').address : null);
  const params = createDevChainParams({ feeMode, feeRecipient });
  const { block, state } = createGenesis(params);
  return {
    params,
    genesisBlock: block,
    state,
    treasury: devAccount('treasury'),
    validator: devAccount('validator-1'),
    traderA: devAccount('trader-1'),
    traderB: devAccount('trader-2')
  };
}

/** Signs a transfer with a fixture account's development key. */
export function makeTransfer(
  fixture: Fixture,
  sender: DevAccount,
  recipientAddress: string,
  overrides: { amount?: bigint; fee?: bigint; nonce?: bigint; data?: string; chainId?: string } = {}
): Transaction {
  return createSignedTransaction({
    chainId: overrides.chainId ?? fixture.params.chainId,
    to: recipientAddress,
    amount: overrides.amount ?? 1_000n,
    fee: overrides.fee ?? 10n,
    nonce: overrides.nonce ?? 0n,
    data: overrides.data ?? '',
    privateKeyHex: sender.privateKeyHex
  });
}

export function transactionContext(
  params: ChainParams,
  state: BlockchainState,
  pending: ReadonlySet<string> = new Set<string>()
): TransactionValidationContext {
  return {
    params,
    includedTransactionIds: state.includedTransactionIds,
    pendingTransactionIds: pending,
    findAccount: (address: string) => findAccount(state, address)
  };
}

/** Builds and seals a block on top of `parent`, so tests never hand-assemble hashes. */
export function makeBlock(
  params: ChainParams,
  parent: Block | null,
  transactions: readonly Transaction[],
  options: { timestamp?: number; validator?: string; height?: number } = {}
): Block {
  const height = options.height ?? (parent === null ? 0 : parent.header.height + 1);
  const timestamp =
    options.timestamp ?? (parent === null ? params.genesis.timestamp : parent.header.timestamp + 1);
  return sealBlock(
    {
      version: BLOCK_FORMAT_VERSION,
      height,
      previousHash: parent === null ? '0'.repeat(64) : parent.hash,
      timestamp,
      validator: options.validator ?? params.genesis.validator,
      nonce: 0
    },
    transactions
  );
}

export function blockContext(
  params: ChainParams,
  parent: Block | null,
  includedTransactionIds: ReadonlySet<string>,
  nowSeconds: number
): BlockValidationContext {
  return { params, parent, includedTransactionIds, nowSeconds };
}

/** A hex digest of the right shape but with no meaning, for shape-rejection tests. */
export const FAKE_HASH = 'ab'.repeat(32);
export const TRANSACTION_VERSION = TRANSACTION_FORMAT_VERSION;
