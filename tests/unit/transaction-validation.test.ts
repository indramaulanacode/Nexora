import { describe, expect, it } from 'vitest';
import {
  createSignedTransaction,
  inspectTransaction,
  validateTransaction,
  devAccount
} from '@nexora/blockchain-core';
import { TRANSACTION_FORMAT_VERSION } from '@nexora/shared-types';
import type { Transaction } from '@nexora/shared-types';
import { FAKE_HASH, makeFixture, transactionContext, makeTransfer as transfer } from './helpers.js';

/** Tampering helpers keep the *format* valid so the rule under test is the one that fires. */
function tamper(transaction: Transaction, changes: Partial<Transaction>): Transaction {
  return { ...transaction, ...changes };
}

describe('createSignedTransaction', () => {
  const fix = makeFixture();

  it('derives the sender from the signing key instead of accepting a claim', () => {
    const transaction = transfer(fix, fix.traderA, fix.traderB.address);
    expect(transaction.from).toBe(fix.traderA.address);
    expect(transaction.publicKey).toBe(fix.traderA.publicKeyHex);
    expect(transaction.version).toBe(TRANSACTION_FORMAT_VERSION);
    expect(transaction.id).toMatch(/^[0-9a-f]{64}$/);
  });

  it('produces a different id for a different nonce, so replays are distinguishable', () => {
    const first = transfer(fix, fix.traderA, fix.traderB.address, { nonce: 0n });
    const second = transfer(fix, fix.traderA, fix.traderB.address, { nonce: 1n });
    expect(first.id).not.toBe(second.id);
  });
});

describe('inspectTransaction (format, signature, ownership)', () => {
  const fix = makeFixture();
  const valid = transfer(fix, fix.treasury, fix.traderA.address, { amount: 5_000n, fee: 7n });

  function inspect(transaction: unknown) {
    return inspectTransaction(transaction, fix.params);
  }

  it('accepts a correctly signed transaction', () => {
    expect(inspect(valid)).toEqual({ valid: true, value: valid });
  });

  it('rejects values that are not transactions', () => {
    for (const value of [null, undefined, 42, 'text', [], {}, validWithoutFields()]) {
      expect(inspect(value)).toMatchObject({ valid: false, code: 'schema_invalid' });
    }
  });

  it('rejects amounts that arrive as floating point numbers', () => {
    const asNumber = { ...valid, amount: 5000.5 as unknown as bigint };
    expect(inspect(asNumber)).toMatchObject({ valid: false, code: 'schema_invalid' });
  });

  it('rejects an unsupported transaction version', () => {
    expect(inspect(tamper(valid, { version: 99 }))).toMatchObject({
      valid: false,
      code: 'schema_invalid'
    });
  });

  it('rejects a transaction signed for another chain', () => {
    const foreign = createSignedTransaction({
      chainId: 'nexora-other-chain',
      to: fix.traderA.address,
      amount: 1n,
      fee: 1n,
      nonce: 0n,
      privateKeyHex: fix.treasury.privateKeyHex
    });
    expect(inspect(foreign)).toMatchObject({ valid: false, code: 'chain_id_mismatch' });
  });

  it('rejects malformed addresses before looking at the signature', () => {
    expect(inspect(tamper(valid, { to: 'not-an-address' }))).toMatchObject({
      valid: false,
      code: 'address_invalid'
    });
  });

  it('rejects a zero or negative amount', () => {
    expect(inspect(tamper(valid, { amount: 0n }))).toMatchObject({
      valid: false,
      code: 'amount_not_positive'
    });
  });

  it('rejects a negative fee and a fee below the configured minimum', () => {
    expect(inspect(tamper(valid, { fee: -1n }))).toMatchObject({
      valid: false,
      code: 'fee_negative'
    });
    expect(inspect(tamper(valid, { fee: 0n }))).toMatchObject({
      valid: false,
      code: 'fee_below_minimum'
    });
  });

  it('rejects a memo larger than the protocol limit', () => {
    expect(inspect(tamper(valid, { data: 'x'.repeat(257) }))).toMatchObject({
      valid: false,
      code: 'data_too_large'
    });
  });

  it('rejects a public key that is not 32 bytes of hex', () => {
    expect(inspect(tamper(valid, { publicKey: FAKE_HASH.slice(0, 8) }))).toMatchObject({
      valid: false,
      code: 'public_key_invalid'
    });
  });

  it('rejects a signature that is not 64 bytes of hex', () => {
    expect(inspect(tamper(valid, { signature: 'beef' }))).toMatchObject({
      valid: false,
      code: 'signature_invalid'
    });
  });

  it('rejects a sender that the embedded key does not own', () => {
    // This is the core rule: a `from` address is never proof of ownership.
    const attacker = tamper(valid, { from: fix.traderB.address });
    expect(inspect(attacker)).toMatchObject({ valid: false, code: 'sender_address_mismatch' });
  });

  it('rejects a tampered recipient, fee or memo because the signature no longer covers it', () => {
    for (const changes of [
      { to: fix.traderB.address },
      { fee: 1_000n },
      { data: 'redirect my funds' }
    ]) {
      expect(inspect(tamper(valid, changes))).toMatchObject({
        valid: false,
        code: 'signature_invalid'
      });
    }
  });

  it('rejects an id that does not match the canonical encoding of the contents', () => {
    expect(inspect(tamper(valid, { id: FAKE_HASH }))).toMatchObject({
      valid: false,
      code: 'transaction_id_mismatch'
    });
  });
});

