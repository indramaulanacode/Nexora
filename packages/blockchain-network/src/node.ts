import {
  blockchainStatus,
  findAccount,
  validateAndApplyBlock,
  type ChainParams
} from '@nexora/blockchain-core';
import { FileChainStore, type RecoveryReport } from '@nexora/blockchain-storage';
import {
  DEV_BLOCK_INTERVAL_SECONDS,
  TransactionPool,
  produceBlock,
  type PoolResult
} from '@nexora/transaction-engine';
import { MAX_NETWORK_BLOCKS_PER_MESSAGE, MAX_NETWORK_PEER_ADVERTISEMENTS } from '@nexora/config';
import {
  PROTOCOL_VERSION,
  type Account,
  type BlockchainStatus,
  type Block,
  type NetworkGetBlocksPayload,
  type NetworkStatusPayload,
  type NodeIdentity,
  type PeerAddress,
  type Transaction
} from '@nexora/shared-types';
import { CLOSE_CODES, NetworkError, type NetworkErrorCode } from './errors.js';
import { PeerRegistry, type PeerRecord, type RegistryOptions } from './peers.js';
import {
  decodeNetworkMessage,
  handshakePayloadFor,
  type HandshakePayload,
  type NetworkEvent,
  type OutboundEvent,
  type Sender
} from './protocol.js';
import { decideIngestion, planBlockResponse, planPeerSync } from './sync.js';
import { NetworkTransport, type WebSocketLink } from './transport.js';

export interface NodeOptions {
  readonly nodeId: string;
  readonly bindHost: string;
  readonly port: number;
  readonly params: ChainParams;
  readonly directory: string;
  /** Addresses to dial at startup; more are learned from `peers` messages. */
  readonly peers?: readonly PeerAddress[];
  /** Produce blocks as this validator. Omit to run a non-producing observer node. */
  readonly produceAs?: string;
  /** Milliseconds between producer ticks. */
  readonly blockIntervalMs?: number;
  /** Milliseconds between peer-table maintenance ticks (retries, discovered addresses). */
  readonly retryIntervalMs?: number;
  readonly log?: (message: string, detail?: Record<string, unknown>) => void;
  readonly nowMs?: () => number;
}

export interface PeerSummary {
  readonly nodeId: string | null;
  readonly label: string;
  readonly direction: 'inbound' | 'outbound';
  readonly established: boolean;
  readonly height: number;
  readonly rejectedMessages: number;
}

export interface NodeStatus {
  readonly nodeId: string;
  readonly chain: BlockchainStatus;
  readonly pendingTransactions: number;
  readonly peers: readonly PeerSummary[];
  readonly receivedMessages: number;
  readonly appliedFromPeers: number;
  readonly rejectedBlocks: number;
  readonly relayedMessages: number;
  readonly producedBlocks: number;
  readonly syncStalled: string | null;
}

/** Protocol decisions that end a connection, mapped to a close code. */
const CLOSE_FOR: Partial<Record<NetworkErrorCode, number>> = {
  protocol_mismatch: CLOSE_CODES.protocolMismatch,
  chain_mismatch: CLOSE_CODES.protocolMismatch,
  self_connection: CLOSE_CODES.protocolMismatch,
  message_invalid: CLOSE_CODES.policyViolation,
  message_too_large: CLOSE_CODES.messageTooLarge
};

/**
 * One Nexora node: a persisted chain, a pending pool, a development block producer and a
 * peer table.
 *
 * The design rule is that **network input is untrusted input**. Everything a peer sends
 * goes through the same `validateBlock`/`validateTransaction` path as locally submitted
 * data, and a block that fails those rules is refused rather than applied "because a peer
 * said so". What this node does *not* do is choose between two valid heads: there is no
 * reorganization rule (see docs/consensus-limitations.md), so a peer on a different branch
 * is recorded as a stall instead of being followed.
 *
 * All message handling runs on one serialized queue: two messages arriving in the same
 * millisecond can never both read the same head and both try to extend it.
 */
