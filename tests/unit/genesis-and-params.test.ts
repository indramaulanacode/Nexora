import { describe, expect, it } from 'vitest';
import {
  ChainParamsError,
  DEV_ACCOUNT_LABELS,
  GENESIS_PREVIOUS_HASH,
  GenesisError,
  assertGenesisConfigValid,
  createChainParams,
  createConsensusState,
  createDevChainParams,
  createGenesis,
  devAccount,
  genesisTotalSupplyBaseUnits,
  isAuthorizedValidator,
  tokensToBaseUnits,
  validateBlock
} from '@nexora/blockchain-core';
import { EMPTY_MERKLE_ROOT } from '@nexora/blockchain-crypto';
import { GENESIS_TIMESTAMP, baseUnitsPerToken } from '@nexora/config';
import type { GenesisConfig } from '@nexora/shared-types';
import { blockContext, makeFixture } from './helpers.js';

const VALIDATOR = devAccount(DEV_ACCOUNT_LABELS.validator);
const TREASURY = devAccount(DEV_ACCOUNT_LABELS.treasury);

function genesisWith(overrides: Partial<GenesisConfig>): GenesisConfig {
  return {
    chainId: 'nexora-dev-1',
    timestamp: GENESIS_TIMESTAMP,
    validator: VALIDATOR.address,
    allocations: [{ address: TREASURY.address, amount: 1_000n }],
    ...overrides
  };
}

describe('devAccount', () => {
  it('is deterministic per label, so every node derives the same development genesis', () => {
    expect(devAccount('treasury')).toEqual(devAccount('treasury'));
    expect(devAccount('treasury').address).not.toBe(devAccount('validator-1').address);
  });

  it('refuses an empty label', () => {
    expect(() => devAccount('   ')).toThrow(TypeError);
  });

  it('converts whole token amounts to base units without floating point', () => {
    expect(tokensToBaseUnits(2, 8)).toBe(2n * baseUnitsPerToken(8));
    expect(() => tokensToBaseUnits(1.5, 8)).toThrow(TypeError);
    expect(() => tokensToBaseUnits(0, 8)).toThrow(TypeError);
  });
});

describe('createDevChainParams', () => {
  const params = createDevChainParams();

  it('pins the development genesis timestamp so the genesis hash is reproducible', () => {
    expect(params.genesis.timestamp).toBe(GENESIS_TIMESTAMP);
    expect(params.genesis.chainId).toBe('nexora-dev-1');
    expect(params.validators).toEqual([VALIDATOR.address]);
  });

  it('funds the four documented development accounts for one billion NEX', () => {
    const expectedTotal = tokensToBaseUnits(1_000_000_000, params.tokenDecimals);
    expect(genesisTotalSupplyBaseUnits(params.genesis.allocations)).toBe(expectedTotal);
  });

  it('produces the same parameters on every call', () => {
    expect(createDevChainParams().genesis).toEqual(params.genesis);
  });
});

describe('createChainParams', () => {
  it('rejects an empty validator set, which would authorize nobody', () => {
    expect(() =>
      createChainParams({ chainId: 'x', validators: [], genesis: genesisWith({}) })
    ).toThrow(ChainParamsError);
  });

  it('rejects a validator or fee recipient that is not a well-formed address', () => {
    expect(() =>
      createChainParams({ chainId: 'x', validators: ['nonsense'], genesis: genesisWith({}) })
    ).toThrow(/validator/);
    expect(() =>
      createChainParams({
        chainId: 'x',
        validators: [VALIDATOR.address],
        feeMode: 'validator',
        feeRecipient: 'nonsense',
        genesis: genesisWith({})
      })
    ).toThrow(/fee recipient/);
  });

  it('requires the fee recipient to match the fee mode', () => {
    const base = { chainId: 'x', validators: [VALIDATOR.address], genesis: genesisWith({}) };
    expect(() => createChainParams({ ...base, feeMode: 'validator' })).toThrow(/feeRecipient/);
    expect(() =>
      createChainParams({ ...base, feeMode: 'burn', feeRecipient: VALIDATOR.address })
    ).toThrow(/burn/);
  });

  it('rejects an empty chain id, an empty genesis or a negative minimum fee', () => {
    const base = { validators: [VALIDATOR.address] };
    expect(() => createChainParams({ ...base, chainId: '  ', genesis: genesisWith({}) })).toThrow(
      /chainId/
    );
    expect(() =>
      createChainParams({ ...base, chainId: 'x', genesis: genesisWith({ allocations: [] }) })
    ).toThrow(/genesis/);
    expect(() =>
      createChainParams({ ...base, chainId: 'x', minFeeBaseUnits: -1n, genesis: genesisWith({}) })
    ).toThrow(/minFee/);
  });

  it('removes duplicate validators', () => {
    const params = createChainParams({
      chainId: 'x',
      validators: [VALIDATOR.address, VALIDATOR.address],
      genesis: genesisWith({})
    });
    expect(params.validators).toEqual([VALIDATOR.address]);
  });
});

