import {
  validateTransaction,
  type ChainParams,
  type TransactionValidationContext
} from '@nexora/blockchain-core';
import type { Account, BlockchainState, ChainErrorCode, Transaction } from '@nexora/shared-types';

/** Default cap on pending transactions. A pool with no bound is an out-of-memory bug. */
export const DEFAULT_POOL_CAPACITY = 5_000;

export type PoolRejection = {
  readonly accepted: false;
  readonly code: ChainErrorCode | 'pool_full';
  readonly message: string;
};

export type PoolAcceptance = {
  readonly accepted: true;
  readonly transaction: Transaction;
  /** True when the pool already held this exact transaction: relay suppression, not an error. */
  readonly duplicate: boolean;
};

export type PoolResult = PoolRejection | PoolAcceptance;

/** Shared empty set: the pool never reports its own contents as pending duplicates. */
const EMPTY_IDS: ReadonlySet<string> = new Set<string>();

type ValidationOutcome =
  | { readonly valid: true; readonly value: Transaction }
  | { readonly valid: false; readonly code: ChainErrorCode; readonly message: string };

/**
 * Pending transactions waiting to be packed into a block.
 *
 * Insertion order is preserved, so the producer packs in arrival order — that is the
 * entire ordering policy today, and it is documented as such rather than pretending to
 * be fee-priority.
 *
 * The pool never holds a transaction it has not validated against a real ledger state,
 * so anything a peer can push in here is something the producer could legitimately pack.
 * It is deliberately **not** the replay authority: `includedTransactionIds` in the state
 * is, because the pool is expected to be lost on restart.
 */
export class TransactionPool {
  private readonly transactions = new Map<string, Transaction>();

  constructor(
    private readonly params: ChainParams,
    readonly capacity: number = DEFAULT_POOL_CAPACITY
  ) {}

  get size(): number {
    return this.transactions.size;
  }

  /**
   * Validates and stores a transaction received from an API call or a peer.
   * `origin` only appears in the rejection message, so logs can show who overloaded the node.
   *
   * A transaction already sitting in the pool is **not** an error: peers relay what they
   * already have all the time, and reporting it as `duplicate: true` keeps a normal
   * re-broadcast from looking like an attack in the node's logs. A transaction already in
   * the chain stays a rejection, because that one is a replay attempt.
   */
  submit(value: unknown, state: BlockchainState, origin: 'local' | 'peer' = 'local'): PoolResult {
    const checked = this.validateAgainst(value, state);
    if (!checked.valid) {
      return { accepted: false, code: checked.code, message: checked.message };
    }
    const transaction = checked.value;

    const existing = this.transactions.get(transaction.id);
    if (existing !== undefined) {
      return { accepted: true, transaction: existing, duplicate: true };
    }
    if (this.transactions.size >= this.capacity) {
      return {
        accepted: false,
        code: 'pool_full',
        message: `pool is at its ${this.capacity}-transaction capacity while handling ${origin} traffic`
      };
    }
    this.transactions.set(transaction.id, transaction);
    return { accepted: true, transaction, duplicate: false };
  }

  /**
   * Selects the transactions to pack, in arrival order.
   *
   * Each candidate is re-checked against a **simulated** ledger that already contains the
   * previously selected ones, so a block can never contain two spends of the same nonce or
   * an amount the sender could not cover once the earlier ones are applied.
   */
  selectForBlock(
    state: BlockchainState,
    limit: number = this.params.maxTransactionsPerBlock
  ): readonly Transaction[] {
    const accounts = new Map<string, Account>(state.accounts);
    const included = new Set<string>(state.includedTransactionIds);
    const selected: Transaction[] = [];
    for (const transaction of this.transactions.values()) {
      if (selected.length >= limit) break;
      if (included.has(transaction.id)) continue;
      const context: TransactionValidationContext = {
        params: this.params,
        includedTransactionIds: included,
        pendingTransactionIds: EMPTY_IDS,
        findAccount: (address) => accounts.get(address) ?? null
      };
      if (!validateTransaction(transaction, context).valid) continue;
      applyToSimulation(accounts, transaction);
      included.add(transaction.id);
      selected.push(transaction);
    }
    return selected;
  }

  /** Drops transactions a committed block now covers. Call after every state transition. */
  retainUnincluded(includedTransactionIds: ReadonlySet<string>): readonly string[] {
    const removed: string[] = [];
    for (const id of [...this.transactions.keys()]) {
      if (includedTransactionIds.has(id)) {
        this.transactions.delete(id);
        removed.push(id);
      }
    }
    return removed;
  }

  /** Drops anything that no longer validates against the current ledger. */
  revalidate(state: BlockchainState): readonly string[] {
    const removed: string[] = [];
    for (const [id, transaction] of [...this.transactions.entries()]) {
      const checked = this.validateAgainst(transaction, state);
      if (!checked.valid) {
        this.transactions.delete(id);
        removed.push(id);
      }
    }
    return removed;
  }

  pending(): readonly Transaction[] {
    return [...this.transactions.values()];
  }

  has(id: string): boolean {
    return this.transactions.has(id);
  }

  clear(): void {
    this.transactions.clear();
  }

  /**
   * The pool's own contents are never fed back as `pendingTransactionIds`: `submit` turns
   * an exact duplicate into a suppressed relay, and `revalidate` would otherwise reject
   * every entry against itself.
   */
  private validateAgainst(value: unknown, state: BlockchainState): ValidationOutcome {
    return validateTransaction(value, {
      params: this.params,
      includedTransactionIds: state.includedTransactionIds,
      pendingTransactionIds: EMPTY_IDS,
      findAccount: (address) => state.accounts.get(address) ?? null
    });
  }
}

/** Mirrors one accepted transfer into the simulation used for block packing. */
function applyToSimulation(accounts: Map<string, Account>, transaction: Transaction): void {
  const sender = accounts.get(transaction.from);
  if (sender === undefined) return;
  accounts.set(transaction.from, {
    address: sender.address,
    balance: sender.balance - transaction.amount - transaction.fee,
    nonce: sender.nonce + 1n
  });
  const recipient = accounts.get(transaction.to);
  accounts.set(transaction.to, {
    address: transaction.to,
    balance: (recipient?.balance ?? 0n) + transaction.amount,
    nonce: recipient?.nonce ?? 0n
  });
}
