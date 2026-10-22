import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import {
  BLOCK_FORMAT_VERSION,
  PROTOCOL_VERSION,
  type Block,
  type Transaction
} from '@nexora/shared-types';
import { sealBlock } from '@nexora/blockchain-crypto';
import { createDevChainParams, devAccount, type ChainParams } from '@nexora/blockchain-core';
import {
  CLOSE_CODES,
  NexoraNode,
  decodeNetworkMessage,
  encodeNetworkMessage,
  type NetworkEvent,
  type NodeOptions,
  type OutboundEvent
} from '@nexora/blockchain-network';
import { makeFixture, makeTransfer, type Fixture } from '../unit/helpers.js';

/**
 * Phase 4 integration tests: real WebSocket nodes on real ports, each with its own
 * directory. Nothing is mocked — messages cross sockets and every node validates what it
 * received with the same rules it uses for its own blocks.
 */

const fix: Fixture = makeFixture();
const CHAIN = fix.params.chainId;
const VALIDATOR = devAccount('validator-1').address;

let root = '';
let nodes: NexoraNode[] = [];

interface RawPeer {
  readonly socket: WebSocket;
  send(event: OutboundEvent): void;
  sendRaw(text: string): void;
  received(type: NetworkEvent['type']): NetworkEvent[];
  closed(): Promise<{ code: number; reason: string }>;
  close(): void;
}

/** A hand-driven peer, for the cases where a test must misbehave on purpose. */
function connectRaw(address: string, nodeId = 'attacker'): Promise<RawPeer> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(address);
    const events: NetworkEvent[] = [];
    let closePromise: Promise<{ code: number; reason: string }> | null = null;
    let settleClose: (value: { code: number; reason: string }) => void = () => undefined;
    const closed = new Promise<{ code: number; reason: string }>((inner) => {
      settleClose = inner;
    });
    socket.on('message', (data: Buffer) => {
      try {
        events.push(decodeNetworkMessage(data.toString('utf8')));
      } catch {
        // A test peer that cannot decode is its own problem; the node's behaviour is what
        // is under observation here.
      }
    });
    socket.on('close', (code: number, reason: Buffer) =>
      settleClose({ code, reason: reason.toString('utf8') })
    );
    socket.on('error', (error: Error) => reject(error));
    socket.on('open', () => {
      const peer: RawPeer = {
        socket,
        send: (event) =>
          socket.send(encodeNetworkMessage({ nodeId, protocolVersion: PROTOCOL_VERSION }, event)),
        sendRaw: (text) => socket.send(text),
        received: (type) => events.filter((event) => event.type === type),
        closed: () => {
          closePromise ??= closed;
          return closePromise;
        },
        close: () => socket.close()
      };
      resolve(peer);
    });
  });
}

async function startNode(id: string, options: Partial<NodeOptions> = {}): Promise<NexoraNode> {
  const node = new NexoraNode({
    nodeId: id,
    bindHost: '127.0.0.1',
    port: 0,
    params: fix.params,
    directory: join(root, id),
    retryIntervalMs: 120,
    ...options
  });
  await node.start();
  nodes.push(node);
  return node;
}

function addressOf(node: NexoraNode): string {
  return `ws://127.0.0.1:${node.listeningPort}`;
}

/** Full mesh: every node learns every other node's real address. */
function interconnect(all: readonly NexoraNode[]): void {
  for (const node of all) {
    for (const other of all) {
      if (other !== node) node.addPeer(addressOf(other));
    }
  }
}

async function until(check: () => boolean, message: string, timeoutMs = 8_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`timed out waiting for ${message}`);
}

function establishedCount(node: NexoraNode): number {
  return node.status().peers.filter((peer) => peer.established).length;
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'nexora-network-'));
  nodes = [];
});

afterEach(async () => {
  for (const node of nodes) {
    await node.stop();
  }
  nodes = [];
  await rm(root, { recursive: true, force: true });
});

