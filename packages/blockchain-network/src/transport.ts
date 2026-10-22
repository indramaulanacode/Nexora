import { WebSocket, WebSocketServer } from 'ws';
import { MAX_NETWORK_MESSAGE_BYTES } from '@nexora/config';
import { CLOSE_CODES, NetworkError } from './errors.js';
import type { PeerAddress } from '@nexora/shared-types';

/**
 * One live connection to one peer.
 *
 * The rest of this package only ever sees this interface, which is what lets the peer
 * table and the protocol state machine be tested without opening a socket.
 */
export interface PeerLink {
  readonly label: string;
  readonly direction: 'inbound' | 'outbound';
  readonly open: boolean;
  send(text: string): void;
  close(code: number, reason: string): void;
}

/** RFC 6455: the connection went away without a close frame (a socket error, or a crash). */
export const ABNORMAL_CLOSE = 1006;

export interface LinkEvents {
  onMessage(handler: (text: string) => void): void;
  /** `code` is the WebSocket close code, so a peer's reason for dropping us is actionable. */
  onClose(handler: (code: number) => void): void;
}

export type ConnectedLink = PeerLink & LinkEvents;

/** Decodes a ws frame to text without ever producing `[object Object]`. */
function frameToText(data: Buffer | ArrayBuffer | Buffer[]): string {
  if (Buffer.isBuffer(data)) return data.toString('utf8');
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  return Buffer.from(data).toString('utf8');
}

/**
 * Wraps a `ws` socket.
 *
 * `open` is the *socket* state; whether the peer has completed the handshake is a
 * protocol question and lives in the peer registry.
 *
 * Handlers are attached by the node *after* the socket exists, and a peer can send its
 * handshake the moment the connection is accepted — before the dial's `await` resumes.
 * Events that arrive with no handler attached are therefore buffered and replayed, never
 * dropped: losing the first message of a connection would leave that peer looking silent.
 */
export class WebSocketLink implements ConnectedLink {
  private messageHandler: ((text: string) => void) | null = null;
  private closeHandler: ((code: number) => void) | null = null;
  private readonly buffered: string[] = [];
  private closed = false;
  private closeCode = ABNORMAL_CLOSE;

  constructor(
    readonly label: string,
    readonly direction: 'inbound' | 'outbound',
    private readonly socket: WebSocket
  ) {
    socket.on('message', (data: Buffer | ArrayBuffer | Buffer[], isBinary: boolean) => {
      // Text frames only. A binary frame is reported as an empty string, which the
      // codec rejects, so the peer gets disconnected for a protocol violation rather
      // than silently ignored.
      const text = isBinary ? '' : frameToText(data);
      if (this.messageHandler === null) this.buffered.push(text);
      else this.messageHandler(text);
    });
    socket.on('close', (code: number) => this.notifyClosed(code));
    // `error` is always followed by `close` on a ws socket; `notifyClosed` makes the
    // first of them the only one the node has to handle.
    socket.on('error', () => this.notifyClosed(ABNORMAL_CLOSE));
  }

  private notifyClosed(code: number): void {
    if (this.closed) return;
    this.closed = true;
    this.closeCode = code;
    this.buffered.length = 0;
    this.closeHandler?.(code);
  }

  get open(): boolean {
    return !this.closed && this.socket.readyState === WebSocket.OPEN;
  }

  send(text: string): void {
    if (!this.open) {
      throw new NetworkError('not_connected', `${this.label} is not open; message dropped`);
    }
    this.socket.send(text);
  }

  close(code: number, reason: string): void {
    try {
      this.socket.close(code, reason);
    } catch {
      // Already closing. A close attempt must never crash the node.
    }
  }

  onMessage(handler: (text: string) => void): void {
    this.messageHandler = handler;
    const pending = this.buffered.splice(0, this.buffered.length);
    for (const text of pending) handler(text);
  }

