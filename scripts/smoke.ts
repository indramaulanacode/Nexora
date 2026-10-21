/**
 * Development smoke run: exercises the *built* packages (`npm run smoke` builds first)
 * end to end outside the test runner — wallet key generation, transaction signing,
 * block production, independent block validation, ledger application and a second
 * node reaching the same state.
 *
 * Nothing here touches the network or the disk. It exists to prove the primitives work
 * when consumed the way a later phase would consume them.
 */
import {
  blockchainStatus,
  createDevChainParams,
  createGenesis,
  createSignedTransaction,
  devAccount,
  supplyInvariantViolation,
  validateAndApplyBlock,
  type ChainParams
} from '@nexora/blockchain-core';
import {
  addressFromPublicKeyHex,
  generateEd25519KeyPair,
  sealBlock
} from '@nexora/blockchain-crypto';
import {
  TEST_ASSET_WARNING,
  formatBaseUnits,
  loadEnv,
  nodeDataDir,
  parseBaseUnits
} from '@nexora/config';
import {
  BLOCK_FORMAT_VERSION,
  type Block,
  type BlockApplyResult,
  type BlockchainState
} from '@nexora/shared-types';

function assert(condition: boolean, description: string): asserts condition {
  if (!condition) {
    throw new Error(`smoke check failed: ${description}`);
  }
}

/** Renders an accept/reject outcome so rejections are reported with their reason code. */
function describeResult(result: BlockApplyResult): string {
  return result.valid ? 'accepted' : `${result.reason} — ${result.message}`;
}

function showLedger(state: BlockchainState, decimals: number, addresses: readonly string[]): void {
  console.log(`  height ${state.height}, head ${state.latestBlockHash.slice(0, 16)}…`);
  for (const address of addresses) {
    const account = state.accounts.get(address);
    console.log(
      `    ${address}  balance ${formatBaseUnits(account?.balance ?? 0n, decimals)}  nonce ${account?.nonce ?? 0n}`
    );
  }
}

const env = loadEnv({ env: {} });
if (env.nodeEnv === 'production') {
  throw new Error(
    'this prototype is development-only; refusing to run the smoke script as production'
  );
}

const params: ChainParams = createDevChainParams({
  chainId: env.chainId,
  tokenDecimals: env.tokenDecimals
});
/** Amounts are written as whole tokens and converted to base units: no float arithmetic. */
function tokens(value: string): bigint {
  return parseBaseUnits(value, params.tokenDecimals);
}
const treasury = devAccount('treasury');
const validator = devAccount('validator-1');
const trader = devAccount('trader-1');

console.log('Nexora Core — Phase 1 smoke run');
console.log(
  `chain ${params.chainId} | asset ${params.tokenTicker} (test) | decimals ${params.tokenDecimals}`
);
console.log(`per-node data directory (Phase 3 will use it): ${nodeDataDir(env, '1')}\n`);

// Two nodes, each building genesis independently from the same configuration.
const nodeA = createGenesis(params);
const nodeB = createGenesis(
  createDevChainParams({ chainId: env.chainId, tokenDecimals: env.tokenDecimals })
);
assert(nodeA.block.hash === nodeB.block.hash, 'independent nodes derive the same genesis hash');
assert(
  nodeA.state.totalSupplyBaseUnits === nodeB.state.totalSupplyBaseUnits,
  'independent nodes agree on total supply'
);
console.log('[1] genesis reproduced on two nodes');
console.log(`    genesis hash ${nodeA.block.hash}`);
console.log(
  `    total supply ${formatBaseUnits(nodeA.state.totalSupplyBaseUnits, params.tokenDecimals)} ${params.tokenTicker}\n`
);

// A brand new wallet: random keys, no genesis allocation, address derived from the key.
const wallet = generateEd25519KeyPair();
const walletAddress = addressFromPublicKeyHex(wallet.publicKeyHex);
console.log('[2] generated a development wallet');
console.log(`    address ${walletAddress} (private key deliberately not printed)\n`);

const fee = tokens('1');

// Block 1: treasury pays the new wallet. The signature proves ownership; `from` is derived.
const payout = createSignedTransaction({
  chainId: params.chainId,
  to: walletAddress,
  amount: tokens('500'),
  fee,
  nonce: 0n,
  privateKeyHex: treasury.privateKeyHex
});
const blockOne: Block = sealBlock(
  {
    version: BLOCK_FORMAT_VERSION,
    height: 1,
    previousHash: nodeA.block.hash,
    timestamp: params.genesis.timestamp + 10,
    validator: validator.address,
    nonce: 0
  },
  [payout]
);

const firstApply = validateAndApplyBlock(blockOne, {
  params,
  parent: nodeA.block,
  includedTransactionIds: nodeA.state.includedTransactionIds,
  nowSeconds: blockOne.header.timestamp,
  state: nodeA.state
});
assert(firstApply.valid, `block 1 accepted by node A (${describeResult(firstApply)})`);
const stateA1 = firstApply.state;
const supplyAfterFirst = stateA1.burnedFeesBaseUnits;
assert(supplyAfterFirst === fee, 'the fee was burned');

