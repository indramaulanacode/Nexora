/**
 * Phase 4 network smoke run (`npm run smoke:network`).
 *
 * Starts three real Nexora Core nodes on the documented development ports
 * (127.0.0.1:4101/4102/4103), each with its own store directory under `.nexora-data/`, and
 * then exercises the things the integration tests claim: a full peer mesh, a transaction
 * relayed from one node to the others, a produced block that every node applies with the
 * same rules, and a node that comes back after being stopped and catches up from its peers.
 *
 * Every number printed here is read back from the running nodes. The scratch directories are
 * created by this script and removed by it; nothing outside `.nexora-data/` is touched.
 */
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { createDevChainParams, createSignedTransaction, devAccount } from '@nexora/blockchain-core';
import { NexoraNode } from '@nexora/blockchain-network';
import { TEST_ASSET_WARNING, formatBaseUnits } from '@nexora/config';

const HOST = '127.0.0.1';

interface NodeSpec {
  readonly id: string;
  readonly port: number;
  readonly producing: boolean;
}

const NODE_ONE: NodeSpec = { id: 'node-1', port: 4101, producing: true };
const NODE_TWO: NodeSpec = { id: 'node-2', port: 4102, producing: false };
const NODE_THREE: NodeSpec = { id: 'node-3', port: 4103, producing: false };

const SPECS: readonly NodeSpec[] = [NODE_ONE, NODE_TWO, NODE_THREE];

const params = createDevChainParams();
const sender = devAccount('trader-1');
const recipient = devAccount('trader-2');

function report(line: string): void {
  console.log(line);
}

function assert(condition: boolean, description: string): asserts condition {
  if (!condition) {
    throw new Error(`network smoke failed: ${description}`);
  }
}

async function until(check: () => boolean, message: string, timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`network smoke timed out waiting for ${message}`);
}

function peersOf(spec: NodeSpec): readonly string[] {
  return SPECS.filter((other) => other.id !== spec.id).map((other) => `ws://${HOST}:${other.port}`);
}

function makeNode(spec: NodeSpec, directory: string): NexoraNode {
  return new NexoraNode({
    nodeId: spec.id,
    bindHost: HOST,
    port: spec.port,
    params,
    directory,
    peers: peersOf(spec),
    retryIntervalMs: 200,
    ...(spec.producing ? { produceAs: params.genesis.validator, blockIntervalMs: 300 } : {})
  });
}

function established(node: NexoraNode): number {
  return node.status().peers.filter((peer) => peer.established).length;
}

function headOf(node: NexoraNode): string {
  return node.status().chain.latestBlockHash;
}

function describeAccount(node: NexoraNode, address: string): string {
  const account = node.account(address);
  if (account === null) return 'no account';
  return `${formatBaseUnits(account.balance, params.tokenDecimals)} ${params.tokenTicker} (nonce ${account.nonce})`;
}

const nodeById = new Map<string, NexoraNode>();
let root = '';

async function stopAll(): Promise<void> {
  for (const node of nodeById.values()) {
    await node.stop();
  }
  nodeById.clear();
}

