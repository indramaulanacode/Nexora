import { MAX_MESSAGES_PER_SECOND_PER_PEER, MAX_PEER_CONNECTIONS } from '@nexora/config';
import { CLOSE_CODES, NetworkError } from './errors.js';
import {
  advertisedAddress,
  encodeNetworkMessage,
  handshakePayloadFor,
  type HandshakePayload,
  type OutboundEvent,
  type Sender
} from './protocol.js';
import type { NetworkStatusPayload, NodeIdentity, PeerAddress } from '@nexora/shared-types';
import type { PeerLink } from './transport.js';

/** Reconnect delay for a configured peer: 1s, doubling up to 30s. */
export const RETRY_BASE_MS = 1_000;
export const RETRY_MAX_MS = 30_000;

export interface PeerRecord {
  readonly link: PeerLink;
  /** `null` until the peer has introduced itself. */
  nodeId: string | null;
  chainId: string | null;
  /**
   * The address the peer announced for itself, or `null` before its introduction.
   *
   * Used to recognize a peer this node is already talking to, so a `peers` advertisement
   * cannot make this node dial a node it has a connection with.
   */
  address: PeerAddress | null;
  /** Last height the peer reported for itself. */
  height: number;
  latestBlockHash: string | null;
  /** Whether this link's peer has been identified and matches this node's chain. */
  identified: boolean;
  /** Fixed one-second window counter for inbound messages. */
  windowStartMs: number;
  windowCount: number;
  /** Inbound messages this peer sent that we could not act on. */
  rejected: number;
}

export interface RegistryOptions {
  readonly identity: NodeIdentity;
  readonly maxPeers?: number;
  readonly maxMessagesPerSecond?: number;
  readonly nowMs?: () => number;
}

export type AdmitResult =
  | { readonly admitted: true; readonly peer: PeerRecord }
  | {
      readonly admitted: false;
      readonly reason: 'too_many_peers' | 'self_connection' | 'duplicate_peer';
      readonly message: string;
    };

/**
 * The set of peers this node is connected to, and the bookkeeping that goes with it.
 *
 * Nothing here decides consensus rules: it tracks who is connected, whether they have
 * completed the handshake, and whether they are sending at a rate a development node is
 * willing to process. It holds no ledger state and is empty after a restart.
 */
export class PeerRegistry {
  private readonly peers = new Map<PeerLink, PeerRecord>();
  /** Last attempt time per dial target, for backoff. */
  private readonly retries = new Map<string, { attempt: number; nextAttemptMs: number }>();
  /** Addresses learned from peers or configuration that are not currently connected. */
  private readonly discovered = new Set<PeerAddress>();
  private readonly maxPeers: number;
  private readonly maxMessagesPerSecond: number;
  private readonly nowMs: () => number;

  constructor(private readonly options: RegistryOptions) {
    this.maxPeers = options.maxPeers ?? MAX_PEER_CONNECTIONS;
    this.maxMessagesPerSecond = options.maxMessagesPerSecond ?? MAX_MESSAGES_PER_SECOND_PER_PEER;
    this.nowMs = options.nowMs ?? (() => Date.now());
  }

  get size(): number {
    return this.peers.size;
  }

  /** Every connected peer, handshaked or not. */
  all(): readonly PeerRecord[] {
    return [...this.peers.values()];
  }

  /** Peers that have introduced themselves and match this node's chain id. */
  established(): readonly PeerRecord[] {
    return this.all().filter((peer) => peer.identified && peer.nodeId !== null);
  }

  attach(link: PeerLink): AdmitResult {
    if (this.peers.has(link)) {
      return {
        admitted: false,
        reason: 'duplicate_peer',
        message: `${link.label} is already tracked`
      };
    }
    if (this.peers.size >= this.maxPeers) {
      return {
        admitted: false,
        reason: 'too_many_peers',
        message: `this node already holds ${this.maxPeers} peer connections`
      };
    }
    const peer: PeerRecord = {
      link,
      nodeId: null,
      chainId: null,
      address: null,
      height: 0,
      latestBlockHash: null,
      identified: false,
      windowStartMs: this.nowMs(),
      windowCount: 0,
      rejected: 0
    };
    this.peers.set(link, peer);
    return { admitted: true, peer };
  }

