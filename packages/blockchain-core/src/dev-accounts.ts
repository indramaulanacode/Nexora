import {
  addressFromPublicKeyHex,
  publicKeyFromSeedHex,
  sha256Hex
} from '@nexora/blockchain-crypto';
import { baseUnitsPerToken } from '@nexora/config';

/**
 * Deterministic development accounts.
 *
 * These private keys are derived from a public, documented string. Anyone can
 * compute them, which is exactly why the asset is a test coin with no value. Never
 * reuse this helper for anything holding real value, and never log `privateKeyHex`.
 */
export interface DevAccount {
  readonly label: string;
  readonly address: string;
  readonly publicKeyHex: string;
  /** Secret material. Development convenience only. */
  readonly privateKeyHex: string;
}

const DEV_SEED_DOMAIN = 'nexora-dev-account-v1';

/** Well-known labels used by the default development genesis and by tests. */
export const DEV_ACCOUNT_LABELS = {
  treasury: 'treasury',
  validator: 'validator-1',
  traderA: 'trader-1',
  traderB: 'trader-2'
} as const;

export type DevAccountLabel = (typeof DEV_ACCOUNT_LABELS)[keyof typeof DEV_ACCOUNT_LABELS];

/** Derives a reproducible development account from a label. */
export function devAccount(label: string): DevAccount {
  if (label.trim() === '') throw new TypeError('dev account label must not be empty');
  const privateKeyHex = sha256Hex(`${DEV_SEED_DOMAIN}/${label}`);
  const publicKeyHex = publicKeyFromSeedHex(privateKeyHex);
  return {
    label,
    privateKeyHex,
    publicKeyHex,
    address: addressFromPublicKeyHex(publicKeyHex)
  };
}

/** Whole-token amounts funded at genesis, per default label. */
export const DEV_GENESIS_TOKENS: Readonly<Record<DevAccountLabel, number>> = {
  [DEV_ACCOUNT_LABELS.treasury]: 700_000_000,
  [DEV_ACCOUNT_LABELS.validator]: 200_000_000,
  [DEV_ACCOUNT_LABELS.traderA]: 50_000_000,
  [DEV_ACCOUNT_LABELS.traderB]: 50_000_000
};

/** Converts a whole-token amount to base units without floating point. */
export function tokensToBaseUnits(tokens: number, decimals: number): bigint {
  if (!Number.isInteger(tokens) || tokens <= 0) {
    throw new TypeError('genesis token amounts must be positive integers');
  }
  return BigInt(tokens) * baseUnitsPerToken(decimals);
}
