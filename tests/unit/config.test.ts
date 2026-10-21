import { describe, expect, it } from 'vitest';
import {
  ConfigError,
  MIN_SECRET_LENGTH,
  formatBaseUnits,
  genesisTotalSupply,
  nodeDataDir,
  parseBaseUnits,
  parseEnv,
  requireAuthSecrets,
  baseUnitsPerToken
} from '@nexora/config';

const EMPTY_ENV = {};

describe('parseEnv defaults', () => {
  it('applies documented development defaults', () => {
    const env = parseEnv(EMPTY_ENV);
    expect(env.nodeEnv).toBe('development');
    expect(env.chainId).toBe('nexora-dev-1');
    expect(env.nodeId).toBe('1');
    expect(env.p2pPort).toBe(4101);
    expect(env.apiPort).toBe(4201);
    expect(env.dataDir).toBe('.nexora-data');
    expect(env.tokenTicker).toBe('NEX');
    expect(env.tokenDecimals).toBe(8);
    expect(env.feeMode).toBe('burn');
    expect(env.peers).toEqual([]);
  });

  it('treats an empty string as an absent optional value', () => {
    const env = parseEnv({ ...EMPTY_ENV, DATABASE_URL: '', SESSION_SECRET: '   ' });
    expect(env.databaseUrl).toBeNull();
    expect(env.sessionSecret).toBeNull();
  });

  it('parses the peer list from .env.example style values', () => {
    const env = parseEnv({
      NEXORA_P2P_PEERS: 'ws://127.0.0.1:4102, wss://example.invalid:4103'
    });
    expect(env.peers).toEqual(['ws://127.0.0.1:4102', 'wss://example.invalid:4103']);
  });
});

describe('parseEnv validation', () => {
  it('names the offending variable for an out-of-range port', () => {
    expect(() => parseEnv({ NEXORA_P2P_PORT: '70000' })).toThrow(/NEXORA_P2P_PORT/);
  });

  it('rejects a peer that is not a ws/wss URL', () => {
    expect(() => parseEnv({ NEXORA_P2P_PEERS: 'http://127.0.0.1:4102' })).toThrow(
      /NEXORA_P2P_PEERS/
    );
  });

  it('rejects a data directory that escapes its root with ..', () => {
    expect(() => parseEnv({ NEXORA_DATA_DIR: '../shared-state' })).toThrow(/NEXORA_DATA_DIR/);
  });

  it('requires a validator address when fees are paid to the validator', () => {
    expect(() => parseEnv({ NEXORA_FEE_MODE: 'validator' })).toThrow(/NEXORA_VALIDATOR_ADDRESS/);
  });

  it('throws ConfigError so callers can distinguish configuration problems', () => {
    expect(() => parseEnv({ NEXORA_TOKEN_DECIMALS: '99' })).toThrow(ConfigError);
  });
});

describe('secret handling', () => {
  function messageFrom(action: () => void): string {
    try {
      action();
    } catch (error) {
      return (error as Error).message;
    }
    throw new Error('expected the configuration to be rejected');
  }

  it('shows the received value for an ordinary variable, which helps debugging', () => {
    const message = messageFrom(() => parseEnv({ FRONTEND_URL: 'nonsense' }));
    expect(message).toContain('FRONTEND_URL');
    expect(message).toContain('nonsense');
  });

  it('never echoes a rejected connection string, which may embed credentials', () => {
    const message = messageFrom(() =>
      parseEnv({ DATABASE_URL: 'mysql://root:hunter2@localhost:3306/db' })
    );
    expect(message).toContain('DATABASE_URL');
    expect(message).not.toContain('hunter2');
    expect(message).not.toContain('mysql://');
  });

  it('names the variable when an auth secret is missing or too short, without its value', () => {
    const message = messageFrom(() =>
      requireAuthSecrets(parseEnv({ SESSION_SECRET: 'short-do-not-log-me' }))
    );
    expect(message).toContain('SESSION_SECRET');
    expect(message).not.toContain('short-do-not-log-me');
  });

  it('requires secrets of at least MIN_SECRET_LENGTH characters', () => {
    const long = 'x'.repeat(MIN_SECRET_LENGTH);
    expect(() => requireAuthSecrets(parseEnv({}))).toThrow(/SESSION_SECRET/);
    expect(() => requireAuthSecrets(parseEnv({ SESSION_SECRET: long }))).toThrow(/JWT_SECRET/);
    expect(requireAuthSecrets(parseEnv({ SESSION_SECRET: long, JWT_SECRET: long }))).toEqual({
      sessionSecret: long,
      jwtSecret: long
    });
  });
});

