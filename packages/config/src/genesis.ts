import type { GenesisAllocation } from '@nexora/shared-types';
import { ConfigError } from './errors.js';

const VARIABLE = 'NEXORA_GENESIS_ALLOCATIONS';

/**
 * Parses a genesis allocation list from JSON, e.g.
 * `[{"address":"nex1abc...","amountBaseUnits":"1000000000"}]`.
 *
 * Amounts are strings so a JSON parser can never turn them into a lossy double.
 * Address *format* is checked in `@nexora/blockchain-core`, which owns the address
 * derivation rule; this module only checks structure and accounting sanity.
 */
export function parseGenesisAllocations(raw: string | null | undefined): GenesisAllocation[] {
  if (raw === null || raw === undefined || raw.trim() === '') return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ConfigError(VARIABLE, 'must be valid JSON');
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new ConfigError(VARIABLE, 'must be a non-empty JSON array');
  }

  const allocations: GenesisAllocation[] = [];
  const seen = new Set<string>();

  for (const [index, entry] of parsed.entries()) {
    if (typeof entry !== 'object' || entry === null) {
      throw new ConfigError(VARIABLE, `entry ${index} must be an object`);
    }
    const record = entry as Record<string, unknown>;
    const address = record['address'];
    const amount = record['amountBaseUnits'];

    if (typeof address !== 'string' || address.trim() === '') {
      throw new ConfigError(VARIABLE, `entry ${index} needs a non-empty "address"`);
    }
    if (typeof amount !== 'string' || !/^\d+$/.test(amount)) {
      throw new ConfigError(
        VARIABLE,
        `entry ${index} "amountBaseUnits" must be a decimal integer string`
      );
    }
    const normalizedAddress = address.trim().toLowerCase();
    if (seen.has(normalizedAddress)) {
      throw new ConfigError(VARIABLE, `entry ${index} duplicates address`);
    }
    seen.add(normalizedAddress);

    const amountBaseUnits = BigInt(amount);
    if (amountBaseUnits <= 0n) {
      throw new ConfigError(VARIABLE, `entry ${index} amount must be positive`);
    }
    allocations.push({ address: normalizedAddress, amount: amountBaseUnits });
  }

  return allocations;
}

/** Total genesis supply implied by an allocation list. */
export function genesisTotalSupply(allocations: readonly GenesisAllocation[]): bigint {
  return allocations.reduce((total, allocation) => total + allocation.amount, 0n);
}