try {
  await mkdir('.nexora-data', { recursive: true });
  root = await mkdtemp(join('.nexora-data', 'smoke-network-'));
  report(TEST_ASSET_WARNING);
  report(`\n[nexora] network smoke: three nodes on ws://${HOST}:4101-4103, data in ${root}/`);

  for (const spec of SPECS) {
    const node = makeNode(spec, join(root, spec.id));
    await node.start();
    nodeById.set(spec.id, node);
    report(
      `  ${spec.id} listening on ${HOST}:${node.listeningPort} as ` +
        `${spec.producing ? `producer ${params.genesis.validator.slice(0, 12)}…` : 'observer'}, ` +
        `height ${node.status().chain.height}`
    );
  }

  const one = nodeById.get('node-1');
  const two = nodeById.get('node-2');
  const three = nodeById.get('node-3');
  if (one === undefined || two === undefined || three === undefined) {
    throw new Error('network smoke failed: a node did not start');
  }

  await until(
    () => established(one) === 2 && established(two) === 2 && established(three) === 2,
    'the three nodes to handshake with every other node'
  );
  report('  mesh up: each node has two established peers (handshake validated, same chain id)');

  const transfer = createSignedTransaction({
    chainId: params.chainId,
    to: recipient.address,
    amount: 2_500n,
    fee: 40n,
    nonce: 0n,
    data: '',
    privateKeyHex: sender.privateKeyHex
  });
  const submitted = one.submitTransaction(transfer);
  assert(submitted.accepted, 'node-1 accepts its own signed transaction');
  report(`  relayed a signed transfer from node-1: ${transfer.id.slice(0, 16)}…`);

  await until(
    () => one.pendingTransactions().length === 0 && two.pendingTransactions().length === 0,
    'the transaction to be relayed and then included in a produced block'
  );
  const target = one.status().chain.height;
  await until(
    () => two.status().chain.height >= target && three.status().chain.height >= target,
    'every node to reach the produced head height'
  );
  await until(
    () => headOf(two) === headOf(one) && headOf(three) === headOf(one),
    'every node to hold the same head hash'
  );
  report(
    `  head ${headOf(one).slice(0, 16)}… at height ${one.status().chain.height} is shared by all three; ` +
      `node-2 applied ${two.status().appliedFromPeers} block(s) and node-3 ${three.status().appliedFromPeers} from peers`
  );

  report('  balances as each node sees them:');
  for (const node of [one, two, three]) {
    report(
      `    ${node.status().nodeId}: sender ${describeAccount(node, sender.address)}, ` +
        `recipient ${describeAccount(node, recipient.address)}`
    );
  }
  assert(
    describeAccount(two, sender.address) === describeAccount(one, sender.address) &&
      describeAccount(three, recipient.address) === describeAccount(one, recipient.address),
    'the nodes disagree about account state'
  );
  const burned = one.status().chain.burnedFeesBaseUnits;
  assert(burned >= 40n, `the block fee was not burned (burned ${burned})`);
  report(
    `  fee routing verified: ${formatBaseUnits(burned, params.tokenDecimals)} ${params.tokenTicker} burned, ` +
      `supply ${formatBaseUnits(one.status().chain.totalSupplyBaseUnits, params.tokenDecimals)} ${params.tokenTicker}`
  );

  report('\n[nexora] stopping node-3 while the producer keeps going, then restarting it');
  const offlineHeightStart = one.status().chain.height;
  await three.stop();
  nodeById.delete('node-3');

  // The producer only packs a block that contains something: an empty tick is skipped
  // rather than written, so growing the chain means sending transactions, not waiting.
  for (let nonce = 1n; nonce <= 3n; nonce += 1n) {
    const next = createSignedTransaction({
      chainId: params.chainId,
      to: recipient.address,
      amount: 10n,
      fee: 40n,
      nonce,
      data: '',
      privateKeyHex: sender.privateKeyHex
    });
    const accepted = one.submitTransaction(next);
    assert(accepted.accepted, `node-1 accepts the nonce-${nonce} transfer`);
    const targetHeight = one.status().chain.height + 1;
    await until(
      () => one.status().chain.height >= targetHeight,
      `node-1 to produce the block for nonce ${nonce}`
    );
  }
  report(
    `  node-1 produced ${one.status().chain.height - offlineHeightStart} block(s) to height ` +
      `${one.status().chain.height} while node-3 was offline`
  );

  const restarted = makeNode(NODE_THREE, join(root, 'node-3'));
  await restarted.start();
  nodeById.set('node-3', restarted);
  const recovery = restarted.chainRecovery;
  const storedHeight = restarted.status().chain.height;
  report(
    `  node-3 reopened its directory at height ${storedHeight}: replayed ` +
      `${recovery?.replayedBlocks ?? 0} stored block(s), discarded ${recovery?.discardedTrailingLines ?? 0} torn line(s), ` +
      `and is ${one.status().chain.height - storedHeight} block(s) behind the network`
  );

  await until(
    () =>
      restarted.status().chain.height === one.status().chain.height &&
      headOf(restarted) === headOf(one),
    'the restarted node to catch up to the network head'
  );
  report(
    `  caught up to height ${restarted.status().chain.height}; ` +
      `${restarted.status().appliedFromPeers} block(s) came from peers after the restart`
  );

  for (const node of [one, two, restarted]) {
    const status = node.status();
    report(
      `  ${status.nodeId}: received ${status.receivedMessages}, relayed ${status.relayedMessages}, ` +
        `rejected blocks ${status.rejectedBlocks}, sync stalled: ${status.syncStalled ?? 'no'}`
    );
    assert(status.syncStalled === null, `${status.nodeId} reported a stalled synchronization`);
    assert(status.rejectedBlocks === 0, `${status.nodeId} rejected a block from a peer`);
  }

  report('\n[nexora] network smoke passed: three nodes gossiped, produced, applied and re-synced.');
} finally {
  await stopAll();
  if (root !== '') {
    await rm(root, { recursive: true, force: true });
  }
}
