/**
 * Phase 4 node runner (`npm run dev:node`).
 *
 * Starts one real Nexora Core peer from validated environment configuration: it opens its
 * own data directory, listens on `NEXORA_P2P_PORT`, dials `NEXORA_P2P_PEERS` and — when
 * `NEXORA_VALIDATOR_ADDRESS` names an authorized validator — produces blocks. There is no
 * REST API yet (Phase 6), so this process speaks only the P2P protocol.
 *
 * Run three of them with `NEXORA_NODE_ID` 1, 2 and 3 and ports 4101/4102/4103; each keeps a
 * separate directory, which is what `NEXORA_DATA_DIR` + `nodeDataDir()` exists to guarantee.
 */
import { createDevChainParams, devAccount } from '@nexora/blockchain-core';
import { NexoraNode } from '@nexora/blockchain-network';
import { TEST_ASSET_WARNING, loadEnv, nodeDataDir } from '@nexora/config';

const env = loadEnv();

/**
 * Prints one line per node event. Nothing here is secret material: the node logs labels,
 * heights and addresses. Note that producing a block needs no key at all — the developer
 * simulation authorizes a block by its `validator` field matching the configured set, which
 * is a claim, not a proof (docs/consensus-limitations.md).
 */
function log(message: string, detail?: Record<string, unknown>): void {
  const stamp = new Date().toISOString();
  const suffix = detail === undefined ? '' : ` ${JSON.stringify(detail)}`;
  console.log(`[${stamp}] node-${env.nodeId} ${message}${suffix}`);
}

// A validator that is not in the chain's authorized set is refused by `node.start()`; the
// runner only decides whether production was asked for at all.
const produceAs = env.validatorAddress;
const params = createDevChainParams({
  chainId: env.chainId,
  tokenDecimals: env.tokenDecimals,
  feeMode: env.feeMode,
  ...(env.feeMode === 'validator'
    ? { feeRecipient: produceAs ?? devAccount('validator-1').address }
    : {}),
  ...(env.genesisAllocations.length === 0 ? {} : { allocations: env.genesisAllocations })
});

const node = new NexoraNode({
  nodeId: `node-${env.nodeId}`,
  bindHost: env.bindHost,
  port: env.p2pPort,
  params,
  directory: nodeDataDir(env),
  peers: env.peers,
  // Node events are info-level, so a stricter `LOG_LEVEL` means the node says nothing.
  ...(env.logLevel === 'warn' || env.logLevel === 'error' ? {} : { log }),
  ...(produceAs === null ? {} : { produceAs })
});

console.log(TEST_ASSET_WARNING);
await node.start();
log('ready', {
  nodeId: `node-${env.nodeId}`,
  listening: `${env.bindHost}:${node.listeningPort}`,
  chainId: params.chainId,
  directory: nodeDataDir(env),
  peers: env.peers,
  producing: produceAs ?? 'observer (NEXORA_VALIDATOR_ADDRESS unset)'
});

let stopping = false;
async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  log('stopping', { signal });
  await node.stop();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