export class NexoraNode {
  private readonly options: NodeOptions;
  private readonly sender: Sender;
  private identity: NodeIdentity;
  /**
   * Announced to peers, and rebuilt by `start()` from the port actually bound: a node
   * asked to listen on port 0 only learns a dialable address once the kernel picks one,
   * and peers need that address to reconnect after a drop.
   */
  private handshakePayload: HandshakePayload;
  private peers: PeerRegistry;
  private readonly transport: NetworkTransport;
  private readonly pool: TransactionPool;
  private readonly nowMs: () => number;
  private readonly log: (message: string, detail?: Record<string, unknown>) => void;
  private store: FileChainStore | null = null;
  private recovery: RecoveryReport | null = null;
  private producerTimer: NodeJS.Timeout | null = null;
  private retryTimer: NodeJS.Timeout | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private stopping = false;
  /** Dial targets with a connection attempt in flight; see `dueDialing`. */
  private readonly dialing = new Set<string>();
  private readonly stats = {
    receivedMessages: 0,
    appliedFromPeers: 0,
    rejectedBlocks: 0,
    relayedMessages: 0,
    producedBlocks: 0,
    syncStalled: null as string | null
  };

  constructor(options: NodeOptions) {
    this.options = options;
    this.nowMs = options.nowMs ?? (() => Date.now());
    this.log = options.log ?? (() => undefined);
    this.identity = {
      nodeId: options.nodeId,
      chainId: options.params.chainId,
      protocolVersion: PROTOCOL_VERSION,
      bindHost: options.bindHost,
      // Placeholder until `start()` knows the bound port.
      p2pPort: options.port,
      peers: options.peers ?? [],
      // Node authentication is not implemented: a node id is a claim, not a proof.
      nodePublicKey: null
    };
    this.sender = { nodeId: this.identity.nodeId, protocolVersion: PROTOCOL_VERSION };
    this.handshakePayload = handshakePayloadFor(this.identity);
    this.peers = new PeerRegistry({
      identity: this.identity,
      nowMs: this.nowMs
    } satisfies RegistryOptions);
    this.pool = new TransactionPool(options.params);
    this.transport = new NetworkTransport({
      bindHost: options.bindHost,
      port: options.port,
      onConnection: (link) => this.attach(link, 'inbound')
    });
  }

  /** Port actually bound once `start()` has resolved. */
  get listeningPort(): number {
    return this.transport.port;
  }

  get chainRecovery(): RecoveryReport | null {
    return this.recovery;
  }

  /** Opens the node's chain directory, listens for peers and dials the configured ones. */
  async start(): Promise<void> {
    const opened = await FileChainStore.open({
      directory: this.options.directory,
      params: this.options.params
    });
    this.store = opened.store;
    this.recovery = opened.recovery;
    const port = await this.transport.listen();
    // Announce the port actually bound, and reject the address of this very listener when
    // a peer table hands it back. Nothing can be attached yet: no dial has been attempted
    // and the transport has only now started accepting.
    this.identity = { ...this.identity, p2pPort: port };
    this.handshakePayload = handshakePayloadFor(this.identity);
    this.peers = new PeerRegistry({
      identity: this.identity,
      nowMs: this.nowMs
    } satisfies RegistryOptions);
    this.log('node listening', {
      nodeId: this.identity.nodeId,
      port,
      height: opened.store.height,
      created: opened.recovery.created,
      replayedBlocks: opened.recovery.replayedBlocks,
      discardedTrailingLines: opened.recovery.discardedTrailingLines
    });

    for (const address of this.options.peers ?? []) {
      this.peers.noteAddress(address);
    }
    void this.dueDialing();
    this.retryTimer = setInterval(() => {
      void this.dueDialing();
    }, this.options.retryIntervalMs ?? 1_000);
    this.retryTimer.unref();

    if (this.options.produceAs !== undefined) {
      const validator = this.options.produceAs;
      if (!this.options.params.validators.includes(validator)) {
        throw new NetworkError(
          'address_invalid',
          `node is asked to produce as ${validator}, which is not an authorized validator on this chain`
        );
      }
      const interval = this.options.blockIntervalMs ?? DEV_BLOCK_INTERVAL_SECONDS * 1_000;
      this.producerTimer = setInterval(() => {
        void this.enqueue(() => this.produceTick(validator)).catch((error: unknown) => {
          this.log('producer tick failed', { detail: messageOf(error) });
        });
      }, interval);
      this.producerTimer.unref();
    }
  }