describe('assertGenesisConfigValid', () => {
  it('accepts the development genesis', () => {
    expect(() => assertGenesisConfigValid(genesisWith({}))).not.toThrow();
  });

  it('rejects malformed allocation addresses, duplicates, non-positive amounts and bad timestamps', () => {
    expect(() =>
      assertGenesisConfigValid(genesisWith({ allocations: [{ address: 'bogus', amount: 1n }] }))
    ).toThrow(GenesisError);
    expect(() =>
      assertGenesisConfigValid(
        genesisWith({
          allocations: [
            { address: TREASURY.address, amount: 1n },
            { address: TREASURY.address, amount: 2n }
          ]
        })
      )
    ).toThrow(/duplicate/);
    expect(() =>
      assertGenesisConfigValid(
        genesisWith({ allocations: [{ address: TREASURY.address, amount: 0n }] })
      )
    ).toThrow(/positive/);
    expect(() => assertGenesisConfigValid(genesisWith({ timestamp: 1.5 }))).toThrow(/timestamp/);
    expect(() => assertGenesisConfigValid(genesisWith({ validator: 'bogus' }))).toThrow(
      /validator/
    );
    expect(() => assertGenesisConfigValid(genesisWith({ chainId: '' }))).toThrow(/chainId/);
  });
});

describe('createGenesis', () => {
  const fix = makeFixture();

  it('builds a genesis block that satisfies the block rules with no parent', () => {
    expect(fix.genesisBlock.header.height).toBe(0);
    expect(fix.genesisBlock.header.previousHash).toBe(GENESIS_PREVIOUS_HASH);
    expect(fix.genesisBlock.header.merkleRoot).toBe(EMPTY_MERKLE_ROOT);
    expect(fix.genesisBlock.transactions).toEqual([]);
    expect(
      validateBlock(
        fix.genesisBlock,
        blockContext(fix.params, null, fix.state.includedTransactionIds, GENESIS_TIMESTAMP)
      ).valid
    ).toBe(true);
  });

  it('gives every allocated account a zero nonce and the configured balance', () => {
    for (const allocation of fix.params.genesis.allocations) {
      const account = fix.state.accounts.get(allocation.address);
      expect(account).toEqual({
        address: allocation.address,
        balance: allocation.amount,
        nonce: 0n
      });
    }
  });

  it('sets total supply to exactly the sum of allocations, and no units appear elsewhere', () => {
    expect(fix.state.totalSupplyBaseUnits).toBe(
      genesisTotalSupplyBaseUnits(fix.params.genesis.allocations)
    );
    const balanceTotal = [...fix.state.accounts.values()].reduce(
      (total, account) => total + account.balance,
      0n
    );
    expect(balanceTotal).toBe(fix.state.totalSupplyBaseUnits);
    expect(fix.state.burnedFeesBaseUnits).toBe(0n);
    expect(fix.state.height).toBe(0);
    expect(fix.state.latestBlockHash).toBe(fix.genesisBlock.hash);
  });

  it('pre-creates the fee recipient under validator fee mode so fees cannot mint accounts later', () => {
    const validatorPaid = makeFixture({ feeMode: 'validator' });
    expect(validatorPaid.state.accounts.has(validatorPaid.validator.address)).toBe(true);
  });

  it('rejects a genesis that contradicts its own parameters', () => {
    const params = createDevChainParams();
    const broken: GenesisConfig = {
      ...params.genesis,
      allocations: [{ address: 'nope', amount: 5n }]
    };
    expect(() => createGenesis({ ...params, genesis: broken })).toThrow(GenesisError);
  });

  it('is reproducible: the same configuration always yields the same genesis hash', () => {
    const first = createGenesis(createDevChainParams());
    const second = createGenesis(createDevChainParams());
    expect(first.block.hash).toBe(second.block.hash);
  });
});

describe('development consensus view', () => {
  const fix = makeFixture();

  it('reports the single-validator simulation and no finality claim', () => {
    const consensus = createConsensusState(fix.params, fix.state.height);
    expect(consensus).toMatchObject({
      mode: 'single-validator-dev',
      finality: 'none-dev',
      chainId: fix.params.chainId,
      height: 0,
      round: 0
    });
    expect(consensus.validators).toEqual(fix.params.validators);
  });

  it('authorizes only the configured validator', () => {
    expect(isAuthorizedValidator(fix.validator.address, fix.params)).toBe(true);
    expect(isAuthorizedValidator(devAccount('someone-else').address, fix.params)).toBe(false);
  });
});
