import {
  JsonCodecError,
  decodeBlockJson,
  decodeTransactionJson,
  encodeBlockJson,
  encodeTransactionJson,
  type BlockJson,
  type TransactionJson
} from '@nexora/blockchain-core';
import {
  MAX_NETWORK_BLOCKS_PER_MESSAGE,
  MAX_NETWORK_MESSAGE_BYTES,
  MAX_NETWORK_PEER_ADVERTISEMENTS,
  MAX_NETWORK_TRANSACTIONS_PER_MESSAGE
} from '@nexora/config';
import {
  PROTOCOL_VERSION,
  type Block,
  type NetworkGetBlocksPayload,
  type NetworkMessageType,
  type NetworkStatusPayload,
  type NodeIdentity,
  type Transaction
} from '@nexora/shared-types';
import { NetworkError } from './errors.js';

/** Node ids are the same identifier shape the environment validator accepts. */
const NODE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
/** A peer address this protocol can actually dial. */
const PEER_URL_PATTERN = /^wss?:\/\/[^\s,]+$/;
/**
 * A host as a peer reports it. Loose on purpose: it is never used to open a connection,
 * only to recognize an address a peer says belongs to it.
 */
const HOST_PATTERN = /^[A-Za-z0-9._-]{1,253}$/;

export interface HandshakePayload {
  readonly nodeId: string;
  readonly chainId: string;
  readonly bindHost: string;
  readonly p2pPort: number;
}

/**
 * The address a peer says it listens on.
 *
 * Reported, not verified: a node bound to `0.0.0.0` cannot know how it looks from outside,
 * so this is used only to recognize a peer this node is already talking to. Dial targets
 * still come from configuration and `peers` messages.
 */
export function advertisedAddress(peer: HandshakePayload): string {
  return `ws://${peer.bindHost}:${peer.p2pPort}`;
}

/**
 * One decoded, structurally valid message from a peer.
 *
 * Blocks and transactions are decoded into their typed forms here, but **not**
 * cryptographically verified: signature and chain rules stay in
 * `validateTransaction`/`validateBlock`, which is the only place consensus decisions
 * are made. Decoding is what makes "malformed message" a protocol event instead of a
 * crash.
 */
export type NetworkEvent =
  | { readonly type: 'handshake'; readonly senderId: string; readonly peer: HandshakePayload }
  | { readonly type: 'handshake-ack'; readonly senderId: string; readonly peer: HandshakePayload }
  | { readonly type: 'status'; readonly senderId: string; readonly status: NetworkStatusPayload }
  | {
      readonly type: 'transactions';
      readonly senderId: string;
      readonly transactions: readonly Transaction[];
    }
  | { readonly type: 'block'; readonly senderId: string; readonly block: Block }
  | {
      readonly type: 'get-blocks';
      readonly senderId: string;
      readonly request: NetworkGetBlocksPayload;
    }
  | { readonly type: 'blocks'; readonly senderId: string; readonly blocks: readonly Block[] }
  | { readonly type: 'peers'; readonly senderId: string; readonly peers: readonly string[] };

/** The same union without the sender, which the envelope supplies. */
export type OutboundEvent =
  | { readonly type: 'handshake'; readonly peer: HandshakePayload }
  | { readonly type: 'handshake-ack'; readonly peer: HandshakePayload }
  | { readonly type: 'status'; readonly status: NetworkStatusPayload }
  | { readonly type: 'transactions'; readonly transactions: readonly Transaction[] }
  | { readonly type: 'block'; readonly block: Block }
  | { readonly type: 'get-blocks'; readonly request: NetworkGetBlocksPayload }
  | { readonly type: 'blocks'; readonly blocks: readonly Block[] }
  | { readonly type: 'peers'; readonly peers: readonly string[] };

/** The types this protocol recognizes, checked before the payload is decoded. */
const MESSAGE_TYPES = [
  'handshake',
  'handshake-ack',
  'status',
  'transactions',
  'block',
  'get-blocks',
  'blocks',
  'peers'
] as const satisfies readonly NetworkMessageType[];

function asMessageType(value: string, what: string): NetworkMessageType {
  for (const candidate of MESSAGE_TYPES) {
    if (candidate === value) return candidate;
  }
  return fail(`${what} has unknown message type "${value}"`);
}

function fail(message: string): never {
  throw new NetworkError('message_invalid', message);
}

function asRecord(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return fail(`${what} must be a JSON object`);
  }
  return value as Record<string, unknown>;
}

