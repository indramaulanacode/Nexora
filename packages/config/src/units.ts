/**
 * Token unit handling. Every value in the system is an integer count of base
 * units; this module is the only place that converts between human notation and
 * base units, and it works on strings so floating point can never enter accounting.
 */

/** Provisional development ticker. It does not establish a public token identity. */
export const DEFAULT_TOKEN_TICKER = 'NEX';

/** Base units per whole token: 1 NEX = 10^8 base units. */
export const DEFAULT_TOKEN_DECIMALS = 8;

/** Hard cap on decimals so `10 ** decimals` stays inside exact integer range. */
export const MAX_TOKEN_DECIMALS = 18;

/** Banner text that must accompany any user-visible balance in development builds. */
export const TEST_ASSET_WARNING =
  'NEX is a development test asset with no monetary value and no public token identity.';

export function baseUnitsPerToken(decimals: number = DEFAULT_TOKEN_DECIMALS): bigint {
  assertDecimals(decimals);
  return 10n ** BigInt(decimals);
}

function assertDecimals(decimals: number): void {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > MAX_TOKEN_DECIMALS) {
    throw new RangeError(`decimals must be an integer between 0 and ${MAX_TOKEN_DECIMALS}`);
  }
}

/**
 * Parses human notation (`'1.5'`, `'0.00000001'`, `'-'`) into base units.
 * Rejects scientific notation, non-integers and more fraction digits than `decimals`,
 * because silently rounding a sub-base-unit amount would break the supply invariant.
 */
export function parseBaseUnits(value: string, decimals: number = DEFAULT_TOKEN_DECIMALS): bigint {
  assertDecimals(decimals);
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!match) {
    throw new TypeError(`invalid token amount: ${value}`);
  }
  const sign = match[1] === '-' ? -1n : 1n;
  const whole = match[2] ?? '0';
  const fraction = match[3] ?? '';
  if (fraction.length > decimals) {
    throw new TypeError(
      `token amount ${value} has ${fraction.length} fraction digits, maximum is ${decimals}`
    );
  }
  const paddedFraction = fraction.padEnd(decimals, '0');
  const units = BigInt(whole) * 10n ** BigInt(decimals) + BigInt(paddedFraction || '0');
  return sign * units;
}

/** Formats base units as human notation with trailing zeros removed. Always exact. */
export function formatBaseUnits(amount: bigint, decimals: number = DEFAULT_TOKEN_DECIMALS): string {
  assertDecimals(decimals);
  const negative = amount < 0n;
  const magnitude = (negative ? -amount : amount).toString().padStart(decimals + 1, '0');
  const splitAt = magnitude.length - decimals;
  const whole = magnitude.slice(0, splitAt) || '0';
  if (decimals === 0) return `${negative ? '-' : ''}${whole}`;
  const fraction = magnitude.slice(splitAt).replace(/0+$/, '');
  return `${negative ? '-' : ''}${fraction.length > 0 ? `${whole}.${fraction}` : whole}`;
}