  /** Stops timers, closes peers and releases the store lock. Safe to call twice. */
  async stop(): Promise<void> {
    if (this.stopping) return;
    this.stopping = true;
    if (this.producerTimer !== null) clearInterval(this.producerTimer);
    if (this.retryTimer !== null) clearInterval(this.retryTimer);
    this.producerTimer = null;
    this.retryTimer = null;
    // Finish queued work before the store closes underneath it.
    await this.queue.catch(() => undefined);
    this.peers.closeAll('node shutting down');
    await this.transport.close();
    await this.store?.close();
    this.store = null;
  }

  /**
   * Submits a locally created transaction (the entry point the Phase 6 API will use) and
   * relays it to peers. A transaction another node already knows counts as accepted.
   */
  submitTransaction(value: unknown): PoolResult {
    const result = this.pool.submit(value, this.requireStore().currentState, 'local');
    if (result.accepted && !result.duplicate) {
      this.stats.relayedMessages += this.peers.broadcast(
        { type: 'transactions', transactions: [result.transaction] },
        this.sender
      );
    }
    return result;
  }

  pendingTransactions(): readonly Transaction[] {
    return this.pool.pending();
  }

  /**
   * Reads one account from this node's committed state.
   *
   * The node is the only holder of the store lock, so anything that wants ledger state has
   * to ask the node for it. This is the read path the Phase 6 API will be built on.
   */
  account(address: string): Account | null {
    return findAccount(this.requireStore().currentState, address);
  }

  /**
   * Adds a peer address and tries it immediately.
   *
   * This exists because a node started on port 0 (tests, and any operator who wants the
   * kernel to pick a free port) can only learn its peers' real addresses after they are
   * listening.
   */
  addPeer(address: PeerAddress): void {
    this.peers.noteAddress(address);
    void this.dueDialing();
  }

  status(): NodeStatus {
    const store = this.store;
    return {
      nodeId: this.identity.nodeId,
      chain:
        store === null
          ? unstartedStatus(this.options.params)
          : blockchainStatus(store.currentState),
      pendingTransactions: this.pool.size,
      peers: this.peers.all().map(summarize),
      receivedMessages: this.stats.receivedMessages,
      appliedFromPeers: this.stats.appliedFromPeers,
      rejectedBlocks: this.stats.rejectedBlocks,
      relayedMessages: this.stats.relayedMessages,
      producedBlocks: this.stats.producedBlocks,
      syncStalled: this.stats.syncStalled
    };
  }

  // ---------------------------------------------------------------- connections

  private attach(link: WebSocketLink, direction: 'inbound' | 'outbound'): void {
    const admitted = this.peers.attach(link);
    if (!admitted.admitted) {
      link.close(
        admitted.reason === 'too_many_peers' ? CLOSE_CODES.tooManyPeers : CLOSE_CODES.duplicatePeer,
        admitted.message
      );
      return;
    }
    const peer = admitted.peer;
    link.onMessage((text) => {
      void this.enqueue(() => this.handleText(peer, text)).catch((error: unknown) => {
        this.log('message handling failed', { label: link.label, detail: messageOf(error) });
      });
    });
    link.onClose((code: number) => {
      this.peers.detach(link, code);
      this.log('peer disconnected', {
        label: link.label,
        nodeId: peer.nodeId ?? 'unhandshaked',
        direction,
        code
      });
    });
    this.sendTo(peer, { type: 'handshake', peer: this.handshakePayload });
  }

