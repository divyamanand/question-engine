import { spawn, type ChildProcess } from 'node:child_process';
import { createServer, type AddressInfo } from 'node:net';
import { waitFor } from './wait-for.js';

export async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

export class NodeProcess {
  readonly exit: Promise<number | NodeJS.Signals | null>;
  output = '';
  private readonly child: ChildProcess;

  constructor(args: string[], env: Record<string, string>) {
    this.child = spawn(process.execPath, args, {
      env: { PATH: process.env.PATH ?? '', ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.child.stdout!.on('data', (chunk) => (this.output += chunk));
    this.child.stderr!.on('data', (chunk) => (this.output += chunk));
    this.exit = new Promise((resolve) =>
      this.child.once('close', (code, signal) => resolve(code ?? signal)),
    );
  }

  signal(name: NodeJS.Signals): void {
    this.child.kill(name);
  }

  async exitWithin(timeoutMs: number): Promise<number | NodeJS.Signals | null> {
    let done = false;
    void this.exit.then(() => (done = true));
    try {
      await waitFor(() => done, timeoutMs, 'process exit');
    } finally {
      if (!done) this.child.kill('SIGKILL');
    }
    return this.exit;
  }

  async waitForOutput(text: string, timeoutMs = 10_000): Promise<void> {
    await waitFor(() => this.output.includes(text), timeoutMs, `output ${JSON.stringify(text)}`);
  }
}