function asString(record: Record<string, unknown>, field: string, what: string): string {
  const value = record[field];
  if (typeof value !== 'string') return fail(`${what}.${field} must be a string`);
  return value;
}

function asInteger(record: Record<string, unknown>, field: string, what: string): number {
  const value = record[field];
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    return fail(`${what}.${field} must be an integer`);
  }
  return value;
}

function asNonNegative(record: Record<string, unknown>, field: string, what: string): number {
  const value = asInteger(record, field, what);
  if (value < 0) return fail(`${what}.${field} must not be negative`);
  return value;
}

function asDigest(record: Record<string, unknown>, field: string, what: string): string {
  const value = asString(record, field, what);
  if (!/^[0-9a-f]{64}$/.test(value)) {
    return fail(`${what}.${field} must be a 64-character hex digest`);
  }
  return value;
}

function asNodeId(value: string, what: string): string {
  if (!NODE_ID_PATTERN.test(value)) return fail(`${what} is not a valid node id`);
  return value;
}

function asList(
  record: Record<string, unknown>,
  field: string,
  what: string,
  max: number
): readonly unknown[] {
  const value = record[field];
  if (!Array.isArray(value)) return fail(`${what}.${field} must be an array`);
  if (value.length > max) {
    return fail(`${what}.${field} holds ${value.length} entries, the limit is ${max}`);
  }
  return value;
}

function asPeerUrl(value: unknown, what: string): string {
  if (typeof value !== 'string' || !PEER_URL_PATTERN.test(value)) {
    return fail(`${what} must be a ws:// or wss:// URL`);
  }
  return value;
}

/** Identity fields every message needs to build an envelope. */
export interface Sender {
  readonly nodeId: string;
  readonly protocolVersion: string;
}

export function senderFromIdentity(identity: NodeIdentity): Sender {
  return { nodeId: identity.nodeId, protocolVersion: identity.protocolVersion };
}

/** The handshake payload a node announces for its own identity. */
export function handshakePayloadFor(identity: NodeIdentity): HandshakePayload {
  return {
    nodeId: identity.nodeId,
    chainId: identity.chainId,
    bindHost: identity.bindHost,
    p2pPort: identity.p2pPort
  };
}

function payloadFor(event: OutboundEvent): unknown {
  switch (event.type) {
    case 'handshake':
    case 'handshake-ack':
      return { ...event.peer };
    case 'status':
      return { ...event.status };
    case 'transactions':
      return { transactions: event.transactions.map(encodeTransactionJson) };
    case 'block':
      return { block: encodeBlockJson(event.block) };
    case 'get-blocks':
      return { fromHeight: event.request.fromHeight, toHeight: event.request.toHeight };
    case 'blocks':
      return { blocks: event.blocks.map(encodeBlockJson) };
    case 'peers':
      return { peers: [...event.peers] };
  }
}

/** Serializes one outbound message. Amounts become decimal strings via the shared codec. */
export function encodeNetworkMessage(sender: Sender, event: OutboundEvent): string {
  return JSON.stringify({
    protocolVersion: sender.protocolVersion,
    type: event.type,
    senderId: sender.nodeId,
    sentAt: Math.floor(Date.now() / 1000),
    payload: payloadFor(event)
  });
}

function decodeHandshake(value: unknown, what: string): HandshakePayload {
  const record = asRecord(value, what);
  const p2pPort = asInteger(record, 'p2pPort', what);
  if (p2pPort < 1 || p2pPort > 65_535) return fail(`${what}.p2pPort is out of range`);
  const bindHost = asString(record, 'bindHost', what);
  if (!HOST_PATTERN.test(bindHost)) {
    return fail(`${what}.bindHost is not a hostname or address literal`);
  }
  return {
    nodeId: asNodeId(asString(record, 'nodeId', what), `${what}.nodeId`),
    chainId: asString(record, 'chainId', what),
    bindHost,
    p2pPort
  };
}

function decodeStatus(value: unknown, what: string): NetworkStatusPayload {
  const record = asRecord(value, what);
  return {
    height: asNonNegative(record, 'height', what),
    latestBlockHash: asDigest(record, 'latestBlockHash', what),
    chainId: asString(record, 'chainId', what)
  };
}