describe('three-node development network', () => {
  it(
    'propagates a transaction, produces a block and converges on one head',
    { timeout: 30_000 },
    async () => {
      const one = await startNode('node-1', { produceAs: VALIDATOR, blockIntervalMs: 120 });
      const two = await startNode('node-2');
      const three = await startNode('node-3');
      interconnect([one, two, three]);

      await until(
        () =>
          establishedCount(one) === 2 &&
          establishedCount(two) === 2 &&
          establishedCount(three) === 2,
        'three nodes to handshake with each other'
      );

      const transfer = makeTransfer(fix, fix.traderA, fix.traderB.address, {
        amount: 5_000n,
        fee: 25n
      });
      const submitted = one.submitTransaction(transfer);
      expect(submitted.accepted).toBe(true);

      await until(() => one.status().chain.height >= 1, 'node 1 to produce a block');
      await until(
        () =>
          two.status().chain.height >= 1 &&
          three.status().chain.height >= 1 &&
          two.status().chain.latestBlockHash === one.status().chain.latestBlockHash &&
          three.status().chain.latestBlockHash === one.status().chain.latestBlockHash,
        'all three nodes to reach the same head'
      );

      const head = one.status().chain.latestBlockHash;
      expect(two.status().chain.latestBlockHash).toBe(head);
      expect(three.status().chain.latestBlockHash).toBe(head);
      expect(one.pendingTransactions()).toHaveLength(0);
      expect(two.status().appliedFromPeers).toBeGreaterThan(0);
      expect(three.status().appliedFromPeers).toBeGreaterThan(0);
    }
  );

  it(
    'lets a non-producing node submit through the network and get confirmed',
    { timeout: 30_000 },
    async () => {
      const one = await startNode('node-1', { produceAs: VALIDATOR, blockIntervalMs: 120 });
      const two = await startNode('node-2');
      interconnect([one, two]);
      await until(
        () => establishedCount(one) === 1 && establishedCount(two) === 1,
        'the pair to handshake'
      );

      const transfer = makeTransfer(fix, fix.traderB, fix.treasury.address, {
        amount: 700n,
        fee: 13n
      });
      expect(two.submitTransaction(transfer).accepted).toBe(true);
      // It has to travel to the producer, be packed, and travel back.
      await until(
        () => two.status().chain.height >= 1 && two.pendingTransactions().length === 0,
        'node 2 to see its own transaction confirmed'
      );
      expect(one.status().chain.height).toBe(two.status().chain.height);
      expect(one.status().chain.latestBlockHash).toBe(two.status().chain.latestBlockHash);
      expect(one.status().appliedFromPeers + two.status().appliedFromPeers).toBeGreaterThan(0);
    }
  );

  it('catches a restarted node up from its peers', { timeout: 30_000 }, async () => {
    const one = await startNode('node-1', { produceAs: VALIDATOR, blockIntervalMs: 120 });
    const two = await startNode('node-2');
    interconnect([one, two]);
    await until(() => establishedCount(one) === 1, 'the pair to handshake');

    // One transaction per tick: the pool admits only the next expected nonce per sender,
    // so three blocks means three separate senders.
    const senders = [fix.traderA, fix.traderB, fix.treasury] as const;
    for (const sender of senders) {
      expect(
        one.submitTransaction(
          makeTransfer(fix, sender, fix.traderA.address, { amount: 100n, fee: 5n })
        ).accepted
      ).toBe(true);
      const target = one.status().chain.height + 1;
      await until(() => one.status().chain.height >= target, `node 1 to reach height ${target}`);
    }
    await until(() => two.status().chain.height >= 3, 'both nodes to reach height 3');

    // The third node starts empty and must synchronize from its peers, page by page.
    const three = await startNode('node-3');
    three.addPeer(addressOf(one));
    three.addPeer(addressOf(two));
    await until(
      () => three.status().chain.height >= 3,
      'node 3 to synchronize to height 3',
      15_000
    );
    expect(three.status().chain.latestBlockHash).toBe(one.status().chain.latestBlockHash);
    expect(three.status().appliedFromPeers).toBeGreaterThanOrEqual(3);
  });

  it(
    'advertises the peers it knows so a node with one known peer reaches the whole mesh',
    {
      timeout: 30_000
    },
    async () => {
      // node-1 knows nobody, node-2 knows node-1, node-3 knows node-2. node-3 can only reach
      // node-1 if node-2 hands over the address it was configured with.
      const one = await startNode('node-1');
      const two = await startNode('node-2', { peers: [addressOf(one)] });
      const three = await startNode('node-3', { peers: [addressOf(two)] });

      await until(
        () =>
          establishedCount(one) === 2 &&
          establishedCount(two) === 2 &&
          establishedCount(three) === 2,
        'all three nodes to meet each other'
      );
      expect(one.status().peers.every((peer) => peer.established)).toBe(true);
      expect(
        three
          .status()
          .peers.map((peer) => peer.nodeId)
          .sort()
      ).toEqual(['node-1', 'node-2']);
    }
  );
});

