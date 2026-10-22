import { describe, expect, it } from 'vitest';
import { decodeBlockLine, encodeBlockLine } from '@nexora/blockchain-core';
import { encodeBlock } from '@nexora/blockchain-storage';
import { MAX_NETWORK_MESSAGE_BYTES } from '@nexora/config';
import {
  NetworkError,
  decodeNetworkMessage,
  encodeNetworkMessage
} from '@nexora/blockchain-network';
import { PROTOCOL_VERSION } from '@nexora/shared-types';
import { makeBlock, makeFixture, makeTransfer } from './helpers.js';

const SENDER = { nodeId: 'node-1', protocolVersion: PROTOCOL_VERSION };
const fix = makeFixture();

function envelope(overrides: Record<string, unknown>): string {
  return JSON.stringify({
    protocolVersion: PROTOCOL_VERSION,
    type: 'status',
    senderId: 'node-2',
    sentAt: 1_735_689_700,
    payload: { height: 1, latestBlockHash: 'a'.repeat(64), chainId: fix.params.chainId },
    ...overrides
  });
}

function expectInvalid(raw: string, fragment: string): void {
  let caught: unknown;
  try {
    decodeNetworkMessage(raw);
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(NetworkError);
  const error = caught as NetworkError;
  expect(error.code).toBe('message_invalid');
  expect(error.message).toContain(fragment);
}

describe('network message codec', () => {
  it('round-trips a handshake', () => {
    const raw = encodeNetworkMessage(SENDER, {
      type: 'handshake',
      peer: { nodeId: 'node-2', chainId: fix.params.chainId, bindHost: '127.0.0.1', p2pPort: 4102 }
    });
    const decoded = decodeNetworkMessage(raw);
    expect(decoded).toEqual({
      type: 'handshake',
      senderId: 'node-1',
      peer: { nodeId: 'node-2', chainId: fix.params.chainId, bindHost: '127.0.0.1', p2pPort: 4102 }
    });
  });

  it('round-trips transactions with bigint amounts intact', () => {
    const transactions = [
      makeTransfer(fix, fix.traderA, fix.traderB.address, {
        amount: 123_456_789_012_345n,
        fee: 7n
      }),
      makeTransfer(fix, fix.traderB, fix.treasury.address, { amount: 1n, fee: 1n, nonce: 0n })
    ];
    const decoded = decodeNetworkMessage(
      encodeNetworkMessage(SENDER, { type: 'transactions', transactions })
    );
    if (decoded.type !== 'transactions') throw new Error('expected transactions');
    expect(decoded.transactions).toEqual(transactions);
    expect(decoded.transactions[0]?.amount).toBe(123_456_789_012_345n);
  });

  it('sends the same block bytes over the wire that it writes to disk', () => {
    const block = makeBlock(fix.params, fix.genesisBlock, [
      makeTransfer(fix, fix.traderA, fix.traderB.address)
    ]);
    const decoded = decodeNetworkMessage(encodeNetworkMessage(SENDER, { type: 'block', block }));
    if (decoded.type !== 'block') throw new Error('expected a block message');
    expect(decoded.block).toEqual(block);

    // The wire payload for the block is the same record the storage layer writes, so the
    // two encodings cannot drift apart.
    const decodedEnvelope: unknown = JSON.parse(
      encodeNetworkMessage(SENDER, { type: 'block', block })
    );
    const wireBlock = (decodedEnvelope as { payload: { block: unknown } }).payload.block;
    expect(JSON.parse(JSON.stringify(wireBlock))).toEqual(JSON.parse(encodeBlock(block)));
    expect(decodeBlockLine(encodeBlockLine(block))).toEqual(block);
  });

  it('round-trips a bounded block range request', () => {
    const decoded = decodeNetworkMessage(
      encodeNetworkMessage(SENDER, { type: 'get-blocks', request: { fromHeight: 1, toHeight: 3 } })
    );
    expect(decoded).toMatchObject({ type: 'get-blocks', request: { fromHeight: 1, toHeight: 3 } });
  });

  it('round-trips a peer advertisement', () => {
    const decoded = decodeNetworkMessage(
      encodeNetworkMessage(SENDER, { type: 'peers', peers: ['ws://127.0.0.1:4103'] })
    );
    if (decoded.type !== 'peers') throw new Error('expected peers');
    expect(decoded.peers).toEqual(['ws://127.0.0.1:4103']);
  });
});

describe('network message rejection', () => {
  it('refuses an oversized message before parsing it', () => {
    const huge = 'x'.repeat(MAX_NETWORK_MESSAGE_BYTES + 1);
    let caught: unknown;
    try {
      decodeNetworkMessage(huge);
    } catch (error) {
      caught = error;
    }
    expect((caught as NetworkError).code).toBe('message_too_large');
  });

  it('refuses a peer speaking another protocol version', () => {
    let caught: unknown;
    try {
      decodeNetworkMessage(envelope({ protocolVersion: 'nexora-p2p/9.9' }));
    } catch (error) {
      caught = error;
    }
    expect((caught as NetworkError).code).toBe('protocol_mismatch');
    expect((caught as NetworkError).message).toContain('nexora-p2p/9.9');
  });

  it('refuses a message that is not JSON', () => expectInvalid('not json', 'not valid JSON'));

  it('refuses an envelope that is not an object', () =>
    expectInvalid('[]', 'must be a JSON object'));

  it('refuses an unknown message type', () =>
    expectInvalid(envelope({ type: 'lend-me-ether' }), 'unknown message type'));

  it('refuses a missing sender id', () =>
    expectInvalid(envelope({ senderId: undefined }), 'senderId'));

  it('refuses a node id that is not a safe identifier', () =>
    expectInvalid(envelope({ senderId: 'node 2; DROP' }), 'not a valid node id'));

  it('refuses a negative sentAt', () =>
    expectInvalid(envelope({ sentAt: -5 }), 'must not be negative'));

  it('refuses a negative height in a status', () =>
    expectInvalid(
      envelope({ payload: { height: -1, latestBlockHash: 'a'.repeat(64), chainId: 'x' } }),
      'height must not be negative'
    ));

  it('refuses a status without a digest head', () =>
    expectInvalid(
      envelope({ payload: { height: 1, latestBlockHash: 'nope', chainId: 'x' } }),
      'must be a 64-character hex digest'
    ));

  it('refuses a block-range request that runs backwards', () =>
    expectInvalid(
      envelope({ type: 'get-blocks', payload: { fromHeight: 5, toHeight: 4 } }),
      'must not precede'
    ));

  it('refuses a block-range request larger than one page', () =>
    expectInvalid(
      envelope({ type: 'get-blocks', payload: { fromHeight: 1, toHeight: 5_000 } }),
      'the limit is'
    ));

  it('refuses a transactions list larger than the limit', () =>
    expectInvalid(
      envelope({
        type: 'transactions',
        payload: { transactions: Array.from({ length: 1_001 }, () => ({})) }
      }),
      'the limit is 1000'
    ));

  it('refuses a peer address that is not a ws URL', () =>
    expectInvalid(
      envelope({ type: 'peers', payload: { peers: ['http://127.0.0.1:4102'] } }),
      'must be a ws:// or wss:// URL'
    ));

  it('refuses a block payload that is not a block', () =>
    expectInvalid(envelope({ type: 'block', payload: { block: { hash: 'zz' } } }), 'block.hash'));

  it('refuses a missing payload', () =>
    expectInvalid(envelope({ payload: undefined }), 'must be a JSON object'));
});