function decodeRange(value: unknown, what: string): NetworkGetBlocksPayload {
  const record = asRecord(value, what);
  const fromHeight = asNonNegative(record, 'fromHeight', what);
  const toHeight = asNonNegative(record, 'toHeight', what);
  if (toHeight < fromHeight) return fail(`${what}.toHeight must not precede fromHeight`);
  if (toHeight - fromHeight + 1 > MAX_NETWORK_BLOCKS_PER_MESSAGE) {
    return fail(
      `${what} spans ${toHeight - fromHeight + 1} blocks, the limit is ${MAX_NETWORK_BLOCKS_PER_MESSAGE}`
    );
  }
  return { fromHeight, toHeight };
}

function decodeJsonBlock(value: unknown, what: string): Block {
  try {
    return decodeBlockJson(value);
  } catch (error) {
    if (error instanceof JsonCodecError) return fail(`${what}: ${error.message}`);
    throw error;
  }
}

function decodeJsonTransaction(value: unknown, what: string): Transaction {
  try {
    return decodeTransactionJson(value);
  } catch (error) {
    if (error instanceof JsonCodecError) return fail(`${what}: ${error.message}`);
    throw error;
  }
}

/**
 * Parses one wire message into a typed event.
 *
 * Everything that can be checked without knowing the chain or the peer table happens
 * here: size, JSON shape, protocol version, field types, list lengths. What is left to
 * the caller is the part that needs ledger context: chain id, consensus rules and
 * whether this peer is allowed to say this at all.
 */
export function decodeNetworkMessage(raw: string): NetworkEvent {
  if (Buffer.byteLength(raw, 'utf8') > MAX_NETWORK_MESSAGE_BYTES) {
    throw new NetworkError(
      'message_too_large',
      `message is ${Buffer.byteLength(raw, 'utf8')} bytes, the limit is ${MAX_NETWORK_MESSAGE_BYTES}`
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return fail('message is not valid JSON');
  }

  const envelope = asRecord(parsed, 'message');
  const protocolVersion = asString(envelope, 'protocolVersion', 'message');
  if (protocolVersion !== PROTOCOL_VERSION) {
    throw new NetworkError(
      'protocol_mismatch',
      `peer speaks "${protocolVersion}", this node speaks "${PROTOCOL_VERSION}"`
    );
  }
  const type = asMessageType(asString(envelope, 'type', 'message'), 'message');
  const senderId = asNodeId(asString(envelope, 'senderId', 'message'), 'message.senderId');
  asNonNegative(envelope, 'sentAt', 'message');
  const payload = envelope['payload'];
  const what = `message ${type}`;

  switch (type) {
    case 'handshake':
      return { type, senderId, peer: decodeHandshake(payload, `${what} payload`) };
    case 'handshake-ack':
      return { type, senderId, peer: decodeHandshake(payload, `${what} payload`) };
    case 'status':
      return { type, senderId, status: decodeStatus(payload, `${what} payload`) };
    case 'transactions': {
      const entries = asList(
        asRecord(payload, `${what} payload`),
        'transactions',
        `${what} payload`,
        MAX_NETWORK_TRANSACTIONS_PER_MESSAGE
      );
      return {
        type,
        senderId,
        transactions: entries.map((entry, index) =>
          decodeJsonTransaction(entry, `${what} transaction ${index}`)
        )
      };
    }
    case 'block':
      return {
        type,
        senderId,
        block: decodeJsonBlock(asRecord(payload, `${what} payload`)['block'], `${what} block`)
      };
    case 'get-blocks':
      return { type, senderId, request: decodeRange(payload, `${what} payload`) };
    case 'blocks': {
      const entries = asList(
        asRecord(payload, `${what} payload`),
        'blocks',
        `${what} payload`,
        MAX_NETWORK_BLOCKS_PER_MESSAGE
      );
      return {
        type,
        senderId,
        blocks: entries.map((entry, index) => decodeJsonBlock(entry, `${what} block ${index}`))
      };
    }
    case 'peers': {
      const entries = asList(
        asRecord(payload, `${what} payload`),
        'peers',
        `${what} payload`,
        MAX_NETWORK_PEER_ADVERTISEMENTS
      );
      return {
        type,
        senderId,
        peers: entries.map((entry, index) => asPeerUrl(entry, `${what} peer ${index}`))
      };
    }
    default:
      // Unreachable: `asMessageType` only returns types handled above.
      return fail('message type is not handled');
  }
}

/** Re-exported so tests can assert the disk and wire encodings are the same object. */
export type { BlockJson, TransactionJson };
