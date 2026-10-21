import type { FeeMode, GenesisAllocation } from '@nexora/shared-types';
import { z } from 'zod';
import { ConfigError, SECRET_VARIABLES } from './errors.js';
import { genesisTotalSupply, parseGenesisAllocations } from './genesis.js';
import { DEFAULT_TOKEN_DECIMALS, DEFAULT_TOKEN_TICKER, MAX_TOKEN_DECIMALS } from './units.js';

/** Raw environment shape. `process.env` compatible. */
export type EnvironmentSource = Readonly<Record<string, string | undefined>>;

/**
 * Fully validated, startup-time configuration.
 *
 * Optional values are `null` rather than `undefined` so every consumer has to
 * handle the absent case explicitly (exactOptionalPropertyTypes is enabled).
 */
export interface NexoraEnv {
  readonly nodeEnv: 'development' | 'test' | 'production';
  readonly logLevel: 'debug' | 'info' | 'warn' | 'error';
  readonly chainId: string;
  readonly networkId: string;
  readonly nodeId: string;
  readonly bindHost: string;
  readonly p2pPort: number;
  readonly peers: readonly string[];
  readonly apiPort: number;
  /** Root directory holding one `node-<id>` subdirectory per node. */
  readonly dataDir: string;
  readonly databaseUrl: string | null;
  readonly redisUrl: string | null;
  readonly frontendUrl: string | null;
  readonly sessionSecret: string | null;
  readonly jwtSecret: string | null;
  readonly tokenTicker: string;
  readonly tokenDecimals: number;
  readonly feeMode: FeeMode;
  readonly validatorAddress: string | null;
  /** Empty means "use the deterministic development genesis" from blockchain-core. */
  readonly genesisAllocations: readonly GenesisAllocation[];
  readonly genesisTotalSupply: bigint;
}

/** Shortest accepted value for session/JWT signing secrets, in characters. */
export const MIN_SECRET_LENGTH = 32;

const hostnameSchema = z.string().min(1).max(253);
const portSchema = z.coerce.number().int().min(1).max(65_535);
const chainIdSchema = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/, 'lowercase id (a-z0-9._-)');
const nodeIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/);
const tickerSchema = z.string().regex(/^[A-Z0-9]{1,10}$/, 'uppercase ticker, 1-10 chars');
const decimalsSchema = z.coerce.number().int().min(0).max(MAX_TOKEN_DECIMALS);
const logLevelSchema = z.enum(['debug', 'info', 'warn', 'error']);
const nodeEnvSchema = z.enum(['development', 'test', 'production']);
const feeModeSchema = z.enum(['burn', 'validator']);

/** Accepted connection-string schemes, so a typo cannot look like a valid URL. */
const CONNECTION_SCHEMES: Readonly<Record<string, RegExp>> = {
  DATABASE_URL: /^postgres(ql)?:\/\/\S+$/,
  REDIS_URL: /^redis(s)?:\/\/\S+$/,
  FRONTEND_URL: /^https?:\/\/\S+$/
};

function describeFailure(variable: string, reason: string, raw: string): string {
  // Secrets are echoed as `<set>`/`<empty>` only: their value must never reach a log.
  return SECRET_VARIABLES.has(variable)
    ? `${reason} (value with ${raw.length} characters was provided; not shown)`
    : `${reason} (received "${truncate(raw)}")`;
}

function truncate(value: string): string {
  return value.length > 80 ? `${value.slice(0, 80)}…` : value;
}

function readRaw(env: EnvironmentSource, variable: string): string | null {
  const value = env[variable];
  if (value === undefined) return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** Parses one variable against a schema, throwing a `ConfigError` that names the variable. */
function parseOne<T>(
  env: EnvironmentSource,
  variable: string,
  schema: z.ZodType<T>,
  fallback: T
): T {
  const raw = readRaw(env, variable);
  if (raw === null) return fallback;
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new ConfigError(
      variable,
      describeFailure(variable, result.error.issues[0]?.message ?? 'invalid value', raw)
    );
  }
  return result.data;
}

/**
 * Optional connection string. Values that may embed credentials (DATABASE_URL,
 * REDIS_URL) are never echoed back in an error message.
 */
function parseOptionalUrl(
  env: EnvironmentSource,
  variable: 'DATABASE_URL' | 'REDIS_URL' | 'FRONTEND_URL'
): string | null {
  const raw = readRaw(env, variable);
  if (raw === null) return null;
  const pattern = CONNECTION_SCHEMES[variable];
  if (pattern === undefined || !pattern.test(raw)) {
    throw new ConfigError(
      variable,
      describeFailure(variable, `must match ${String(pattern)}`, raw)
    );
  }
  return raw;
}

function parsePeerList(raw: string | null, variable: string): string[] {
  if (raw === null) return [];
  const peers = raw
    .split(',')
    .map((peer) => peer.trim())
    .filter((peer) => peer !== '');
  for (const peer of peers) {
    if (!/^wss?:\/\/[^\s,]+$/.test(peer)) {
      throw new ConfigError(variable, 'each peer must be a ws:// or wss:// URL');
    }
  }
  return peers;
}