  /**
   * Dials every known address that is neither connected nor in backoff.
   *
   * A dial takes a round trip before the link exists, so the address is not yet in the peer
   * table and a second pass over the peer table would dial it again. `dialing` covers the
   * window: without it, two `addPeer` calls in one tick open two sockets to the same peer
   * and the pair has to spend a duplicate close resolving what this node created itself.
   */
  private async dueDialing(): Promise<void> {
    for (const address of this.peers.candidateAddresses()) {
      if (!this.peers.retryDue(address) || this.dialing.has(address)) continue;
      this.dialing.add(address);
      try {
        const link = await this.transport.dial(address);
        this.attach(link, 'outbound');
        this.peers.noteDialSuccess(address);
        this.log('dialed peer', { address });
      } catch (error) {
        // A peer that is down is normal: remember it, back off, try again later.
        this.peers.noteAddress(address);
        this.peers.noteDialFailure(address);
        this.log('dial failed', { address, detail: messageOf(error) });
      } finally {
        this.dialing.delete(address);
      }
    }
  }

  // ---------------------------------------------------------------- message flow

  private async handleText(peer: PeerRecord, text: string): Promise<void> {
    if (!this.peers.allowMessage(peer)) {
      this.disconnect(peer, CLOSE_CODES.policyViolation, 'message rate exceeded');
      return;
    }
    let event: NetworkEvent;
    try {
      event = decodeNetworkMessage(text);
    } catch (error) {
      const code = error instanceof NetworkError ? CLOSE_FOR[error.code] : undefined;
      if (code !== undefined) {
        this.disconnect(peer, code, messageOf(error));
      } else {
        this.peers.noteRejected(peer);
        this.log('ignored undecodable message', {
          label: peer.link.label,
          detail: messageOf(error)
        });
      }
      return;
    }

    this.stats.receivedMessages += 1;
    switch (event.type) {
      case 'handshake':
        this.onHandshake(peer, event.peer);
        return;
      case 'handshake-ack':
        this.onHandshakeAck(peer, event.peer);
        return;
      case 'status':
        this.onStatus(peer, event.status);
        return;
      case 'transactions':
        this.onTransactions(peer, event.transactions);
        return;
      case 'block':
        await this.applyBlock(peer, event.block);
        return;
      case 'get-blocks':
        this.onGetBlocks(peer, event.request);
        return;
      case 'blocks':
        await this.onBlocks(peer, event.blocks);
        return;
      case 'peers':
        this.onPeers(event.peers);
        return;
    }
  }

  private onHandshake(peer: PeerRecord, incoming: HandshakePayload): void {
    if (!this.introduce(peer, incoming)) return;
    // The acknowledgement carries this node's own identity rather than echoing the peer's:
    // an echo confirms nothing, and an ack that names the receiver would be refused as a
    // self-connection by the very rule it is meant to satisfy.
    this.sendTo(peer, { type: 'handshake-ack', peer: this.handshakePayload });
    this.sendTo(peer, { type: 'status', status: this.statusPayload() });
    this.sendPeers(peer);
  }

  private onHandshakeAck(peer: PeerRecord, incoming: HandshakePayload): void {
    if (!this.introduce(peer, incoming)) return;
    this.log('peer established', { nodeId: peer.nodeId, label: peer.link.label });
    this.sendTo(peer, { type: 'status', status: this.statusPayload() });
  }

  /**
   * Records a peer's introduction and disconnects it if the introduction is unusable.
   * Returns whether the link is still the one to use for that peer.
   */
  private introduce(peer: PeerRecord, incoming: HandshakePayload): boolean {
    try {
      return this.peers.identify(peer, incoming);
    } catch (error) {
      this.failHandshake(peer, error);
      return false;
    }
  }

  private failHandshake(peer: PeerRecord, error: unknown): void {
    const code = error instanceof NetworkError ? CLOSE_FOR[error.code] : undefined;
    this.disconnect(peer, code ?? CLOSE_CODES.protocolMismatch, messageOf(error));
  }

  private onStatus(peer: PeerRecord, status: NetworkStatusPayload): void {
    try {
      this.peers.recordStatus(peer, status);
    } catch (error) {
      this.failHandshake(peer, error);
      return;
    }
    const local = this.localView();
    const plan = planPeerSync(local, {
      height: status.height,
      latestBlockHash: status.latestBlockHash
    });
    if (plan.kind === 'behind') {
      this.sendTo(peer, { type: 'get-blocks', request: plan.request });
      return;
    }
    if (plan.kind === 'fork') {
      this.stats.syncStalled =
        `peer ${peer.nodeId} is at height ${status.height} with head ${status.latestBlockHash}; ` +
        `this node has ${local.latestBlockHash}. There is no fork choice rule, so nothing was switched to.`;
      this.log('synchronization stalled: same height, different head', {
        nodeId: peer.nodeId,
        localHash: plan.localHash,
        remoteHash: plan.remoteHash
      });
    }
  }

