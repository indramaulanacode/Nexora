import { sha256Hex } from './hash.js';
import { canonicalEncode } from './canonical.js';
import { isHexDigest } from './hex.js';

/**
 * Root hash of an empty block. Defined as SHA-256 over the canonical encoding of an
 * empty list so it is a real digest rather than a magic constant.
 */
export const EMPTY_MERKLE_ROOT = sha256Hex(canonicalEncode([] as string[]));

/**
 * Binary Merkle root over transaction ids.
 *
 * - No leaves: `EMPTY_MERKLE_ROOT`.
 * - One leaf: the leaf itself, so a single-transaction block has that transaction id
 *   as its root. No synthetic pairing round is applied.
 * - Longer levels: nodes are paired left to right, and when a level has an odd length
 *   the last node is duplicated (Bitcoin-style), which keeps the tree shape a function
 *   of the leaf count alone.
 *
 * The second-preimage weakness this duplication is known for does not apply here
 * because leaves and internal nodes are distinguishable: internal nodes carry a domain
 * tag that a transaction id never has.
 */
export function computeMerkleRoot(leaves: readonly string[]): string {
  if (leaves.length === 0) return EMPTY_MERKLE_ROOT;
  for (const leaf of leaves) {
    if (!isHexDigest(leaf)) {
      throw new TypeError(`merkle leaf must be a 64-character lowercase hex digest, got "${leaf}"`);
    }
  }

  let level = [...leaves];
  while (level.length > 1) {
    const next: string[] = [];
    for (let index = 0; index < level.length; index += 2) {
      const left = level[index];
      if (left === undefined) break;
      const right = level[index + 1] ?? left;
      next.push(sha256Hex(canonicalEncode(['nexora-merkle-node-v1', left, right])));
    }
    level = next;
  }
  return level[0] ?? EMPTY_MERKLE_ROOT;
}