describe('nodeDataDir', () => {
  it('keeps one directory per node', () => {
    const env = parseEnv({});
    expect(nodeDataDir(env, '1')).toBe('.nexora-data/node-1');
    expect(nodeDataDir(env, '2')).toBe('.nexora-data/node-2');
    expect(nodeDataDir(env, '2')).not.toBe(nodeDataDir(env, '1'));
  });

  it('neutralizes path separators in an untrusted node id', () => {
    const env = parseEnv({});
    expect(nodeDataDir(env, '../../etc')).toBe('.nexora-data/node-.._.._etc');
  });
});

describe('base unit conversion', () => {
  it('converts human notation to base units without floating point', () => {
    expect(parseBaseUnits('1')).toBe(100_000_000n);
    expect(parseBaseUnits('1.5')).toBe(150_000_000n);
    expect(parseBaseUnits('0.00000001')).toBe(1n);
    expect(parseBaseUnits('1000000')).toBe(100_000_000_000_000n);
    expect(parseBaseUnits('-2.25')).toBe(-225_000_000n);
  });

  it('rejects sub-base-unit precision instead of rounding it away', () => {
    expect(() => parseBaseUnits('1.000000001')).toThrow(TypeError);
  });

  it('rejects notation a JSON parser could reinterpret', () => {
    expect(() => parseBaseUnits('1e8')).toThrow(TypeError);
    expect(() => parseBaseUnits('abc')).toThrow(TypeError);
    expect(() => parseBaseUnits('')).toThrow(TypeError);
  });

  it('round-trips exactly', () => {
    for (const amount of [0n, 1n, 100_000_000n, 150_000_000n, 999_999_999n, 10n ** 17n]) {
      expect(parseBaseUnits(formatBaseUnits(amount))).toBe(amount);
    }
  });

  it('formats with trailing zeros removed', () => {
    expect(formatBaseUnits(0n)).toBe('0');
    expect(formatBaseUnits(150_000_000n)).toBe('1.5');
    expect(formatBaseUnits(1n)).toBe('0.00000001');
  });

  it('exposes the configurable unit per token', () => {
    expect(baseUnitsPerToken()).toBe(100_000_000n);
    expect(baseUnitsPerToken(0)).toBe(1n);
    expect(() => baseUnitsPerToken(19)).toThrow(RangeError);
  });
});

describe('genesis allocation parsing', () => {
  it('returns an empty list when unset', () => {
    const env = parseEnv({});
    expect(env.genesisAllocations).toEqual([]);
    expect(env.genesisTotalSupply).toBe(0n);
  });

  it('parses decimal integer strings into bigint amounts', () => {
    const env = parseEnv({
      NEXORA_GENESIS_ALLOCATIONS:
        '[{"address":"nex1aaaa","amountBaseUnits":"1000000000"},{"address":"nex1bbbb","amountBaseUnits":"2000000000"}]'
    });
    expect(env.genesisAllocations[0]?.amount).toBe(1_000_000_000n);
    expect(genesisTotalSupply(env.genesisAllocations)).toBe(3_000_000_000n);
    expect(env.genesisTotalSupply).toBe(3_000_000_000n);
  });

  it('refuses amounts a JSON number would silently make float', () => {
    expect(() =>
      parseEnv({
        NEXORA_GENESIS_ALLOCATIONS: '[{"address":"nex1aaaa","amountBaseUnits":1.5}]'
      })
    ).toThrow(/NEXORA_GENESIS_ALLOCATIONS/);
  });

  it('refuses duplicate addresses, which would double-count supply', () => {
    const raw =
      '[{"address":"nex1aaaa","amountBaseUnits":"10"},{"address":"nex1aaaa","amountBaseUnits":"20"}]';
    expect(() => parseEnv({ NEXORA_GENESIS_ALLOCATIONS: raw })).toThrow(/duplicate/);
  });

  it('refuses malformed JSON', () => {
    expect(() => parseEnv({ NEXORA_GENESIS_ALLOCATIONS: '{not json}' })).toThrow(/valid JSON/);
  });
});