  /**
   * Removes a link from the table.
   *
   * `closeCode` is what makes a *dialled* link's end actionable rather than mysterious:
   * `duplicatePeer` means this node already holds a better connection to that peer, so the
   * backoff is cleared and no retry is owed. Any other loss gets the same backoff as a
   * failed dial, so a pair that keeps re-meeting each other cannot spin on the retry
   * interval.
   *
   * Either way the address stays known. Forgetting it would be the only way to stop
   * re-dialling a peer this node is already connected to, and that job belongs to
   * `candidateAddresses`: a live connection makes the address un-diallable while it lasts,
   * and once no connection remains the peer must become reachable again.
   */
  detach(link: PeerLink, closeCode?: number): PeerRecord | undefined {
    const peer = this.peers.get(link);
    // Idempotent: the node also detaches when it closes a link itself, and the socket's
    // own close event arrives afterwards. Only the first of the two may add backoff.
    if (peer === undefined) return undefined;
    this.peers.delete(link);
    if (link.direction === 'outbound') {
      const address = link.label.slice('out/'.length);
      if (closeCode === CLOSE_CODES.duplicatePeer) this.retries.delete(address);
      else this.noteDialFailure(address);
    }
    return peer;
  }

  get(link: PeerLink): PeerRecord | undefined {
    return this.peers.get(link);
  }

  /**
   * Counted per peer in fixed one-second windows. A peer that trips the limit is dropped
   * by the caller: throttling silently would let a flooding peer keep the connection open
   * and keep producing work.
   */
  allowMessage(peer: PeerRecord): boolean {
    const now = this.nowMs();
    if (now - peer.windowStartMs >= 1_000) {
      peer.windowStartMs = now;
      peer.windowCount = 0;
    }
    peer.windowCount += 1;
    return peer.windowCount <= this.maxMessagesPerSecond;
  }

  /**
   * Records a peer's self-introduction, from either a `handshake` or the `handshake-ack`
   * that answers it.
   *
   * Throws `self_connection` or `chain_mismatch` for a peer the node must not talk to;
   * the caller closes the link, because deciding to disconnect is a protocol action, not
   * a bookkeeping one. A second connection to a node id already in the table is resolved
   * here, keeping one link and closing the other.
   *
   * Either message establishes the peer. Requiring the acknowledgement as well would leave
   * the accepting side of a simultaneous dial waiting forever: each node introduces itself
   * on connect, so one validated introduction per direction is all the confirmation this
   * protocol has, and node ids are claims, not proofs (there is no node key yet).
   *
   * Returns whether `peer` is still the connection to talk to: `false` means this very link
   * was closed as a duplicate, and the caller must not keep using it.
   */
  identify(peer: PeerRecord, incoming: HandshakePayload): boolean {
    if (incoming.nodeId === this.options.identity.nodeId) {
      throw new NetworkError(
        'self_connection',
        `peer ${incoming.nodeId} is this node; refusing the connection`
      );
    }
    if (incoming.chainId !== this.options.identity.chainId) {
      throw new NetworkError(
        'chain_mismatch',
        `peer ${incoming.nodeId} is on chain "${incoming.chainId}", this node is on "${this.options.identity.chainId}"`
      );
    }
    for (const other of this.peers.values()) {
      if (other === peer || other.nodeId !== incoming.nodeId) continue;
      // Two connections to the same node, which happens whenever two nodes dial each
      // other at the same time. Both sides must keep the *same* socket or the pair ends
      // up with none, so the choice is made from node ids and connection direction: the
      // node with the smaller id keeps the connection it dialled, the larger one keeps
      // the connection it accepted. Either way that is one socket, agreed on both ends.
      const keepOutbound = this.options.identity.nodeId < incoming.nodeId;
      const drop = keepOutbound === (peer.link.direction === 'inbound') ? peer : other;
      drop.link.close(CLOSE_CODES.duplicatePeer, 'duplicate connection to the same node id');
      // A dialled loser owes no retry: `detach` clears its backoff, and the surviving
      // connection keeps this node from dialling that address again while it lasts.
      this.detach(drop.link, CLOSE_CODES.duplicatePeer);
      if (drop === peer) return false;
    }
    peer.nodeId = incoming.nodeId;
    peer.chainId = incoming.chainId;
    peer.address = advertisedAddress(incoming);
    peer.identified = true;
    return true;
  }

