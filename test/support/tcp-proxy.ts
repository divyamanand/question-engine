import { createConnection, createServer, type AddressInfo, type Socket } from 'node:net';

/** First ReadyForQuery message: authentication is complete and the session is usable. */
export const READY_FOR_QUERY = Buffer.from([0x5a, 0, 0, 0, 5, 0x49]);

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
      client.write(chunk);
      if (this.stallAfter && chunk.includes(this.stallAfter)) this.stalled.add(client);
    });
  }
}