describe('validateTransaction (replay, nonces, balances)', () => {
  const fix = makeFixture();
  const context = transactionContext(fix.params, fix.state);

  it('accepts an affordable, correctly sequenced transaction', () => {
    const transaction = transfer(fix, fix.treasury, fix.traderA.address);
    expect(validateTransaction(transaction, context)).toEqual({ valid: true, value: transaction });
  });

  it('rejects a transaction already included in the chain', () => {
    const transaction = transfer(fix, fix.treasury, fix.traderA.address);
    const withIncluded = new Set([transaction.id]);
    const replayed = validateTransaction(transaction, {
      ...context,
      includedTransactionIds: withIncluded
    });
    expect(replayed).toMatchObject({ valid: false, code: 'duplicate_transaction' });
  });

  it('rejects a transaction already waiting in the mempool', () => {
    const transaction = transfer(fix, fix.treasury, fix.traderA.address);
    const pending = new Set([transaction.id]);
    expect(
      validateTransaction(transaction, { ...context, pendingTransactionIds: pending })
    ).toMatchObject({ valid: false, code: 'duplicate_transaction' });
  });

  it('rejects a sender that has never been credited', () => {
    const stranger = devAccount('nobody-here');
    const transaction = transfer(fix, stranger, fix.treasury.address);
    expect(validateTransaction(transaction, context)).toMatchObject({
      valid: false,
      code: 'unknown_sender'
    });
  });

  it('rejects a nonce that is ahead of or behind the account sequence', () => {
    for (const nonce of [1n, 2n]) {
      expect(
        validateTransaction(transfer(fix, fix.treasury, fix.traderA.address, { nonce }), context)
      ).toMatchObject({ valid: false, code: 'nonce_mismatch' });
    }
  });

  it('rejects a spend larger than the balance, including when only the fee tips it over', () => {
    const balance = fix.state.accounts.get(fix.traderA.address)?.balance ?? 0n;
    expect(
      validateTransaction(
        transfer(fix, fix.traderA, fix.traderB.address, { amount: balance, fee: 1n }),
        context
      )
    ).toMatchObject({ valid: false, code: 'insufficient_balance' });
    expect(
      validateTransaction(
        transfer(fix, fix.traderA, fix.traderB.address, { amount: balance + 1n }),
        context
      )
    ).toMatchObject({ valid: false, code: 'insufficient_balance' });
  });

  it('reports the same rejection codes as the format layer for an unsigned payload', () => {
    const broken = {
      ...transfer(fix, fix.treasury, fix.traderA.address),
      signature: 'ff'.repeat(64)
    };
    expect(validateTransaction(broken, context)).toMatchObject({
      valid: false,
      code: 'signature_invalid'
    });
  });
});

function validWithoutFields() {
  return { id: FAKE_HASH };
}