// Node B validates the same block from scratch rather than trusting node A.
const validatedAtB = validateAndApplyBlock(blockOne, {
  params,
  parent: nodeB.block,
  includedTransactionIds: nodeB.state.includedTransactionIds,
  nowSeconds: blockOne.header.timestamp,
  state: nodeB.state
});
assert(validatedAtB.valid, `block 1 accepted by node B (${describeResult(validatedAtB)})`);
const stateB1 = validatedAtB.state;
assert(stateA1.latestBlockHash === stateB1.latestBlockHash, 'both nodes agree on the block hash');
assert(
  stateB1.accounts.get(walletAddress)?.balance === tokens('500'),
  'node B credited the new wallet'
);
console.log('[3] block 1 produced, independently validated and applied on two nodes');
showLedger(stateA1, params.tokenDecimals, [treasury.address, walletAddress]);
console.log();

// Block 2: the wallet spends its own funds, proving a derived address can sign.
const onward = createSignedTransaction({
  chainId: params.chainId,
  to: trader.address,
  amount: tokens('120'),
  fee,
  nonce: 0n,
  privateKeyHex: wallet.privateKeyHex
});
const blockTwo: Block = sealBlock(
  {
    version: BLOCK_FORMAT_VERSION,
    height: 2,
    previousHash: stateA1.latestBlockHash,
    timestamp: blockOne.header.timestamp + 10,
    validator: validator.address,
    nonce: 0
  },
  [onward]
);
const secondApply = validateAndApplyBlock(blockTwo, {
  params,
  parent: blockOne,
  includedTransactionIds: stateA1.includedTransactionIds,
  nowSeconds: blockTwo.header.timestamp,
  state: stateA1
});
assert(secondApply.valid, `block 2 accepted (${describeResult(secondApply)})`);
const stateA2 = secondApply.state;
console.log('[4] block 2 accepted; the wallet spent its own funds');
showLedger(stateA2, params.tokenDecimals, [walletAddress, trader.address]);
console.log();

// A peer tampering with an amount must be rejected, not just warned about. The tampered
// transaction keeps its original id, so the header's merkle root still matches: what stops
// it is that the signature covers the amount and the id is recomputed from the contents.
const inflated: Block = {
  ...blockTwo,
  transactions: [{ ...onward, amount: onward.amount * 10n }]
};
const rejected = validateAndApplyBlock(inflated, {
  params,
  parent: blockOne,
  includedTransactionIds: stateA1.includedTransactionIds,
  nowSeconds: blockTwo.header.timestamp,
  state: stateA1
});
assert(!rejected.valid, 'an altered transaction inside a block is rejected');
console.log(`[5] rejected a tampered amount: ${describeResult(rejected)}`);

// A peer swapping in a *different* well-formed transaction is caught by the merkle root:
// the header and its hash still describe the original block.
const substitute = createSignedTransaction({
  chainId: params.chainId,
  to: trader.address,
  amount: tokens('999999'),
  fee,
  nonce: 1n,
  privateKeyHex: wallet.privateKeyHex
});
const swapped: Block = { ...blockTwo, transactions: [substitute] };
const swapRejected = validateAndApplyBlock(swapped, {
  params,
  parent: blockOne,
  includedTransactionIds: stateA1.includedTransactionIds,
  nowSeconds: blockTwo.header.timestamp,
  state: stateA1
});
assert(!swapRejected.valid, 'a substituted transaction inside a block is rejected');
console.log(`[6] rejected a substituted transaction: ${describeResult(swapRejected)}\n`);

// Replaying an already-confirmed transaction in a well-formed block must also be rejected.
const replayed: Block = sealBlock(
  {
    version: BLOCK_FORMAT_VERSION,
    height: 3,
    previousHash: blockTwo.hash,
    timestamp: blockTwo.header.timestamp + 10,
    validator: validator.address,
    nonce: 0
  },
  [payout]
);
const replayRejected = validateAndApplyBlock(replayed, {
  params,
  parent: blockTwo,
  includedTransactionIds: stateA2.includedTransactionIds,
  nowSeconds: replayed.header.timestamp,
  state: stateA2
});
assert(!replayRejected.valid, 'a replayed transaction is rejected');
console.log(`[7] rejected a replayed transaction: ${describeResult(replayRejected)}\n`);

const violation = supplyInvariantViolation(stateA2);
assert(violation === null, `supply invariant holds after two blocks (${violation ?? 'ok'})`);
const status = blockchainStatus(stateA2);
console.log('[8] supply invariant verified');
console.log(
  `    supply ${formatBaseUnits(status.totalSupplyBaseUnits, params.tokenDecimals)} ${params.tokenTicker} | burned fees ${formatBaseUnits(status.burnedFeesBaseUnits, params.tokenDecimals)} | accounts ${status.accountCount}`
);
console.log(`\n${TEST_ASSET_WARNING}`);
console.log('Smoke run finished: every check above was executed, none was mocked.');