describe('what a node refuses', () => {
  it('disconnects a peer that is on a different chain', { timeout: 30_000 }, async () => {
    const otherParams: ChainParams = createDevChainParams({ chainId: 'nexora-other-1' });
    const one = await startNode('node-1', { produceAs: VALIDATOR, blockIntervalMs: 120 });
    const foreign = new NexoraNode({
      nodeId: 'node-foreign',
      bindHost: '127.0.0.1',
      port: 0,
      params: otherParams,
      directory: join(root, 'node-foreign'),
      retryIntervalMs: 120
    });
    nodes.push(foreign);
    await foreign.start();

    one.addPeer(addressOf(foreign));
    // The connection has to be made before it can be refused, otherwise this test would
    // pass on a network where the dial never happened at all.
    await until(
      () => one.status().receivedMessages >= 1 && foreign.status().receivedMessages >= 1,
      'the two nodes to exchange messages'
    );
    await until(
      () => one.status().peers.length === 0 && foreign.status().peers.length === 0,
      'the mismatch to be dropped on both sides'
    );

    expect(one.status().chain.height).toBe(0);
    expect(foreign.status().chain.height).toBe(0);
    // Neither side follows the other: no blocks crossed the connection.
    expect(one.status().appliedFromPeers).toBe(0);
    expect(foreign.status().appliedFromPeers).toBe(0);
  });

  it('refuses a connection that leads back to itself', { timeout: 30_000 }, async () => {
    const one = await startNode('node-1');
    // The address filter alone is not the rule: a peer that *claims* this node's id has to
    // be refused too, because a node id is a claim and nothing signs it yet.
    one.addPeer(addressOf(one));
    const liar = await connectRaw(addressOf(one), 'node-1');
    liar.send({
      type: 'handshake',
      peer: { nodeId: 'node-1', chainId: CHAIN, bindHost: '127.0.0.1', p2pPort: 1 }
    });

    const closure = await liar.closed();
    expect(closure.code).toBe(CLOSE_CODES.protocolMismatch);
    expect(establishedCount(one)).toBe(0);
    expect(one.status().peers.length).toBe(0);
    expect(one.status().chain.height).toBe(0);
    liar.close();
  });

  it(
    'rejects an invalid block from a connected peer and drops the sender',
    { timeout: 30_000 },
    async () => {
      const one = await startNode('node-1', { produceAs: VALIDATOR, blockIntervalMs: 120 });
      const two = await startNode('node-2');
      interconnect([one, two]);
      await until(() => establishedCount(two) === 1, 'node 2 to be connected');

      const before = one.status();
      // A block that extends the head correctly but carries a transaction whose amount no
      // longer matches its signature.
      const forged: Transaction = {
        ...makeTransfer(fix, fix.traderA, fix.traderB.address),
        amount: 9_000_000n
      };
      const fakeBlock: Block = sealBlock(
        {
          version: BLOCK_FORMAT_VERSION,
          height: before.chain.height + 1,
          previousHash: before.chain.latestBlockHash,
          timestamp: Math.floor(Date.now() / 1000),
          validator: fix.params.genesis.validator,
          nonce: 0
        },
        [forged]
      );

      const peer = await connectRaw(addressOf(one));
      peer.send({ type: 'block', block: fakeBlock });
      const closure = await peer.closed();

      expect(closure.code).toBe(CLOSE_CODES.policyViolation);
      expect(one.status().chain.height).toBe(before.chain.height);
      expect(one.status().chain.latestBlockHash).toBe(before.chain.latestBlockHash);
      expect(one.status().rejectedBlocks).toBe(1);
      expect(one.status().syncStalled).toContain('signature_invalid');
      peer.close();
    }
  );

  it('drops a peer that floods the message rate limit', { timeout: 30_000 }, async () => {
    const one = await startNode('node-1');
    const peer = await connectRaw(addressOf(one));
    const status: OutboundEvent = {
      type: 'status',
      status: { height: 0, latestBlockHash: 'a'.repeat(64), chainId: fix.params.chainId }
    };
    for (let index = 0; index < 400; index += 1) peer.send(status);

    const closure = await peer.closed();
    expect(closure.code).toBe(CLOSE_CODES.policyViolation);
    expect(closure.reason).toContain('rate');
    expect(one.status().peers.length).toBe(0);
    peer.close();
  });

  it(
    'counts a re-relayed transaction as a duplicate instead of a second pending entry',
    { timeout: 30_000 },
    async () => {
      const one = await startNode('node-1');
      const peer = await connectRaw(addressOf(one));
      const transfer = makeTransfer(fix, fix.treasury, fix.traderA.address, { amount: 4_242n });

      peer.send({ type: 'transactions', transactions: [transfer] });
      peer.send({ type: 'transactions', transactions: [transfer] });
      await until(() => one.status().pendingTransactions >= 1, 'the transaction to be pooled');

      expect(one.pendingTransactions()).toHaveLength(1);
      expect(one.status().syncStalled).toBeNull();
      peer.close();
    }
  );

  it('drops a peer that sends undecodable bytes', { timeout: 30_000 }, async () => {
    const one = await startNode('node-1');
    const peer = await connectRaw(addressOf(one));

    peer.sendRaw('{ this is not json');
    const closure = await peer.closed();

    // One rule for the whole protocol: a peer that cannot frame a message is disconnected
    // rather than tolerated, so no node has to guess what a half-parsed message meant.
    expect(closure.code).toBe(CLOSE_CODES.policyViolation);
    await until(() => one.status().peers.length === 0, 'the peer to be dropped');
    expect(one.status().chain.height).toBe(0);
    peer.close();
  });
});