  private onTransactions(peer: PeerRecord, transactions: readonly Transaction[]): void {
    const state = this.requireStore().currentState;
    const fresh: Transaction[] = [];
    for (const transaction of transactions) {
      const result = this.pool.submit(transaction, state, 'peer');
      if (!result.accepted) {
        this.peers.noteRejected(peer);
        continue;
      }
      if (!result.duplicate) fresh.push(result.transaction);
    }
    if (fresh.length === 0) return;
    this.stats.relayedMessages += this.peers.broadcast(
      { type: 'transactions', transactions: fresh },
      this.sender,
      peer.link
    );
  }

  /**
   * Applies a batch of synchronization blocks in order and stops at the first refusal:
   * continuing past a gap would mean applying blocks out of sequence.
   */
  private async onBlocks(peer: PeerRecord, blocks: readonly Block[]): Promise<void> {
    for (const block of blocks) {
      const applied = await this.applyBlock(peer, block);
      if (!applied) return;
    }
    // Catch up in pages: one response is bounded, so a long gap needs another request.
    const local = this.localView();
    if (peer.height > local.height) {
      this.sendTo(peer, {
        type: 'get-blocks',
        request: nextPageRequest(local.height, peer.height)
      });
    }
  }

  private onGetBlocks(peer: PeerRecord, request: NetworkGetBlocksPayload): void {
    const store = this.requireStore();
    const blocks = planBlockResponse(this.localView(), request)
      .map((height) => store.blockAt(height))
      .filter((block): block is Block => block !== null);
    this.sendTo(peer, { type: 'blocks', blocks });
  }

  private onPeers(advertisement: readonly PeerAddress[]): void {
    for (const address of advertisement.slice(0, MAX_NETWORK_PEER_ADVERTISEMENTS)) {
      this.peers.noteAddress(address);
    }
    void this.dueDialing();
  }

  /**
   * Validates and commits one received block, then relays it. Returns whether the block
   * was applied; a refusal never changes ledger state.
   */
  private async applyBlock(peer: PeerRecord, block: Block): Promise<boolean> {
    const store = this.requireStore();
    const decision = decideIngestion(this.localView(), block);
    if (decision.kind !== 'apply') {
      if (decision.kind === 'already-have') return false;
      this.stats.syncStalled = decision.reason;
      this.log('refused a block without applying it', {
        nodeId: peer.nodeId,
        height: block.header.height,
        reason: decision.reason
      });
      return false;
    }

    const applied = validateAndApplyBlock(block, {
      params: this.options.params,
      parent: store.headBlock,
      includedTransactionIds: store.currentState.includedTransactionIds,
      nowSeconds: Math.floor(this.nowMs() / 1_000),
      state: store.currentState
    });
    if (!applied.valid) {
      // Rejecting the block is mandatory; dropping the sender is the policy on top,
      // because a peer that sends an invalid block is either misconfigured or trying to
      // make this node diverge.
      this.stats.rejectedBlocks += 1;
      this.stats.syncStalled = `rejected block at height ${block.header.height}: ${applied.reason}`;
      this.disconnect(
        peer,
        CLOSE_CODES.policyViolation,
        `invalid block at height ${block.header.height}: ${applied.reason}`
      );
      return false;
    }

    // Counted before the commit is awaited: `status()` reports the stored height, so a
    // reader that sees a new head must already see the apply that produced it. A block that
    // fails validation never reaches this line.
    this.stats.appliedFromPeers += 1;
    await store.commit(applied.block, applied.state);
    this.pool.retainUnincluded(applied.state.includedTransactionIds);
    this.pool.revalidate(applied.state);
    this.log('applied block from peer', {
      nodeId: peer.nodeId,
      height: applied.block.header.height,
      transactions: applied.block.transactions.length
    });
    this.stats.relayedMessages += this.peers.broadcast(
      { type: 'block', block: applied.block },
      this.sender,
      peer.link
    );
    this.broadcastStatus();
    return true;
  }