function parseDataDir(raw: string | null, fallback: string, variable: string): string {
  const value = raw ?? fallback;
  if (value.split(/[\\/]/).includes('..')) {
    throw new ConfigError(variable, 'must not contain ".." path segments');
  }
  return value;
}

/**
 * Validates the environment and returns typed configuration. Call this at process
 * startup: an invalid configuration must fail fast rather than corrupt chain state.
 *
 * `production` is accepted by the schema but nothing in this prototype is
 * production-ready (see docs/consensus-limitations.md).
 */
export function parseEnv(env: EnvironmentSource): NexoraEnv {
  const nodeEnv = parseOne(env, 'NODE_ENV', nodeEnvSchema, 'development');
  const feeMode = parseOne(env, 'NEXORA_FEE_MODE', feeModeSchema, 'burn');
  const validatorAddress = readRaw(env, 'NEXORA_VALIDATOR_ADDRESS');
  if (feeMode === 'validator' && validatorAddress === null) {
    throw new ConfigError('NEXORA_VALIDATOR_ADDRESS', 'is required when NEXORA_FEE_MODE=validator');
  }

  const genesisAllocations = parseGenesisAllocations(readRaw(env, 'NEXORA_GENESIS_ALLOCATIONS'));
  const dataDir = parseDataDir(readRaw(env, 'NEXORA_DATA_DIR'), '.nexora-data', 'NEXORA_DATA_DIR');

  return {
    nodeEnv,
    logLevel: parseOne(env, 'LOG_LEVEL', logLevelSchema, 'info'),
    chainId: parseOne(env, 'NEXORA_CHAIN_ID', chainIdSchema, 'nexora-dev-1'),
    networkId: parseOne(env, 'NEXORA_NETWORK_ID', chainIdSchema, 'devnet-local'),
    nodeId: parseOne(env, 'NEXORA_NODE_ID', nodeIdSchema, '1'),
    bindHost: parseOne(env, 'NEXORA_P2P_BIND_HOST', hostnameSchema, '127.0.0.1'),
    p2pPort: parseOne(env, 'NEXORA_P2P_PORT', portSchema, 4101),
    peers: parsePeerList(readRaw(env, 'NEXORA_P2P_PEERS'), 'NEXORA_P2P_PEERS'),
    apiPort: parseOne(env, 'NEXORA_API_PORT', portSchema, 4201),
    dataDir,
    databaseUrl: parseOptionalUrl(env, 'DATABASE_URL'),
    redisUrl: parseOptionalUrl(env, 'REDIS_URL'),
    frontendUrl: parseOptionalUrl(env, 'FRONTEND_URL'),
    sessionSecret: readRaw(env, 'SESSION_SECRET'),
    jwtSecret: readRaw(env, 'JWT_SECRET'),
    tokenTicker: parseOne(env, 'NEXORA_TOKEN_TICKER', tickerSchema, DEFAULT_TOKEN_TICKER),
    tokenDecimals: parseOne(env, 'NEXORA_TOKEN_DECIMALS', decimalsSchema, DEFAULT_TOKEN_DECIMALS),
    feeMode,
    validatorAddress,
    genesisAllocations,
    genesisTotalSupply: genesisTotalSupply(genesisAllocations)
  };
}

export interface LoadEnvOptions {
  /** Defaults to `process.env`. */
  readonly env?: EnvironmentSource;
  /**
   * When true and the file exists, loads a `.env` file into the process environment
   * first (development convenience, via Node 22's `process.loadEnvFile`).
   */
  readonly readDotEnvFile?: boolean;
  readonly dotEnvPath?: string;
}

/** Startup entry point: optionally reads `.env`, then validates. */
export function loadEnv(options: LoadEnvOptions = {}): NexoraEnv {
  if (options.readDotEnvFile ?? process.env['NEXORA_READ_DOTENV'] === '1') {
    const path = options.dotEnvPath ?? '.env';
    try {
      process.loadEnvFile(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw new ConfigError(path, 'could not be read');
      }
    }
  }
  return parseEnv(options.env ?? process.env);
}

/** Data directory belonging to one node, kept separate from every other node's state. */
export function nodeDataDir(env: NexoraEnv, nodeId = env.nodeId): string {
  const safeNodeId = nodeId.replace(/[^A-Za-z0-9._-]/g, '_');
  return `${env.dataDir}/node-${safeNodeId}`;
}

/**
 * Guards for services that authenticate users (Phase 7). Secrets must come from the
 * environment; there are no hardcoded fallbacks and none is ever generated silently.
 */
export function requireAuthSecrets(env: NexoraEnv): {
  readonly sessionSecret: string;
  readonly jwtSecret: string;
} {
  const requirement =
    'must be set to a random value of at least 32 characters before this service starts';
  const { sessionSecret, jwtSecret } = env;

  if (sessionSecret === null || sessionSecret.length < MIN_SECRET_LENGTH) {
    throw new ConfigError('SESSION_SECRET', requirement);
  }
  if (jwtSecret === null || jwtSecret.length < MIN_SECRET_LENGTH) {
    throw new ConfigError('JWT_SECRET', requirement);
  }
  return { sessionSecret, jwtSecret };
}
