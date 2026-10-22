import { describe, expect, it } from 'vitest';
import {
  ABNORMAL_CLOSE,
  CLOSE_CODES,
  NetworkError,
  PeerRegistry,
  RETRY_BASE_MS,
  RETRY_MAX_MS,
  type HandshakePayload,
  type PeerLink,
  type RegistryOptions
} from '@nexora/blockchain-network';
import { PROTOCOL_VERSION, type NodeIdentity } from '@nexora/shared-types';

const CHAIN = 'nexora-dev-1';

const identity: NodeIdentity = {
  nodeId: 'node-1',
  chainId: CHAIN,
  protocolVersion: PROTOCOL_VERSION,
  bindHost: '127.0.0.1',
  p2pPort: 4101,
  peers: [],
  nodePublicKey: null
};

const SENDER = { nodeId: identity.nodeId, protocolVersion: PROTOCOL_VERSION };

/** A link with no socket: the registry only needs send/close and a label. */
class FakeLink implements PeerLink {
  readonly sent: string[] = [];
  closed: { code: number; reason: string } | null = null;

  constructor(
    readonly label: string,
    readonly direction: 'inbound' | 'outbound' = 'inbound'
  ) {}

  get open(): boolean {
    return this.closed === null;
  }

  send(text: string): void {
    if (!this.open) throw new NetworkError('not_connected', `${this.label} is closed`);
    this.sent.push(text);
  }

  close(code: number, reason: string): void {
    this.closed = { code, reason };
  }
}

interface RegistryOverrides {
  readonly nodeId?: string;
  readonly p2pPort?: number;
  readonly maxPeers?: number;
  readonly maxMessagesPerSecond?: number;
  readonly clock?: { now: number };
}

function makeRegistry(overrides: RegistryOverrides = {}): {
  registry: PeerRegistry;
  clock: { now: number };
} {
  const clock = overrides.clock ?? { now: 1_000 };
  const registry = new PeerRegistry({
    identity: {
      ...identity,
      nodeId: overrides.nodeId ?? identity.nodeId,
      p2pPort: overrides.p2pPort ?? identity.p2pPort
    },
    nowMs: () => clock.now,
    ...(overrides.maxPeers === undefined ? {} : { maxPeers: overrides.maxPeers }),
    ...(overrides.maxMessagesPerSecond === undefined
      ? {}
      : { maxMessagesPerSecond: overrides.maxMessagesPerSecond })
  } satisfies RegistryOptions);
  return { registry, clock };
}

function attach(
  registry: PeerRegistry,
  label: string,
  direction: 'inbound' | 'outbound' = 'inbound'
) {
  const link = new FakeLink(label, direction);
  const admitted = registry.attach(link);
  if (!admitted.admitted) throw new Error(`attach failed: ${admitted.reason}`);
  return { link, peer: admitted.peer };
}

function hello(nodeId: string, chainId = CHAIN, p2pPort = 4102): HandshakePayload {
  return { nodeId, chainId, bindHost: '127.0.0.1', p2pPort };
}

describe('PeerRegistry attachment', () => {
  it('tracks a new link and refuses the same link twice', () => {
    const { registry } = makeRegistry();
    const { link, peer } = attach(registry, 'in/1');
    expect(registry.size).toBe(1);
    expect(registry.get(link)).toBe(peer);

    const again = registry.attach(link);
    expect(again).toMatchObject({ admitted: false, reason: 'duplicate_peer' });
  });

  it('refuses to exceed the connection limit', () => {
    const { registry } = makeRegistry({ maxPeers: 2 });
    attach(registry, 'in/1');
    attach(registry, 'in/2');
    const third = registry.attach(new FakeLink('in/3'));
    expect(third).toMatchObject({ admitted: false, reason: 'too_many_peers' });
    expect(registry.size).toBe(2);
  });

  it('detaches on close and empties the table on shutdown', () => {
    const { registry } = makeRegistry();
    const { link } = attach(registry, 'in/1');
    expect(registry.detach(link)).toBeDefined();
    expect(registry.size).toBe(0);

    attach(registry, 'in/2');
    const second = registry.all()[0]?.link;
    registry.closeAll('node shutting down');
    expect(registry.size).toBe(0);
    if (second instanceof FakeLink) expect(second.closed?.code).toBe(CLOSE_CODES.shuttingDown);
  });
});

