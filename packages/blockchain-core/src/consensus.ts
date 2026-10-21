import type { ConsensusState, WalletAddress } from '@nexora/shared-types';
import { PROTOCOL_VERSION } from '@nexora/shared-types';
import type { ChainParams } from './params.js';

/**
 * Development consensus: a single authorized validator produces blocks, and every
 * node accepts the heaviest chain that satisfies `validateBlock`.
 *
 * What this is NOT (see docs/consensus-limitations.md):
 * - not Byzantine fault tolerant: a compromised validator can reorganize or halt the
 *   chain, and there is no slashing or committee voting;
 * - no finality guarantee: `finality` is reported as `'none-dev'` and a block at any
 *   height can be replaced by a different valid block at the same height;
 * - no proof of work or staking: the header `nonce` stays 0.
 *
 * The interface is deliberately a plain data structure so a real consensus engine
 * (Phase 5+) can replace it without touching transaction or block validation.
 */
export const DEVELOPMENT_CONSENSUS_MODE = 'single-validator-dev';

/** Consensus view of the chain for a node at `height`. */
export function createConsensusState(
  params: ChainParams,
  height: number,
  round: number = 0
): ConsensusState {
  return {
    mode: DEVELOPMENT_CONSENSUS_MODE,
    finality: 'none-dev',
    chainId: params.chainId,
    protocolVersion: PROTOCOL_VERSION,
    validators: params.validators,
    height,
    round
  };
}

/** True when `validator` may produce the next block under the development rules. */
export function isAuthorizedValidator(validator: WalletAddress, params: ChainParams): boolean {
  return params.validators.includes(validator);
}
