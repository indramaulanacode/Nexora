import { describe, expect, it } from 'vitest';
import { sealBlock } from '@nexora/blockchain-crypto';
import { MAX_NETWORK_BLOCKS_PER_MESSAGE } from '@nexora/config';
import { decideIngestion, planBlockResponse, planPeerSync } from '@nexora/blockchain-network';
import { BLOCK_FORMAT_VERSION, type Block } from '@nexora/shared-types';
import { makeFixture } from './helpers.js';

const HEAD = 'a'.repeat(64);
const OTHER = 'b'.repeat(64);
const fix = makeFixture();

describe('planPeerSync', () => {
  it('does nothing when the peer is at the same head', () => {
    expect(
      planPeerSync({ height: 7, latestBlockHash: HEAD }, { height: 7, latestBlockHash: HEAD })
    ).toEqual({
      kind: 'in-sync'
    });
  });

  it('asks for the missing range when the peer is ahead', () => {
    expect(
      planPeerSync({ height: 7, latestBlockHash: HEAD }, { height: 9, latestBlockHash: OTHER })
    ).toEqual({
      kind: 'behind',
      request: { fromHeight: 8, toHeight: 9 }
    });
  });

  it('bounds a catch-up request to one page', () => {
    const plan = planPeerSync(
      { height: 0, latestBlockHash: HEAD },
      { height: 10_000, latestBlockHash: OTHER }
    );
    if (plan.kind !== 'behind') throw new Error('expected a behind plan');
    expect(plan.request.fromHeight).toBe(1);
    expect(plan.request.toHeight).toBe(MAX_NETWORK_BLOCKS_PER_MESSAGE);
  });

  it('waits for the peer to ask when this node is ahead', () => {
    expect(
      planPeerSync({ height: 12, latestBlockHash: HEAD }, { height: 4, latestBlockHash: OTHER })
    ).toEqual({
      kind: 'peer-behind'
    });
  });

  it('names a fork instead of picking a side', () => {
    expect(
      planPeerSync({ height: 5, latestBlockHash: HEAD }, { height: 5, latestBlockHash: OTHER })
    ).toEqual({
      kind: 'fork',
      localHash: HEAD,
      remoteHash: OTHER
    });
  });
});

describe('decideIngestion', () => {
  const local = { height: 2, latestBlockHash: HEAD };

  /** A block with the shape the decision cares about; consensus validity is not in scope here. */
  function blockAt(height: number, previousHash: string): Block {
    return sealBlock(
      {
        version: BLOCK_FORMAT_VERSION,
        height,
        previousHash,
        timestamp: fix.params.genesis.timestamp + height,
        validator: fix.params.genesis.validator,
        nonce: 0
      },
      []
    );
  }

  it('applies the block that extends the head', () => {
    expect(decideIngestion(local, blockAt(3, HEAD))).toEqual({ kind: 'apply' });
  });

  it('treats an already-covered height as a benign duplicate', () => {
    const decision = decideIngestion(local, blockAt(2, HEAD));
    expect(decision.kind).toBe('already-have');
    if (decision.kind === 'already-have') expect(decision.reason).toContain('at or below');
  });

  it('refuses to skip heights', () => {
    const decision = decideIngestion(local, blockAt(9, HEAD));
    expect(decision.kind).toBe('gap');
    if (decision.kind === 'gap') expect(decision.reason).toContain('needs height 3 first');
  });

  it('refuses a block at the next height that builds on a different head', () => {
    const decision = decideIngestion(local, blockAt(3, OTHER));
    expect(decision.kind).toBe('fork');
    if (decision.kind === 'fork') expect(decision.reason).toContain('not on the local head');
  });
});

describe('planBlockResponse', () => {
  const local = { height: 10, latestBlockHash: HEAD };

  it('serves the requested range inside the local chain', () => {
    expect(planBlockResponse(local, { fromHeight: 8, toHeight: 10 })).toEqual([8, 9, 10]);
  });

  it('never serves genesis', () => {
    expect(planBlockResponse(local, { fromHeight: 0, toHeight: 3 })).toEqual([1, 2, 3]);
  });

  it('never serves blocks it does not have', () => {
    expect(planBlockResponse(local, { fromHeight: 11, toHeight: 40 })).toEqual([]);
  });

  it('caps one response at a bounded page', () => {
    const deep = { height: 10_000, latestBlockHash: HEAD };
    expect(planBlockResponse(deep, { fromHeight: 1, toHeight: 10_000 })).toHaveLength(
      MAX_NETWORK_BLOCKS_PER_MESSAGE
    );
  });
});