  recordStatus(peer: PeerRecord, status: NetworkStatusPayload): void {
    if (status.chainId !== this.options.identity.chainId) {
      throw new NetworkError(
        'chain_mismatch',
        `peer ${peer.nodeId ?? 'unknown'} reports chain "${status.chainId}" during synchronization`
      );
    }
    peer.height = status.height;
    peer.latestBlockHash = status.latestBlockHash;
  }

  /** Sends to one peer. A dead link is detached rather than left in the table. */
  send(peer: PeerRecord | undefined, event: OutboundEvent, sender: Sender): boolean {
    if (peer === undefined) return false;
    try {
      peer.link.send(encodeNetworkMessage(sender, event));
      return true;
    } catch {
      // The link is gone (or went mid-send): drop it from the table and carry on.
      this.detach(peer.link);
      return false;
    }
  }

  /**
   * Sends to every established peer except `except` (the peer that just gave us the
   * content, which does not need it back). Returns how many peers accepted it.
   */
  broadcast(event: OutboundEvent, sender: Sender, except?: PeerLink): number {
    let sent = 0;
    for (const peer of this.established()) {
      if (except !== undefined && peer.link === except) continue;
      if (this.send(peer, event, sender)) sent += 1;
    }
    return sent;
  }

  /** Marks a peer's message as unusable; the count is reported in node status. */
  noteRejected(peer: PeerRecord): void {
    peer.rejected += 1;
  }

  noteAddress(address: PeerAddress): void {
    this.discovered.add(address);
  }

  /** Every address this node has heard about, connected or not. */
  knownAddresses(): readonly PeerAddress[] {
    return [...this.discovered];
  }

  /** This node's own listen address, as it announces it in every handshake. */
  ownAddress(): PeerAddress {
    return advertisedAddress(handshakePayloadFor(this.options.identity));
  }

  /**
   * Addresses worth dialling.
   *
   * Excluded: this node's own address, a link this node already dialled, and anything a
   * connected peer claims as its own address. The last rule is what stops a `peers`
   * advertisement from making a node dial someone it is already talking to: without it,
   * each advertisement re-creates the duplicate connection the pair has just closed.
   */
  candidateAddresses(): readonly PeerAddress[] {
    const taken = new Set<PeerAddress>([this.ownAddress()]);
    for (const peer of this.peers.values()) {
      if (peer.address !== null) taken.add(peer.address);
      if (peer.link.direction === 'outbound') {
        taken.add(peer.link.label.slice('out/'.length));
      }
    }
    return [...this.discovered].filter((address) => !taken.has(address));
  }

  /** Backoff bookkeeping for dial targets. */
  nextRetryMs(address: PeerAddress): number {
    return this.retries.get(address)?.nextAttemptMs ?? 0;
  }

  retryDue(address: PeerAddress): boolean {
    const entry = this.retries.get(address);
    return entry === undefined || this.nowMs() >= entry.nextAttemptMs;
  }

  noteDialFailure(address: PeerAddress): void {
    // Retrying needs a target, so a failed dial keeps (or restores) the address. Only a
    // `duplicatePeer` close removes it, because there the other node owns the reconnection.
    this.discovered.add(address);
    const entry = this.retries.get(address) ?? { attempt: 0, nextAttemptMs: 0 };
    const attempt = entry.attempt + 1;
    const delay = Math.min(RETRY_BASE_MS * 2 ** (attempt - 1), RETRY_MAX_MS);
    this.retries.set(address, { attempt, nextAttemptMs: this.nowMs() + delay });
  }

  noteDialSuccess(address: PeerAddress): void {
    this.retries.delete(address);
  }

  /** Dial state for status reporting. */
  retryState(address: PeerAddress): { attempt: number; nextAttemptMs: number } | null {
    const entry = this.retries.get(address);
    return entry === undefined ? null : { ...entry };
  }

  closeAll(reason: string): void {
    for (const peer of this.all()) {
      peer.link.close(CLOSE_CODES.shuttingDown, reason);
    }
    this.peers.clear();
  }
}
