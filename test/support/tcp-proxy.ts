import { createConnection, createServer, type AddressInfo, type Socket } from 'node:net';

/** First ReadyForQuery message: authentication is complete and the session is usable. */
export const READY_FOR_QUERY = Buffer.from([0x5a, 0, 0, 0, 5, 0x49]);

/** A FATAL ErrorResponse such as the one sent when an administrator terminates a session. */
export function fatalError(): Buffer {
  const fields = Buffer.from('SFATAL\0C57P01\0Mterminating connection SENTINEL\0\0');
  const header = Buffer.alloc(5);
  header.write('E');
  header.writeInt32BE(fields.length + 4, 1);
  return Buffer.concat([header, fields]);
}

/**
 * Loopback proxy that can silently drop traffic on established connections, which
 * models a network partition: no RST or FIN ever reaches the client.
 */
export class TcpProxy {
  private readonly server = createServer((client) => this.accept(client));
  private readonly sockets = new Set<Socket>();
  private readonly stalled = new WeakSet<Socket>();
  readonly clients = new Set<Socket>();
  stallNewConnections = false;
  stallAfter: Buffer | undefined;
  /** Delivered in the same write as ReadyForQuery, so the client sees both at once. */
  appendToReady: Buffer | undefined;

  constructor(private readonly target: { host: string; port: number }) {}

  async start(): Promise<{ host: string; port: number }> {
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    return { host: '127.0.0.1', port: (this.server.address() as AddressInfo).port };
  }

  stallEstablished(): void {
    for (const client of this.clients) this.stalled.add(client);
  }

  async stop(): Promise<void> {
    for (const socket of this.sockets) socket.destroy();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  private accept(client: Socket): void {
    const upstream = createConnection(this.target);
    this.clients.add(client);
    if (this.stallNewConnections) this.stalled.add(client);
    for (const socket of [client, upstream]) {
      this.sockets.add(socket);
      socket.on('error', () => undefined);
      socket.on('close', () => this.sockets.delete(socket));
    }
    client.on('close', () => {
      this.clients.delete(client);
      upstream.destroy();
    });
    upstream.on('close', () => {
      if (!this.stalled.has(client)) client.destroy();
    });
    client.on('data', (chunk) => {
      if (!this.stalled.has(client)) upstream.write(chunk);
    });
    upstream.on('data', (chunk) => {
      if (this.stalled.has(client)) return;
      const append = this.appendToReady && chunk.includes(READY_FOR_QUERY);
      client.write(append ? Buffer.concat([chunk, this.appendToReady!]) : chunk);
      if (this.stallAfter && chunk.includes(this.stallAfter)) this.stalled.add(client);
    });
  }
}
