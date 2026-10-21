/**
 * Consensus and protocol limits. Values are development defaults and are exported
 * as constants so tests, documentation and later phases agree on one number.
 */

/** Height of the genesis block. */
export const GENESIS_HEIGHT = 0;

/**
 * Pinned genesis timestamp (2025-01-01T00:00:00Z) so the development genesis block
 * hash is reproducible across machines and runs.
 */
export const GENESIS_TIMESTAMP = 1_735_689_600;

/** Maximum transactions accepted in a single block. */
export const MAX_TRANSACTIONS_PER_BLOCK = 1_000;

/** Blocks may not be dated further than this many seconds in the future. */
export const MAX_FUTURE_BLOCK_SECONDS = 5;

/** Minimum fee in base units. A zero-fee block producer is not supported. */
export const MIN_FEE_BASE_UNITS = 1n;

/** Maximum byte size of one P2P message (enforced from Phase 4). */
export const MAX_NETWORK_MESSAGE_BYTES = 4 * 1024 * 1024;

/** Maximum simultaneous peer connections per node (enforced from Phase 4). */
export const MAX_PEER_CONNECTIONS = 24;

/** Maximum inbound messages per second per peer before the peer is dropped (Phase 4). */
export const MAX_MESSAGES_PER_SECOND_PER_PEER = 200;