  onClose(handler: (code: number) => void): void {
    this.closeHandler = handler;
    if (this.closed) handler(this.closeCode);
  }
}

export interface TransportOptions {
  readonly bindHost: string;
  readonly port: number;
  /** Called for every accepted inbound connection, before the handshake. */
  readonly onConnection: (link: WebSocketLink) => void;
  /** Frame size ceiling. Defaults to `MAX_NETWORK_MESSAGE_BYTES`. */
  readonly maxMessageBytes?: number;
}

/**
 * Listens for peers and dials configured ones.
 *
 * `maxPayload` makes the transport reject an oversized frame outright: `ws` drops the
 * connection instead of buffering a huge message, so the size limit cannot be bypassed
 * by a peer that never finishes a frame. The codec checks the size again on the way in.
 */
export class NetworkTransport {
  private server: WebSocketServer | null = null;
  private readonly outbound = new Set<WebSocket>();

  constructor(private readonly options: TransportOptions) {}

  /** The address this node advertises to peers. */
  address(): PeerAddress {
    return `ws://${this.options.bindHost}:${this.options.port}`;
  }

  /** Port actually bound; meaningful when `port` was 0. */
  get port(): number {
    const address = this.server?.address();
    if (address === undefined || address === null || typeof address === 'string') {
      throw new NetworkError('not_connected', 'transport is not listening');
    }
    return address.port;
  }

  listen(): Promise<number> {
    return new Promise((resolve, reject) => {
      const server = new WebSocketServer({
        host: this.options.bindHost,
        port: this.options.port,
        maxPayload: this.options.maxMessageBytes ?? MAX_NETWORK_MESSAGE_BYTES
      });
      const abort = (error: Error) =>
        reject(
          new NetworkError('listen_failed', `cannot listen on ${this.address()}: ${error.message}`)
        );
      server.once('error', abort);
      server.on('connection', (socket, request) => {
        // The remote *port* belongs in the label: two peers dialling in from one host would
        // otherwise share a label, and the duplicate-connection rule compares labels.
        const remote = request.socket.remoteAddress ?? 'unknown';
        const remotePort = request.socket.remotePort ?? 0;
        this.options.onConnection(
          new WebSocketLink(`in/${remote}:${remotePort}`, 'inbound', socket)
        );
      });
      server.once('listening', () => {
        server.off('error', abort);
        server.on('error', () => {
          // Post-listen socket errors are per-connection and surface as link closes.
        });
        this.server = server;
        resolve(this.port);
      });
    });
  }

  dial(url: string): Promise<WebSocketLink> {
    if (!/^wss?:\/\/[^\s,]+$/.test(url)) {
      return Promise.reject(
        new NetworkError('address_invalid', `"${url}" is not a ws:// or wss:// URL`)
      );
    }
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url, { handshakeTimeout: 5_000 });
      const link = new WebSocketLink(`out/${url}`, 'outbound', socket);
      const fail = (error: Error) => {
        this.outbound.delete(socket);
        reject(new NetworkError('connect_failed', `cannot reach ${url}: ${error.message}`));
      };
      socket.once('open', () => {
        socket.off('error', fail);
        this.outbound.add(socket);
        resolve(link);
      });
      socket.once('error', fail);
    });
  }

  close(): Promise<void> {
    const server = this.server;
    this.server = null;
    for (const socket of this.outbound) {
      try {
        socket.close(CLOSE_CODES.shuttingDown, 'node shutting down');
      } catch {
        socket.terminate();
      }
    }
    this.outbound.clear();
    if (server === null) return Promise.resolve();
    return new Promise((resolve) => {
      // Attached clients would keep the server from ever finishing its close handshake.
      for (const client of server.clients) {
        try {
          client.close(CLOSE_CODES.shuttingDown, 'node shutting down');
        } catch {
          client.terminate();
        }
      }
      server.close(() => resolve());
    });
  }
}