describe('PeerRegistry handshake', () => {
  it('establishes a peer from the first introduction that passes the checks', () => {
    const { registry } = makeRegistry();
    const { peer } = attach(registry, 'in/1');

    expect(registry.identify(peer, hello('node-2'))).toBe(true);

    expect(peer.nodeId).toBe('node-2');
    expect(registry.established().map((entry) => entry.nodeId)).toEqual(['node-2']);
  });

  it('refuses to talk to itself', () => {
    const { registry } = makeRegistry();
    const { peer } = attach(registry, 'in/1');
    let caught: unknown;
    try {
      registry.identify(peer, hello('node-1'));
    } catch (error) {
      caught = error;
    }
    expect((caught as NetworkError).code).toBe('self_connection');
  });

  it('refuses a peer on another chain', () => {
    const { registry } = makeRegistry();
    const { peer } = attach(registry, 'in/1');
    let caught: unknown;
    try {
      registry.identify(peer, hello('node-2', 'nexora-other-1'));
    } catch (error) {
      caught = error;
    }
    expect((caught as NetworkError).code).toBe('chain_mismatch');
    expect((caught as NetworkError).message).toContain('nexora-other-1');
  });

  it('keeps one of two connections to the same node id', () => {
    const { registry } = makeRegistry();
    const first = attach(registry, 'in/a');
    const second = attach(registry, 'in/b');

    registry.identify(first.peer, hello('node-2'));
    registry.identify(second.peer, hello('node-2'));

    expect(registry.size).toBe(1);
    const kept = registry.all()[0];
    expect(kept?.link.label).toBe('in/a');
    expect(second.link.closed).toEqual({
      code: CLOSE_CODES.duplicatePeer,
      reason: 'duplicate connection to the same node id'
    });
  });

  it('converges on one socket when two nodes dial each other at the same time', () => {
    // The lower node id keeps the connection it dialled. Both sides apply the same rule to
    // the same pair, so they keep the *same* socket: if each kept its accepted connection
    // instead, both would close the pair and the two nodes would end up disconnected.
    const lower = makeRegistry({ nodeId: 'node-1', p2pPort: 4101 });
    const higher = makeRegistry({ nodeId: 'node-2', p2pPort: 4102 });

    // node-1 dials node-2; node-2 dials node-1. Each side therefore holds one link it
    // dialled and one it accepted, and the two link pairs describe the same two sockets:
    // aDialled is bAccepted, and bDialled is aAccepted.
    const aDialled = attach(lower.registry, 'out/ws://127.0.0.1:4102', 'outbound');
    const bDialled = attach(higher.registry, 'out/ws://127.0.0.1:4101', 'outbound');
    const aAccepted = attach(lower.registry, 'in/127.0.0.1:50001');
    const bAccepted = attach(higher.registry, 'in/127.0.0.1:50000');
    lower.registry.noteAddress('ws://127.0.0.1:4102');
    higher.registry.noteAddress('ws://127.0.0.1:4101');

    lower.registry.identify(aDialled.peer, hello('node-2'));
    lower.registry.identify(aAccepted.peer, hello('node-2'));
    higher.registry.identify(bDialled.peer, hello('node-1', CHAIN, 4101));
    higher.registry.identify(bAccepted.peer, hello('node-1', CHAIN, 4101));

    expect(lower.registry.all().map((peer) => peer.link.label)).toEqual([
      'out/ws://127.0.0.1:4102'
    ]);
    expect(higher.registry.all().map((peer) => peer.link.label)).toEqual(['in/127.0.0.1:50000']);
    expect(aAccepted.link.closed?.code).toBe(CLOSE_CODES.duplicatePeer);
    expect(bDialled.link.closed?.code).toBe(CLOSE_CODES.duplicatePeer);
    // Neither side re-dials the address it just lost, because the connection that survived
    // belongs to that peer: node-2 accepted node-1's dial and node-1 announced 4101 as its
    // own address. Nothing is forgotten to get this — were the surviving link to die, the
    // address is still there to dial.
    expect(lower.registry.candidateAddresses()).toEqual([]);
    expect(higher.registry.candidateAddresses()).toEqual([]);
    expect(higher.registry.retryState('ws://127.0.0.1:4101')).toBeNull();

    higher.registry.detach(bAccepted.link, ABNORMAL_CLOSE);
    expect(higher.registry.candidateAddresses()).toEqual(['ws://127.0.0.1:4101']);
  });

  it('rejects a status that names a different chain', () => {
    const { registry } = makeRegistry();
    const { peer } = attach(registry, 'in/1');
    let caught: unknown;
    try {
      registry.recordStatus(peer, {
        height: 3,
        latestBlockHash: 'c'.repeat(64),
        chainId: 'nexora-other-1'
      });
    } catch (error) {
      caught = error;
    }
    expect((caught as NetworkError).code).toBe('chain_mismatch');
  });
});

describe('PeerRegistry message rate limit', () => {
  it('counts messages per peer in one-second windows', () => {
    const { registry, clock } = makeRegistry({ maxMessagesPerSecond: 2 });
    const a = attach(registry, 'in/a');
    const b = attach(registry, 'in/b');

    expect(registry.allowMessage(a.peer)).toBe(true);
    expect(registry.allowMessage(a.peer)).toBe(true);
    expect(registry.allowMessage(a.peer)).toBe(false);
    // The limit is per peer, not global.
    expect(registry.allowMessage(b.peer)).toBe(true);

    clock.now += 1_000;
    expect(registry.allowMessage(a.peer)).toBe(true);
  });
});

