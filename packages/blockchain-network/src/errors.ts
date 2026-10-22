/**
 * Machine-readable network failure reasons, so callers never parse messages.
 * Kept separate from `ChainErrorCode`: these describe the *transport and protocol*,
 * never a consensus rule.
 */
export type NetworkErrorCode =
  | 'message_invalid'
  | 'message_too_large'
  | 'protocol_mismatch'
  | 'chain_mismatch'
  | 'self_connection'
  | 'duplicate_peer'
  | 'too_many_peers'
  | 'rate_limited'
  | 'not_connected'
  | 'address_invalid'
  | 'listen_failed'
  | 'connect_failed';

export class NetworkError extends Error {
  constructor(
    readonly code: NetworkErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'NetworkError';
  }
}

/** WebSocket close codes used by this package, chosen from the private/application range. */
export const CLOSE_CODES = {
  /** Handshake rejected: wrong protocol version or chain id. */
  protocolMismatch: 4001,
  /** Overloaded or malformed traffic. */
  policyViolation: 1008,
  /** Message larger than MAX_NETWORK_MESSAGE_BYTES. */
  messageTooLarge: 1009,
  /** Node is shutting down. */
  shuttingDown: 1001,
  /** Already connected to this node id. */
  duplicatePeer: 4002,
  /** Connection table full. */
  tooManyPeers: 4003
} as const;