  // ---------------------------------------------------------------- production

  private async produceTick(validator: string): Promise<void> {
    const store = this.requireStore();
    const result = produceBlock({
      params: this.options.params,
      parent: store.headBlock,
      state: store.currentState,
      pool: this.pool,
      validator,
      nowSeconds: Math.floor(this.nowMs() / 1_000)
    });
    if (!result.produced) {
      if (result.reason !== 'pool_empty') {
        this.log('producer blocked', { reason: result.reason, detail: result.message });
      }
      return;
    }
    await store.commit(result.block, result.state);
    this.stats.producedBlocks += 1;
    this.log('produced block', {
      height: result.block.header.height,
      transactions: result.block.transactions.length
    });
    this.peers.broadcast({ type: 'block', block: result.block }, this.sender);
    this.broadcastStatus();
  }

  // ---------------------------------------------------------------- helpers

  private requireStore(): FileChainStore {
    if (this.store === null) {
      throw new NetworkError('not_connected', 'node is not started or already stopped');
    }
    return this.store;
  }

  private localView(): { height: number; latestBlockHash: string } {
    const state = this.requireStore().currentState;
    return { height: state.height, latestBlockHash: state.latestBlockHash };
  }

  private statusPayload(): NetworkStatusPayload {
    const state = this.requireStore().currentState;
    return {
      height: state.height,
      latestBlockHash: state.latestBlockHash,
      chainId: this.options.params.chainId
    };
  }

  private sendTo(peer: PeerRecord, event: OutboundEvent): boolean {
    return this.peers.send(peer, event, this.sender);
  }

  /**
   * Shares the addresses this node was configured with, so a node that starts with an
   * empty peer list can still find the network through whoever it does connect to.
   * This node's own address is never handed back: a peer that dialed it is already there.
   */
  private sendPeers(peer: PeerRecord): void {
    const own = this.peers.ownAddress();
    const known = [...new Set([...(this.options.peers ?? []), ...this.peers.knownAddresses()])]
      .filter((address) => address !== own)
      .slice(0, MAX_NETWORK_PEER_ADVERTISEMENTS);
    this.sendTo(peer, { type: 'peers', peers: known });
  }

  private broadcastStatus(): void {
    this.peers.broadcast({ type: 'status', status: this.statusPayload() }, this.sender);
  }

  private disconnect(peer: PeerRecord, code: number, reason: string): void {
    // Detach with the code first: `detach` is what decides whether the dial target is
    // retried, and the socket's own close event arrives afterwards as a no-op.
    this.peers.detach(peer.link, code);
    peer.link.close(code, reason);
    this.log('disconnected peer', { label: peer.link.label, reason });
  }

  /**
   * Runs one task after every previously queued task. Handlers must not enqueue from
   * inside a queued task, which is why they await their work directly instead.
   */
  private enqueue<T>(task: () => T | Promise<T>): Promise<T> {
    const result = this.queue.then(
      () => task(),
      () => task()
    );
    this.queue = result.catch(() => undefined);
    return result;
  }
}

/** The next bounded page of a catch-up, given what the local chain has reached now. */
function nextPageRequest(localHeight: number, remoteHeight: number): NetworkGetBlocksPayload {
  const fromHeight = localHeight + 1;
  return {
    fromHeight,
    toHeight: Math.min(remoteHeight, fromHeight + MAX_NETWORK_BLOCKS_PER_MESSAGE - 1)
  };
}

function summarize(peer: PeerRecord): PeerSummary {
  return {
    nodeId: peer.nodeId,
    label: peer.link.label,
    direction: peer.link.direction,
    established: peer.identified,
    height: peer.height,
    rejectedMessages: peer.rejected
  };
}

function unstartedStatus(params: ChainParams): BlockchainStatus {
  return {
    chainId: params.chainId,
    height: 0,
    latestBlockHash: '0'.repeat(64),
    accountCount: 0,
    totalSupplyBaseUnits: 0n,
    burnedFeesBaseUnits: 0n
  };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