describe('PeerRegistry sending', () => {
  it('broadcasts to established peers only and skips the origin', () => {
    const { registry } = makeRegistry();
    const one = attach(registry, 'in/one');
    const two = attach(registry, 'in/two');
    const unhandshaked = attach(registry, 'in/three');
    registry.identify(one.peer, hello('node-a'));
    registry.identify(two.peer, hello('node-b'));

    const status = {
      type: 'status' as const,
      status: { height: 1, latestBlockHash: 'a'.repeat(64), chainId: CHAIN }
    };
    const sent = registry.broadcast(status, SENDER, two.link);

    expect(sent).toBe(1);
    expect(one.link.sent).toHaveLength(1);
    expect(two.link.sent).toHaveLength(0);
    expect(unhandshaked.link.sent).toHaveLength(0);
    expect(one.peer.nodeId).toBe('node-a');
    const envelope: unknown = JSON.parse(one.link.sent[0] ?? '{}');
    expect(envelope).toMatchObject({
      type: 'status',
      senderId: 'node-1',
      protocolVersion: PROTOCOL_VERSION
    });
  });

  it('detaches a peer whose link is already dead', () => {
    const { registry } = makeRegistry();
    const { link, peer } = attach(registry, 'in/one');
    registry.identify(peer, hello('node-2'));
    link.close(1006, 'gone');
    link.sent.length = 0;

    const sent = registry.send(
      peer,
      { type: 'status', status: { height: 0, latestBlockHash: 'a'.repeat(64), chainId: CHAIN } },
      SENDER
    );

    expect(sent).toBe(false);
    expect(registry.size).toBe(0);
  });

  it('counts unusable messages per peer', () => {
    const { registry } = makeRegistry();
    const { peer } = attach(registry, 'in/one');
    registry.noteRejected(peer);
    registry.noteRejected(peer);
    expect(peer.rejected).toBe(2);
  });
});

describe('PeerRegistry dial targets', () => {
  it('excludes its own address and links it already dialled', () => {
    const { registry } = makeRegistry();
    registry.noteAddress('ws://127.0.0.1:4101');
    registry.noteAddress('ws://127.0.0.1:4102');
    expect(registry.candidateAddresses()).toEqual(['ws://127.0.0.1:4102']);
    expect(registry.knownAddresses()).toEqual(['ws://127.0.0.1:4101', 'ws://127.0.0.1:4102']);

    attach(registry, 'out/ws://127.0.0.1:4102', 'outbound');
    expect(registry.candidateAddresses()).toEqual([]);
  });

  it('backs off exponentially and caps the delay', () => {
    const { registry, clock } = makeRegistry();
    const address = 'ws://127.0.0.1:4103';
    expect(registry.retryDue(address)).toBe(true);

    registry.noteDialFailure(address);
    expect(registry.retryDue(address)).toBe(false);
    clock.now += RETRY_BASE_MS;
    expect(registry.retryDue(address)).toBe(true);

    registry.noteDialFailure(address);
    expect(registry.retryState(address)?.attempt).toBe(2);
    clock.now += RETRY_BASE_MS * 2;
    expect(registry.retryDue(address)).toBe(true);

    for (let attempt = 0; attempt < 10; attempt += 1) registry.noteDialFailure(address);
    const state = registry.retryState(address);
    if (state === null) throw new Error('a failed dial must leave retry state');
    expect(state.nextAttemptMs - clock.now).toBeLessThanOrEqual(RETRY_MAX_MS);

    registry.noteDialSuccess(address);
    expect(registry.retryState(address)).toBeNull();
    expect(registry.retryDue(address)).toBe(true);
  });

  it('owes no retry for a dial that a live connection to the same peer replaced', () => {
    // Dialling an address twice (two maintenance passes racing each other) leaves two
    // sockets to one peer. Closing the extra one is not a failure: it gets no backoff, and
    // it does not consume the address, which is still what this node uses to reach the peer.
    const { registry } = makeRegistry();
    const address = 'ws://127.0.0.1:4102';
    registry.noteAddress(address);
    const extra = attach(registry, `out/${address}`, 'outbound');
    const kept = attach(registry, `out/${address}`, 'outbound');
    registry.identify(kept.peer, hello('node-2'));

    registry.detach(extra.link, CLOSE_CODES.duplicatePeer);
    expect(registry.retryState(address)).toBeNull();
    expect(registry.candidateAddresses()).toEqual([]);

    // A plain loss of connection is a failure: the peer may come back, so it is retried with
    // backoff rather than on the next maintenance tick.
    registry.detach(kept.link, ABNORMAL_CLOSE);
    expect(registry.knownAddresses()).toEqual([address]);
    expect(registry.retryDue(address)).toBe(false);
  });
});
